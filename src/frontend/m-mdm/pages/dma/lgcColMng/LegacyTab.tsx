"use client";

/**
 * 탭 ① 기존 컬럼(기능설계서 §3). 조회조건·상태 탭·컬럼 목록(서버 쪽 나누기 200행)·관련 테이블·상세.
 *
 * 배치는 시안 1(기존 컬럼 관리): 조회조건 한 줄 → 상태 탭 → 왼쪽 「컬럼」 목록 · 오른쪽 「관련 테이블」 → 아래 「선택한 컬럼」 상세.
 * 상단 단추(B-001~B-007)는 page.tsx 가 그리고 이 컴포넌트의 핸들(`LegacyTabHandle`)을 부른다.
 * 보류·제외·되돌리기(B-006)는 관련 테이블에서 체크한 행에 일한다. 체크 수는 `onCheckedChange` 로 올려 단추를 켠다.
 * 올리기는 브라우저에서 파일을 읽어(shared `importExcel`) 머리 줄을 검사(XV-001)한 뒤 행을 그대로 2,000행씩 보낸다.
 * 빈 키(XV-002)·중복(XV-003)은 서버가 묶음을 넘어서 세고, 화면은 마지막 응답(회차 누계)으로 알린다.
 * 다듬기·분해는 `done` 까지 반복 호출한다.
 */
import { forwardRef, type ReactNode, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";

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
  EMPTY_TALLY,
  JOB_POLL_MS,
  LLM_OFF_MESSAGE,
  PAGE_SIZE,
  UPLOAD_CHUNK,
  addSplitTally,
  badgeColors,
  checkLegacyHeader,
  checkTypeHeader,
  cleanDoneMessage,
  countBySrcSys,
  dictStatBadge,
  isNamedOrLater,
  jobProgressText,
  percent,
  pkText,
  procStatBadge,
  propPhysText,
  runUntilDone,
  sendInChunks,
  skippedNotes,
  splitDoneMessage,
  srcSysBreakdownText,
  tableChecks,
  tableCntText,
  tableFilterOptions,
  toSearchParams,
  typeCellText,
  typeDoneMessage,
  uploadDoneMessage,
  type SplitTally,
} from "./helpers";
import { LegacyDetail } from "./LegacyDetail";
import {
  EMPTY_FILTER,
  PROC_STATS,
  PROC_STAT_LABEL,
  SPLIT_FILTER_OPTIONS,
  SRC_SYS_OPTIONS,
  STAT_MIXED,
  TABLE_FILTERS,
  TYPE_SRC_OPTIONS,
  type LegacyColRow,
  type LegacyFilter,
  type LegacyTableRow,
  type SearchResult,
  type TableFilter,
  type TablesResult,
  type TypeSrc,
  type UploadResult,
  type ViewResult,
} from "./types";

/** 머리(A-HEAD)에 올리는 값. */
export interface LegacyHead {
  lastLoads: SearchResult["lastLoads"];
  stateCounts: SearchResult["stateCounts"];
  /** 조회 조건에 맞는 테이블·컬럼 행 수(상태별·ALL). 조건이 비었을 때만 전체 행 수와 같다. */
  rowStateCounts: NonNullable<SearchResult["rowStateCounts"]>;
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
  hold: () => void;
  exclude: () => void;
  release: () => void;
}

