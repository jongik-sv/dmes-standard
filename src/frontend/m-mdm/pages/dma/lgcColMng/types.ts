/**
 * lgcColMng(기존 컬럼 관리) 타입·상수. 정본: docs/mdm/screens/lgcColMng/lgcColMng_기능설계서.md.
 *
 * ── 서버 계약 ─────────────────────────────────────────────────────────────────
 * P1(탭 ①) 동작은 BE `LgcColMngService`(브랜치 jongik-sv/legacy-column-migration, lgcColMng.bpmn)와 맞췄다.
 * - 모든 입력은 params 에 싣는다(행 목록·ID 목록 포함, grid 아님). 응답은 data.result, 업무 오류는 HTTP 200 + meta.success=false.
 * - 쪽 번호는 1부터(`page`), 한 쪽 행 수는 `pageSize`(기본 200).
 * - 설명 경계 제안(LLM, §7.1 5단계)은 BE 가 없어 화면이 호출하지 않는다. 탭 ②·③ 동작은 아직 BE 에 없다. 그 타입은 기능설계서 §6.2 를 읽고 정한 가정이며 `ASSUMED` 를 적었다.
 * - 사람 맵핑(`dictSearch`·`mapSave`·`mapCancel`, `tables` 행·`view` 의 맵핑 칸)은 BE 와 같이 만드는 계약이다(2026-12-21 조정자 계약).
 *   그 타입에는 `CONTRACT(map)` 를 적었다. 맵핑은 테이블 행 하나마다 따로 둔다 — 같은 COLUMN_NAME 이라도 테이블마다 다른 사전 컬럼에 이을 수 있다.
 */

import type { ScoreGuide } from "@/score-guide";

// ── 상태 코드 ───────────────────────────────────────────────────────────────

/** 기존 컬럼 처리 상태(`TB_MDM_LGC_COL.PROC_STAT`, 기능설계서 §7.1). 진행 순서대로. */
export const PROC_STATS = ["NEW", "TERM_WAIT", "SPLIT", "NAMED", "RULED", "MIGRATED", "HOLD", "EXCLUDED"] as const;
export type ProcStat = (typeof PROC_STATS)[number];

export const PROC_STAT_LABEL: Record<ProcStat, string> = {
  NEW: "미처리",
  TERM_WAIT: "용어 대기",
  SPLIT: "분해 끝",
  NAMED: "이름 확정",
  RULED: "규칙 확정",
  MIGRATED: "이관 끝",
  HOLD: "보류",
  EXCLUDED: "제외",
};

/** 상태 탭의 「상태 섞임」 값. 같은 COLUMN_NAME 의 테이블끼리 상태가 다른 묶음. */
export const STAT_MIXED = "MIXED";
/** 상태별 수의 덧붙임 키 — 용어 대기 중 「저장만 남음」(서버 LgcColRules.TERM_WAIT_SAVED). */
export const TERM_WAIT_SAVED = "TERM_WAIT_SAVED";

/** 용어 대기 글 — 「저장만 남음」 수가 있으면 「용어 대기 n (저장만 m · 모르는 낱말 k)」. */
export function termWaitLabel(base: string, total: number | undefined, saved: number | undefined): string {
  if (total == null) return base;
  const t = total.toLocaleString();
  if (!saved) return `${base} ${t}`;
  return `${base} ${t} (저장만 ${saved.toLocaleString()} · 모르는 낱말 ${(total - saved).toLocaleString()})`;
}

/** 머리(A-HEAD) 건수 막대에 보이는 상태. */
export const HEAD_STATS: readonly ProcStat[] = ["NEW", "TERM_WAIT", "SPLIT", "NAMED", "HOLD", "EXCLUDED"];

/** 용어 대상 상태(`TB_MDM_TERM_CAND.CAND_STAT`, §7.2). */
export const CAND_STATS = ["NEW", "INFERRED", "CONFIRMED", "REGISTERED", "HOLD", "REJECTED", "SPLIT"] as const;
export type CandStat = (typeof CAND_STATS)[number];

export const CAND_STAT_LABEL: Record<CandStat, string> = {
  NEW: "유추 전",
  INFERRED: "유추됨",
  CONFIRMED: "확인함",
  REGISTERED: "등록 끝",
  HOLD: "보류",
  REJECTED: "반려",
  SPLIT: "나눔",
};

