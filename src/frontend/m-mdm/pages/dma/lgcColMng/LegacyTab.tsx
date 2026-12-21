"use client";

/**
 * 탭 ① 기존 컬럼(기능설계서 §3). 조회조건·상태 탭·컬럼 목록(서버 쪽 나누기 200행)·관련 테이블·상세.
 *
 * 상단 단추(B-001~B-005, B-007)는 page.tsx 가 그리고 이 컴포넌트의 핸들(`LegacyTabHandle`)을 부른다.
 * 보류·제외·되돌리기(B-006)는 관련 테이블에서 체크한 행에 일하므로 관련 테이블 머리 단추다.
 * 올리기는 브라우저에서 파일을 읽어(shared `importExcel`) 2,000행씩 보낸다. 다듬기·분해는 `done` 까지 반복 호출한다.
 */
import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";

import { ContentBody, ContentPanel, SearchArea, SearchField } from "@dk-oasis/shared/layout";
import { AgDataGrid, GridBadge, GridBadgeGroup, GridPanel, Pagination, type GridColumn } from "@dk-oasis/shared/grid";
import { Button, ProgressBar, SegmentedControl, Textarea, useBusy, type ProgressStatus } from "@dk-oasis/shared/form";
import { Modal } from "@dk-oasis/shared/modal";
import { useMessage } from "@dk-oasis/shared/message-provider";
import { Tabs, type TabItem } from "@dk-oasis/shared/tabs";
import { exportToExcel, importExcel, today } from "@dk-oasis/shared/utils";
import { uiCols } from "@/ui-meta";

import {
  boundaryStart,
  changeStat,
  cleanBatch,
  editClean,
  inferStatus,
  inferStop,
  loadTables,
  searchLegacy,
  splitBatch,
  uploadChunk,
  uploadTypeChunk,
  viewLegacy,
} from "./api";
import {
  JOB_POLL_MS,
  LLM_OFF_MESSAGE,
  PAGE_SIZE,
  UPLOAD_CHUNK,
  addSplitTally,
  badgeColors,
  checkLegacyHeader,
  checkTypeHeader,
  dictStatBadge,
  isNamedOrLater,
  jobProgressText,
  percent,
  procStatBadge,
  propPhysText,
  runUntilDone,
  sendInChunks,
  skippedNotes,
  splitDoneMessage,
  tableChecks,
  tableCntText,
  toSearchParams,
  toTypeRows,
  toUploadRows,
  uploadDoneMessage,
  type SplitTally,
} from "./helpers";
import { LegacyDetail } from "./LegacyDetail";
import {
  EMPTY_FILTER,
  PROC_STATS,
  PROC_STAT_LABEL,
  SPLIT_RESULT_OPTIONS,
  SRC_SYS_OPTIONS,
  STAT_MIXED,
  TABLE_FILTER_OPTIONS,
  type LegacyColRow,
  type LegacyFilter,
  type LegacyTableRow,
  type LoadInfo,
  type SearchResult,
  type TableFilter,
  type ViewResult,
} from "./types";

/** 머리(A-HEAD)에 올리는 값. */
export interface LegacyHead {
  load: LoadInfo | null;
  statusCounts: SearchResult["statusCounts"];
  totalCount: number;
}

/** page.tsx 상단 단추가 부르는 동작. */
export interface LegacyTabHandle {
  search: () => void;
  pickUpload: () => void;
  pickType: () => void;
  clean: () => void;
  boundary: () => void;
  split: () => void;
  exportList: () => void;
}

export interface LegacyTabProps {
  /** 처리 중 여부가 바뀔 때(상단 단추 잠금). */
  onBusyChange: (busy: boolean) => void;
  onHead: (head: LegacyHead) => void;
  /** 용어 분해 칩(용어 대상)을 눌렀을 때. */
  onOpenCand: (word: string) => void;
  /** 버튼 권한 — 화면 루트가 판정해 넘긴다(가이드 R9). */
  canHold: boolean;
  canExclude: boolean;
  canRelease: boolean;
  canEditClean: boolean;
}

/** 진행 표시. */
interface Progress {
  label: string;
  value?: number;
  status: ProgressStatus;
  /** [멈춤] 단추를 보일지. */
  stoppable?: boolean;
}

