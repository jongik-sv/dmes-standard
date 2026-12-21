/**
 * lgcColMng(기존 컬럼 관리) 타입·상수. 정본: docs/mdm/screens/lgcColMng/lgcColMng_기능설계서.md.
 *
 * ── 서버 계약(ASSUMED) ─────────────────────────────────────────────────────────
 * BE(`lgcColMng.bpmn`)는 다른 작업에서 함께 만든다. 아래 「요청·응답」 타입은 기능설계서 §6.2 를 읽고 정한 가정이다.
 * action 이름은 §6.2 와 글자 단위로 같다. 필드 이름·grid 이름·쪽 번호 기준은 BE 가 정해지면 여기 한 곳에서 맞춘다.
 * 가정한 곳에는 `ASSUMED` 를 적었다.
 */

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

/** 상태 탭의 「상태 섞임」 값. 같은 COLUMN_NAME 의 테이블끼리 상태가 다른 행. ASSUMED: 서버 조회 조건 값. */
export const STAT_MIXED = "MIXED";

/** 머리(A-HEAD) 건수 막대에 보이는 상태. */
export const HEAD_STATS: readonly ProcStat[] = ["NEW", "TERM_WAIT", "SPLIT", "NAMED", "HOLD", "EXCLUDED"];

/** 용어 대상 상태(`TB_MDM_TERM_CAND.CAND_STAT`, §7.2). */
export const CAND_STATS = ["NEW", "INFERRED", "CONFIRMED", "REGISTERED", "HOLD", "REJECTED"] as const;
export type CandStat = (typeof CAND_STATS)[number];

export const CAND_STAT_LABEL: Record<CandStat, string> = {
  NEW: "유추 전",
  INFERRED: "유추됨",
  CONFIRMED: "확인함",
  REGISTERED: "등록 끝",
  HOLD: "보류",
  REJECTED: "반려",
};

/** 컬럼 사전 대응 결과(G-007·G-304). ASSUMED: 코드 값. */
export type DictStat = "EXISTS" | "NEW" | "BLOCKED";

export const DICT_STAT_LABEL: Record<DictStat, string> = {
  EXISTS: "있음",
  NEW: "새로 만듦",
  BLOCKED: "등록 불가",
};

// ── 조회조건(A-FILTER) ─────────────────────────────────────────────────────

/** 원천 시스템(S-001). 빈 값 = 전체. */
export type SrcSys = "" | "MES" | "APS";

/** 분해 결과(S-005). 빈 값 = 전체. ASSUMED: 코드 값. */
export type SplitResult = "" | "TERM_ONLY" | "WITH_CAND" | "UNKNOWN_LEFT" | "NO_CMT";

export interface LegacyFilter {
  srcSys: SrcSys;
  /** 테이블 묶음(S-002). 테이블명 앞 조각(M47·APS …). 빈 값 = 전체. */
  tblGroup: string;
  /** 테이블명(S-003). 부분 일치. */
  tableName: string;
  /** 컬럼명·설명(S-004). 부분 일치. */
  keyword: string;
  splitResult: SplitResult;
  /** 상태 탭(S-006). 빈 값 = 전체. */
  status: "" | ProcStat | typeof STAT_MIXED;
}

export const EMPTY_FILTER: LegacyFilter = {
  srcSys: "",
  tblGroup: "",
  tableName: "",
  keyword: "",
  splitResult: "",
  status: "",
};

export const SRC_SYS_OPTIONS = [
  { value: "", label: "전체" },
  { value: "MES", label: "MES" },
  { value: "APS", label: "APS" },
];

export const SPLIT_RESULT_OPTIONS = [
  { value: "", label: "전체" },
  { value: "TERM_ONLY", label: "확정 용어만" },
  { value: "WITH_CAND", label: "검토 전 용어 포함" },
  { value: "UNKNOWN_LEFT", label: "모르는 낱말 남음" },
  { value: "NO_CMT", label: "설명 없음" },
];

/** 관련 테이블 필터(A-TBL). ASSUMED: 코드 값. */
export type TableFilter = "ALL" | "CMT_DIFF" | "TYPE_DIFF" | "EXCL";