/** 컬럼 사전 대응 결과(G-007·G-304). 대표 물리명이 사전에 있음·없음(새로 만듦)·가안이라 등록 불가. */
export type DictStat = "EXISTS" | "NEW" | "BLOCKED";

export const DICT_STAT_LABEL: Record<DictStat, string> = {
  EXISTS: "있음",
  NEW: "새로 만듦",
  BLOCKED: "등록 불가",
};

/** 분해 엔진 토큰 상태. CANDIDATE 는 이관 분해에서만 나온다(등록 전 용어 대상). */
export type LgcTokenStatus = "MATCHED" | "SYNONYM" | "AMBIGUOUS" | "NO_ABBR" | "UNKNOWN" | "CANDIDATE";

// ── 조회조건(A-FILTER) ─────────────────────────────────────────────────────

/** 원천 시스템(S-001). 빈 값 = 전체. 올릴 때 이름을 적을 수 있어 정해진 목록이 없다(2026-12-22). */
export type SrcSys = string;

/** 분해 결과(S-005). 빈 값 = 전체. */
export type SplitFilter = "" | "TERM_ONLY" | "WITH_CAND" | "UNKNOWN" | "NO_DESC";

export interface LegacyFilter {
  srcSys: SrcSys;
  /** 테이블 묶음(S-002). TB_ 뒤 첫 조각(M47·APS …). 빈 값 = 전체. */
  tblGrp: string;
  /** 테이블명(S-003). 부분 일치. */
  tableName: string;
  /** 컬럼명·설명(S-004). 부분 일치. */
  keyword: string;
  splitFilter: SplitFilter;
  /** 상태 탭(S-006). 빈 값 = 전체. */
  status: "" | ProcStat | typeof STAT_MIXED;
  /** 등록 대상(S-007). Y = 대상 행이 하나라도 있는 컬럼, N = 대상 행이 없는 컬럼. 빈 값 = 전체. */
  regTarget: RegTargetFilter;
  /** 맵핑(S-007). 빈 값 = 전체. ASSUMED — BE `search` 가 아직 이 조건을 받지 않는다(무시됨). 코드는 `targetSearch` 와 같다. */
  mapStat: MapStatFilter;
}

/** 등록 대상 조건. */
export type RegTargetFilter = "" | "Y" | "N";

/** 맵핑 조건 — `targetSearch` 의 맵핑 상태 코드와 같다(UNMAPPED·DRAFT·CONFIRMED·MIXED). */
export type MapStatFilter = "" | "UNMAPPED" | "DRAFT" | "CONFIRMED" | "MIXED";

export const EMPTY_FILTER: LegacyFilter = {
  srcSys: "",
  tblGrp: "",
  tableName: "",
  keyword: "",
  splitFilter: "",
  status: "",
  regTarget: "",
  mapStat: "",
};

export const REG_TARGET_OPTIONS: { value: RegTargetFilter; label: string }[] = [
  { value: "", label: "전체" },
  { value: "Y", label: "대상" },
  { value: "N", label: "대상 아님" },
];

export const MAP_FILTER_OPTIONS: { value: MapStatFilter; label: string }[] = [
  { value: "", label: "전체" },
  { value: "UNMAPPED", label: "맵핑 안 됨" },
  { value: "DRAFT", label: "가안" },
  { value: "CONFIRMED", label: "확정" },
  { value: "MIXED", label: "여러 개" },
];

/** 조회하기 전(응답 `srcSystems` 가 없을 때)의 원천 시스템. */
export const DEFAULT_SRC_SYSTEMS = ["MES", "APS", "DMES"];

export const SPLIT_FILTER_OPTIONS = [
  { value: "", label: "전체" },
  { value: "TERM_ONLY", label: "확정 용어만" },
  { value: "WITH_CAND", label: "검토 전 용어 포함" },
  { value: "UNKNOWN", label: "모르는 낱말 남음" },
  { value: "NO_DESC", label: "설명 없음" },
];

/** 관련 테이블 필터(A-TBL). */
export type TableFilter = "ALL" | "DESC_DIFF" | "TYPE_DIFF" | "EXCL_CAND";

export const TABLE_FILTERS: { value: TableFilter; label: string }[] = [
  { value: "ALL", label: "전체" },
  { value: "DESC_DIFF", label: "설명 다름" },
  { value: "TYPE_DIFF", label: "타입 다름" },
  { value: "EXCL_CAND", label: "제외 후보" },
];

