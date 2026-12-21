/**
 * lgcColMng(기존 컬럼 관리) 타입·상수. 정본: docs/mdm/screens/lgcColMng/lgcColMng_기능설계서.md.
 *
 * ── 서버 계약 ─────────────────────────────────────────────────────────────────
 * P1(탭 ①) 동작은 BE `LgcColMngService`(브랜치 jongik-sv/legacy-column-migration, lgcColMng.bpmn)와 맞췄다.
 * - 모든 입력은 params 에 싣는다(행 목록·ID 목록 포함, grid 아님). 응답은 data.result, 업무 오류는 HTTP 200 + meta.success=false.
 * - 쪽 번호는 1부터(`page`), 한 쪽 행 수는 `pageSize`(기본 200).
 * - `boundaryStart`·`inferStatus`·`inferStop` 과 탭 ②·③ 동작은 아직 BE 에 없다. 그 타입은 기능설계서 §6.2 를 읽고 정한 가정이며 `ASSUMED` 를 적었다.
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

/** 상태 탭의 「상태 섞임」 값. 같은 COLUMN_NAME 의 테이블끼리 상태가 다른 묶음. */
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

/** 원천 시스템(S-001). 빈 값 = 전체. */
export type SrcSys = "" | "MES" | "APS" | "DMES";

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
}

export const EMPTY_FILTER: LegacyFilter = {
  srcSys: "",
  tblGrp: "",
  tableName: "",
  keyword: "",
  splitFilter: "",
  status: "",
};

export const SRC_SYS_OPTIONS = [
  { value: "", label: "전체" },
  { value: "MES", label: "MES" },
  { value: "APS", label: "APS" },
  { value: "DMES", label: "DMES" },
];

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
}

/** `search` 응답. */
export interface SearchResult {
  rows: LegacyColRow[];
  totalCount: number;
  page: number;
  pageSize: number;
  /** 상태 탭 건수(COLUMN_NAME 묶음 수). 키 = ALL·상태 코드·MIXED. */
  stateCounts: Partial<Record<"ALL" | ProcStat | typeof STAT_MIXED, number>>;
  /** 상태별 행 수(테이블·컬럼 행). */
  rowStateCounts?: Partial<Record<string, number>>;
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
  /** 다음 할 일 한 줄(D-006). */
  nextAction?: string;
  dictStat?: DictStat | null;
}

// ── 요청·응답 ──────────────────────────────────────────────────────────────

/** `search` 요청. 빈 조건은 보내지 않는다(서버는 빈 값·ALL 을 전체로 본다). */
export interface SearchParams {
  srcSys?: "MES" | "APS" | "DMES";
  tblGrp?: string;
  tableName?: string;
  keyword?: string;
  splitFilter?: Exclude<SplitFilter, "">;
  procStat?: ProcStat | typeof STAT_MIXED;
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

/** `boundaryStart`·`inferStart` 응답. ASSUMED(아직 BE 없음): LLM 설정이 없으면 enabled=false, jobId 없음. */
export interface JobStartResult {
  jobId?: string | null;
  enabled?: boolean;
}

/** `inferStatus` 응답(§6.2: 처리·남음·실패·지금 낱말·모델). ASSUMED(아직 BE 없음). */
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
