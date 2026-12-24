"use client";

/**
 * 탭 ① 기존 컬럼(기능설계서 §3, 시안 1-B). 작업 흐름 띠·조회조건·상태 탭과 탭 줄 단추·컬럼 목록(서버 쪽 나누기 200행)·선택한 컬럼·관련 테이블.
 *
 * 배치: 작업 흐름 → 조회조건 → 상태 탭(오른쪽에 단추) → 왼쪽 「컬럼」 목록(전체 높이) · 오른쪽 위 「선택한 컬럼」 · 오른쪽 아래 「관련 테이블」.
 * 「선택한 컬럼」 의 「맵핑」(LegacyMapPart)은 사람이 테이블 행을 사전 컬럼에 잇는다(`mapSave`·`mapCancel`, 권한 편집).
 * 상단 단추(조회·올리기·다듬기·분해, B-001~B-005)는 page.tsx 가 그리고 이 컴포넌트의 핸들(`LegacyTabHandle`)을 부른다.
 * 탭 줄 단추: [컬럼 등록 대상으로 n]·[대상에서 빼기]는 목록에서 체크한 컬럼명에(B-008, `targetAdd`·`targetRemove`),
 * 보류·제외·되돌리기(B-006)는 관련 테이블에서 체크한 행에 일한다. 엑셀 내려받기(B-007)도 이 줄에 있다.
 * 올리기는 브라우저에서 파일을 읽어(shared `importExcel`) 머리 줄을 검사(XV-001)한 뒤 행을 그대로 2,000행씩 보낸다.
 * 빈 키(XV-002)·중복(XV-003)은 서버가 묶음을 넘어서 세고, 화면은 마지막 응답(회차 누계)으로 알린다.
 * 다듬기·분해는 `done` 까지 반복 호출한다.
 */