/** 타입 파일 출처(`TYPE_SRC`). 행에 TYPE_SRC 칸이 있으면 그 값이 이긴다. */
export type TypeSrc = "WIKI" | "DB" | "MANUAL";

export const TYPE_SRC_OPTIONS: { value: TypeSrc; label: string }[] = [
  { value: "WIKI", label: "위키 수집" },
  { value: "DB", label: "DB 조회" },
  { value: "MANUAL", label: "직접 입력" },
];

// ── 응답 행 ────────────────────────────────────────────────────────────────

/** 적재 회차(`TB_MDM_LGC_LOAD`). upload·uploadType 응답과 search 의 lastLoads 가 같은 모양이다. */
export interface LoadInfo {
  loadId: number;
  loadKind: "COLUMN" | "TYPE";
  fileName: string | null;
  loadStat: string | null;
  /** 읽은 행 누계. */
  rowCnt: number;
  newCnt: number;
  /** COLUMN = 바뀐 행, TYPE = 타입을 채운 행. */
  chgCnt: number;
  /** 원본에 없어 제외한 행(마지막 묶음 뒤). */
  delCnt: number;
  /** 키 칸이 빈 행(XV-002). */
  skipCnt: number;
  /** 같은 키 행(XV-003, 묶음을 넘어서도 센다). */
  dupCnt: number;
  /** TYPE 만 — 기존 컬럼을 못 찾은 행. */
  missCnt: number;
  /** `yyyy-MM-ddTHH:mm:ss`. */
  loadedAt: string | null;
}

/** 컬럼 목록 한 행(A-LIST, COLUMN_NAME 하나). */
export interface LegacyColRow {
  columnName: string;
  /** 테이블 중 가장 덜 된 상태(G-001). */
  groupStat: ProcStat;
  /** 테이블끼리 상태가 다르면 true. */
  mixed: boolean;
  tableCnt: number;
  /** 설명 종류 수. 2 이상이면 「설명 n개」. */
  descCnt: number;
  /** 대표 설명 원문. */
  comments: string | null;
  /** 대표 다듬은 설명. */
  cleanCmt: string | null;
  /** 대표 새 논리명(분해 토큰 사이를 띄운 설명, G-004). */
  propLogical: string | null;
  propPhys: string | null;
  /** 새 물리명 종류 수. 2 이상이면 「여러 개(n)」. */
  physCnt: number;
  placeholder: boolean;
  /** 최빈 타입(길이 포함). */
  typeText: string | null;
  /** 타입 종류 수. 화면은 최빈 타입만 보인다. */
  typeCnt: number;
  exclCandCnt: number;
  dictStat: DictStat | null;
  /** 맵핑한 행 수. */
  mappedCnt?: number;
  /** 맵핑한 서로 다른 사전 컬럼 수. 2 이상이면 「여러 개」. */
  mapColCnt?: number;
  mapMulti?: boolean;
  /** 사전 컬럼이 하나뿐일 때 그 ID·논리명·물리명. */
  mapColId?: number | null;
  mapColName?: string | null;
  mapColPhys?: string | null;
  /** ASSUMED — 묶음 맵핑 상태(`targetSearch` 와 같은 코드). BE `search` 행에는 아직 없다. 없으면 화면이 다른 칸으로 정한다(helpers `listMapCell`). */
  mapStat?: "DRAFT" | "CONFIRMED" | "MIXED" | null;
  /** 등록 대상 — Y = 모든 행, PART = 일부 행, N = 없음. */
  regTarget?: RegTarget;
  /** ASSUMED(BE 추가 중) — 대표 설명의 분해 낱말. 모르는 낱말 표시에 쓴다. */
  tokens?: MarkToken[];
  /** ASSUMED(BE 추가 중) — 대표 설명에서 용어 사전에 없는 낱말. tokens 가 없을 때 쓴다. */
  unknownWords?: string[];
}

/** 모르는 낱말 표시에 쓰는 토큰 모양(분해 토큰의 일부). */
export interface MarkToken {
  surface: string;
  status: LgcTokenStatus | string;
  numeric?: boolean;
}

/** 컬럼 등록 대상 표시(search 행 `regTarget`). */
export type RegTarget = "Y" | "N" | "PART";