export const TABLE_FILTER_OPTIONS = [
  { value: "ALL", label: "전체" },
  { value: "CMT_DIFF", label: "설명 다름" },
  { value: "TYPE_DIFF", label: "타입 다름" },
  { value: "EXCL", label: "제외 대상" },
];

// ── 화면 행 ────────────────────────────────────────────────────────────────

/** 적재 회차(A-HEAD). ASSUMED. */
export interface LoadInfo {
  loadId: number;
  fileName: string | null;
  /** 올린 일시(`yyyy-MM-dd HH:mm`). */
  loadDt?: string | null;
  rowCnt?: number | null;
}

/** 컬럼 목록 한 행(A-LIST, COLUMN_NAME 하나). ASSUMED. */
export interface LegacyColRow {
  columnName: string;
  /** 테이블 중 가장 덜 된 상태(G-001). */
  procStat: ProcStat;
  /** 테이블끼리 상태가 다르면 true. */
  statMixed?: boolean;
  /** 이 컬럼을 쓰는 테이블 수(G-003). */
  tableCnt: number;
  /** 설명 종류 수. 2 이상이면 「설명 n개」. */
  cmtCnt?: number;
  /** 분해 토큰 사이를 띄운 대표 설명(G-004). */
  dispCmt?: string | null;
  /** 대표 설명 원문(G-004 마우스 올림). */
  comments?: string | null;
  /** 최빈 타입(G-005). */
  dataType?: string | null;
  /** 타입이 갈리면 true(「여러 개」). */
  typeMixed?: boolean;
  /** 새 물리명(G-006). */
  propPhys?: string | null;
  /** 가안(용어 대상이 섞임)이면 true. */
  placeholder?: boolean;
  /** 새 물리명 종류 수. 2 이상이면 「여러 개(n)」. */
  physCnt?: number;
  /** 사전 대응(G-007). */
  dictStat?: DictStat | null;
}

/** 관련 테이블 한 행(A-TBL, 테이블·컬럼 한 행). ASSUMED. */
export interface LegacyTableRow {
  lgcColId: number;
  owner: string;
  tableName: string;
  comments?: string | null;
  /** 길이까지 붙인 타입(예: `VARCHAR2(20)`). */
  dataType?: string | null;
  pkSeq?: number | null;
  propPhys?: string | null;
  placeholder?: boolean;
  procStat: ProcStat;
  cmtDiff?: boolean;
  typeDiff?: boolean;
  /** 제외 후보(LOG_·TMP_·_BAK·TEST 테이블). */
  exclCand?: boolean;
}

/** 용어 분해 칩 한 개(D-003). ASSUMED. */
export interface SplitToken {
  text: string;
  /** TERM = 등록 용어, CAND = 용어 대상. */
  kind: "TERM" | "CAND";
  termId?: number | null;
  candId?: number | null;
  /** 약어. 용어 대상은 유추·확인 값, 없으면 null. */
  abbr?: string | null;
  candStat?: CandStat | null;
}

/** 참고 사전 항목(D-005). ASSUMED. */
export interface RefEntry {
  srcName?: string | null;
  word: string;
  engName?: string | null;
  abbr?: string | null;
  category?: string | null;
  synonyms?: string | null;
}

// ── 요청·응답(ASSUMED, §6.2) ─────────────────────────────────────────────────

/** `search` 요청 params. 빈 조건은 보내지 않는다. ASSUMED: page 는 0부터, size 는 한 쪽 행 수. */
export interface SearchParams {
  srcSys?: "MES" | "APS";
  tblGroup?: string;
  tableName?: string;
  keyword?: string;
  splitResult?: Exclude<SplitResult, "">;
  procStat?: ProcStat | typeof STAT_MIXED;
  page: number;
  size: number;
}

/** `search` 응답. ASSUMED: statusCounts 는 상태 조건을 뺀 나머지 조건의 상태별 COLUMN_NAME 수(키 = PROC_STAT, MIXED). */
export interface SearchResult {
  rows: LegacyColRow[];
  totalCount: number;
  statusCounts?: Partial<Record<ProcStat | typeof STAT_MIXED, number>>;
  /** 테이블 묶음 선택지(건수 많은 순). */
  tblGroups?: { group: string; count: number }[];
  /** 마지막 적재 회차. 없으면 null. */
  load?: LoadInfo | null;
}

