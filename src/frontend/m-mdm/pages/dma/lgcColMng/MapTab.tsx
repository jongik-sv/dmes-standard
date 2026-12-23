"use client";

/**
 * 탭 ③ 등록 대상(시안 3-B, 기능설계서 §6.4). 탭 ① 에서 담은 기존 컬럼을 (COLUMN_NAME, 다듬은 설명) 한 행으로 모아 보고,
 * 새 논리명·물리명을 고치거나 사전 컬럼을 골라 한 번에 맵핑한다.
 *
 * - 윗줄: 상태 탭(서버 `mapStat`) · 등록 판정(받아 둔 쪽에만 거는 화면 조건) · 검색어 · [조회](`targetSearch`).
 * - 단추: 선택 일괄 등록 · 등록 가능한 것 모두 등록 · 사전에 있는 것 일괄 연결(`mapSaveBatch`) · 맵핑 해제(`mapCancel`) ·
 *   대상에서 빼기(`targetRemove`) · 엑셀 내려받기(받아 둔 쪽을 화면에서 내림).
 * - 등록 판정 순서·일괄 계획은 MapHelpers 의 순수 함수가 정한다. 화면 입력(이름 고침·[찾기]로 고른 컬럼·추천 적용)은 행 `key` 로 둔다.
 * - 미등록 행의 추천은 지금 쪽에 보이는 미등록 행만 `tokenSim` 을 3개씩 불러 채운다(행 `key` 로 캐시, 인코더가 꺼져 있으면 멈춤).
 * - 고친 물리명이 서버 가안과 다르면 `dictSearch` 로 같은 물리명 사전 컬럼을 찾아 판정을 맞춘다.
 * - 아래 「숫자 붙은 컬럼 → {N} 대체」(MapNumSection)는 다음 단계라 그대로 막아 둔다.
 */
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";

import { ContentBody, ContentPanel, canDoButton, useUserButtonRbac } from "@dk-oasis/shared/layout";
import { AgDataGrid, GridPanel, Pagination, type GridColumn } from "@dk-oasis/shared/grid";
import { Button, Input, NoticeBox, Select, useBusy } from "@dk-oasis/shared/form";
import { useMessage } from "@dk-oasis/shared/message-provider";
import { Tabs } from "@dk-oasis/shared/tabs";
import { exportToExcel, today } from "@dk-oasis/shared/utils";
import { ColumnPickModal } from "@/layout/ColumnPickModal";
import type { ColumnInfo } from "@/layout/types";
import { DEFAULT_SCORE_GUIDE, scoreGuideOf } from "@/score-guide";
import { uiCols } from "@/ui-meta";

import { mapCancelIds, mapDictSearch, mapSaveBatch, targetRemove, targetSearch, toMapPickRow, tokenSim, type MapPickRow } from "./MapApi";
import { MapDescCell, MapDictCell, MapGateCell, MapNameCell, MapResultCell } from "./MapCells";
import {
  baseNames,
  GATE_FILTER_OPTIONS,
  SIM_CONCURRENCY,
  TARGET_PAGE_SIZE,
  TARGET_TABS,
  batchSummary,
  cancelableRows,
  defaultFindKeyword,
  dictPickKeyword,
  descSegments,
  descText,
  dictRefText,
  effectiveNames,
  gateOf,
  idsOf,
  mapStatText,
  matchesGateFilter,
  namesEditable,
  physNeedsLookup,
  pickRef,
  planBatch,
  resultsByKey,
  runLimited,
  sameDictOf,
  suggestionOf,
  tabLabel,
  tabMapStat,
  type DictRef,
  type PhysLookup,
  hasRegName,
} from "./MapHelpers";
import { MapNumSection } from "./MapNumSection";
import { MapBatchModal, MapHint, MapRuleCards, type MapBatchConfirm } from "./MapParts";
import type { BatchPlan, Gate, GateFilter, MapSuggestion, RowResult, SimToken, TargetDraft, TargetRow, TargetSearchResult, TargetTab } from "./MapTypes";

const SCREEN_ID = "lgcColMng";

/** 그리드 한 행 — 서버 행 + 화면 판정. 편집 칸 키는 logical·phys. */
type ViewRow = {
  key: string;
  columnName: string;
  cleanCmt: string;
  rowCnt: number;
  logical: string;
  phys: string;
  dictCol: string;
  gate: string;
  result: string;
  _row: TargetRow;
  _gate: Gate;
  _dict: DictRef | null;
  _dictBy: "pick" | "same" | null;
  _sug: MapSuggestion | null;
  _result: RowResult | undefined;
  /** 사람 지정 이름 그대로인가(고치지 않음). */
  _regName: boolean;
};