type StatAction = "hold" | "exclude" | "release";
const STAT_ACTION_LABEL: Record<StatAction, string> = { hold: "보류", exclude: "제외", release: "되돌리기" };

const ALL_TAB = "ALL";

function statBadgeCell(stat: unknown, mixed: boolean) {
  const b = procStatBadge(stat as string);
  const main = <GridBadge label={b.label} {...badgeColors(b.tone)} />;
  if (!mixed) return main;
  return (
    <GridBadgeGroup>
      {main}
      <GridBadge label="상태 섞임" {...badgeColors("warning")} />
    </GridBadgeGroup>
  );
}

const LIST_COLUMNS: GridColumn[] = uiCols([
  { key: "procStat", header: "상태", width: 1, minWidth: 130, align: "center", render: (v, row) => statBadgeCell(v, row.statMixed === true) },
  { key: "columnName", header: "COLUMN_NAME", width: 2, minWidth: 150 },
  { key: "tableCnt", header: "테이블 수", width: 1, minWidth: 110, align: "right", render: (v, row) => tableCntText(v as number, row.cmtCnt as number) },
  { key: "dispCmt", header: "설명", width: 4, minWidth: 200, tooltip: (_v, row) => String(row.comments ?? "") },
  { key: "dataType", header: "타입", width: 1, minWidth: 110, render: (v, row) => (row.typeMixed ? "여러 개" : String(v ?? "")) },
  {
    key: "propPhys",
    header: "새 물리명",
    width: 2,
    minWidth: 160,
    render: (v, row) => (
      <GridBadgeGroup>
        <span>{propPhysText(v as string, row.physCnt as number)}</span>
        {row.placeholder ? <GridBadge label="가안" {...badgeColors("warning")} /> : null}
      </GridBadgeGroup>
    ),
  },
  {
    key: "dictStat",
    header: "사전",
    width: 1,
    minWidth: 90,
    align: "center",
    render: (v) => {
      const b = dictStatBadge(v as string);
      return b ? <GridBadge label={b.label} {...badgeColors(b.tone)} /> : null;
    },
  },
], []);

const TABLE_COLUMNS: GridColumn[] = uiCols([
  { key: "owner", header: "OWNER", width: 1, minWidth: 100 },
  { key: "tableName", header: "TABLE_NAME", width: 2, minWidth: 150 },
  { key: "comments", header: "설명(원문)", width: 3, minWidth: 160, tooltip: true },
  { key: "dataType", header: "타입", width: 1, minWidth: 110 },
  { key: "pkSeq", header: "PK", width: 1, minWidth: 50, align: "center" },
  {
    key: "propPhys",
    header: "새 물리명",
    width: 2,
    minWidth: 140,
    render: (v, row) => (
      <GridBadgeGroup>
        <span>{String(v ?? "")}</span>
        {row.placeholder ? <GridBadge label="가안" {...badgeColors("warning")} /> : null}
      </GridBadgeGroup>
    ),
  },
  { key: "procStat", header: "상태", width: 1, minWidth: 90, align: "center", render: (v) => statBadgeCell(v, false) },
  { key: "checks", header: "확인", width: 2, minWidth: 120 },
], []);