export interface LegacyTabProps {
  /** 처리 중 여부가 바뀔 때(상단 단추 잠금). */
  onBusyChange: (busy: boolean) => void;
  onHead: (head: LegacyHead) => void;
  /** 용어 분해 칩(모르는 낱말·용어 대상)이나 「용어 대상·내용 유추로」 를 눌렀을 때. 낱말이 없으면 빈 글. */
  onOpenCand: (word: string) => void;
  /** 「컬럼 사전 대응으로」 를 눌렀을 때. */
  onOpenMap: () => void;
  /** 관련 테이블 체크 수가 바뀔 때(상단 보류·제외·되돌리기 단추 활성). */
  onCheckedChange: (count: number) => void;
  /** 다듬은 설명 고치기 권한 — 화면 루트가 판정해 넘긴다(가이드 R9). */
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

/** 배지가 줄지 않게 감싼다 — shared 배지는 `min-width:0` 이라 칸이 좁으면 먼저 줄어 글이 잘린다. */
const noShrink = (node: ReactNode) => <span style={{ flexShrink: 0, display: "inline-flex" }}>{node}</span>;

/** 상태 섞임 표시 — 좁은 칸에서도 잘리지 않게 짧은 「섞임」 배지로 붙이고 뜻은 툴팁으로 보인다. */
const MIXED_TIP = "같은 컬럼명의 테이블끼리 상태가 다릅니다(상태 섞임).";

function statBadgeCell(stat: unknown, mixed: boolean) {
  const b = procStatBadge(stat as string);
  const main = <GridBadge label={b.label} {...badgeColors(b.tone)} />;
  if (!mixed) return main;
  return (
    <GridBadgeGroup>
      {noShrink(main)}
      {noShrink(<GridBadge label="섞임" title={MIXED_TIP} {...badgeColors("warning")} />)}
    </GridBadgeGroup>
  );
}

/** 새 물리명 — 「가안」 배지를 앞에 두어 칸이 좁아도 배지는 보이고 물리명만 말줄임된다. */
function physCell(phys: unknown, physCnt: unknown, placeholder: unknown) {
  return (
    <GridBadgeGroup>
      {placeholder ? noShrink(<GridBadge label="가안" {...badgeColors("warning")} />) : null}
      <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
        {propPhysText(phys as string, physCnt as number)}
      </span>
    </GridBadgeGroup>
  );
}

function physTip(phys: unknown, physCnt: unknown, placeholder: unknown): string {
  const text = propPhysText(phys as string, physCnt as number);
  return text && placeholder ? `${text} (가안)` : text;
}

// 열 폭 — 「fit」 이라 minWidth 합이 칸 폭을 넘으면 가로 스크롤이 생긴다. 배지 열을 넓힌 만큼 설명 열 바닥을 낮춰 합을 그대로 둔다.
const LIST_COLUMNS: GridColumn[] = uiCols([
  { key: "groupStat", header: "상태", width: 1, minWidth: 150, align: "center", render: (v, row) => statBadgeCell(v, row.mixed === true) },
  { key: "columnName", header: "COLUMN_NAME", width: 2, minWidth: 150 },
  { key: "tableCnt", header: "테이블 수", width: 1, minWidth: 100, align: "right", render: (v, row) => tableCntText(v as number, row.descCnt as number) },
  {
    key: "propLogical",
    header: "설명(용어별 띄움)",
    width: 4,
    minWidth: 170,
    render: (v, row) => String(v ?? row.cleanCmt ?? row.comments ?? ""),
    tooltip: (_v, row) => String(row.comments ?? ""),
  },
  { key: "typeText", header: "타입(최빈)", width: 1, minWidth: 110, render: (v, row) => typeCellText(v as string, row.typeCnt as number) },
  {
    key: "propPhys",
    header: "새 물리명",
    width: 2,
    minWidth: 180,
    render: (v, row) => physCell(v, row.physCnt, row.placeholder),
    tooltip: (v, row) => physTip(v, row.physCnt, row.placeholder),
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

// 시안 1 의 관련 테이블 열(OWNER·TABLE_NAME·설명(원문)·타입·PK·확인)에, 보류·제외 결과를 보려고 이 행의 상태를 끝에 둔다.
const TABLE_COLUMNS: GridColumn[] = uiCols([
  { key: "owner", header: "OWNER", width: 1, minWidth: 80 },
  { key: "tableName", header: "TABLE_NAME", width: 3, minWidth: 140, tooltip: true },
  { key: "comments", header: "설명(원문)", width: 2, minWidth: 110, tooltip: true },
  { key: "typeText", header: "타입", width: 1, minWidth: 90 },
  { key: "pkSeq", header: "PK", width: 1, minWidth: 50, align: "center", render: (v) => pkText(v as number | null) },
  { key: "checks", header: "확인", width: 2, minWidth: 90, tooltip: true },
  { key: "procStat", header: "상태", width: 1, minWidth: 100, align: "center", render: (v) => statBadgeCell(v, false) },
], []);

function errorText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export const LegacyTab = forwardRef<LegacyTabHandle, LegacyTabProps>(function LegacyTab(
  { onBusyChange, onHead, onOpenCand, onOpenMap, onCheckedChange, canEditClean },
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
  /** 화면 쪽 번호(0부터). 서버에는 1을 더해 보낸다. */
  const [page, setPage] = useState(0);
  const [rows, setRows] = useState<LegacyColRow[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [stateCounts, setStateCounts] = useState<SearchResult["stateCounts"]>({});
  const [tblGroups, setTblGroups] = useState<SearchResult["tblGroups"]>([]);
  const [listLoading, setListLoading] = useState(false);

  // ── 고른 컬럼·관련 테이블·상세 ────────────────────────────────────────
  const [selected, setSelected] = useState<string | null>(null);
  const [tblFilter, setTblFilter] = useState<TableFilter>("ALL");
  const [tables, setTables] = useState<LegacyTableRow[]>([]);
  const [tblCounts, setTblCounts] = useState<TablesResult["counts"] | null>(null);
  const [checkedIds, setCheckedIds] = useState<number[]>([]);
  /** 관련 테이블의 원천 시스템별 수 — 「전체」 필터로 받은 행에서 센다(필터를 바꿔도 유지). */
  const [srcCounts, setSrcCounts] = useState<Record<string, number> | null>(null);
  const [view, setView] = useState<ViewResult | null>(null);
  /** 늦게 온 상세·테이블 응답을 버리는 순번. */
  const detailSeq = useRef(0);

  // ── 진행·멈춤·파일 ────────────────────────────────────────────────────
  const [progress, setProgress] = useState<Progress | null>(null);
  const stopRef = useRef(false);
  const aliveRef = useRef(true);
  const uploadInputRef = useRef<HTMLInputElement>(null);
  const typeInputRef = useRef<HTMLInputElement>(null);
  /** 타입 파일 출처 고르기 창. */
  const [typeModal, setTypeModal] = useState(false);
  const [typeSrc, setTypeSrc] = useState<TypeSrc>("WIKI");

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

  useEffect(() => {
    onCheckedChange(checkedIds.length);
  }, [checkedIds, onCheckedChange]);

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
          setStateCounts(res.stateCounts ?? {});
          setTblGroups(res.tblGroups ?? []);
          onHead({
            lastLoads: res.lastLoads ?? { COLUMN: null, TYPE: null },
            stateCounts: res.stateCounts ?? {},
            rowStateCounts: res.rowStateCounts ?? {},
            totalCount: res.totalCount ?? 0,
          });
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
      if (t.status === "fulfilled") {
        setTables(t.value.rows ?? []);
        if (tf === "ALL") setSrcCounts(countBySrcSys(t.value.rows ?? []));
        setTblCounts(t.value.counts ?? null);
      } else fail(t.reason);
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
      // 시안 1: 다른 컬럼을 고르면 관련 테이블 필터는 「전체」 로 돌아간다(원천 시스템별 수도 이때 센다).
      setTblFilter("ALL");
      void run("detail", () => openDetail(name, "ALL"));
    },
    [openDetail, run],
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
    const counts = stateCounts as Record<string, number | undefined>;
    const withCount = (label: string, n: number | undefined) => (n == null ? label : `${label} ${n.toLocaleString()}`);
    return [
      { key: ALL_TAB, label: withCount("전체", counts.ALL) },
      ...PROC_STATS.map((s) => ({ key: s, label: withCount(PROC_STAT_LABEL[s], counts[s]) })),
      { key: STAT_MIXED, label: withCount("상태 섞임", counts[STAT_MIXED]) },
    ];
  }, [stateCounts]);

  const handleStatusTab = useCallback(
    (key: string) => {
      const next: LegacyFilter = { ...filter, status: key === ALL_TAB ? "" : (key as LegacyFilter["status"]) };
      setFilter(next);
      void doSearch(0, next);
    },
    [doSearch, filter],
  );

  const tblGroupOptions = useMemo(
    () => [
      { value: "", label: "전체" },
      ...tblGroups.map((g) => ({ value: g.tblGrp, label: `${g.tblGrp} (테이블 ${g.tableCnt.toLocaleString()})` })),
    ],
    [tblGroups],
  );

  const tblFilterOptions = useMemo(() => tableFilterOptions(TABLE_FILTERS, tblCounts), [tblCounts]);

  // ── 올리기(B-001·B-002) ───────────────────────────────────────────────
  /** 파일을 읽어 머리 줄을 검사하고 행을 묶음으로 보낸다. 마지막 응답(회차 누계)을 돌려준다. 머리가 틀리면 null. */
  const sendFile = useCallback(
    async (
      file: File,
      check: (header: string[]) => string | null,
      send: (chunk: Record<string, unknown>[], header: string[], loadId: number | undefined, last: boolean) => Promise<UploadResult>,
      onChunk?: (res: UploadResult) => void,
    ): Promise<UploadResult | null> => {
      setProgress({ label: `「${file.name}」 파일을 읽는 중`, status: "running" });
      const { header, rows: fileRows } = await importExcel(file);
      const bad = check(header);
      if (bad) {
        setProgress(null);
        showMessage({ message: bad, alertType: "warning" });
        return null;
      }
      if (fileRows.length === 0) {
        setProgress(null);
        showMessage({ message: "올릴 행이 없습니다.", alertType: "warning" });
        return null;
      }
      const chunkCount = Math.ceil(fileRows.length / UPLOAD_CHUNK);
      let loadId: number | undefined;
      const last = await sendInChunks(
        fileRows,
        UPLOAD_CHUNK,
        async (chunk, { seq, last: isLast }) => {
          try {
            const res = await send(chunk, header, loadId, isLast);
            loadId = res.loadId ?? loadId;
            onChunk?.(res);
            return res;
          } catch (e) {
            throw new Error(`${seq + 1} / ${chunkCount} 번째 묶음에서 멈췄습니다. 처음부터 다시 올리세요.\n${errorText(e)}`);
          }
        },
        (sent, total) =>
          setProgress({ label: `올리는 중 ${sent.toLocaleString()} / ${total.toLocaleString()}행`, value: percent(sent, total), status: "running" }),
      );
      setProgress(null);
      return last;
    },
    [showMessage],
  );

  const handleUploadFile = useCallback(
    (file: File | undefined) => {
      if (!file) return;
      void run("upload", async () => {
        try {
          const res = await sendFile(file, checkLegacyHeader, (chunk, headers, loadId, last) =>
            uploadChunk({ ...(loadId != null ? { loadId } : {}), fileName: file.name, headers, rows: chunk, last }),
          );
          if (!res) return;
          showMessage({ message: [uploadDoneMessage(res), ...skippedNotes(res)].join("\n"), alertType: "success" });
          await doSearch(0, appliedRef.current);
        } catch (e) {
          setProgress(null);
          fail(e);
        } finally {
          if (uploadInputRef.current) uploadInputRef.current.value = "";
        }
      });
    },
    [doSearch, fail, run, sendFile, showMessage],
  );

  const handleTypeFile = useCallback(
    (file: File | undefined) => {
      if (!file) return;
      const src = typeSrc;
      void run("uploadType", async () => {
        try {
          let keptManual = 0;
          const res = await sendFile(
            file,
            checkTypeHeader,
            (chunk, headers, loadId, last) =>
              uploadTypeChunk({ ...(loadId != null ? { loadId } : {}), fileName: file.name, headers, rows: chunk, last, typeSrc: src }),
            (r) => {
              keptManual += r.chunk?.keptManual ?? 0;
            },
          );
          if (!res) return;
          showMessage({ message: [typeDoneMessage(res, keptManual), ...skippedNotes(res)].join("\n"), alertType: "success" });
          await refreshList();
        } catch (e) {
          setProgress(null);
          fail(e);
        } finally {
          if (typeInputRef.current) typeInputRef.current.value = "";
        }
      });
    },
    [fail, refreshList, run, sendFile, showMessage, typeSrc],
  );

  // ── 다듬기·분해(B-003·B-005) ──────────────────────────────────────────
  // 다듬기는 다듬지 않은 행만(restart=false) — 새로 올린 행·고친 원문. 분해는 용어가 늘었을 수 있으므로 첫 호출에 restart=true 로
  // 미처리·용어 대기·분해 끝 행 전체를 다시 대상으로 둔다(서버 LgcColBatchRequest). 멈춘 뒤 다시 누르면 처음부터 다시 분해한다.
  const runBatch = useCallback(
    (kind: "clean" | "split") =>
      run(kind, async () => {
        const name = kind === "clean" ? "설명 다듬기" : "용어 대조";
        stopRef.current = false;
        setProgress({ label: `${name} 시작`, status: "running", stoppable: true });
        let tally: SplitTally = EMPTY_TALLY;
        let cleanedRows = 0;
        let first = true;
        try {
          const r = await runUntilDone(
            async () => {
              const restart = kind === "split" && first;
              first = false;
              const res = kind === "clean" ? await cleanBatch(restart) : await splitBatch(restart);
              if (kind === "split") tally = addSplitTally(tally, res);
              else cleanedRows += res.rows ?? 0;
              return res;
            },
            (p) =>
              setProgress({
                label: `${name} 설명 ${p.processed.toLocaleString()}종 처리 · 남은 ${p.remaining.toLocaleString()}종`,
                value: percent(p.processed, p.processed + p.remaining),
                status: "running",
                stoppable: true,
              }),
            () => stopRef.current,
          );
          setProgress(null);
          if (!aliveRef.current) return;
          const doneText = kind === "split" ? splitDoneMessage(r.processed, tally) : cleanDoneMessage(r.processed, cleanedRows);
          showMessage({
            message: r.stopped ? `${name}를 멈췄습니다. 설명 ${r.processed.toLocaleString()}종 처리 · 남은 ${r.remaining.toLocaleString()}종` : doneText,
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

  // ── 경계 제안(B-004, LLM) — BE 는 P2. page.tsx 가 단추를 막아 둔다 ─────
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

  // ── 엑셀 내려받기(B-007) — 서버 동작 없음. 받아 둔 지금 쪽 행을 내린다 ──
  const exportList = useCallback(async () => {
    if (rows.length === 0) {
      showMessage({ message: "엑셀로 내보낼 데이터가 없습니다.", alertType: "warning" });
      return;
    }
    const data = rows.map((r) => ({
      groupStat: procStatBadge(r.groupStat).label + (r.mixed ? " (상태 섞임)" : ""),
      columnName: r.columnName,
      tableCnt: tableCntText(r.tableCnt, r.descCnt),
      propLogical: r.propLogical ?? r.cleanCmt ?? "",
      comments: r.comments ?? "",
      typeText: typeCellText(r.typeText, r.typeCnt),
      propPhys: propPhysText(r.propPhys, r.physCnt) + (r.placeholder ? " (가안)" : ""),
      dictStat: dictStatBadge(r.dictStat)?.label ?? "",
    }));
    try {
      await exportToExcel(data, `기존 컬럼_${today()}.xlsx`, "Sheet1", [
        { key: "groupStat", header: "상태", width: 14 },
        { key: "columnName", header: "COLUMN_NAME", width: 24 },
        { key: "tableCnt", header: "테이블 수", width: 14 },
        { key: "propLogical", header: "설명(용어별 띄움)", width: 40 },
        { key: "comments", header: "설명 원문", width: 40 },
        { key: "typeText", header: "타입", width: 16 },
        { key: "propPhys", header: "새 물리명", width: 26 },
        { key: "dictStat", header: "사전", width: 10 },
      ]);
    } catch (e) {
      fail(e);
    }
  }, [fail, rows, showMessage]);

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

  useImperativeHandle(
    ref,
    () => ({
      search: handleSearch,
      pickUpload: () => uploadInputRef.current?.click(),
      pickType: () => setTypeModal(true),
      clean: () => void runBatch("clean"),
      boundary: () => void handleBoundary(),
      split: () => void runBatch("split"),
      exportList: () => void exportList(),
      hold: () => openStatModal("hold"),
      exclude: () => openStatModal("exclude"),
      release: () => openStatModal("release"),
    }),
    [exportList, handleBoundary, handleSearch, openStatModal, runBatch],
  );

  // ── 다듬은 설명 고치기(D-002) — 대표 설명 묶음의 행만 고친다 ───────────
  const handleSaveClean = useCallback(
    (cleanCmt: string, revert: boolean) => {
      const v = view;
      const rep = v?.rep;
      if (!v || !rep || rep.lgcColIds.length === 0) return;
      const save = () =>
        void run("editClean", async () => {
          try {
            const res = await editClean(rep.lgcColIds, cleanCmt, revert);
            showMessage({
              message: `저장되었습니다. 다시 분해: 용어 대기 ${(res.termWaitRows ?? 0).toLocaleString()}행 · 분해 끝 ${(res.splitRows ?? 0).toLocaleString()}행`,
              alertType: "success",
              toast: true,
            });
            await refreshList();
            await openDetail(v.columnName, tblFilter);
          } catch (e) {
            fail(e);
          }
        });
      if (isNamedOrLater(rep.procStat)) {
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
  const srcText = srcSysBreakdownText(srcCounts);
  const tblTotal = tblCounts?.ALL ?? tables.length;

  return (
    <>
      <SearchArea onSearch={handleSearch} autoSearch>
        <SearchField label="원천 시스템" defaultKey="srcSys" type="select" options={SRC_SYS_OPTIONS} value={filter.srcSys} onChange={(v) => setField("srcSys", v as LegacyFilter["srcSys"])} />
        <SearchField label="테이블 묶음" defaultKey="tblGrp" type="select" options={tblGroupOptions} value={filter.tblGrp} onChange={(v) => setField("tblGrp", v)} />
        <SearchField label="테이블명" defaultKey="tableName" type="text" placeholder="TB_M47_…" value={filter.tableName} onChange={(v) => setField("tableName", v)} />
        <SearchField label="컬럼명·설명" defaultKey="keyword" type="text" placeholder="ABS_ 또는 탈지" value={filter.keyword} onChange={(v) => setField("keyword", v)} />
        <SearchField label="분해 결과" defaultKey="splitFilter" type="select" options={SPLIT_FILTER_OPTIONS} value={filter.splitFilter} onChange={(v) => setField("splitFilter", v as LegacyFilter["splitFilter"])} />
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

      {/* 시안 1 배치 — 위: 컬럼 목록(58%) | 관련 테이블(42%), 아래: 선택한 컬럼 상세. 배치가 바뀌어 저장 키도 새로 둔다. */}
      <ContentBody root direction="column" resizable storageKey="mdm.dma.lgcColMng.v2">
        <ContentBody resizable storageKey="mdm.dma.lgcColMng.v2.top">
          <ContentPanel>
            <GridPanel title="컬럼 — 컬럼명 하나에 한 행" count={totalCount} serverPaged>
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
          <ContentPanel width="42%">
            <GridPanel
              title={selected ? `관련 테이블 — ${selected} 을 쓰는 테이블` : "관련 테이블"}
              count={tblTotal}
              titleExtra={
                selected && srcText ? (
                  <span data-testid="lgc-tbl-src" style={{ color: "var(--color-text-secondary)", whiteSpace: "nowrap" }}>
                    {srcText}
                  </span>
                ) : null
              }
              headerExtra={<SegmentedControl value={tblFilter} onChange={handleTblFilter} options={tblFilterOptions} ariaLabel="관련 테이블 필터" />}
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
        </ContentBody>
        <ContentPanel height={300}>
          <LegacyDetail
            view={view}
            canEditClean={canEditClean}
            busy={busy}
            onSaveClean={handleSaveClean}
            onOpenCand={onOpenCand}
            onOpenMap={onOpenMap}
          />
        </ContentPanel>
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
        open={typeModal}
        title="타입 파일 올리기"
        size="sm"
        onClose={() => setTypeModal(false)}
        footer={
          <>
            <Button onClick={() => setTypeModal(false)}>취소</Button>
            <Button
              variant="primary"
              onClick={() => {
                setTypeModal(false);
                typeInputRef.current?.click();
              }}
            >
              파일 고르기
            </Button>
          </>
        }
      >
        <p style={{ margin: "0 0 var(--spacing-sm)" }}>타입 출처를 고르세요. 파일에 TYPE_SRC 칸이 있으면 그 값을 씁니다.</p>
        <SegmentedControl value={typeSrc} onChange={(v) => setTypeSrc(v as TypeSrc)} options={TYPE_SRC_OPTIONS} ariaLabel="타입 출처" />
      </Modal>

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
          maxLength={statModal === "exclude" ? 400 : 1000}
          placeholder={statModal === "release" ? "사유(선택)" : "사유(필수)"}
        />
      </Modal>
    </>
  );
});