function errorText(e: unknown): string {
  return e instanceof Error ? e.message : String(e ?? "");
}

/** 확정 행은 고를 수 없다(시안). ag-grid 가 참조가 바뀔 때마다 다시 계산하므로 모듈 함수로 둔다. */
function rowSelectable(r: Record<string, unknown>): boolean {
  return (r as unknown as ViewRow)._gate?.kind !== "lock";
}

/** 두 줄이 들어갈 수 있는 행(미등록 — 추천이 늦게 옴, 결과·맵핑 상태)은 처음부터 높게. */
function rowHeight(r: Record<string, unknown>): number | undefined {
  const v = r as unknown as ViewRow;
  return v._gate?.kind === "unk" || v._result || v._row?.mapStat ? 60 : undefined;
}

/** 그리드 칸 동작 — 열 정의를 한 번만 만들려고 ref 로 넘긴다. */
interface CellActions {
  find: (key: string) => void;
  clear: (key: string) => void;
  apply: (key: string) => void;
  canPick: boolean;
  canFind: boolean;
  canSave: boolean;
}

export const MapTab = memo(function MapTab() {
  const { showMessage } = useMessage();
  const { isBusy, run } = useBusy();
  const busy = isBusy();
  const rbac = useUserButtonRbac(true);
  const canSearch = canDoButton(rbac, SCREEN_ID, "targetSearch");
  const canSave = canDoButton(rbac, SCREEN_ID, "mapSaveBatch");
  const canCancel = canDoButton(rbac, SCREEN_ID, "mapCancel");
  const canRemove = canDoButton(rbac, SCREEN_ID, "targetRemove");
  const canDict = canDoButton(rbac, SCREEN_ID, "dictSearch");
  const canSim = canDoButton(rbac, SCREEN_ID, "tokenSim");

  // ── 조회 ────────────────────────────────────────────────────────────
  const [tab, setTab] = useState<TargetTab>("ALL");
  const [keyword, setKeyword] = useState("");
  const [gateFilter, setGateFilter] = useState<GateFilter>("");
  const applied = useRef<{ tab: TargetTab; keyword: string }>({ tab: "ALL", keyword: "" });
  const [page, setPage] = useState(0);
  const [rows, setRows] = useState<TargetRow[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [counts, setCounts] = useState<TargetSearchResult["counts"]>({});
  const [loading, setLoading] = useState(false);
  const searchSeq = useRef(0);

  // ── 화면 입력·결과 ──────────────────────────────────────────────────
  const [drafts, setDrafts] = useState<Record<string, TargetDraft>>({});
  const [results, setResults] = useState<Record<string, RowResult>>({});
  const [summary, setSummary] = useState<{ text: string; ok: boolean } | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [simTokens, setSimTokens] = useState<Record<string, SimToken[]>>({});
  /** 추천으로 받을 최소 유사도 — 서버가 지금 모델 기준으로 준다. */
  const [sugMin, setSugMin] = useState(DEFAULT_SCORE_GUIDE.wordSame);
  const simAsked = useRef(new Set<string>());
  const encoderOff = useRef(false);
  const [physCache, setPhysCache] = useState<Record<string, DictRef | null>>({});
  const physAsked = useRef(new Set<string>());
  const [finderKey, setFinderKey] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<MapBatchConfirm | null>(null);

  const fail = useCallback((e: unknown) => showMessage({ title: "오류", message: errorText(e), alertType: "error" }), [showMessage]);

  const load = useCallback(
    async (nextTab: TargetTab, kw: string, uiPage: number) => {
      const seq = ++searchSeq.current;
      setLoading(true);
      try {
        const res = await targetSearch({
          keyword: kw.trim() || undefined,
          mapStat: tabMapStat(nextTab),
          page: uiPage + 1,
          pageSize: TARGET_PAGE_SIZE,
        });
        if (seq !== searchSeq.current) return;
        applied.current = { tab: nextTab, keyword: kw };
        setRows(res.rows);
        setTotalCount(res.totalCount);
        setCounts(res.counts);
        setPage(uiPage);
        setSelected([]);
      } catch (e) {
        if (seq === searchSeq.current) fail(e);
      } finally {
        if (seq === searchSeq.current) setLoading(false);
      }
    },
    [fail],
  );

  /** 처리 뒤 같은 조건·같은 쪽으로 다시 조회. */
  const refresh = useCallback(() => load(applied.current.tab, applied.current.keyword, page), [load, page]);

  /** [조회]·탭 바꿈 — 첫 쪽부터, 앞 결과 칸·요약은 지운다. */
  const search = useCallback(
    (nextTab: TargetTab) => {
      setResults({});
      setSummary(null);
      void load(nextTab, keyword, 0);
    },
    [keyword, load],
  );

  // 처음 열 때 한 번 조회(권한을 받은 뒤).
  const firstLoad = useRef(false);
  useEffect(() => {
    if (canSearch && !firstLoad.current) {
      firstLoad.current = true;
      void load("ALL", "", 0);
    }
  }, [canSearch, load]);

  // ── 판정·보일 행 ────────────────────────────────────────────────────
  const lookup = useCallback<PhysLookup>((phys) => physCache[phys], [physCache]);

  const viewRows = useMemo<ViewRow[]>(() => {
    const out: ViewRow[] = [];
    for (const row of rows) {
      const draft = drafts[row.key];
      const gate = gateOf(row, draft, lookup);
      if (!matchesGateFilter(gate.kind, gateFilter)) continue;
      const { logical, phys } = effectiveNames(row, draft);
      const pick = draft?.pick ? pickRef(draft.pick) : null;
      const same = pick ? null : sameDictOf(row, draft, lookup);
      const dict = pick ?? same;
      const toks = simTokens[row.key];
      const sug = gate.kind === "unk" && toks ? suggestionOf(logical, phys, toks, sugMin) : null;
      const result = results[row.key];
      out.push({
        key: row.key,
        columnName: row.columnName,
        cleanCmt: descText(row),
        rowCnt: row.rowCnt,
        logical,
        phys,
        dictCol: dict ? dictRefText(dict) : "",
        gate: gate.label,
        result: result?.text ?? mapStatText(row.mapStat),
        _row: row,
        _gate: gate,
        _dict: dict,
        _dictBy: pick ? "pick" : same ? "same" : null,
        _sug: sug,
        _result: result,
        _regName: hasRegName(row) && draft?.logical === undefined && draft?.phys === undefined && !draft?.pick,
      });
    }
    return out;
  }, [drafts, gateFilter, lookup, results, rows, simTokens, sugMin]);

  // ── 추천(tokenSim) — 지금 쪽의 미등록 행만, 한 번씩 ─────────────────
  // 다시 그릴 때마다 멈추지 않는다(응답이 와서 viewRows 가 바뀌어도 남은 행은 계속 부른다). 새 조회가 오면 아직 못 부른 행은
  // simAsked 에서 지워 다음 쪽·다음 조회 때 다시 줄을 세운다.
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    if (!canSim || encoderOff.current) return;
    const want = viewRows.filter((v) => v._gate.kind === "unk" && !simAsked.current.has(v.key)).map((v) => v._row);
    if (want.length === 0) return;
    want.forEach((r) => simAsked.current.add(r.key));
    const seq = searchSeq.current;
    const stale = () => !mounted.current || seq !== searchSeq.current;
    void runLimited(want, SIM_CONCURRENCY, async (r) => {
      if (stale() || encoderOff.current) {
        simAsked.current.delete(r.key);
        return;
      }
      const res = await tokenSim(r.columnName, r.descKey ?? r.cleanCmt ?? r.comments ?? null);
      if (!res.encoderEnabled) {
        encoderOff.current = true;
        return;
      }
      if (!mounted.current) return;
      setSugMin(scoreGuideOf(res.scoreGuide).wordSame);
      setSimTokens((prev) => ({ ...prev, [r.key]: res.tokens }));
    });
  }, [canSim, viewRows]);

  // ── 고친 물리명의 같은 물리명 사전 컬럼 찾기 ───────────────────────────
  useEffect(() => {
    if (!canDict) return;
    const want = [...new Set(rows.map((r) => physNeedsLookup(r, drafts[r.key])).filter((p): p is string => p != null && !physAsked.current.has(p)))];
    if (want.length === 0) return;
    want.forEach((p) => physAsked.current.add(p));
    void runLimited(want, SIM_CONCURRENCY, async (phys) => {
      const found = (await mapDictSearch(phys, 20)).find((d) => d.physName.toUpperCase() === phys.toUpperCase());
      setPhysCache((prev) => ({ ...prev, [phys]: found ? { colId: found.colId, columnName: found.columnName, physName: found.physName } : null }));
    });
  }, [canDict, drafts, rows]);

  // ── 화면 입력 ───────────────────────────────────────────────────────
  const patchDraft = useCallback((key: string, patch: Partial<TargetDraft>) => {
    setDrafts((prev) => ({ ...prev, [key]: { ...prev[key], ...patch } }));
  }, []);

  const rowByKey = useCallback((key: string) => rows.find((r) => r.key === key), [rows]);

  const onCellValueChanged = useCallback(
    ({ rowKey, field, newValue }: { rowKey: string | number; field: string; newValue: unknown }) => {
      if (field !== "logical" && field !== "phys") return;
      const key = String(rowKey);
      const row = rowByKey(key);
      if (!row) return;
      let v = String(newValue ?? "").trim();
      if (field === "phys") v = v.toUpperCase();
      const server = baseNames(row)[field];
      patchDraft(key, { [field]: v === server ? undefined : v, sugApplied: false });
    },
    [patchDraft, rowByKey],
  );

  const actions = useRef<CellActions>({ find: () => {}, clear: () => {}, apply: () => {}, canPick: false, canFind: false, canSave: false });
  actions.current = {
    find: (key) => setFinderKey(key),
    clear: (key) => patchDraft(key, { pick: null }),
    apply: (key) => {
      const v = viewRows.find((x) => x.key === key);
      if (v?._sug) patchDraft(key, { logical: v._sug.logical, phys: v._sug.phys, sugApplied: true });
    },
    canPick: canSave,
    canFind: canSave && canDict,
    canSave,
  };

  /** 열 정의 — 머리글·폭 비율은 시안 그대로(체크 3 · 12 · 10 · 5 · 13 · 14 · 15 · 16 · 12). */
  const columns = useMemo<GridColumn[]>(
    () =>
      uiCols([
        { key: "columnName", header: "COLUMN_NAME", width: 12, minWidth: 130, render: (v) => <code>{String(v ?? "")}</code> },
        {
          key: "cleanCmt",
          header: "설명(다듬음)",
          width: 10,
          minWidth: 120,
          render: (v, r) => {
            const row = (r as unknown as ViewRow)._row;
            return <MapDescCell segments={descSegments(String(v ?? ""), row?.tokens, row?.unknownWords ?? [])} />;
          },
        },
        { key: "rowCnt", header: "행", width: 5, minWidth: 60, align: "right" },
        {
          key: "logical",
          header: "새 논리명",
          width: 13,
          minWidth: 130,
          editable: (r) => actions.current.canSave && namesEditable((r as unknown as ViewRow)._gate.kind),
          cellEditor: "text",
          render: (v, r) => <MapNameCell logical={String(v ?? "")} regName={(r as unknown as ViewRow)._regName} />,
        },
        {
          key: "phys",
          header: "새 물리명",
          width: 14,
          minWidth: 150,
          editable: (r) => actions.current.canSave && namesEditable((r as unknown as ViewRow)._gate.kind),
          cellEditor: "text",
          render: (v) => <code>{String(v ?? "")}</code>,
        },
        {
          key: "dictCol",
          header: "사전 컬럼",
          width: 15,
          minWidth: 170,
          render: (_v, r) => {
            const vr = r as unknown as ViewRow;
            const a = actions.current;
            return (
              <MapDictCell
                dict={vr._dict}
                by={vr._dictBy}
                canClear={a.canPick && vr._gate.kind !== "lock"}
                canFind={a.canFind && vr._gate.kind !== "lock"}
                onClear={() => a.clear(vr.key)}
                onFind={() => a.find(vr.key)}
              />
            );
          },
        },
        {
          key: "gate",
          header: "등록 판정",
          width: 16,
          minWidth: 190,
          render: (_v, r) => {
            const vr = r as unknown as ViewRow;
            const a = actions.current;
            return <MapGateCell gate={vr._gate} suggestion={vr._sug} canApply={a.canSave} onApply={() => a.apply(vr.key)} />;
          },
        },
        {
          key: "result",
          header: "결과",
          width: 12,
          minWidth: 140,
          render: (_v, r) => {
            const vr = r as unknown as ViewRow;
            return <MapResultCell result={vr._result} row={vr._row} />;
          },
        },
      ]),
    [],
  );

  // ── 일괄 등록 ───────────────────────────────────────────────────────
  const selectedRows = useMemo(() => {
    const set = new Set(selected);
    return rows.filter((r) => set.has(r.key));
  }, [rows, selected]);

  const openBatch = useCallback(
    (title: string, target: TargetRow[], scope?: string) => {
      setConfirm({ title, plan: planBatch(target, drafts, lookup), scope });
    },
    [drafts, lookup],
  );

  const shownRows = useMemo(() => viewRows.map((v) => v._row), [viewRows]);
  const PAGE_SCOPE = "지금 쪽에 받아 둔 행(등록 판정 조건 적용)만 대상";

  /** 한 번 보내고 결과 칸·요약을 채운다. force 면 강제 연결로 다시 보낸 것. */
  const sendBatch = useCallback(
    (plan: BatchPlan, force: boolean, base: { ok: number; fail: number; skip: number }) =>
      run("mapSaveBatch", async () => {
        const send = force ? plan.send.map((s) => ({ ...s, item: { ...s.item, force: true } })) : plan.send;
        try {
          const res = await mapSaveBatch(send.map((s) => s.item));
          const byKey = resultsByKey(send, res.results);
          setResults((prev) => ({ ...prev, ...byKey }));
          const okKeys = Object.entries(byKey).filter(([, r]) => r.ok).map(([k]) => k);
          if (okKeys.length > 0)
            setDrafts((prev) => {
              const next = { ...prev };
              okKeys.forEach((k) => delete next[k]);
              return next;
            });
          const ok = base.ok + res.okCount;
          const failCnt = force ? base.fail - res.okCount : res.failCount;
          setSummary({ text: batchSummary(ok, failCnt, base.skip), ok: failCnt === 0 });
          await refresh();

          const conflicts = force ? [] : send.filter((s) => byKey[s.key]?.conflict);
          if (conflicts.length > 0) {
            const lines = conflicts.map((s) => `- ${s.columnName}: ${byKey[s.key].text}`);
            showMessage({
              title: "강제 연결",
              message: [
                `같은 물리명의 사전 컬럼이 논리명이 달라 ${conflicts.length.toLocaleString()}행이 실패했습니다.`,
                "그 사전 컬럼에 그대로 연결할까요?",
                "",
                ...lines,
              ].join("\n"),
              alertType: "confirm",
              onConfirm: () => void sendBatch({ ...plan, send: conflicts }, true, { ok, fail: failCnt, skip: base.skip }),
            });
          }
        } catch (e) {
          fail(e);
        }
      }),
    [fail, refresh, run, showMessage],
  );

  const runConfirm = useCallback(() => {
    const c = confirm;
    if (!c || c.plan.send.length === 0) return;
    setConfirm(null);
    void sendBatch(c.plan, false, { ok: 0, fail: 0, skip: c.plan.skips.length });
  }, [confirm, sendBatch]);

  // ── 맵핑 해제·대상에서 빼기 ─────────────────────────────────────────
  const handleCancel = useCallback(() => {
    const target = cancelableRows(selectedRows);
    if (target.length === 0) {
      showMessage({ message: "고른 행에 해제할 가안 맵핑이 없습니다. 확정된 맵핑은 이 화면에서 풀지 않습니다.", alertType: "warning" });
      return;
    }
    const ids = idsOf(target);
    showMessage({
      title: "맵핑 해제",
      message: `${target.length.toLocaleString()}행(기존 컬럼 ${ids.length.toLocaleString()}개)의 맵핑을 해제할까요?`,
      alertType: "confirm",
      onConfirm: () =>
        void run("mapCancel", async () => {
          try {
            const res = await mapCancelIds(ids);
            showMessage({ message: `맵핑 ${(res.canceled ?? 0).toLocaleString()}개를 해제했습니다.`, alertType: "success", toast: true });
            setResults((prev) => {
              const next = { ...prev };
              target.forEach((r) => delete next[r.key]);
              return next;
            });
            await refresh();
          } catch (e) {
            fail(e);
          }
        }),
    });
  }, [fail, refresh, run, selectedRows, showMessage]);

  const handleRemove = useCallback(() => {
    const target = selectedRows.filter((r) => r.mapStat !== "CONFIRMED");
    if (target.length === 0) return;
    const ids = idsOf(target);
    showMessage({
      title: "대상에서 빼기",
      message: `${target.length.toLocaleString()}행(기존 컬럼 ${ids.length.toLocaleString()}개)을 등록 대상에서 뺄까요? 맵핑은 그대로 남습니다.`,
      alertType: "confirm",
      onConfirm: () =>
        void run("targetRemove", async () => {
          try {
            const res = await targetRemove(ids);
            showMessage({ message: `등록 대상에서 ${(res.removed ?? 0).toLocaleString()}개를 뺐습니다.`, alertType: "success", toast: true });
            await refresh();
          } catch (e) {
            fail(e);
          }
        }),
    });
  }, [fail, refresh, run, selectedRows, showMessage]);

  // ── 엑셀 내려받기 — 받아 둔 지금 쪽(등록 판정 조건 적용) ────────────
  const handleExport = useCallback(async () => {
    if (viewRows.length === 0) {
      showMessage({ message: "엑셀로 내보낼 데이터가 없습니다.", alertType: "warning" });
      return;
    }
    const heads: Array<[keyof ViewRow, string, number]> = [
      ["columnName", "COLUMN_NAME", 24],
      ["cleanCmt", "설명(다듬음)", 30],
      ["rowCnt", "행", 8],
      ["logical", "새 논리명", 28],
      ["phys", "새 물리명", 28],
      ["dictCol", "사전 컬럼", 30],
      ["gate", "등록 판정", 28],
      ["result", "결과", 30],
    ];
    const data = viewRows.map((v) => Object.fromEntries(heads.map(([k]) => [k, v[k] as unknown])));
    try {
      await exportToExcel(data, `등록 대상_${today()}.xlsx`, "Sheet1", heads.map(([key, header, width]) => ({ key: String(key), header, width })));
    } catch (e) {
      fail(e);
    }
  }, [fail, showMessage, viewRows]);

  // ── [찾기] 팝업 — 검색어가 비면 첫 모르는 낱말(없으면 설명)로 찾는다 ──
  const finderRow = finderKey ? rowByKey(finderKey) : undefined;
  const finderDefault = finderRow ? defaultFindKeyword(finderRow) : "";
  const searchDict = useCallback(
    async (kw: string): Promise<ColumnInfo[]> => (await mapDictSearch(kw.trim() || finderDefault)).map(toMapPickRow),
    [finderDefault],
  );

  const tabItems = useMemo(() => TARGET_TABS.map(([k, label]) => ({ key: k, label: tabLabel(label, counts[k]) })), [counts]);
  const totalPages = Math.max(1, Math.ceil(totalCount / TARGET_PAGE_SIZE));
  const selCnt = selectedRows.length;
  const noSel = selCnt === 0 || busy;

  return (
    <ContentBody root>
      <ContentPanel scrollY>
        <div data-testid="lgc-map" style={{ padding: "var(--spacing-sm) 10px", display: "flex", flexDirection: "column", gap: "var(--spacing-sm)" }}>
          {/* 윗줄 — 상태 탭 · 등록 판정 · 검색어 · 조회 */}
          <div style={{ display: "flex", flexWrap: "wrap", gap: "var(--spacing-sm)", alignItems: "center" }}>
            <div style={{ flex: "0 1 auto" }}>
              <Tabs
                title="맵핑 상태"
                items={tabItems}
                activeKey={tab}
                onChange={(k) => {
                  setTab(k as TargetTab);
                  search(k as TargetTab);
                }}
              />
            </div>
            <label style={{ display: "inline-flex", gap: "var(--spacing-xs)", alignItems: "center" }}>
              <MapHint>등록 판정</MapHint>
              <Select
                aria-label="등록 판정"
                data-testid="lgc-target-gate-filter"
                value={gateFilter}
                onChange={(v) => setGateFilter(v as GateFilter)}
                options={GATE_FILTER_OPTIONS}
                style={{ width: 140 }}
              />
            </label>
            <Input
              aria-label="컬럼명·설명"
              data-testid="lgc-target-keyword"
              placeholder="컬럼명·설명"
              value={keyword}
              onChange={setKeyword}
              onKeyDown={(e) => {
                if (e.key === "Enter") search(tab);
              }}
              style={{ width: 200 }}
            />
            <Button variant="primary" onClick={() => search(tab)} disabled={!canSearch || loading} data-testid="lgc-target-search">
              조회
            </Button>
          </div>

          {/* 단추 줄 */}
          <div style={{ display: "flex", flexWrap: "wrap", gap: "var(--spacing-xs)", alignItems: "center" }}>
            <Button variant="primary" onClick={() => openBatch("선택 일괄 등록", selectedRows)} disabled={!canSave || noSel} aiPress="never" data-testid="lgc-target-btn-sel">
              선택 일괄 등록 <b>{selCnt.toLocaleString()}</b>
            </Button>
            <Button onClick={() => openBatch("등록 가능한 것 모두 등록", shownRows, PAGE_SCOPE)} disabled={!canSave || busy || shownRows.length === 0} aiPress="never" data-testid="lgc-target-btn-ready">
              등록 가능한 것 모두 등록
            </Button>
            <Button
              onClick={() =>
                openBatch(
                  "사전에 있는 것 일괄 연결",
                  viewRows.filter((v) => v._gate.kind === "dict" || v._gate.kind === "pick").map((v) => v._row),
                  PAGE_SCOPE,
                )
              }
              disabled={!canSave || busy || shownRows.length === 0}
              aiPress="never"
              data-testid="lgc-target-btn-dict"
            >
              사전에 있는 것 일괄 연결
            </Button>
            <Button onClick={handleCancel} disabled={!canCancel || noSel} aiPress="never" data-testid="lgc-target-btn-cancel">
              맵핑 해제
            </Button>
            <Button onClick={handleRemove} disabled={!canRemove || noSel} aiPress="never" data-testid="lgc-target-btn-remove">
              대상에서 빼기
            </Button>
            <Button onClick={() => void handleExport()} disabled={!canSearch || busy} data-testid="lgc-target-btn-export">
              엑셀 내려받기
            </Button>
            <span style={{ marginLeft: "auto" }}>
              <MapHint>한 행 = 컬럼명 + 다듬은 설명. 같은 컬럼명도 설명이 다르면 행이 나뉨</MapHint>
            </span>
          </div>

          {summary ? (
            <NoticeBox tone={summary.ok ? "success" : "warning"} testId="lgc-target-summary">
              <b>{summary.text}</b>
            </NoticeBox>
          ) : null}

          <div style={{ height: 520 }}>
            <GridPanel title="등록 대상" count={totalCount} serverPaged>
              <AgDataGrid
                gridId="mapTarget"
                columnSizing="fit"
                columns={columns}
                data={viewRows as unknown as Record<string, unknown>[]}
                rowKey="key"
                selectable
                multiSelect
                isRowSelectable={rowSelectable}
                selectedRows={selected}
                onRowSelect={(ids) => setSelected(ids.map(String))}
                singleClickEdit
                onCellValueChanged={onCellValueChanged}
                // 이름 칸은 화면 입력일 뿐 서버에 바로 저장하지 않는다(저장은 확인 창 뒤 mapSaveBatch). 도우미·위젯이 칸을 채워도 된다.
                acceptScreenApply
                getRowHeight={rowHeight}
                personalize={{ sort: false }}
                loading={loading}
                emptyMessage="등록 대상이 없습니다. 탭 ① 기존 컬럼에서 담으세요."
              />
            </GridPanel>
          </div>
          <Pagination
            page={page}
            totalPages={totalPages}
            totalElements={totalCount}
            showFirstLast
            disabled={busy || loading}
            onPageChange={(p) => void load(applied.current.tab, applied.current.keyword, p)}
          />

          <MapRuleCards />

          <MapNumSection />
        </div>
      </ContentPanel>

      <MapBatchModal confirm={confirm} busy={busy} onClose={() => setConfirm(null)} onRun={runConfirm} />

      <ColumnPickModal
        gridId="modal-lgcTargetDictPick"
        open={finderKey != null}
        initialKeyword={finderRow ? dictPickKeyword(drafts[finderRow.key]?.phys ?? baseNames(finderRow).phys, finderRow.columnName) : undefined}
        onClose={() => setFinderKey(null)}
        search={searchDict}
        onPick={(c) => {
          const r = c as MapPickRow;
          if (finderKey) patchDraft(finderKey, { pick: { colId: r.colId, columnName: r.COLUMN_NAME, physName: r.PHYS_NAME } });
        }}
      />
    </ContentBody>
  );
});