function errorText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export const LegacyTab = forwardRef<LegacyTabHandle, LegacyTabProps>(function LegacyTab(
  { onBusyChange, onHead, onOpenCand, canHold, canExclude, canRelease, canEditClean },
  ref,
) {
  const { showMessage } = useMessage();
  const { isBusy, run } = useBusy();
  const busy = isBusy();

  // ── 조회조건·목록 ─────────────────────────────────────────────────────
  const [filter, setFilter] = useState<LegacyFilter>(EMPTY_FILTER);
  const setField = useCallback(<K extends keyof LegacyFilter>(k: K, v: LegacyFilter[K]) => setFilter((p) => ({ ...p, [k]: v })), []);
  /** 마지막으로 조회한 조건 — 쪽 넘기기·처리 뒤 다시 조회는 이 조건을 쓴다. */
  const appliedRef = useRef<LegacyFilter>(EMPTY_FILTER);
  const [page, setPage] = useState(0);
  const [rows, setRows] = useState<LegacyColRow[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [statusCounts, setStatusCounts] = useState<SearchResult["statusCounts"]>({});
  const [tblGroups, setTblGroups] = useState<{ group: string; count: number }[]>([]);
  const [listLoading, setListLoading] = useState(false);

  // ── 고른 컬럼·관련 테이블·상세 ────────────────────────────────────────
  const [selected, setSelected] = useState<string | null>(null);
  const [tblFilter, setTblFilter] = useState<TableFilter>("ALL");
  const [tables, setTables] = useState<LegacyTableRow[]>([]);
  const [checkedIds, setCheckedIds] = useState<number[]>([]);
  const [view, setView] = useState<ViewResult | null>(null);
  /** 늦게 온 상세·테이블 응답을 버리는 순번. */
  const detailSeq = useRef(0);

  // ── 진행·멈춤·파일 ────────────────────────────────────────────────────
  const [progress, setProgress] = useState<Progress | null>(null);
  const stopRef = useRef(false);
  const aliveRef = useRef(true);
  const uploadInputRef = useRef<HTMLInputElement>(null);
  const typeInputRef = useRef<HTMLInputElement>(null);

  // ── 보류·제외·되돌리기 창 ─────────────────────────────────────────────
  const [statModal, setStatModal] = useState<StatAction | null>(null);
  const [reason, setReason] = useState("");

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
      stopRef.current = true;
    };
  }, []);

  useEffect(() => {
    onBusyChange(busy);
  }, [busy, onBusyChange]);

  const fail = useCallback(
    (e: unknown) => showMessage({ title: "오류", message: errorText(e), alertType: "error" }),
    [showMessage],
  );

  const doSearch = useCallback(
    (nextPage: number, f: LegacyFilter) =>
      run("list", async () => {
        setListLoading(true);
        try {
          const res = await searchLegacy(toSearchParams(f, nextPage));
          appliedRef.current = f;
          setPage(nextPage);
          setRows(res.rows ?? []);
          setTotalCount(res.totalCount ?? 0);
          setStatusCounts(res.statusCounts ?? {});
          if (res.tblGroups) setTblGroups(res.tblGroups);
          onHead({ load: res.load ?? null, statusCounts: res.statusCounts ?? {}, totalCount: res.totalCount ?? 0 });
        } catch (e) {
          fail(e);
        } finally {
          setListLoading(false);
        }
      }),
    [fail, onHead, run],
  );

  const handleSearch = useCallback(() => void doSearch(0, filter), [doSearch, filter]);
  /** 처리 뒤 다시 조회 — 지금 쪽·마지막 조건. */
  const refreshList = useCallback(() => doSearch(page, appliedRef.current), [doSearch, page]);

  const openDetail = useCallback(
    async (columnName: string, tf: TableFilter) => {
      const seq = ++detailSeq.current;
      // 관련 테이블과 상세는 서로 기다리지 않는다(가이드 R12).
      const [t, v] = await Promise.allSettled([loadTables(columnName, tf), viewLegacy(columnName)]);
      if (seq !== detailSeq.current || !aliveRef.current) return;
      if (t.status === "fulfilled") setTables(t.value.rows ?? []);
      else fail(t.reason);
      if (v.status === "fulfilled") setView(v.value);
      else fail(v.reason);
      setCheckedIds([]);
    },
    [fail],
  );

  const handleRowClick = useCallback(
    (row: Record<string, unknown>) => {
      const name = String(row.columnName ?? "");
      if (!name) return;
      setSelected(name);
      void run("detail", () => openDetail(name, tblFilter));
    },
    [openDetail, run, tblFilter],
  );

  const handleTblFilter = useCallback(
    (v: string) => {
      const tf = v as TableFilter;
      setTblFilter(tf);
      if (selected) void run("detail", () => openDetail(selected, tf));
    },
    [openDetail, run, selected],
  );

  // ── 상태 탭(S-006) ────────────────────────────────────────────────────
  const statusTabs = useMemo<TabItem[]>(() => {
    const count = (k: string) => (statusCounts as Record<string, number> | undefined)?.[k];
    const withCount = (label: string, n: number | undefined) => (n == null ? label : `${label} ${n.toLocaleString()}`);
    const all = Object.entries(statusCounts ?? {})
      .filter(([k]) => k !== STAT_MIXED)
      .reduce((s, [, n]) => s + (n ?? 0), 0);
    return [
      { key: ALL_TAB, label: withCount("전체", statusCounts && Object.keys(statusCounts).length > 0 ? all : undefined) },
      ...PROC_STATS.map((s) => ({ key: s, label: withCount(PROC_STAT_LABEL[s], count(s)) })),
      { key: STAT_MIXED, label: withCount("상태 섞임", count(STAT_MIXED)) },
    ];
  }, [statusCounts]);

  const handleStatusTab = useCallback(
    (key: string) => {
      const next: LegacyFilter = { ...filter, status: key === ALL_TAB ? "" : (key as LegacyFilter["status"]) };
      setFilter(next);
      void doSearch(0, next);
    },
    [doSearch, filter],
  );

  const tblGroupOptions = useMemo(
    () => [{ value: "", label: "전체" }, ...tblGroups.map((g) => ({ value: g.group, label: `${g.group} (${g.count.toLocaleString()})` }))],
    [tblGroups],
  );

  // ── 올리기(B-001·B-002) ───────────────────────────────────────────────
  const handleUploadFile = useCallback(
    (file: File | undefined) => {
      if (!file) return;
      void run("upload", async () => {
        try {
          setProgress({ label: `「${file.name}」 파일을 읽는 중`, status: "running" });
          const { header, rows: fileRows } = await importExcel(file);
          const bad = checkLegacyHeader(header);
          if (bad) {
            setProgress(null);
            showMessage({ message: bad, alertType: "warning" });
            return;
          }
          const keyed = toUploadRows(header, fileRows);
          if (keyed.rows.length === 0) {
            setProgress(null);
            showMessage({ message: ["올릴 행이 없습니다.", ...skippedNotes(keyed)].join("\n"), alertType: "warning" });
            return;
          }
          const chunkCount = Math.ceil(keyed.rows.length / UPLOAD_CHUNK);
          let loadId: number | undefined;
          const last = await sendInChunks(
            keyed.rows,
            UPLOAD_CHUNK,
            async (chunk, { seq, last: isLast }) => {
              try {
                const res = await uploadChunk(
                  { ...(loadId != null ? { loadId } : {}), fileName: file.name, seq, last: isLast, totalRows: keyed.rows.length },
                  chunk,
                );
                loadId = res.loadId ?? loadId;
                return res;
              } catch (e) {
                throw new Error(`${seq + 1} / ${chunkCount} 번째 묶음에서 멈췄습니다. 다시 올리세요.\n${errorText(e)}`);
              }
            },
            (sent, total) => setProgress({ label: `올리는 중 ${sent.toLocaleString()} / ${total.toLocaleString()}행`, value: percent(sent, total), status: "running" }),
          );
          setProgress(null);
          showMessage({
            message: [uploadDoneMessage(fileRows.length, last ?? {}), ...skippedNotes(keyed)].join("\n"),
            alertType: "success",
          });
          await doSearch(0, appliedRef.current);
        } catch (e) {
          setProgress(null);
          fail(e);
        } finally {
          if (uploadInputRef.current) uploadInputRef.current.value = "";
        }
      });
    },
    [doSearch, fail, run, showMessage],
  );

  const handleTypeFile = useCallback(
    (file: File | undefined) => {
      if (!file) return;
      void run("uploadType", async () => {
        try {
          setProgress({ label: `「${file.name}」 파일을 읽는 중`, status: "running" });
          const { header, rows: fileRows } = await importExcel(file);
          const bad = checkTypeHeader(header);
          if (bad) {
            setProgress(null);
            showMessage({ message: bad, alertType: "warning" });
            return;
          }
          const keyed = toTypeRows(header, fileRows);
          let filled = 0;
          let notFound = 0;
          await sendInChunks(
            keyed.rows,
            UPLOAD_CHUNK,
            async (chunk, { seq, last }) => {
              const res = await uploadTypeChunk({ fileName: file.name, seq, last }, chunk);
              filled += res.filledCnt ?? 0;
              notFound += res.notFoundCnt ?? 0;
              return res;
            },
            (sent, total) => setProgress({ label: `타입 올리는 중 ${sent.toLocaleString()} / ${total.toLocaleString()}행`, value: percent(sent, total), status: "running" }),
          );
          setProgress(null);
          showMessage({
            message: [
              `${fileRows.length.toLocaleString()}행을 읽었습니다. 타입 채움 ${filled.toLocaleString()} · 기존 컬럼에 없음 ${notFound.toLocaleString()}`,
              ...skippedNotes(keyed),
            ].join("\n"),
            alertType: "success",
          });
          await refreshList();
        } catch (e) {
          setProgress(null);
          fail(e);
        } finally {
          if (typeInputRef.current) typeInputRef.current.value = "";
        }
      });
    },
    [fail, refreshList, run, showMessage],
  );

  // ── 다듬기·분해(B-003·B-005) ──────────────────────────────────────────
  const runBatch = useCallback(
    (kind: "clean" | "split") =>
      run(kind, async () => {
        const name = kind === "clean" ? "설명 다듬기" : "용어 대조";
        stopRef.current = false;
        setProgress({ label: `${name} 시작`, status: "running", stoppable: true });
        let tally: SplitTally = { termWaitRows: 0, splitRows: 0, newCands: 0 };
        try {
          const r = await runUntilDone(
            async () => {
              const res = kind === "clean" ? await cleanBatch() : await splitBatch();
              if (kind === "split") tally = addSplitTally(tally, res);
              return res;
            },
            (p) =>
              setProgress({
                label: `${name} 처리 ${p.processed.toLocaleString()}건 · 남은 ${p.remaining.toLocaleString()}건`,
                value: percent(p.processed, p.processed + p.remaining),
                status: "running",
                stoppable: true,
              }),
            () => stopRef.current,
          );
          setProgress(null);
          if (!aliveRef.current) return;
          const doneText = kind === "split" ? splitDoneMessage(r.processed, tally) : `설명 ${r.processed.toLocaleString()}행을 다듬었습니다.`;
          showMessage({
            message: r.stopped ? `${name}를 멈췄습니다. 처리 ${r.processed.toLocaleString()}건 · 남은 ${r.remaining.toLocaleString()}건` : doneText,
            alertType: "success",
          });
          await refreshList();
        } catch (e) {
          setProgress(null);
          fail(e);
        }
      }),
    [fail, refreshList, run, showMessage],
  );

  // ── 경계 제안(B-004, LLM) ─────────────────────────────────────────────
  const handleBoundary = useCallback(
    () =>
      run("boundary", async () => {
        try {
          const start = await boundaryStart();
          if (start.enabled === false || !start.jobId) {
            showMessage({ message: LLM_OFF_MESSAGE, alertType: "warning" });
            return;
          }
          const jobId = start.jobId;
          stopRef.current = false;
          setProgress({ label: "경계 제안 시작", status: "running", stoppable: true });
          for (;;) {
            if (!aliveRef.current) return;
            if (stopRef.current) {
              await inferStop(jobId);
              setProgress(null);
              showMessage({ message: "경계 제안을 멈췄습니다.", alertType: "success", toast: true });
              return;
            }
            const s = await inferStatus(jobId);
            const done = s.processed ?? 0;
            setProgress({ label: jobProgressText(s), value: percent(done, done + (s.remaining ?? 0)), status: "running", stoppable: true });
            if (s.done) break;
            await sleep(JOB_POLL_MS);
          }
          setProgress(null);
          showMessage({ message: "경계 제안을 마쳤습니다. 다듬은 설명을 확인하세요.", alertType: "success" });
          await refreshList();
        } catch (e) {
          setProgress(null);
          fail(e);
        }
      }),
    [fail, refreshList, run, showMessage],
  );

  // ── 엑셀 내려받기(B-007) ──────────────────────────────────────────────
  const exportList = useCallback(async () => {
    if (rows.length === 0) {
      showMessage({ message: "엑셀로 내보낼 데이터가 없습니다.", alertType: "warning" });
      return;
    }
    const data = rows.map((r) => ({
      procStat: procStatBadge(r.procStat).label + (r.statMixed ? " (상태 섞임)" : ""),
      columnName: r.columnName,
      tableCnt: tableCntText(r.tableCnt, r.cmtCnt),
      dispCmt: r.dispCmt ?? "",
      comments: r.comments ?? "",
      dataType: r.typeMixed ? "여러 개" : (r.dataType ?? ""),
      propPhys: propPhysText(r.propPhys, r.physCnt) + (r.placeholder ? " (가안)" : ""),
      dictStat: dictStatBadge(r.dictStat)?.label ?? "",
    }));
    try {
      await exportToExcel(data, `기존 컬럼_${today()}.xlsx`, "Sheet1", [
        { key: "procStat", header: "상태", width: 14 },
        { key: "columnName", header: "COLUMN_NAME", width: 24 },
        { key: "tableCnt", header: "테이블 수", width: 14 },
        { key: "dispCmt", header: "설명", width: 40 },
        { key: "comments", header: "설명 원문", width: 40 },
        { key: "dataType", header: "타입", width: 16 },
        { key: "propPhys", header: "새 물리명", width: 26 },
        { key: "dictStat", header: "사전", width: 10 },
      ]);
    } catch (e) {
      fail(e);
    }
  }, [fail, rows, showMessage]);

  useImperativeHandle(
    ref,
    () => ({
      search: handleSearch,
      pickUpload: () => uploadInputRef.current?.click(),
      pickType: () => typeInputRef.current?.click(),
      clean: () => void runBatch("clean"),
      boundary: () => void handleBoundary(),
      split: () => void runBatch("split"),
      exportList: () => void exportList(),
    }),
    [exportList, handleBoundary, handleSearch, runBatch],
  );

  // ── 보류·제외·되돌리기(B-006) ─────────────────────────────────────────
  const openStatModal = useCallback((a: StatAction) => {
    setReason("");
    setStatModal(a);
  }, []);

  const submitStat = useCallback(() => {
    const action = statModal;
    if (!action) return;
    if (action !== "release" && reason.trim() === "") {
      showMessage({ message: "사유를 입력하세요.", alertType: "warning" });
      return;
    }
    void run("stat", async () => {
      try {
        const res = await changeStat(action, checkedIds, reason.trim());
        setStatModal(null);
        showMessage({ message: `${STAT_ACTION_LABEL[action]}: ${(res.changed ?? 0).toLocaleString()}건을 바꿨습니다.`, alertType: "success", toast: true });
        await refreshList();
        if (selected) await openDetail(selected, tblFilter);
      } catch (e) {
        fail(e);
      }
    });
  }, [checkedIds, fail, openDetail, reason, refreshList, run, selected, showMessage, statModal, tblFilter]);

  // ── 다듬은 설명 고치기(D-002) ─────────────────────────────────────────
  const handleSaveClean = useCallback(
    (cleanCmt: string) => {
      const v = view;
      if (!v || !v.lgcColIds || v.lgcColIds.length === 0) return;
      const save = () =>
        void run("editClean", async () => {
          try {
            await editClean(v.lgcColIds ?? [], cleanCmt);
            showMessage({ message: "저장되었습니다.", alertType: "success", toast: true });
            await refreshList();
            await openDetail(v.columnName, tblFilter);
          } catch (e) {
            fail(e);
          }
        });
      if (isNamedOrLater(v.procStat)) {
        showMessage({
          title: "확인",
          message: "이미 이름이 확정된 컬럼입니다. 다시 분해하면 연결이 풀립니다.",
          alertType: "confirm",
          onConfirm: save,
        });
        return;
      }
      save();
    },
    [fail, openDetail, refreshList, run, showMessage, tblFilter, view],
  );

  const tableRows = useMemo(() => tables.map((t) => ({ ...t, checks: tableChecks(t) })), [tables]);
  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
  const noCheck = checkedIds.length === 0;

  return (
    <>
      <SearchArea onSearch={handleSearch} autoSearch>
        <SearchField label="원천 시스템" defaultKey="srcSys" type="radio" options={SRC_SYS_OPTIONS} value={filter.srcSys} onChange={(v) => setField("srcSys", v as LegacyFilter["srcSys"])} />
        <SearchField label="테이블 묶음" defaultKey="tblGroup" type="select" options={tblGroupOptions} value={filter.tblGroup} onChange={(v) => setField("tblGroup", v)} />
        <SearchField label="테이블명" defaultKey="tableName" type="text" value={filter.tableName} onChange={(v) => setField("tableName", v)} />
        <SearchField label="컬럼명·설명" defaultKey="keyword" type="text" value={filter.keyword} onChange={(v) => setField("keyword", v)} />
        <SearchField label="분해 결과" defaultKey="splitResult" type="radio" options={SPLIT_RESULT_OPTIONS} className="span-2" value={filter.splitResult} onChange={(v) => setField("splitResult", v as LegacyFilter["splitResult"])} />
      </SearchArea>

      <div style={{ padding: "0 10px" }}>
        <Tabs title="상태" items={statusTabs} activeKey={filter.status === "" ? ALL_TAB : filter.status} onChange={handleStatusTab} />
      </div>

      {progress ? (
        <div style={{ padding: "var(--spacing-xs) 10px", display: "flex", gap: "var(--spacing-sm)", alignItems: "center" }} data-testid="lgc-progress">
          <div style={{ flex: 1 }}>
            <ProgressBar status={progress.status} value={progress.value} label={progress.label} />
          </div>
          {progress.stoppable ? (
            <Button size="sm" onClick={() => (stopRef.current = true)}>
              멈춤
            </Button>
          ) : null}
        </div>
      ) : null}

      <ContentBody root resizable storageKey="mdm.dma.lgcColMng">
        <ContentPanel>
          <GridPanel title="컬럼 목록" count={totalCount} serverPaged>
            <AgDataGrid
              gridId="legacyList"
              columnSizing="fit"
              columns={LIST_COLUMNS}
              data={rows as unknown as Record<string, unknown>[]}
              rowKey="columnName"
              personalize={{ sort: false }}
              highlightedRowKey={selected}
              onRowClick={handleRowClick}
              loading={listLoading}
            />
          </GridPanel>
          <Pagination
            page={page}
            totalPages={totalPages}
            totalElements={totalCount}
            showFirstLast
            disabled={busy}
            onPageChange={(p) => void doSearch(p, appliedRef.current)}
          />
        </ContentPanel>

        <ContentBody direction="column" resizable storageKey="mdm.dma.lgcColMng.right" width="45%">
          <ContentPanel height="45%">
            <GridPanel
              title={selected ? `관련 테이블 · ${selected}` : "관련 테이블"}
              count={tables.length}
              headerExtra={<SegmentedControl value={tblFilter} onChange={handleTblFilter} options={TABLE_FILTER_OPTIONS} ariaLabel="관련 테이블 필터" />}
              buttons={[
                { id: "btn_hold", label: "보류", onClick: () => openStatModal("hold"), disabled: busy || noCheck || !canHold },
                { id: "btn_exclude", label: "제외", onClick: () => openStatModal("exclude"), disabled: busy || noCheck || !canExclude },
                { id: "btn_release", label: "되돌리기", onClick: () => openStatModal("release"), disabled: busy || noCheck || !canRelease },
              ]}
            >
              <AgDataGrid
                gridId="legacyTables"
                columnSizing="fit"
                columns={TABLE_COLUMNS}
                data={tableRows as unknown as Record<string, unknown>[]}
                rowKey="lgcColId"
                selectable
                multiSelect
                selectedRows={checkedIds}
                onRowSelect={(ids) => setCheckedIds(ids.map(Number))}
              />
            </GridPanel>
          </ContentPanel>
          <ContentPanel scrollY>
            <LegacyDetail view={view} canEditClean={canEditClean} busy={busy} onSaveClean={handleSaveClean} onOpenCand={onOpenCand} />
          </ContentPanel>
        </ContentBody>
      </ContentBody>

      <input
        ref={uploadInputRef}
        data-testid="lgc-upload-file"
        type="file"
        accept=".xlsx,.xls,.csv"
        hidden
        onChange={(e) => handleUploadFile(e.target.files?.[0])}
      />
      <input
        ref={typeInputRef}
        data-testid="lgc-type-file"
        type="file"
        accept=".xlsx,.xls,.csv"
        hidden
        onChange={(e) => handleTypeFile(e.target.files?.[0])}
      />

      <Modal
        open={statModal != null}
        title={statModal ? `${STAT_ACTION_LABEL[statModal]}: 체크한 테이블 ${checkedIds.length.toLocaleString()}건` : ""}
        size="md"
        onClose={() => setStatModal(null)}
        footer={
          <>
            <Button onClick={() => setStatModal(null)}>취소</Button>
            <Button variant="primary" onClick={submitStat} disabled={busy}>
              {statModal ? STAT_ACTION_LABEL[statModal] : ""}
            </Button>
          </>
        }
      >
        <Textarea
          data-testid="lgc-stat-reason"
          value={reason}
          onChange={setReason}
          placeholder={statModal === "release" ? "사유(선택)" : "사유(필수)"}
        />
      </Modal>
    </>
  );
});
