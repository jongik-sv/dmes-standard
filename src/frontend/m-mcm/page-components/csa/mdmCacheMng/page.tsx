"use client";

/**
 * mdmCacheMng — MDM 캐시 관리(시스템관리 > MDM 캐시 관리). 화면 유형 D(마스터-디테일) + E(등록 팝업).
 * 위: 업무 모듈별 캐시 상태, 아래: 고른 모듈의 캐시 항목. 신규 = 고른 모듈 인스턴스에 미리 적재, 삭제·재등록 = MDM 변경 기록에 강제 기록
 * (모든 모듈·인스턴스가 다음 확인 때 반영). 항목 행을 누르면 오른쪽 상세 패널에 그 항목의 캐시 값 전체를 JSON 트리로 보인다(SYSADMIN,
 * 컬럼 bizExpr.text 포함 — spec §4.2 예외, 2026-10-02 사용자 결정). 모듈 상태에 캐시 추정 크기·힙, 항목에 추정 크기·마지막 조회를 보이고
 * 항목은 키·크기·조회 수 순으로 받을 수 있다(A2, 2026-10-02). spec docs/superpowers/specs/2026-10-02-mdm-meta-cache-design.md §6,
 * 규칙 정본: .claude/skills/mantine-aggrid-ui/references/screen-patterns.md §D·§E, docs/guide/FrontEnd/Local-Rules.md §9(중요 액션).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  ContentBody,
  ContentPanel,
  DETAIL_LABEL_CELL,
  DETAIL_TABLE_STYLE,
  DETAIL_VALUE_CELL,
  PageLayout,
  SearchArea,
  SearchField,
} from "@dk-oasis/shared/layout";
import { AgDataGrid, GridBadge, GridPanel, type GridColumn } from "@dk-oasis/shared/grid";
import { JsonView } from "@dk-oasis/shared/json-view";
import { MdmFieldLabel } from "@dk-oasis/shared/mdm-meta";
import { uiCols } from "@/lib/ui-meta";
import { useMessage } from "@dk-oasis/shared/message-provider";
import { useCarryRestored, useCarryState } from "@dk-oasis/shared/portal-shell";

import { describeForceFailure, fetchAllStatus, fetchAppliedSeq, fetchEntries, fetchEntry, forceByType, groupByType } from "./api";
import { runForceWait } from "./forceWait";
import { RegisterModal } from "./RegisterModal";
import { useModuleNames } from "@/page-components/_common/use-module-names";
import {
  ESTIMATED_SIZE_HELP,
  FORCE_WAIT_KEYS_NOTICE,
  FORCE_WAIT_TIMEOUT_NOTICE,
  describeLifetime,
  entryKindLabel,
  formatBytes,
  shouldWaitAfterForce,
  withEntryKind,
} from "./utils";
import {
  ENTRY_SORT_OPTIONS,
  MDM_CACHE_MODULES,
  MODULE_STATE_LABELS,
  TARGET_TYPE_LABELS,
  TARGET_TYPE_OPTIONS,
  VERSIONED_TARGET_TYPES,
  emptyFilters,
  isReachable,
  type CacheEntryLookup,
  type CacheEntryRow,
  type EntryFilters,
  type ForceKind,
  type MdmTargetType,
  type ModuleState,
  type ModuleStatusRow,
} from "./types";

const SCREEN_ID = "mdmCacheMng";

/** 상태 배지 색: 의미 토큰만 쓴다(screen-patterns.md §배지 색). */
const STATE_BADGE: Record<ModuleState, { bg?: string; color?: string; muted?: boolean }> = {
  OK: { bg: "var(--color-success-soft)", color: "var(--color-success)" },
  LAGGING: { bg: "var(--color-warning-soft)", color: "var(--color-warning)" },
  FAILING: { bg: "var(--color-danger-soft)", color: "var(--color-danger)" },
  UNAUTHORIZED: { bg: "var(--color-danger-soft)", color: "var(--color-danger)" },
  FORBIDDEN: { bg: "var(--color-warning-soft)", color: "var(--color-warning)" },
  DOWN: { muted: true },
};