/** `search` 응답. */
export interface SearchResult {
  rows: LegacyColRow[];
  totalCount: number;
  page: number;
  pageSize: number;
  /** 상태 탭 건수(COLUMN_NAME 묶음 수). 키 = ALL·상태 코드·MIXED. */
  /** 상태별 컬럼명 수. `TERM_WAIT_SAVED` = 용어 대기 중 남은 낱말이 모두 확인함(저장)이라 등록만 하면 되는 수(2026-12-22). */
  stateCounts: Partial<Record<"ALL" | ProcStat | typeof STAT_MIXED | typeof TERM_WAIT_SAVED, number>>;
  /** 상태별 행 수(테이블·컬럼 행). */
  rowStateCounts?: Partial<Record<string, number>>;
  /** 지금 올라온 원천 시스템과 행 수 — 조회 조건 콤보 값. 옛 응답에는 없다. */
  srcSystems?: { srcSys: string; rowCnt: number }[];
  tblGroups: { tblGrp: string; tableCnt: number; rowCnt: number }[];
  lastLoads: { COLUMN: LoadInfo | null; TYPE: LoadInfo | null };
}

/** 관련 테이블 한 행(A-TBL, 테이블·컬럼 한 행). */
export interface LegacyTableRow {
  lgcColId: number;
  srcSys: string;
  owner: string;
  tableName: string;
  tblGrp: string | null;
  comments: string | null;
  cleanCmt: string | null;
  cleanEdited: boolean;
  cleanDone: boolean;
  dataType: string | null;
  dataLen: number | null;
  dataScale: number | null;
  /** 길이까지 붙인 타입(예: `VARCHAR2(20)`). */
  typeText: string | null;
  nullYn: string | null;
  pkSeq: number | null;
  typeSrc: string | null;
  procStat: ProcStat;
  splitDone: boolean;
  propLogical: string | null;
  propPhys: string | null;
  placeholder: boolean;
  exclCand: boolean;
  exclRsn: string | null;
  memo: string | null;
  loadId: number;
  descDiff: boolean;
  typeDiff: boolean;
  /** CONTRACT(map) — 이 행이 이어진 사전 컬럼 ID. 맵핑 전이면 null. */
  colId?: number | null;
  /** CONTRACT(map) — 이어진 사전 컬럼 논리명. */
  colName?: string | null;
  /** CONTRACT(map) — 이어진 사전 컬럼 물리명. */
  colPhys?: string | null;
  /** CONTRACT(map) — 맵핑 상태. null = 맵핑 없음. */
  mapStat?: MapStat | null;
  /** CONTRACT(map) — 맵핑이 쓰는 변환 규칙 ID. */
  mapRuleId?: number | null;
}

/** `tables` 응답. */
export interface TablesResult {
  columnName: string;
  repDesc: string | null;
  repType: string | null;
  counts: Partial<Record<TableFilter, number>>;
  rows: LegacyTableRow[];
}

/** 분해 토큰(SPLIT_JSON.tokens 한 개, D-003). */
export interface SplitToken {
  seq: number;
  surface: string;
  word: string | null;
  status: LgcTokenStatus;
  via: string | null;
  termId: number | null;
  termName: string | null;
  abbr: string | null;
  /** 용어 대상 ID. P1 은 늘 null. */
  candId: number | null;
  /** 숫자 토큰(1·2 …)이면 true. 모르는 낱말로 치지 않는다. */
  numeric: boolean;
}

/** 분해 결과(SPLIT_JSON). 설명이 없으면 기존 물리명을 역분해(REVERSE)한 가안이다. */
export interface SplitJson {
  mode: "FORWARD" | "REVERSE";
  input: string | null;
  logical: string | null;
  phys: string | null;
  placeholder: boolean;
  tokens: SplitToken[];
}

/** 같은 다듬은 설명 묶음(view.descs 한 개). */
export interface DescGroup {
  cleanCmt: string | null;
  comments: string | null;
  cleanEdited: boolean;
  cleanRules: unknown;
  rowCnt: number;
  lgcColIds: number[];
  /** 설명 열쇠 — 다듬은 설명, 없으면 원문(관련 테이블 행과 맞출 때 쓴다). */
  descKey?: string | null;
  /** `OWNER.TABLE_NAME` 목록. */
  tables: string[];
  procStat: ProcStat;
  propLogical: string | null;
  propPhys: string | null;
  placeholder: boolean;
  split: SplitJson | null;
}

