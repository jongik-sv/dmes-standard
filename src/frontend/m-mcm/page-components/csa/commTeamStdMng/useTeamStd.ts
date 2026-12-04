/**
 * 화면 상태 — 팀 목록·고른 팀의 팀 표준과 소속·인사 내역 조회, 저장 안 한 변경, 저장 창, 겹침 정리.
 * 서버 호출은 모두 여기 있다. 규칙은 model.ts 순수 함수가 갖는다.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useMessage } from "@dk-oasis/shared/message-provider";
import { usePermChangeRefresh } from "@/lib/perm-change-signal";
import { createPermBenchApi } from "../commPermBench/api";
import { localDate, minusDays } from "../commPermBench/draft";
import { createTeamStdApi } from "./api";
import { addCleanupToDraft } from "./cleanup";
import {
  EMPTY_IMPACT,
  addGroup,
  changeOf,
  changeText,
  dropTeam,
  errorParts,
  errorText,
  filterTeams,
  liveMembers,
  overlaps,
  reconcile,
  removeGroup,
  savedGroupIds,
  teamMemberCount,
  type PendingChanges,
  type SaveItem,
  type TeamChange,
} from "./model";
import type { HrApplyRow, StdGroupRow, TeamMemberRow, TeamRow, TeamStFilter, TeamSummaryRow } from "./types";
import type { HrScope } from "./HrTab";

export interface TeamFilters {
  code: string;
  name: string;
  st: TeamStFilter;
}

export const EMPTY_FILTERS: TeamFilters = { code: "", name: "", st: "all" };
export type BottomTab = "mem" | "hr";

/** 인사 반영 내역 기본 기간(일) — 입력 칸이 없어 화면이 채운다(Q-003). */
const HR_DAYS = 30;

const BENCH_PAGE_ID = "mcm:csa/commPermBench";
const USER_PAGE_ID = "mcm:csa/commUserMng";
const openTab = (pageId: string) => window.dispatchEvent(new CustomEvent("portal-open-tab", { detail: { pageId } }));
export const openUserScreen = () => openTab(USER_PAGE_ID);

const NO_GROUPS: StdGroupRow[] = [];
const NO_MEMBERS: TeamMemberRow[] = [];

export interface SaveState {
  items: SaveItem[];
  failures: ReadonlyMap<string, string>;
}