/** 모듈 상태 열 — 모듈 칸 값은 소문자 코드 그대로(행 키·URL), 보이는 글은 마스터 코드 MODULE 이름. 이름이 바뀔 때만 다시 만든다. */
const moduleColumns = (moduleNameOf: (code: string) => string): GridColumn[] => uiCols([
  { key: "module", header: "모듈", width: 80, align: "left", render: (v) => moduleNameOf(String(v ?? "")) },
  {
    key: "state",
    header: "상태",
    width: 80,
    align: "center",
    render: (v) => <GridBadge label={MODULE_STATE_LABELS[v as ModuleState] ?? String(v)} {...STATE_BADGE[v as ModuleState]} />,
  },
  { key: "instanceId", header: "인스턴스", width: 180, align: "left" },
  { key: "appliedSeq", header: "적용 순번", width: 100, align: "right", type: "number" },
  { key: "latestSeq", header: "MDM 순번", width: 100, align: "right", type: "number" },
  { key: "lastSuccessAt", header: "마지막 확인", width: 140, align: "center" },
  { key: "consecutiveFailures", header: "연속 실패", width: 100, align: "right", type: "number" },
  { key: "total", header: "항목 수", width: 100, align: "right", type: "number", headerTooltip: "목차 + 본문 합계" },
  // 크기는 숫자로 두고 render 로만 바꿔 쓴다 — 열 정렬은 숫자 값으로 한다. 상태를 받지 못한 행(null)은 다른 칸처럼 비운다.
  {
    key: "totalBytes",
    header: "캐시 추정 크기",
    width: 110,
    align: "right",
    type: "number",
    headerTooltip: ESTIMATED_SIZE_HELP,
    render: (v) => (v == null ? "" : formatBytes(v as number)),
  },
  {
    key: "heapUsed",
    header: "힙 사용/최대",
    width: 160,
    align: "right",
    type: "number",
    headerTooltip: "이 인스턴스 JVM 힙 — 사용 중 / 최대",
    render: (v, row) => (v == null && row.heapMax == null ? "" : `${formatBytes(v as number | null)} / ${formatBytes(row.heapMax as number | null)}`),
  },
]);

/** 항목 열. "남은 수명" 머리 툴팁은 고른 모듈의 유휴 수명·절대 상한으로 만든다(모르면 툴팁 없음). */
const entryColumns = (lifetimeHelp: string): GridColumn[] => uiCols([
  { key: "type", header: "대상", width: 100, align: "left", render: (v) => TARGET_TYPE_LABELS[v as MdmTargetType] ?? String(v) },
  { key: "key", header: "키", width: 180, minWidth: 180, align: "left" },
  {
    key: "kind",
    header: "구분",
    width: 90,
    align: "center",
    headerTooltip: "목차 = 버전 목록, 본문(최종) = 지금 적용 중인 버전, 본문(옛) = 지난·예약 버전",
  },
  {
    key: "absent",
    header: "값",
    width: 80,
    align: "center",
    render: (v) =>
      v ? <GridBadge label="없음" muted /> : <GridBadge label="있음" bg="var(--color-success-soft)" color="var(--color-success)" />,
  },
  { key: "loadedAt", header: "적재 시각", width: 140, align: "center" },
  { key: "lastAccessAt", header: "마지막 조회", width: 140, align: "center" },
  { key: "hits", header: "조회 수", width: 100, align: "right", type: "number" },
  {
    key: "remainingSeconds",
    header: "남은 수명(초)",
    width: 100,
    align: "right",
    type: "number",
    headerTooltip: lifetimeHelp || undefined,
  },
  {
    key: "bytes",
    header: "추정 크기",
    width: 100,
    align: "right",
    type: "number",
    headerTooltip: ESTIMATED_SIZE_HELP,
    render: (v) => formatBytes(v as number | null),
  },
]);

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** 상세 패널이 보이는 항목 — 모듈·종류·키. */
interface DetailTarget {
  module: string;
  type: MdmTargetType;
  key: string;
}

/** 상세 패널 상태 배지 — 받는 중·실패·캐시에 없음·없음·있음. */
function DetailStateBadge({ busy, error, lookup }: { busy: boolean; error: string; lookup: CacheEntryLookup | null }) {
  if (busy) return <GridBadge label="조회 중" muted />;
  if (error) return <GridBadge label="조회 실패" bg="var(--color-danger-soft)" color="var(--color-danger)" />;
  if (!lookup) return null;
  if (!lookup.found) return <GridBadge label={lookup.message} bg="var(--color-warning-soft)" color="var(--color-warning)" />;
  return lookup.detail.absent ? (
    <GridBadge label="없음(MDM 에 없음)" muted />
  ) : (
    <GridBadge label="있음" bg="var(--color-success-soft)" color="var(--color-success)" />
  );
}