/** 참고 사전 항목(D-005). */
export interface RefEntry {
  refId: number;
  srcName: string | null;
  word: string;
  engName: string | null;
  abbr: string | null;
  category: string | null;
  classWord: boolean;
  synonyms: string | null;
}

/** 분해 낱말 중 용어 대상이 있는 낱말(`view.candWords` 한 개). */
export interface CandWord {
  word: string;
  candId: number;
  candStat: CandStat | string | null;
}

/** `view` 응답(A-DETAIL). 없는 COLUMN_NAME 이면 found=false 이고 descs·refs 만 빈 배열로 온다. */
export interface ViewResult {
  columnName: string;
  found: boolean;
  tableCnt?: number;
  descCnt?: number;
  groupStat?: ProcStat;
  mixed?: boolean;
  typeText?: string | null;
  /** 대표 설명 묶음(행 수가 가장 많은 descs[0]). */
  rep?: DescGroup;
  descs: DescGroup[];
  refs: RefEntry[];
  /** 분해 낱말의 용어 대상 상태 — 등록 판정이 확인함 낱말과 모르는 낱말을 나누는 데 쓴다. */
  candWords?: CandWord[];
  /** 다음 할 일 한 줄(D-006). */
  nextAction?: string;
  dictStat?: DictStat | null;
  /** CONTRACT(map) — 이 COLUMN_NAME 의 테이블 행별 맵핑. 맵핑이 없는 행도 온다(colId 등 null). */
  maps?: MapEntry[];
  /** 맵핑한 행 수·서로 다른 사전 컬럼 수. */
  mappedCnt?: number;
  mapColCnt?: number;
  mapMulti?: boolean;
  /** CONTRACT(map) — 맵핑 입력 칸에 먼저 채울 새 논리명·물리명. */
  suggest?: MapSuggest | null;
  /** 사람 지정 이름 — 탭 ① 에서 새 이름으로 담은 이름. 없으면 null. */
  regName?: RegName | null;
}

// ── 사람 맵핑(CONTRACT(map)) ─────────────────────────────────────────────────

/** 맵핑 상태. DRAFT = 가안(사람·자동이 등록, 바꿀 수 있음), CONFIRMED = 확정(서버가 바꾸기를 막음). */
export type MapStat = "DRAFT" | "CONFIRMED";

export const MAP_STAT_LABEL: Record<MapStat, string> = { DRAFT: "가안", CONFIRMED: "확정" };

/** `view.maps` 한 개 — 테이블 행 하나의 맵핑. */
export interface MapEntry {
  lgcColId: number;
  owner: string;
  tableName: string;
  /** 행 상태 — 제외·보류 행은 「이 컬럼명 전체」 맵핑에서 빠진다. */
  procStat?: ProcStat | null;
  /** 맵핑이 없으면 null. */
  colId: number | null;
  colName: string | null;
  colPhys: string | null;
  mapStat: MapStat | null;
  /** 맵핑한 사전 물리명이 이 행의 가안 물리명과 다른지. */
  propDiff?: boolean;
}

/** `view.suggest` — 분해 결과로 만든 새 이름. 사전에 같은 컬럼이 있으면 dictColId. 모르는 낱말이 남으면 `***` 가 들고 placeholder=true. */
export interface MapSuggest {
  logical: string | null;
  phys: string | null;
  dictColId: number | null;
  placeholder: boolean;
}

/** `dictSearch` 요청. */
export interface DictSearchParams {
  keyword: string;
  limit: number;
}

/** `dictSearch` 응답 한 행 — 컬럼 사전(TB_MDM_COLUMN) 한 컬럼. */
export interface DictColRow {
  colId: number;
  columnName: string;
  physName: string;
  domainId: number | null;
  domainName: string | null;
  dataType: string | null;
  length: number | null;
  scale: number | null;
}

/** 맵핑 대상 사전 컬럼 — 있는 컬럼(colId) 또는 새로 만들 이름(logical·phys). */
export type MapTarget = { colId: number } | { logical: string; phys: string };

/**
 * `mapSave` 요청. lgcColIds 를 주면 그 행만, 비우고 columnName 을 주면 그 컬럼명의 제외·보류 아닌 행 전부.
 * force=true 면 같은 물리명·다른 논리명 컬럼이 이미 있어도 그 컬럼에 맵핑한다(사람 강제 맵핑).
 */
export interface MapSaveParams {
  lgcColIds?: number[];
  columnName?: string;
  target: MapTarget;
  force?: boolean;
}