export function useTeamStd() {
  const api = useMemo(() => createTeamStdApi(), []);
  const benchApi = useMemo(() => createPermBenchApi(), []);
  const { showMessage } = useMessage();

  const [teams, setTeams] = useState<TeamRow[]>([]);
  const [summary, setSummary] = useState<TeamSummaryRow | null>(null);
  const [applied, setApplied] = useState<TeamFilters>(EMPTY_FILTERS);
  const [listBusy, setListBusy] = useState(false);
  const [selected, setSelected] = useState("");
  const [std, setStd] = useState<{ dept: string; groups: StdGroupRow[] }>({ dept: "", groups: NO_GROUPS });
  const [mem, setMem] = useState<{ dept: string; rows: TeamMemberRow[] }>({ dept: "", rows: NO_MEMBERS });
  const [detailNo, setDetailNo] = useState(0);
  const [pending, setPending] = useState<PendingChanges>(() => new Map());
  const [tab, setTab] = useState<BottomTab>("mem");
  const [hrScope, setHrScope] = useState<HrScope>("all");
  /** key = 받은 응답의 조건. 지금 조건과 다르면 조회 중이다. */
  const [hr, setHr] = useState<{ key: string; rows: HrApplyRow[] }>({ key: "", rows: [] });
  const [previewing, setPreviewing] = useState(false);
  const [saveState, setSaveState] = useState<SaveState | null>(null);
  const [saving, setSaving] = useState(false);
  const [cleaning, setCleaning] = useState(false);

  /** 고친 팀의 팀 표준 줄·팀 줄 — 다른 팀을 보거나 목록을 거른 뒤에도 저장 창이 이름·소속 수를 쓴다. */
  const groupCache = useRef(new Map<string, StdGroupRow[]>());
  const teamCache = useRef(new Map<string, TeamRow>());
  const appliedRef = useRef(applied);
  const searchSeq = useRef(0);

  const fail = useCallback(
    (e: unknown) => showMessage({ message: errorText(e), alertType: "error", toast: true }),
    [showMessage],
  );

  const search = useCallback(
    async (filters: TeamFilters) => {
      appliedRef.current = filters;
      setApplied(filters);
      const seq = ++searchSeq.current;
      setListBusy(true);
      try {
        const res = await api.searchTeams({ st: filters.st });
        if (seq !== searchSeq.current) return;
        for (const t of res.teams) teamCache.current.set(t.DEPT_CD, t);
        setTeams(res.teams);
        setSummary(res.summary[0] ?? null);
        const visible = filterTeams(res.teams, filters.code, filters.name);
        setSelected((cur) => (visible.some((t) => t.DEPT_CD === cur) ? cur : (visible[0]?.DEPT_CD ?? "")));
        setDetailNo((n) => n + 1);
      } catch (e) {
        if (seq === searchSeq.current) fail(e);
      } finally {
        if (seq === searchSeq.current) setListBusy(false);
      }
    },
    [api, fail],
  );

  const reload = useCallback(() => void search(appliedRef.current), [search]);
  const permChange = usePermChangeRefresh("commTeamStdMng", reload, { refreshOnEveryReturn: true });

  const visibleTeams = useMemo(() => filterTeams(teams, applied.code, applied.name), [teams, applied]);
  const team = useMemo(() => visibleTeams.find((t) => t.DEPT_CD === selected), [visibleTeams, selected]);
  const noMaster = team?.ST_CD === "NOMASTER";

  // 고른 팀의 팀 표준·소속. 늦게 온 앞 팀 응답은 버린다
  useEffect(() => {
    if (!selected) return;
    let alive = true;
    if (!noMaster) {
      api.searchTeamStd({ deptCd: selected }).then(
        ({ stdGroups }) => {
          if (!alive) return;
          groupCache.current.set(selected, stdGroups);
          setStd({ dept: selected, groups: stdGroups });
          setPending((p) => reconcile(p, selected, savedGroupIds(stdGroups)));
        },
        (e: unknown) => {
          if (!alive) return;
          setStd({ dept: selected, groups: NO_GROUPS });
          fail(e);
        },
      );
    }
    api.searchTeamMembers({ deptCd: selected }).then(
      ({ members }) => {
        if (!alive) return;
        const now = new Date();
        // 닫힌 소속 줄은 목록·겹침 정리·후보 계산에서 모두 뺀다
        setMem({ dept: selected, rows: liveMembers(members, `${localDate(now)} ${now.toTimeString().slice(0, 8)}`) });
      },
      (e: unknown) => {
        if (!alive) return;
        setMem({ dept: selected, rows: NO_MEMBERS });
        fail(e);
      },
    );
    return () => {
      alive = false;
    };
  }, [api, selected, noMaster, detailNo, fail]);

  const hrDept = hrScope === "team" ? selected : "";
  useEffect(() => {
    if (tab !== "hr") return;
    let alive = true;
    const today = localDate();
    const key = `${hrDept}|${detailNo}`;
    api.searchHrApplyHist({ deptCd: hrDept, fromDt: minusDays(today, HR_DAYS), toDt: today }).then(
      ({ hrHist }) => {
        if (alive) setHr({ key, rows: hrHist });
      },
      (e: unknown) => {
        if (!alive) return;
        setHr({ key, rows: [] });
        fail(e);
      },
    );
    return () => {
      alive = false;
    };
  }, [api, tab, hrDept, detailNo, fail]);

  const groups = std.dept === selected ? std.groups : NO_GROUPS;
  const members = mem.dept === selected ? mem.rows : NO_MEMBERS;

  const add = useCallback(
    (groupId: string) => setPending((p) => addGroup(p, selected, groupId, savedGroupIds(groupCache.current.get(selected) ?? []))),
    [selected],
  );
  const remove = useCallback((groupId: string) => setPending((p) => removeGroup(p, selected, groupId)), [selected]);
  const change = changeOf(pending, selected);

  /** 저장 안 한 팀 하나 — 저장 창과 AI 확인 카드가 쓴다. */
  const pendingItemOf = useCallback((deptCd: string, c: TeamChange): Omit<SaveItem, "impact"> => {
    const names = new Map((groupCache.current.get(deptCd) ?? []).map((g) => [g.ROLE_GROUP_ID, g.ROLE_GROUP_NM]));
    const t = teamCache.current.get(deptCd);
    return {
      deptCd,
      deptNm: t?.DEPT_NM ?? deptCd,
      add: c.add,
      del: c.del,
      changeText: changeText(c, (id) => names.get(id) ?? id),
      memberCnt: t ? teamMemberCount(t) : 0,
    };
  }, []);
  const pendingItems = useMemo(
    () => [...pending].sort(([a], [b]) => a.localeCompare(b)).map(([deptCd, c]) => pendingItemOf(deptCd, c)),
    [pending, pendingItemOf],
  );

  const openSave = useCallback(async () => {
    if (!pending.size) {
      showMessage({ message: "바뀐 것이 없습니다.", alertType: "warning", toast: true });
      return;
    }
    setPreviewing(true);
    try {
      const items: SaveItem[] = [];
      for (const [deptCd, c] of [...pending].sort(([a], [b]) => a.localeCompare(b))) {
        const res = await api.saveTeamStd({ deptCd, add: [...c.add], del: [...c.del], previewYn: "Y" });
        items.push({ ...pendingItemOf(deptCd, c), impact: res.impact[0] ?? EMPTY_IMPACT });
      }
      setSaveState({ items, failures: new Map() });
    } catch (e) {
      fail(e);
    } finally {
      setPreviewing(false);
    }
  }, [api, pending, pendingItemOf, showMessage, fail]);

  const closeSave = useCallback(() => setSaveState(null), []);

  /** 팀마다 한 번씩 저장한다. 실패하면 멈추고 남은 팀은 저장 안 한 변경으로 둔다(Q-007). */
  const executeSave = useCallback(
    async (memo: string, lossChecked: boolean) => {
      if (!saveState) return;
      setSaving(true);
      let rest = saveState.items;
      let saved = 0;
      let count = 0;
      const failures = new Map<string, string>();
      for (const item of saveState.items) {
        try {
          const res = await api.saveTeamStd({
            deptCd: item.deptCd,
            add: [...item.add],
            del: [...item.del],
            applyMemo: memo.trim(),
            confirmLoss: lossChecked && item.impact.LOSE_USER_CNT > 0 ? "Y" : "N",
          });
          saved += 1;
          count += res.result[0]?.CHANGE_CNT ?? 0;
          rest = rest.filter((x) => x.deptCd !== item.deptCd);
          setPending((p) => dropTeam(p, item.deptCd));
        } catch (e) {
          const text = errorText(e);
          failures.set(item.deptCd, text);
          // 미리보기 뒤에 잃는 사람이 생겼다 — 확인 칸을 보인다
          if (errorParts(e).code === "PERM_NEED_CONFIRM") {
            rest = rest.map((x) =>
              x.deptCd === item.deptCd ? { ...x, impact: { ...x.impact, LOSE_USER_CNT: Math.max(1, x.impact.LOSE_USER_CNT) } } : x,
            );
          }
          showMessage({ message: `${item.deptNm}: ${text}`, alertType: "error", toast: true });
          break;
        }
      }
      setSaving(false);
      if (failures.size) setSaveState({ items: rest, failures });
      else {
        setSaveState(null);
        showMessage({ message: count ? `${count}건 저장` : "바뀐 것이 없습니다.", alertType: "success", toast: true });
      }
      if (saved) permChange.notify();
      reload();
    },
    [api, saveState, showMessage, permChange, reload],
  );

  const cleanup = useCallback(async () => {
    const list = overlaps(members);
    if (!list.length) return;
    setCleaning(true);
    try {
      const added = await addCleanupToDraft(benchApi, list);
      if (added) permChange.notify();
      const head = added
        ? `작업대 초안에 개인 소속 빼기 ${added}건을 담았습니다 — 팀 표준으로 계속 받으므로 권한은 그대로입니다.`
        : "이미 작업대 초안에 담겨 있습니다.";
      showMessage({ title: "확인", message: `${head} 작업대를 열까요?`, alertType: "confirm", onConfirm: () => openTab(BENCH_PAGE_ID) });
    } catch (e) {
      fail(e);
    } finally {
      setCleaning(false);
    }
  }, [benchApi, members, showMessage, permChange, fail]);

  const showHr = useCallback(() => {
    setHrScope("all");
    setTab("hr");
  }, []);

  return {
    search,
    summary,
    visibleTeams,
    listBusy,
    selected,
    setSelected,
    team,
    groups,
    stdLoading: !!team && !noMaster && std.dept !== selected,
    members,
    memLoading: !!selected && mem.dept !== selected,
    pending,
    pendingItems,
    change,
    add,
    remove,
    tab,
    setTab,
    hrScope,
    setHrScope,
    hrRows: hr.rows,
    hrBusy: tab === "hr" && hr.key !== `${hrDept}|${detailNo}`,
    showHr,
    previewing,
    openSave,
    saveState,
    saving,
    closeSave,
    executeSave,
    cleaning,
    cleanup,
  };
}