import { forwardRef, type CSSProperties, type ReactNode, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from "react";

import { ContentBody, ContentPanel, SearchArea, SearchField, SearchFold, type SearchFoldCondition, canDoButton, useUserButtonRbac } from "@dk-oasis/shared/layout";
import { AgDataGrid, GridBadge, GridBadgeGroup, GridPanel, Pagination, type GridColumn } from "@dk-oasis/shared/grid";
import { Button, Input, ProgressBar, SegmentedControl, Textarea, useBusy, type ProgressStatus } from "@dk-oasis/shared/form";
import { Modal } from "@dk-oasis/shared/modal";
import { useMessage } from "@dk-oasis/shared/message-provider";
import { Tabs, type TabItem } from "@dk-oasis/shared/tabs";
import { exportToExcel, importExcel, today } from "@dk-oasis/shared/utils";
import { uiCols } from "@/ui-meta";

import {
  candAdd,
  changeStat,
  cleanBatch,
  editClean,
  loadTables,
  mapCancel,
  mapSave,
  searchLegacy,
  splitBatch,
  splitChecked,
  splitTargetRows,
  targetAdd,
  targetRemove,
  tokenSim,
  uploadChunk,
  uploadTypeChunk,
  viewLegacy,
} from "./api";
import {
  EMPTY_TALLY,
  LEGACY_PAGE_SIZE_OPTIONS,
  PAGE_SIZE,
  UPLOAD_CHUNK,
  addSplitTally,
  badgeColors,
  checkLegacyHeader,
  checkTypeHeader,
  cleanDoneMessage,
  countBySrcSys,
  dictStatBadge,
  forceConfirmText,
  isMappable,
  isNamedOrLater,
  isPhysConflict,
  mapCancelMessage,
  mapSaveMessage,
  mapSaveParams,
  mapScopeParams,
  mapStatBadge,
  percent,
  PLACEHOLDER_HINT,
  procStatBadge,
  propPhysText,
  runUntilDone,
  sendInChunks,
  skippedNotes,
  splitDoneMessage,
  checkedSplitMessage,
  splitAllConfirmText,
  checkSrcSysName,
  srcSysBreakdownText,
  filledConditions,
  srcSysOptions,
  tableChecks,
  tableCntText,
  tableFilterOptions,
  toSearchParams,
  typeCellText,
  typeDoneMessage,
  uploadDoneMessage,
  type SplitTally,
} from "./helpers";
import { wordCutMessage } from "./CandHelpers";
import type { WordCutResult } from "./CandTypes";
import { LegacyDetail } from "./LegacyDetail";
import { WordCutModal, wordCutDefault } from "./WordCutModal";
import { listDescParts, listMapCell, listMapTip, markWords, regTargetCell, rowUnknownWords, targetMessage, type JudgeAction } from "./LegacyJudge";
import { LegacyMapPart, STAGE_HELP, type LegacyMapPartHandle, type MapCancelPlan, type MapSavePlan } from "./LegacyMapPart";
import { MarkedText } from "./LegacyMarks";
import {
  EMPTY_FILTER,
  MAP_FILTER_OPTIONS,
  PROC_STATS,
  PROC_STAT_LABEL,
  REG_TARGET_OPTIONS,
  SPLIT_FILTER_OPTIONS,
  DEFAULT_SRC_SYSTEMS,
  STAT_MIXED,
  TERM_WAIT_SAVED,
  termWaitLabel,
  TABLE_FILTERS,
  TYPE_SRC_OPTIONS,
  type LegacyColRow,
  type LegacyFilter,
  type LegacyTableRow,
  type SearchResult,
  type TableFilter,
  type TablesResult,
  type TargetParams,
  type TokenSimResult,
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
  split: () => void;
}

export interface LegacyTabProps {
  /** 처리 중 여부가 바뀔 때(상단 단추 잠금). */
  onBusyChange: (busy: boolean) => void;
  onHead: (head: LegacyHead) => void;
  /** [용어 대상 탭에서 보기] — 그 낱말을 고른 채 용어 대상 탭으로. 낱말이 없으면 빈 글. */
  onOpenCand: (word: string) => void;
  /** 다듬은 설명 고치기 권한 — 화면 루트가 판정해 넘긴다(가이드 R9). */
  canEditClean: boolean;
  /** 목록에서 체크한 컬럼명 수가 바뀔 때 — 머리 단추 [용어 대조 실행 n] 글. */
  onListCheckedChange?: (count: number) => void;
  /** 조회조건을 펼쳤는지와 접는 영역 id — 단추는 page.tsx 의 탭 줄에 있다. */
  searchOpen: boolean;
  searchFoldId: string;
  /** 접힌 동안 단추 옆에 보일 조건. 펼친 동안은 요약이 안 보이므로 부르지 않는다(글자마다 화면 루트를 다시 그리지 않게). */
  onConditionsChange: (conditions: SearchFoldCondition[]) => void;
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

const FLOW: CSSProperties = {
  margin: "0 10px",
  padding: "6px 12px",
  border: "1px solid var(--color-border-light)",
  borderRadius: "var(--radius-sm, 6px)",
  background: "var(--color-bg)",
  display: "flex",
  flexWrap: "wrap",
  gap: "4px 16px",
  alignItems: "center",
  fontSize: "var(--font-size-sm)",
};
const STEP: CSSProperties = { color: "var(--color-primary)" };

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

/** 관련 테이블 「맵핑」 — 이어진 사전 컬럼 이름·물리명 뒤에 가안·확정 배지. 맵핑이 없으면 흐린 「맵핑 안 됨」. */
function mapCell(colPhys: unknown, colName: unknown, mapStat: unknown) {
  if (colPhys == null || colPhys === "") return <span style={{ color: "var(--color-text-secondary)", fontSize: "var(--font-size-sm)" }}>맵핑 안 됨</span>;
  const b = mapStatBadge(mapStat as string | null);
  const name = [colName, colPhys].filter((x) => x != null && x !== "").map(String).join(" ");
  return (
    <GridBadgeGroup>
      <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{name}</span>
      {b ? noShrink(<GridBadge label={b.label} {...badgeColors(b.tone)} />) : null}
    </GridBadgeGroup>
  );
}

function physTip(phys: unknown, physCnt: unknown, placeholder: unknown): string {
  const text = propPhysText(phys as string, physCnt as number);
  return text && placeholder ? `${text} (가안)` : text;
}

/** 목록 「맵핑」·「대상」 칸 배지. 흐린 표시(맵핑 안 됨·대상 아님)는 글만. */
function softBadgeCell(b: { label: string; tone: Parameters<typeof badgeColors>[0]; muted: boolean }) {
  if (b.muted) return <span style={{ color: "var(--color-text-secondary)", fontSize: "var(--font-size-sm)" }}>{b.label}</span>;
  return <GridBadge label={b.label} {...badgeColors(b.tone)} />;
}

/** 목록 설명 칸 — 낱말을 띄운 설명, 용어 사전에 없는 낱말은 표시. */
function descCell(row: Record<string, unknown>) {
  const text = String(row.propLogical ?? row.cleanCmt ?? row.comments ?? "");
  return <MarkedText parts={listDescParts(row as Pick<LegacyColRow, "tokens" | "unknownWords">, text)} />;
}

// 열 폭 — 「fit」 이라 minWidth 합이 칸 폭을 넘으면 가로 스크롤이 생긴다(목록 칸은 왼쪽 판 폭을 끌어 넓힌다).
// 9열이지만 설명 열이 남는 폭을 받도록 「fit」 을 둔다(열이 고정 폭이면 판을 넓혀도 설명이 늘지 않는다).
const LIST_COLUMNS: GridColumn[] = uiCols([
  { key: "groupStat", header: "상태", width: 1, minWidth: 150, align: "center", render: (v, row) => statBadgeCell(v, row.mixed === true) },
  { key: "columnName", header: "COLUMN_NAME", width: 2, minWidth: 150 },
  { key: "tableCnt", header: "테이블 수", width: 1, minWidth: 100, align: "right", render: (v, row) => tableCntText(v as number, row.descCnt as number) },
  {
    key: "propLogical",
    header: "설명(용어별 띄움)",
    width: 4,
    minWidth: 170,
    render: (_v, row) => descCell(row),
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
  {
    key: "mappedCnt",
    header: "맵핑",
    width: 1,
    minWidth: 100,
    align: "center",
    render: (_v, row) => softBadgeCell(listMapCell(row as Parameters<typeof listMapCell>[0])),
    tooltip: (_v, row) => listMapTip(row as Parameters<typeof listMapTip>[0]),
  },
  { key: "regTarget", header: "대상", width: 1, minWidth: 90, align: "center", render: (v) => softBadgeCell(regTargetCell(v as string)) },
], []);

// 시안 1-B 의 관련 테이블 열 — (체크) · OWNER · TABLE_NAME · 설명(원문) · 타입 · 맵핑(테이블 행마다 따로) · 확인.
// 설명(원문)은 그 설명 묶음의 분해에서 용어 사전에 없는 낱말을 표시한다(행의 `unknownWords`, 화면이 view.descs 로 채움).
// 확인은 서버가 정한 다름 표시(빈 설명·타입은 다름으로 치지 않음)와 제외 후보, 보류·제외된 행이면 그 상태를 보인다.
const TABLE_COLUMNS: GridColumn[] = uiCols([
  { key: "owner", header: "OWNER", width: 1, minWidth: 80 },
  { key: "tableName", header: "TABLE_NAME", width: 3, minWidth: 140, tooltip: true },
  {
    key: "comments",
    header: "설명(원문)",
    width: 2,
    minWidth: 110,
    render: (v, row) => <MarkedText parts={markWords(String(v ?? ""), row.unknownWords as string[] | undefined)} />,
    tooltip: true,
  },
  { key: "typeText", header: "타입", width: 1, minWidth: 90 },
  {
    key: "colPhys",
    header: "맵핑",
    width: 2,
    minWidth: 150,
    render: (v, row) => mapCell(v, row.colName, row.mapStat),
    tooltip: (v, row) => (v ? `${String(row.colName ?? "")} (${String(v)})` : ""),
  },
  { key: "checks", header: "확인", width: 1, minWidth: 90, tooltip: true },
], []);

/** 새 이름을 등록 대상에 담은 결과 알림. */
export function stageMessage(res: { staged?: number }, label: string): string {
  return `새 이름 「${label}」으로 ${(res.staged ?? 0).toLocaleString()}행을 「등록 대상」에 담았습니다`;
}

function errorText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

export const LegacyTab = forwardRef<LegacyTabHandle, LegacyTabProps>(function LegacyTab(
  { onBusyChange, onHead, onOpenCand, canEditClean, onListCheckedChange, searchOpen, searchFoldId, onConditionsChange },
  ref,
) {
  const { showMessage } = useMessage();
  const { isBusy, run } = useBusy();
  const busy = isBusy();
  // 맵핑 권한 — page.tsx 의 canEditClean 과 같은 판정. RBAC 상태는 공유 저장소라 화면 루트와 같은 값을 읽는다.
  const rbac = useUserButtonRbac(true);
  const canMapSave = canDoButton(rbac, "lgcColMng", "mapSave");
  const canMapCancel = canDoButton(rbac, "lgcColMng", "mapCancel");
  const canTargetAdd = canDoButton(rbac, "lgcColMng", "targetAdd");
  const canTargetRemove = canDoButton(rbac, "lgcColMng", "targetRemove");
  const canCandAdd = canDoButton(rbac, "lgcColMng", "candAdd");
  const canHold = canDoButton(rbac, "lgcColMng", "hold");
  const canExclude = canDoButton(rbac, "lgcColMng", "exclude");
  const canRelease = canDoButton(rbac, "lgcColMng", "release");
  const canWordCut = canDoButton(rbac, "lgcColMng", "wordCut");
  const canCleanSuggest = canDoButton(rbac, "lgcColMng", "cleanSuggest");
  const [wordCutOpen, setWordCutOpen] = useState(false);
  const [wordMergeOpen, setWordMergeOpen] = useState(false);

  // ── 조회조건·목록 ─────────────────────────────────────────────────────
  const [filter, setFilter] = useState<LegacyFilter>(EMPTY_FILTER);
  const setField = useCallback(<K extends keyof LegacyFilter>(k: K, v: LegacyFilter[K]) => setFilter((p) => ({ ...p, [k]: v })), []);
  // 접는 순간 옛 요약이 스치지 않게 그리기 전에 올려 보낸다.
  useLayoutEffect(() => {
    if (!searchOpen) onConditionsChange(filledConditions(filter));
  }, [searchOpen, filter, onConditionsChange]);
  /** 마지막으로 조회한 조건 — 쪽 넘기기·처리 뒤 다시 조회는 이 조건을 쓴다. */
  const appliedRef = useRef<LegacyFilter>(EMPTY_FILTER);
  /** 화면 쪽 번호(0부터). 서버에는 1을 더해 보낸다. */
  const [page, setPage] = useState(0);
  const [rows, setRows] = useState<LegacyColRow[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [stateCounts, setStateCounts] = useState<SearchResult["stateCounts"]>({});
  const [srcSystems, setSrcSystems] = useState<string[]>(DEFAULT_SRC_SYSTEMS);
  const [uploadModal, setUploadModal] = useState(false);
  const [uploadSys, setUploadSys] = useState("");
  const [tblGroups, setTblGroups] = useState<SearchResult["tblGroups"]>([]);
  const [listLoading, setListLoading] = useState(false);
  /** 목록에서 체크한 컬럼명 — [컬럼 등록 대상으로]·[대상에서 빼기]. 조회하면 비운다. */
  const [listChecked, setListChecked] = useState<string[]>([]);

  // ── 고른 컬럼·관련 테이블·상세 ────────────────────────────────────────
  const [selected, setSelected] = useState<string | null>(null);
  /** 고른 목록 행(등록 대상 표시는 view 에 없어 이 행에서 읽는다). 다시 조회하면 새 행으로 바꾼다. */
  const [selectedRow, setSelectedRow] = useState<LegacyColRow | null>(null);
  /** 낱말별 유사도. 실패해도 상세는 그대로 보인다(simFailed). */
  const [sim, setSim] = useState<TokenSimResult | null>(null);
  const [simFailed, setSimFailed] = useState(false);
  const mapRef = useRef<LegacyMapPartHandle>(null);
  const [tblFilter, setTblFilter] = useState<TableFilter>("ALL");
  const [tables, setTables] = useState<LegacyTableRow[]>([]);
  const [tblCounts, setTblCounts] = useState<TablesResult["counts"] | null>(null);
  const [checkedIds, setCheckedIds] = useState<number[]>([]);
  /** 관련 테이블의 원천 시스템별 수 — 「전체」 필터로 받은 행에서 센다(필터를 바꿔도 유지). */
  const [srcCounts, setSrcCounts] = useState<Record<string, number> | null>(null);
  /** 컬럼명 전체로 맵핑할 때 대상 행 수(제외·보류 뺌) — 「전체」 필터로 받은 행에서 센다. */
  const [mappableCnt, setMappableCnt] = useState<number | null>(null);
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

  const fail = useCallback(
    (e: unknown) => showMessage({ title: "오류", message: errorText(e), alertType: "error" }),
    [showMessage],
  );

  // 한 쪽 행 수 — 화면 안에서만 기억(바꾸면 1쪽부터 다시 조회)
  const [pageSize, setPageSize] = useState(PAGE_SIZE);
  const pageSizeRef = useRef(PAGE_SIZE);

  const doSearch = useCallback(
    (nextPage: number, f: LegacyFilter) =>
      run("list", async () => {
        setListLoading(true);
        try {
          const res = await searchLegacy(toSearchParams(f, nextPage, pageSizeRef.current));
          appliedRef.current = f;
          setPage(nextPage);
          setRows(res.rows ?? []);
          setListChecked([]);
          setSelectedRow((cur) => (cur ? ((res.rows ?? []).find((r) => r.columnName === cur.columnName) ?? cur) : cur));
          setTotalCount(res.totalCount ?? 0);
          setStateCounts(res.stateCounts ?? {});
          setTblGroups(res.tblGroups ?? []);
          if (res.srcSystems) setSrcSystems(res.srcSystems.map((s) => s.srcSys));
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

  /** [낱말로 자르기] 끝 — 알리고 목록을 다시 읽는다. */
  const onWordCutDone = useCallback(
    (r: WordCutResult) => {
      setWordCutOpen(false);
      showMessage({ message: wordCutMessage(r), alertType: "success", toast: true });
      void refreshList();
    },
    [refreshList, showMessage],
  );

  const openDetail = useCallback(
    async (columnName: string, tf: TableFilter) => {
      const seq = ++detailSeq.current;
      // 관련 테이블과 상세는 서로 기다리지 않는다(가이드 R12).
      // 낱말별 유사도(tokenSim)는 실패해도 알림 없이 칩만 보인다 — 카드가 깨지지 않게 한다.
      const [t, v, sm] = await Promise.allSettled([loadTables(columnName, tf), viewLegacy(columnName), tokenSim(columnName)]);
      if (seq !== detailSeq.current || !aliveRef.current) return;
      setSim(sm.status === "fulfilled" ? sm.value : null);
      setSimFailed(sm.status === "rejected");
      if (t.status === "fulfilled") {
        setTables(t.value.rows ?? []);
        if (tf === "ALL") {
          setSrcCounts(countBySrcSys(t.value.rows ?? []));
          setMappableCnt((t.value.rows ?? []).filter(isMappable).length);
        }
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
      setSelectedRow(row as unknown as LegacyColRow);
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
      ...PROC_STATS.map((s) => ({
        key: s,
        label: s === "TERM_WAIT" ? termWaitLabel(PROC_STAT_LABEL[s], counts[s], counts[TERM_WAIT_SAVED]) : withCount(PROC_STAT_LABEL[s], counts[s]),
      })),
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
      const srcSys = uploadSys.trim().toUpperCase();
      void run("upload", async () => {
        try {
          const res = await sendFile(file, checkLegacyHeader, (chunk, headers, loadId, last) =>
            uploadChunk({ ...(loadId != null ? { loadId } : {}), fileName: file.name, headers, rows: chunk, last, ...(srcSys ? { srcSys } : {}) }),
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
    [doSearch, fail, run, sendFile, showMessage, uploadSys],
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

  // ── 용어 대조 실행(B-005, 2026-12-22) — 목록에서 체크한 컬럼명이 있으면 그 행만, 없으면 확인 창 뒤 전체 ──
  useEffect(() => {
    onListCheckedChange?.(listChecked.length);
  }, [listChecked.length, onListCheckedChange]);

  const runCheckedSplit = useCallback(
    (names: string[]) =>
      run("split", async () => {
        setProgress({ label: `용어 대조 — 체크한 컬럼 ${names.length.toLocaleString()}개`, status: "running" });
        try {
          const res = await splitChecked(names);
          setProgress(null);
          if (!aliveRef.current) return;
          showMessage({ message: checkedSplitMessage(names.length, res), alertType: "success" });
          await refreshList();
        } catch (e) {
          setProgress(null);
          fail(e);
        }
      }),
    [fail, refreshList, run, showMessage],
  );

  const startSplit = useCallback(() => {
    if (listChecked.length > 0) {
      void runCheckedSplit([...listChecked]);
      return;
    }
    void run("splitCount", async () => {
      try {
        const n = await splitTargetRows();
        if (!aliveRef.current) return;
        showMessage({ title: "용어 대조 실행", message: splitAllConfirmText(n), alertType: "confirm", onConfirm: () => void runBatch("split") });
      } catch (e) {
        fail(e);
      }
    });
  }, [fail, listChecked, run, runBatch, runCheckedSplit, showMessage]);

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
      mapStat: listMapCell(r).label,
      regTarget: regTargetCell(r.regTarget).label,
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
        { key: "mapStat", header: "맵핑", width: 12 },
        { key: "regTarget", header: "대상", width: 12 },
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
      pickUpload: () => {
        setUploadSys("");
        setUploadModal(true);
      },
      pickType: () => setTypeModal(true),
      clean: () => void runBatch("clean"),
      split: startSplit,
    }),
    [handleSearch, runBatch, startSplit],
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

  // ── 사람 맵핑(LegacyMapPart) — 확인 → mapSave → (같은 물리명이면 강제 맵핑 확인 → force) → 다시 조회 ─────
  const refreshAfterMap = useCallback(
    async (columnName: string) => {
      await refreshList();
      await openDetail(columnName, tblFilter);
    },
    [openDetail, refreshList, tblFilter],
  );

  const handleMapSave = useCallback(
    (plan: MapSavePlan) => {
      const v = view;
      if (!v) return;
      const columnName = v.columnName;
      const ids = [...checkedIds];
      const send = (force: boolean) =>
        void run("mapSave", async () => {
          try {
            const res = await mapSave(mapSaveParams(plan.scope, ids, columnName, plan.target, force));
            const warn = res.colId == null ? (res.warnings ?? [])[0] : undefined;
            showMessage({ message: res.colId == null ? stageMessage(res, plan.label) : mapSaveMessage(res, plan.name), alertType: "success", toast: true });
            await refreshAfterMap(columnName);
            if (warn) {
              // 담았지만 같은 물리명·다른 논리명 사전 컬럼이 있다(MDM019) — 그 컬럼에 바로 이을지 묻는다.
              showMessage({ title: "같은 물리명 사전 컬럼", message: `${warn.message}\n${forceConfirmText(plan.phys)}`, alertType: "confirm", onConfirm: () => send(true) });
            }
          } catch (e) {
            if (!force && plan.typed && isPhysConflict(e)) {
              showMessage({
                title: "강제 맵핑",
                message: `${errorText(e)}\n${forceConfirmText(plan.phys)}`,
                alertType: "confirm",
                onConfirm: () => send(true),
              });
              return;
            }
            const hint = plan.typed && plan.placeholder ? `\n${PLACEHOLDER_HINT}` : "";
            showMessage({ title: "오류", message: errorText(e) + hint, alertType: "error" });
          }
        });
      const scopeLine = `대상: ${plan.scope === "checked" ? "관련 테이블에서 체크한 행" : `${columnName} 전체(제외·보류 빼고)`} ${plan.count.toLocaleString()}행`;
      if (plan.stage) {
        const lines = [
          `새 이름: ${plan.label}`,
          scopeLine,
          STAGE_HELP,
          ...(plan.remaps.length > 0 ? ["", "풀리는 맵핑(초안):", ...plan.remaps.map((l) => `- ${l}`)] : []),
        ];
        showMessage({ title: "컬럼 등록 대상으로", message: lines.join("\n"), alertType: "confirm", onConfirm: () => send(false) });
        return;
      }
      const lines = [`사전 컬럼: ${plan.label}`, scopeLine, ...(plan.remaps.length > 0 ? ["", "바뀌는 맵핑:", ...plan.remaps.map((l) => `- ${l}`)] : [])];
      showMessage({ title: "맵핑 등록", message: lines.join("\n"), alertType: "confirm", onConfirm: () => send(false) });
    },
    [checkedIds, refreshAfterMap, run, showMessage, view],
  );

  const handleMapCancel = useCallback(
    (plan: MapCancelPlan) => {
      const v = view;
      if (!v) return;
      const columnName = v.columnName;
      const ids = [...checkedIds];
      const target = plan.scope === "checked" ? "관련 테이블에서 체크한 행" : `${columnName} 전체`;
      showMessage({
        title: "맵핑 해제",
        message: `${target}의 맵핑 ${plan.count.toLocaleString()}행을 해제할까요?`,
        alertType: "confirm",
        onConfirm: () =>
          void run("mapCancel", async () => {
            try {
              const res = await mapCancel(mapScopeParams(plan.scope, ids, columnName));
              showMessage({ message: mapCancelMessage(res), alertType: "success", toast: true });
              await refreshAfterMap(columnName);
            } catch (e) {
              fail(e);
            }
          }),
      });
    },
    [checkedIds, fail, refreshAfterMap, run, showMessage, view],
  );

  // ── 컬럼 등록 대상(B-008) · 용어 대상으로(candAdd) · 등록 판정 단추 ─────
  const handleTarget = useCallback(
    (kind: "add" | "remove", params: TargetParams) =>
      void run("target", async () => {
        try {
          const n = kind === "add" ? (await targetAdd(params)).added : (await targetRemove(params)).removed;
          showMessage({ message: targetMessage(kind, n ?? 0), alertType: "success", toast: true });
          await refreshList();
          if (selected) await openDetail(selected, tblFilter);
        } catch (e) {
          fail(e);
        }
      }),
    [fail, openDetail, refreshList, run, selected, showMessage, tblFilter],
  );

  const handleCandAdd = useCallback(
    (words: string[]) => {
      const v = view;
      if (!v?.found || words.length === 0) return;
      const lgcColIds = v.descs.flatMap((d) => d.lgcColIds);
      void run("candAdd", async () => {
        try {
          await candAdd({ words, lgcColIds });
          showMessage({ message: `${words.map((w) => `「${w}」`).join(", ")}을(를) 용어 대상으로 올렸습니다`, alertType: "success", toast: true });
          await openDetail(v.columnName, tblFilter);
        } catch (e) {
          fail(e);
        }
      });
    },
    [fail, openDetail, run, showMessage, tblFilter, view],
  );

  const handleJudgeAction = useCallback((a: JudgeAction) => {
    const m = mapRef.current;
    if (!m) return;
    if (a.kind === "fill") m.fill(a.logical, a.phys);
    else if (a.kind === "pick") m.pick({ colId: a.colId, columnName: a.columnName, physName: a.physName });
    else if (a.kind === "dict") m.openDict();
  }, []);

  const tableRows = useMemo(
    () =>
      tables.map((t) => ({
        ...t,
        checks: [tableChecks(t), t.procStat === "HOLD" ? "보류" : t.procStat === "EXCLUDED" ? "제외" : ""].filter(Boolean).join(" · "),
        unknownWords: rowUnknownWords(t, view?.descs),
      })),
    [tables, view?.descs],
  );
  const noTblCheck = checkedIds.length === 0;
  const noListCheck = listChecked.length === 0;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const srcText = srcSysBreakdownText(srcCounts);
  const tblTotal = tblCounts?.ALL ?? tables.length;

  return (
    <>
      <div data-testid="lgc-flow" style={FLOW}>
        <strong>작업 흐름</strong>
        <span>
          <b style={STEP}>①</b> 목록에서 체크 → [컬럼 등록 대상으로]
        </span>
        <span>
          <b style={STEP}>②</b> 「등록 대상」 탭에서 새 이름을 고치거나 사전 컬럼을 고름
        </span>
        <span>
          <b style={STEP}>③</b> [일괄 등록] → 맵핑 가안 저장
        </span>
        <span>
          <b style={STEP}>④</b> 변환 규칙에서 확정
        </span>
        <span style={{ color: "var(--color-text-secondary)" }}>한 컬럼만 바로 맵핑할 때는 오른쪽 「맵핑」 칸 사용</span>
      </div>

      <SearchFold id={searchFoldId} open={searchOpen}>
        <SearchArea onSearch={handleSearch} autoSearch>
          <SearchField label="원천 시스템" defaultKey="srcSys" type="select" options={srcSysOptions(srcSystems, filter.srcSys)} value={filter.srcSys} onChange={(v) => setField("srcSys", v)} />
          <SearchField label="테이블 묶음" defaultKey="tblGrp" type="select" options={tblGroupOptions} value={filter.tblGrp} onChange={(v) => setField("tblGrp", v)} />
          <SearchField label="테이블명" defaultKey="tableName" type="text" placeholder="TB_M47_…" value={filter.tableName} onChange={(v) => setField("tableName", v)} />
          <SearchField label="컬럼명·설명" defaultKey="keyword" type="text" placeholder="ABS_ 또는 탈지" value={filter.keyword} onChange={(v) => setField("keyword", v)} />
          <SearchField label="분해 결과" defaultKey="splitFilter" type="select" options={SPLIT_FILTER_OPTIONS} value={filter.splitFilter} onChange={(v) => setField("splitFilter", v as LegacyFilter["splitFilter"])} />
          <SearchField label="등록 대상" defaultKey="regTarget" type="select" options={REG_TARGET_OPTIONS} value={filter.regTarget} onChange={(v) => setField("regTarget", v as LegacyFilter["regTarget"])} />
          <SearchField label="맵핑" defaultKey="mapStat" type="select" options={MAP_FILTER_OPTIONS} value={filter.mapStat} onChange={(v) => setField("mapStat", v as LegacyFilter["mapStat"])} />
        </SearchArea>
      </SearchFold>

      <div style={{ padding: "0 10px", display: "flex", flexWrap: "wrap", gap: "var(--spacing-sm)", alignItems: "center" }}>
        <div style={{ flex: "1 1 480px", minWidth: 0 }}>
          <Tabs title="상태" items={statusTabs} activeKey={filter.status === "" ? ALL_TAB : filter.status} onChange={handleStatusTab} />
        </div>
        <div data-testid="lgc-tab-buttons" style={{ display: "flex", flexWrap: "wrap", gap: "var(--spacing-xs)", marginLeft: "auto" }}>
          <Button
            size="sm"
            variant="primary"
            aiPress="never"
            disabled={busy || noListCheck || !canTargetAdd}
            onClick={() => handleTarget("add", { columnNames: [...listChecked] })}
          >
            {`컬럼 등록 대상으로 ${listChecked.length.toLocaleString()}`}
          </Button>
          <Button size="sm" aiPress="never" disabled={busy || noListCheck || !canTargetRemove} onClick={() => handleTarget("remove", { columnNames: [...listChecked] })}>
            대상에서 빼기
          </Button>
          <Button size="sm" disabled={busy || noTblCheck || !canHold} title="관련 테이블에서 체크한 행" onClick={() => openStatModal("hold")}>
            보류
          </Button>
          <Button size="sm" disabled={busy || noTblCheck || !canExclude} title="관련 테이블에서 체크한 행" onClick={() => openStatModal("exclude")}>
            제외
          </Button>
          <Button size="sm" disabled={busy || noTblCheck || !canRelease} title="관련 테이블에서 체크한 행" onClick={() => openStatModal("release")}>
            되돌리기
          </Button>
          <Button size="sm" disabled={busy || !canWordCut} title="모든 설명에서 낱말 하나를 한 번에 잘라 냄" onClick={() => setWordCutOpen(true)}>
            낱말로 자르기
          </Button>
          <Button size="sm" disabled={busy || !canWordCut} title="따로 잘린 낱말(상 + 하차)을 한 낱말로 붙임" onClick={() => setWordMergeOpen(true)}>
            낱말 합치기
          </Button>
          <Button size="sm" disabled={busy} onClick={() => void exportList()}>
            엑셀 내려받기
          </Button>
        </div>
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

      {/* 배치 — 왼쪽: 컬럼 목록(전체 높이) | 오른쪽: 위 「선택한 컬럼」 상세 · 아래 「관련 테이블」. 배치가 바뀌어 저장 키도 새로 둔다. */}
      <ContentBody root resizable storageKey="mdm.dma.lgcColMng.v3">
        <ContentPanel>
          <GridPanel title="컬럼 — 컬럼명 하나에 한 행" count={totalCount} serverPaged>
            <AgDataGrid
              gridId="legacyList"
              columnSizing="fit"
              columns={LIST_COLUMNS}
              data={rows as unknown as Record<string, unknown>[]}
              rowKey="columnName"
              personalize={{ sort: false }}
              selectable
              multiSelect
              selectedRows={listChecked}
              onRowSelect={(ids) => setListChecked(ids.map(String))}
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
            pageSize={pageSize}
            pageSizeOptions={LEGACY_PAGE_SIZE_OPTIONS}
            onPageSizeChange={(size) => {
              pageSizeRef.current = size;
              setPageSize(size);
              void doSearch(0, appliedRef.current);
            }}
          />
        </ContentPanel>
        <ContentBody direction="column" resizable storageKey="mdm.dma.lgcColMng.v3.right" width="50%">
          <ContentPanel height="55%">
            <LegacyDetail
              view={view}
              regTarget={selectedRow?.columnName === view?.columnName ? selectedRow?.regTarget : null}
              sim={sim}
              simFailed={simFailed}
              canEditClean={canEditClean}
              canCleanSuggest={canCleanSuggest}
              canCandAdd={canCandAdd}
              busy={busy}
              onSaveClean={handleSaveClean}
              onCandAdd={handleCandAdd}
              onOpenCand={onOpenCand}
              onJudgeAction={handleJudgeAction}
              mapPart={
                view?.found ? (
                  <LegacyMapPart
                    ref={mapRef}
                    view={view}
                    tables={tables}
                    checkedIds={checkedIds}
                    mappableCnt={mappableCnt}
                    canSave={canMapSave}
                    canCancel={canMapCancel}
                    canTarget={canTargetAdd}
                    busy={busy}
                    onSave={handleMapSave}
                    onCancel={handleMapCancel}
                    onTarget={(params) => handleTarget("add", params)}
                  />
                ) : null
              }
            />
          </ContentPanel>
          <ContentPanel>
            <GridPanel
              title={selected ? `관련 테이블 — ${selected} 을 쓰는 테이블 ${tblTotal.toLocaleString()}개` : "관련 테이블"}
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
        open={uploadModal}
        title="엑셀 올리기"
        size="sm"
        onClose={() => setUploadModal(false)}
        footer={
          <>
            <Button onClick={() => setUploadModal(false)}>취소</Button>
            <Button
              variant="primary"
              disabled={checkSrcSysName(uploadSys) != null}
              onClick={() => {
                setUploadModal(false);
                uploadInputRef.current?.click();
              }}
            >
              파일 고르기
            </Button>
          </>
        }
      >
        <p style={{ margin: "0 0 var(--spacing-sm)" }}>
          원천 시스템 이름을 입력하세요. 예: ERP, QMS. 비워 두면 스키마 이름으로 정합니다(MES, APS, DMES, 그 밖은 ETC).
        </p>
        <Input value={uploadSys} onChange={setUploadSys} aria-label="원천 시스템 이름" placeholder="ERP" />
        {checkSrcSysName(uploadSys) && <p style={{ margin: "var(--spacing-xs) 0 0", color: "var(--color-danger)" }}>{checkSrcSysName(uploadSys)}</p>}
      </Modal>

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

      <WordCutModal
        mode="merge"
        open={wordMergeOpen}
        initialWord=""
        canRun={canWordCut}
        onClose={() => setWordMergeOpen(false)}
        onDone={(r) => {
          setWordMergeOpen(false);
          onWordCutDone(r);
        }}
        onError={fail}
      />
      <WordCutModal
        open={wordCutOpen}
        initialWord={wordCutDefault(filter.keyword)}
        canRun={canWordCut}
        onClose={() => setWordCutOpen(false)}
        onDone={onWordCutDone}
        onError={fail}
      />
    </>
  );
});