/** `mapSave` 경고 — 새 이름을 담았지만 같은 물리명·다른 논리명 사전 컬럼이 있음(MDM019). */
export interface MapSaveWarning {
  code: string;
  message: string;
  dictColId?: number | null;
  dictName?: string | null;
}

/**
 * `mapSave` 응답. 있는 사전 컬럼에 바로 이으면 colId·mapped. 새 이름이면 사전 컬럼을 만들지 않고 등록 대상에 담는다
 * (colId null, staged = 담은 행 수, regLogical·regPhys = 담은 이름, warnings = MDM019 경고). created 는 탭 ③ 등록에서만 true.
 */
export interface MapSaveResult {
  colId: number | null;
  created: boolean;
  mapped: number;
  staged?: number;
  regLogical?: string | null;
  regPhys?: string | null;
  warnings?: MapSaveWarning[];
}

/** `view.regName` — 등록 대상에 새 이름과 함께 담은 행의 가장 많은 이름(사람 지정 이름, mdm V27). */
export interface RegName {
  logical: string | null;
  phys: string;
  rowCnt: number;
}

/** `mapCancel` 요청. 대상 고르는 법은 mapSave 와 같다. */
export interface MapCancelParams {
  lgcColIds?: number[];
  columnName?: string;
}

/** `mapCancel` 응답. */
export interface MapCancelResult {
  canceled: number;
}

/** `mapSave` 가 「같은 물리명에 다른 논리명 컬럼이 이미 있음」(force 없음)으로 거부할 때의 오류 코드(BE `COLUMN_DUPLICATED`). */
export const MAP_PHYS_CONFLICT_CODE = "MDM019";

// ── 등록 대상·낱말 유사도 ─────────────────────────────────────────────────

/** `candAdd` 요청 — 낱말을 용어 대상으로 올린다(이 컬럼의 행을 출처로). ASSUMED(P2 BE 진행 중). */
export interface CandAddParams {
  words: string[];
  lgcColIds: number[];
}

/** `candAdd` 응답. ASSUMED — 새로 올린 낱말 수. */
export interface CandAddResult {
  added?: number;
}

/** `targetAdd`·`targetRemove` 요청 — 두 목록을 합친다. */
export interface TargetParams {
  columnNames?: string[];
  lgcColIds?: number[];
}

/** `targetAdd` 응답 — 넣은 행 수(제외·보류·이미 대상인 행은 건너뜀). */
export interface TargetAddResult {
  added: number;
}

/** `targetRemove` 응답 — 뺀 행 수. */
export interface TargetRemoveResult {
  removed: number;
}

/** `tokenSim` 후보 한 개. */
export interface SimCandidate {
  termId: number;
  termName: string;
  abbr: string | null;
  score: number;
}

/** `tokenSim` 낱말 한 개. matchScore = 고른 용어와의 유사도(용어가 없거나 인코더가 꺼지면 null). */
export interface SimToken {
  seq: number;
  surface: string;
  status: LgcTokenStatus | string;
  termId: number | null;
  termName: string | null;
  abbr: string | null;
  matchScore: number | null;
  candidates: SimCandidate[];
  /** ASSUMED — 이 낱말의 용어 대상 상태(BE 가 싣게 되면 칩에 보인다). */
  candStat?: CandStat | null;
}

/** `tokenSim` 응답. 인코더가 꺼지면 encoderEnabled=false, 후보는 빈 배열. */
export interface TokenSimResult {
  columnName?: string;
  cleanCmt?: string | null;
  tokens: SimToken[];
  encoderEnabled: boolean;
  model: string | null;
  /** 지금 모델의 점수 기준. 없으면 KURE-v1 기준. */
  scoreGuide?: Partial<ScoreGuide> | null;
}

// ── 요청·응답 ──────────────────────────────────────────────────────────────

/** `search` 요청. 빈 조건은 보내지 않는다(서버는 빈 값·ALL 을 전체로 본다). */
export interface SearchParams {
  srcSys?: string;
  tblGrp?: string;
  tableName?: string;
  keyword?: string;
  splitFilter?: Exclude<SplitFilter, "">;
  procStat?: ProcStat | typeof STAT_MIXED;
  regTarget?: "Y" | "N";
  /** ASSUMED — BE `search` 가 아직 받지 않는다. */
  mapStat?: Exclude<MapStatFilter, "">;
  /** 1부터. */
  page: number;
  pageSize: number;
}