export default function MdmCacheMngPage() {
  const { showMessage } = useMessage();
  // 모듈 이름(마스터 코드 MODULE). 값(MDM_CACHE_MODULES 소문자)은 그대로 — 값이 /api/{module} 경로를 정한다.
  const { nameOf: moduleNameOf } = useModuleNames();
  const moduleCols = useMemo(() => moduleColumns(moduleNameOf), [moduleNameOf]);
  // 새 창으로 분리할 때 이어받는 상태(useCarryState) — 조회 조건·선택 키·순번은 가볍게, 조회 결과(모듈 상태·항목 행)는 bulky.
  // 상세 패널(detailTarget·detailLookup)·진행 중 표시는 이어받지 않는다(useState) — 새 창에서 항목을 다시 누르면 상세를 받는다.
  const [filters, setFilters] = useCarryState<EntryFilters>("filters", emptyFilters);
  const [modules, setModules] = useCarryState<ModuleStatusRow[]>("modules", [], { bulky: true });
  const [latestSeq, setLatestSeq] = useCarryState<number>("latestSeq", -1);
  const [entries, setEntries] = useCarryState<CacheEntryRow[]>("entries", [], { bulky: true });
  const [selectedModule, setSelectedModule] = useCarryState<string>("selectedModule", "");
  const [selectedKeys, setSelectedKeys] = useCarryState<(string | number)[]>("selectedKeys", []);
  const restored = useCarryRestored();
  const [isBusy, setIsBusy] = useState(false);
  const [isDetailBusy, setIsDetailBusy] = useState(false);
  const [registerOpen, setRegisterOpen] = useState(false);
  const [detailTarget, setDetailTarget] = useState<DetailTarget | null>(null);
  const [detailLookup, setDetailLookup] = useState<CacheEntryLookup | null>(null);
  const [detailError, setDetailError] = useState("");
  const [isEntryBusy, setIsEntryBusy] = useState(false);
  /** 상세 요청 순번 — 늦게 도착한 앞 요청의 결과가 뒤 요청의 결과를 덮지 않게 한다. */
  const detailSeq = useRef(0);
  /**
   * 지금 열린 상세 항목. 다시 받기(refreshDetail)는 이 값을 읽는다 — 삭제·조회 중 await 사이에 사용자가 다른 항목을 열어도, 그 전에 만든
   * 콜백이 쥔 옛 detailTarget 으로 패널을 되돌리지 않게 한다.
   */
  const detailTargetRef = useRef<DetailTarget | null>(null);
  /**
   * 강제 기록 뒤 반영 기다리기 실행 번호(detailSeq 와 같은 방식). 언마운트·모듈 바꿈·[조회]·새 강제 실행이 올려 돌고 있던 기다리기를 취소한다.
   * waitingModule 은 기다리는 중인 모듈(표시용) — 비어 있으면 기다리지 않는다.
   */
  const forceWaitRun = useRef(0);
  const [waitingModule, setWaitingModule] = useState("");

  const selectedEntries = useMemo(() => entries.filter((e) => selectedKeys.includes(e.rowId)), [entries, selectedKeys]);
  /** 모듈의 "남은 수명" 도움말 — 그 모듈 status 의 유휴 수명·절대 상한. */
  const lifetimeHelpOf = useCallback(
    (module: string | undefined) => {
      const row = modules.find((r) => r.module === module);
      return describeLifetime(row?.maxIdleSeconds, row?.maxAgeSeconds, row?.oldVersionMaxIdleSeconds);
    },
    [modules],
  );
  // 도움말 문자열이 바뀔 때만 열을 다시 만든다 — 조회마다 modules 배열이 새로 생겨도 열 정의가 그대로라 사용자가 바꾼 열 폭이 유지된다.
  const lifetimeHelp = lifetimeHelpOf(selectedModule);
  const entryGridColumns = useMemo(() => entryColumns(lifetimeHelp), [lifetimeHelp]);
  const entryRows = useMemo(() => withEntryKind(entries), [entries]);

  /** 항목 하나의 캐시 값을 받아 상세 패널에 보인다. 서버는 캐시를 읽기만 한다(조회 수·적재 없음). */
  const openDetail = useCallback(async (target: DetailTarget) => {
    const seq = ++detailSeq.current;
    detailTargetRef.current = target;
    setDetailTarget(target);
    setDetailError("");
    setIsEntryBusy(true);
    try {
      const lookup = await fetchEntry(target.module, target.type, target.key);
      if (seq !== detailSeq.current) return;
      setDetailLookup(lookup);
    } catch (e) {
      if (seq !== detailSeq.current) return;
      setDetailLookup(null);
      setDetailError(errorText(e));
    } finally {
      if (seq === detailSeq.current) setIsEntryBusy(false);
    }
  }, []);

  const cancelForceWait = useCallback(() => {
    forceWaitRun.current++;
    setWaitingModule("");
  }, []);

  // 화면을 떠나면 기다리기를 멈춘다(남은 타이머가 깨어나도 취소를 보고 아무것도 읽지 않는다).
  useEffect(
    () => () => {
      forceWaitRun.current++;
    },
    [],
  );

  const closeDetail = useCallback(() => {
    detailSeq.current++;
    detailTargetRef.current = null;
    setDetailTarget(null);
    setDetailLookup(null);
    setDetailError("");
    setIsEntryBusy(false);
  }, []);

  /** 지금 열린 상세를 다시 받는다(삭제·재등록·등록·조회 뒤). 다른 모듈의 상세였으면 닫는다. */
  const refreshDetail = useCallback(
    (module: string) => {
      const current = detailTargetRef.current;
      if (!current) return;
      if (current.module !== module) {
        closeDetail();
        return;
      }
      void openDetail(current);
    },
    [closeDetail, openDetail],
  );

  /** 모듈의 항목을 조회해 표에 담는다. 받은 행을 돌려주고, 실패하면 오류창을 띄우고 null 을 돌려준다. */
  const loadEntries = useCallback(
    async (module: string, f: EntryFilters): Promise<CacheEntryRow[] | null> => {
      setIsDetailBusy(true);
      try {
        const items = (await fetchEntries(module, f)).items;
        setEntries(items);
        setSelectedKeys([]);
        return items;
      } catch (e) {
        setEntries([]);
        showMessage({ title: "오류", message: errorText(e), alertType: "error" });
        return null;
      } finally {
        setIsDetailBusy(false);
      }
    },
    [showMessage, setEntries, setSelectedKeys],
  );

  const handleSearch = useCallback(async () => {
    cancelForceWait();
    setIsBusy(true);
    try {
      const { rows, latestSeq: latest } = await fetchAllStatus(MDM_CACHE_MODULES);
      setModules(rows);
      setLatestSeq(latest);
      const keep = rows.find((r) => r.module === selectedModule && isReachable(r.state));
      if (keep) {
        await loadEntries(keep.module, filters);
        refreshDetail(keep.module);
      } else {
        setSelectedModule("");
        setEntries([]);
        setSelectedKeys([]);
        closeDetail();
      }
    } catch (e) {
      showMessage({ title: "오류", message: errorText(e), alertType: "error" });
    } finally {
      setIsBusy(false);
    }
  }, [cancelForceWait, closeDetail, filters, loadEntries, refreshDetail, selectedModule, showMessage, setEntries, setLatestSeq, setModules, setSelectedKeys, setSelectedModule]);

  useEffect(() => {
    // 복원됐는데 모듈 상태가 없으면 이어받은 조건·선택 모듈로 조회한다(조회 결과를 상태에 담는 비동기 호출이라 effect 안 setState 규칙에 걸린다).
    // 복원 아닌 첫 조회는 SearchArea autoSearch 가 한다(설계 2026-10-07-search-defaults §6.4).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (restored && modules.length === 0) void handleSearch();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** 위 행을 누르면 그 모듈의 항목을 조회한다. 상태를 받지 못한 모듈(인증 실패·권한 없음·연결 안 됨)은 항목과 상세를 비운다. */
  const handleModuleClick = useCallback(
    async (row: Record<string, unknown>) => {
      const moduleId = String(row.module ?? "");
      if (moduleId !== selectedModule) cancelForceWait();
      setSelectedModule(moduleId);
      if (!isReachable(row.state as ModuleState)) {
        setEntries([]);
        setSelectedKeys([]);
        closeDetail();
        return;
      }
      if (moduleId !== detailTargetRef.current?.module) closeDetail();
      await loadEntries(moduleId, filters);
    },
    [cancelForceWait, closeDetail, filters, loadEntries, selectedModule, setEntries, setSelectedKeys, setSelectedModule],
  );

  /** 항목 행을 누르면 그 항목의 상세(캐시 값 전체)를 연다. 같은 행을 다시 누르면 다시 받는다. */
  const handleEntryClick = useCallback(
    (row: Record<string, unknown>) => {
      if (!selectedModule) return;
      void openDetail({ module: selectedModule, type: row.type as MdmTargetType, key: String(row.key ?? "") });
    },
    [openDetail, selectedModule],
  );

  const openRegister = () => {
    const row = modules.find((r) => r.module === selectedModule);
    if (!row || !isReachable(row.state)) {
      showMessage({ message: "모듈을(를) 선택하세요.", alertType: "warning" });
      return;
    }
    setRegisterOpen(true);
  };

  /**
   * 대상 종류마다 강제 기록한다. 하나라도 반영하면 항목 목록을 다시 조회하고, 중간에 실패하면 어느 종류까지 반영했는지 알린다.
   * 강제 기록은 각 모듈이 MDM 변경 신호를 받아 곧바로(신호를 놓치면 다음 정기 확인, 기본 5분) 반영하므로 바로 다시 조회한 목록에는 옛 행이 남아 있을 수 있다. 모두 반영됐고 순번(toSeq)이
   * 있으면 고른 모듈의 적용 순번이 따라올 때까지(최대 약 25초) 기다렸다가 표와 상세를 다시 조회한다(forceWait).
   */
  const runForce = useCallback(
    async (kind: ForceKind) => {
      const run = ++forceWaitRun.current; // 새 강제 실행은 돌고 있던 기다리기를 취소한다
      setWaitingModule("");
      setIsBusy(true);
      try {
        const groups = groupByType(selectedEntries);
        const outcome = await forceByType(groups, kind);
        if (outcome.failedType) {
          showMessage({ title: "오류", message: describeForceFailure(outcome), alertType: "error" });
        } else {
          showMessage({
            message: kind === "EVICT" ? "삭제를 요청했습니다. 반영되면 표를 다시 조회합니다." : "재등록을 요청했습니다. 반영되면 표를 다시 조회합니다.",
            alertType: "success",
            toast: true,
          });
        }
        if (outcome.applied.length > 0) {
          setSelectedKeys([]);
          if (selectedModule) {
            await loadEntries(selectedModule, filters);
            refreshDetail(selectedModule);
            const toSeq = shouldWaitAfterForce(outcome);
            if (toSeq !== null && run === forceWaitRun.current) {
              const targetModule = selectedModule;
              const forcedKeys = groups.flatMap(([type, keys]) => keys.map((key) => `${type}:${key}`));
              setWaitingModule(targetModule);
              void runForceWait({
                kind,
                toSeq,
                forcedKeys,
                readAppliedSeq: () => fetchAppliedSeq(targetModule),
                // 표 요청과 반영을 나눈다 — 응답이 늦게 와도 취소됐으면(모듈 바꿈·[조회]·새 강제 실행) 표·선택을 건드리지 않는다.
                fetchEntries: async () => (await fetchEntries(targetModule, filters)).items,
                applyEntries: (items) => {
                  setEntries(items);
                  // 기다리는 동안 사용자가 고른 행은 새 행 집합에 아직 있는 것만 남긴다.
                  setSelectedKeys((prev) => prev.filter((id) => items.some((r) => r.rowId === id)));
                },
                onRefetchError: (e) => showMessage({ title: "오류", message: errorText(e), alertType: "error" }),
                isCancelled: () => run !== forceWaitRun.current,
              }).then((result) => {
                if (result === "CANCELLED") return;
                setWaitingModule("");
                // 표는 이미 다시 조회했으므로 반영 전(TIMEOUT)만 빼고 상세도 다시 읽는다.
                if (result !== "TIMEOUT") refreshDetail(targetModule);
                if (result !== "DONE") showMessage({ message: result === "TIMEOUT_KEYS" ? FORCE_WAIT_KEYS_NOTICE : FORCE_WAIT_TIMEOUT_NOTICE, alertType: "warning", toast: true });
              });
            }
          }
        }
      } catch (e) {
        showMessage({ title: "오류", message: errorText(e), alertType: "error" });
      } finally {
        setIsBusy(false);
      }
    },
    [filters, loadEntries, refreshDetail, selectedEntries, selectedModule, showMessage, setEntries, setSelectedKeys],
  );

  /** 중요 액션(Local-Rules §9) — 영향 범위(모든 모듈·인스턴스, 변경 신호로 곧바로·놓치면 정기 확인 5분)를 보여 주고 확인을 받는다. */
  const confirmForce = (kind: ForceKind) => {
    const versioned = selectedEntries.some((r) => VERSIONED_TARGET_TYPES.includes(r.type));
    const scope = versioned ? " 룰·룰 세트·코드·전문은 이 정의의 목차와 모든 버전 본문이 함께 처리됩니다." : "";
    showMessage({
      title: "확인",
      message:
        kind === "EVICT"
          ? `선택한 ${selectedEntries.length}건을 모든 모듈 캐시에서 삭제하시겠습니까? 각 모듈이 변경 신호를 받아 곧바로 지웁니다(신호를 놓친 모듈은 정기 확인 때, 최대 5분).${scope}`
          : `선택한 ${selectedEntries.length}건을 모든 모듈에서 다시 적재하시겠습니까? 각 모듈이 변경 신호를 받아 곧바로 지우고 다시 받습니다(신호를 놓친 모듈은 정기 확인 때, 최대 5분).${scope}`,
      alertType: "confirm",
      onConfirm: () => void runForce(kind),
    });
  };

  const setFilter = (key: keyof EntryFilters, value: string) => setFilters((prev) => ({ ...prev, [key]: value }));

  return (
    <PageLayout
      title="MDM 캐시 관리"
      breadcrumb="시스템관리 > MDM 캐시 관리"
      screenId={SCREEN_ID}
      objId={SCREEN_ID}
      buttons={[
        { id: "btn_search", label: "조회", onClick: () => void handleSearch(), type: "primary", disabled: isBusy, action: "search" },
        { id: "btn_new", label: "신규", onClick: openRegister, disabled: isBusy, action: "save" },
        { id: "btn_delete", label: "삭제", onClick: () => confirmForce("EVICT"), disabled: isBusy || selectedEntries.length === 0, action: "delete" },
        { id: "btn_reload", label: "재등록", onClick: () => confirmForce("RELOAD"), disabled: isBusy || selectedEntries.length === 0, action: "reload" },
      ]}
    >
      <SearchArea onSearch={() => void handleSearch()} autoSearch>
        <SearchField label="대상 종류" name="type" meta={false} type="select" options={TARGET_TYPE_OPTIONS} value={filters.type} onChange={(v) => setFilter("type", v)} />
        <SearchField label="키" name="q" meta={false} value={filters.q} onChange={(v) => setFilter("q", v)} />
        <SearchField label="정렬" name="sort" meta={false} type="select" options={ENTRY_SORT_OPTIONS} value={filters.sort} onChange={(v) => setFilter("sort", v)} />
      </SearchArea>

      <ContentBody root direction="column" resizable storageKey="mcm.csa.mdmCacheMng">
        <ContentPanel>
          <GridPanel title={latestSeq >= 0 ? `모듈 상태 (MDM 최신 순번 ${latestSeq})` : "모듈 상태"} count={modules.length}>
            <AgDataGrid
              gridId="moduleStatus"
              rowKey="module"
              columns={moduleCols}
              data={modules}
              columnSizing="fit"
              highlightedRowKey={selectedModule}
              onRowClick={(row) => void handleModuleClick(row)}
              loading={isBusy}
            />
          </GridPanel>
        </ContentPanel>
        <ContentBody height="40%" resizable storageKey="mcm.csa.mdmCacheMng.entries">
          <ContentPanel>
            <GridPanel
              title={selectedModule ? `캐시 항목 — ${moduleNameOf(selectedModule)}${waitingModule === selectedModule ? " (반영 기다리는 중)" : ""}` : "캐시 항목"}
              count={entries.length}
              buttons={[{ id: "btn_grid_detail_close", label: "상세 닫기", onClick: closeDetail, disabled: !detailTarget }]}
            >
              <AgDataGrid
                gridId="cacheEntries"
                personalize={{ sort: false }}
                rowKey="rowId"
                columns={entryGridColumns}
                data={entryRows}
                columnSizing="fit"
                selectable
                multiSelect
                selectedRows={selectedKeys}
                onRowSelect={(ids) => setSelectedKeys(ids)}
                highlightedRowKey={detailTarget ? `${detailTarget.type}:${detailTarget.key}` : undefined}
                onRowClick={handleEntryClick}
                loading={isDetailBusy}
              />
            </GridPanel>
          </ContentPanel>
          {detailTarget ? (
            <ContentPanel key="detail" width={460}>
              {/* 아래 분할(기본 40%) 안이라 높이가 작다 — 요약을 3~4줄로 줄여 남은 높이를 값 트리에 준다. 도움말은 마우스를 올리면 보인다. */}
              <table style={DETAIL_TABLE_STYLE}>
                <tbody>
                  <tr>
                    <th style={DETAIL_LABEL_CELL}><MdmFieldLabel name="cacheEntry" meta={false} label="항목" /></th>
                    <td style={DETAIL_VALUE_CELL}>
                      {TARGET_TYPE_LABELS[detailTarget.type] ?? detailTarget.type} {detailTarget.key}{" "}
                      <DetailStateBadge busy={isEntryBusy} error={detailError} lookup={detailLookup} />
                    </td>
                  </tr>
                  {detailError ? (
                    <tr>
                      <th style={DETAIL_LABEL_CELL}><MdmFieldLabel name="detailError" meta={false} label="오류" /></th>
                      <td style={DETAIL_VALUE_CELL} className="form-error-message">
                        {detailError}
                      </td>
                    </tr>
                  ) : null}
                  {detailLookup?.found ? (
                    <>
                      {entryKindLabel(detailLookup.detail.part, detailLookup.detail.current) ? (
                        <tr>
                          <th style={DETAIL_LABEL_CELL}><MdmFieldLabel name="entryKind" meta={false} label="구분" /></th>
                          <td style={DETAIL_VALUE_CELL}>{entryKindLabel(detailLookup.detail.part, detailLookup.detail.current)}</td>
                        </tr>
                      ) : null}
                      <tr>
                        <th style={DETAIL_LABEL_CELL}><MdmFieldLabel name="loadedAt" meta={false} label="적재" /></th>
                        <td style={DETAIL_VALUE_CELL} title={`추정 크기: ${ESTIMATED_SIZE_HELP}`}>
                          {`${detailLookup.detail.loadedAt} · 순번 ${detailLookup.detail.loadSeq} · 추정 크기 ${formatBytes(detailLookup.detail.bytes)}`}
                        </td>
                      </tr>
                      <tr>
                        <th style={DETAIL_LABEL_CELL}><MdmFieldLabel name="hits" meta={false} label="조회" /></th>
                        <td style={DETAIL_VALUE_CELL} title={lifetimeHelpOf(detailTarget.module) || undefined}>
                          {`${detailLookup.detail.hits}회 · 마지막 ${detailLookup.detail.lastAccessAt || "-"} · 남은 수명 ${detailLookup.detail.remainingSeconds}초`}
                        </td>
                      </tr>
                    </>
                  ) : null}
                </tbody>
              </table>
              {detailLookup?.found && !detailLookup.detail.absent ? (
                <JsonView value={detailLookup.detail.value} fill defaultExpandDepth={2} testId="mdm-cache-entry-value" />
              ) : null}
            </ContentPanel>
          ) : null}
        </ContentBody>
      </ContentBody>

      <RegisterModal
        open={registerOpen}
        module={selectedModule}
        moduleNm={moduleNameOf(selectedModule)}
        onClose={() => setRegisterOpen(false)}
        onRegistered={() => {
          void loadEntries(selectedModule, filters);
          refreshDetail(selectedModule);
        }}
      />
    </PageLayout>
  );
}