/** `tables` 요청·응답. */
export interface TablesParams {
  columnName: string;
  filter: TableFilter;
}
export interface TablesResult {
  rows: LegacyTableRow[];
}

/** `view` 응답(A-DETAIL). ASSUMED. */
export interface ViewResult {
  columnName: string;
  /** 대표 설명 원문(D-001). */
  comments?: string | null;
  cmtCnt?: number;
  /** 다듬은 설명(D-002). */
  cleanCmt?: string | null;
  /** 사람이 고친 다듬은 설명이면 true(「사람 수정」). */
  cleanEdited?: boolean;
  procStat?: ProcStat;
  tokens?: SplitToken[];
  propLogical?: string | null;
  propPhys?: string | null;
  placeholder?: boolean;
  refs?: RefEntry[];
  /** 다음 할 일 한 줄(D-006). */
  nextStep?: string | null;
  /** 대표 설명을 쓰는 기존 컬럼 ID(`editClean` 대상). */
  lgcColIds?: number[];
}

/** `upload` 한 묶음의 행(grid `rows`). 빈 설명은 "". ASSUMED: grid 이름 rows, 필드 이름. */
export interface UploadRow {
  owner: string;
  tableName: string;
  columnName: string;
  comments: string;
}

/** `upload` params. 첫 묶음은 loadId 가 없다. last=true 인 묶음에서 서버가 「원본에 없음」 을 정한다. ASSUMED. */
export interface UploadParams {
  loadId?: number;
  fileName: string;
  /** 묶음 순번(0부터). */
  seq: number;
  last: boolean;
  /** 파일 전체 행 수(빈 키·중복을 거른 뒤). */
  totalRows: number;
}

/** `upload` 응답. ASSUMED: 건수는 회차 누계(TB_MDM_LGC_LOAD). 화면은 마지막 묶음의 응답을 결과로 쓴다. */
export interface UploadResult {
  loadId: number;
  newCnt?: number;
  chgCnt?: number;
  delCnt?: number;
}

/** `uploadType` 한 묶음의 행(grid `rows`). ASSUMED. */
export interface TypeRow {
  owner: string;
  tableName: string;
  columnName: string;
  /** 원문 그대로(예: `VARCHAR2(20)`, `NUMBER(10,2)`). 서버가 길이·소수 자리를 나눈다. */
  dataType: string;
  nullable: string;
  pkSeq: string;
}

export interface UploadTypeParams {
  fileName: string;
  seq: number;
  last: boolean;
}

/** `uploadType` 응답. ASSUMED: 묶음마다의 건수(화면이 더한다). */
export interface UploadTypeResult {
  filledCnt?: number;
  notFoundCnt?: number;
}

/** `clean`·`split` 응답(설계 §7.2, reencodeBatch 와 같은 방식). */
export interface BatchResult {
  /** 이번 호출에서 처리한 수(clean = 행, split = 설명 종류). */
  processed?: number;
  remaining?: number;
  done?: boolean;
  /** split 만. 이번 호출에서 용어 대기·분해 끝이 된 행 수, 새로 만든 용어 대상 수(§9 분해 끝 알림). ASSUMED. */
  termWaitRows?: number;
  splitRows?: number;
  newCands?: number;
}

/** `editClean`·`hold`·`exclude`·`release` 의 ID 목록 grid 행. ASSUMED: grid 이름 ids. */
export interface IdRow {
  lgcColId: number;
}

/** `hold`·`exclude`·`release` 응답. */
export interface ChangeResult {
  changed?: number;
}

/** `boundaryStart`·`inferStart` 응답. ASSUMED: LLM 설정이 없으면 enabled=false, jobId 없음. */
export interface JobStartResult {
  jobId?: string | null;
  enabled?: boolean;
}

/** `inferStatus` 응답(§6.2: 처리·남음·실패·지금 낱말·모델). ASSUMED: 필드 이름, done. */
export interface JobStatusResult {
  processed?: number;
  remaining?: number;
  failed?: number;
  current?: string | null;
  model?: string | null;
  done?: boolean;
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