/** `upload`·`uploadType` 요청. 행 키는 파일 머리 이름 그대로다(서버가 대문자로 맞춘다). 한 번에 5,000행까지. */
export interface UploadParams {
  /** 첫 묶음은 없다. 앞 응답의 loadId 를 이어 보낸다. */
  loadId?: number;
  fileName: string;
  /** 시트 머리 줄. 서버도 XV-001 을 다시 본다. */
  headers: string[];
  rows: Record<string, unknown>[];
  /** 마지막 묶음이면 true. COLUMN 은 이때 원본에 없는 행을 제외한다. */
  last: boolean;
  /** upload 만. 원천 시스템 이름(ERP 등). 비면 스키마로 정한다. */
  srcSys?: string;
  /** uploadType 만. 비면 DB. */
  typeSrc?: TypeSrc;
}

/** `upload`·`uploadType` 응답 — 회차 누계(LoadInfo) + 이번 묶음 건수. */
export interface UploadResult extends LoadInfo {
  done: boolean;
  chunk: {
    read: number;
    skipCnt: number;
    dupCnt: number;
    /** upload 만. */
    newCnt?: number;
    chgCnt?: number;
    /** uploadType 만. */
    filled?: number;
    missing?: number;
    /** 사람이 넣은 타입(MANUAL)이라 덮지 않은 행. */
    keptManual?: number;
  };
}

/** `clean`·`split` 요청. restart 는 첫 호출만 true(끝난 행도 다시 대상으로 표시). */
export interface BatchParams {
  chunkSize: number;
  restart: boolean;
}

/** `clean`·`split` 응답. */
export interface BatchResult {
  /** 이번 호출에서 처리한 설명 종류 수. */
  processed?: number;
  remaining?: number;
  done?: boolean;
  /** clean 만 — 이번 호출에서 바꾼 행 수. */
  rows?: number;
  /** split 만 — 이번 호출에서 용어 대기·분해 끝이 된 행 수, 새 용어 대상 수(P1 은 0), 다듬기 전이라 건너뛴 수. */
  termWaitRows?: number;
  splitRows?: number;
  newCands?: number;
  notCleaned?: number;
  /** split 체크 실행만(2026-12-22) — 체크한 컬럼명의 행 수, 건너뛴 행 수(상태별 `skipped` + 다듬기 전), 빈 대상 정리 수. */
  checked?: boolean;
  checkedRows?: number;
  skippedRows?: number;
  skipped?: Record<string, number>;
  orphansRemoved?: number;
  /** split `dryRun` — 다시 분해할 행 수(체크가 없으면 전체 미처리·용어 대기·분해 끝 행). */
  targetRows?: number;
}

/** `cleanSuggest` 응답 — 같은 글로 다시 부르면 진행·결과. */
export interface CleanSuggestResult {
  status: "RUNNING" | "DONE" | "FAILED";
  text: string;
  suggestion?: string | null;
  error?: string | null;
  model?: string | null;
}

/** `editClean` 응답. */
export interface EditCleanResult {
  updated: number;
  termWaitRows: number;
  splitRows: number;
  rows: { lgcColId: number; cleanCmt: string | null; procStat: ProcStat; propLogical: string | null; propPhys: string | null; placeholder: boolean }[];
}

/** `hold`·`exclude`·`release` 응답. */
export interface ChangeResult {
  changed: number;
}

// ── 탭 ②·③ 행(다음 단계, 열 정의용) ─────────────────────────────────────────

/** 용어 대상 한 행(A-CAND). ASSUMED. 다음 단계에서 `candSearch` 응답과 맞춘다. */
export interface CandRow {
  candId: number;
  word: string;
  srcKind?: string | null;
  cmtCnt?: number;
  rowCnt?: number;
  candStat: CandStat;
  action?: string | null;
  aiResult?: string | null;
  confidence?: string | null;
  checks?: string | null;
}

/** 대응 목록 한 행(A-MAP). ASSUMED. 다음 단계에서 `mapSearch` 응답과 맞춘다. */
export interface MapRow {
  cleanCmt: string;
  propLogical?: string | null;
  propPhys?: string | null;
  placeholder?: boolean;
  dictStat?: DictStat | null;
  legacyNames?: string | null;
  dataType?: string | null;
  domainName?: string | null;
  nameChange?: string | null;
  checks?: string | null;
}
