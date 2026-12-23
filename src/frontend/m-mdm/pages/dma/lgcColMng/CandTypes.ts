/**
 * 탭 ② 용어 대상·내용 유추 — 이 탭만 쓰는 상수·형. 상태 키는 `TB_MDM_TERM_CAND.CAND_STAT`(기능설계서 §7.2)과 같다.
 * 서버 응답 모양은 조정자가 준 계약(candSearch·candView·inferStatus 등)을 따른다. 없을 수 있는 칸은 모두 선택 칸으로 두고 화면에서 `??` 로 채운다.
 */
import type { BadgeTone, BadgeVariant } from "@dk-oasis/shared/form";
import type { ScoreGuide } from "@/score-guide";

/** 상태 탭 순서(시안). `ALL` 은 전체. */
export const CAND_TAB_KEYS = ["ALL", "NEW", "INFERRED", "CONFIRMED", "REGISTERED", "HOLD", "REJECTED", "SPLIT"] as const;
export type CandTabKey = (typeof CAND_TAB_KEYS)[number];
export type CandStatKey = Exclude<CandTabKey, "ALL">;

export const CAND_TAB_LABEL: Record<CandTabKey, string> = {
  ALL: "전체",
  NEW: "유추 전",
  INFERRED: "유추됨",
  CONFIRMED: "확인함",
  REGISTERED: "등록 끝",
  HOLD: "보류",
  REJECTED: "반려",
  SPLIT: "나눔",
};

/** 상태 표지 색. 유추됨(LLM 값, 확인 대기)은 파랑 외곽선, 확인함은 파랑, 등록 끝은 초록, 보류는 주황, 반려는 회색 외곽선, 나눔(붙여 쓴 덩어리를 조각으로 나눔)은 주황 외곽선. */
export const CAND_STAT_BADGE: Record<CandStatKey, { tone: BadgeTone; variant: BadgeVariant }> = {
  NEW: { tone: "neutral", variant: "soft" },
  INFERRED: { tone: "primary", variant: "outline" },
  CONFIRMED: { tone: "primary", variant: "soft" },
  REGISTERED: { tone: "success", variant: "soft" },
  HOLD: { tone: "warning", variant: "soft" },
  REJECTED: { tone: "neutral", variant: "outline" },
  SPLIT: { tone: "warning", variant: "outline" },
};

/** 목표 막대의 범례(시안). 유추 전·보류는 한 칸으로 센다. 색은 첫 상태의 표지(`CAND_STAT_BADGE`)를 따른다. */
export const CAND_PROGRESS_LEGEND: ReadonlyArray<{ label: string; stats: readonly [CandStatKey, ...CandStatKey[]] }> = [
  { label: "등록 끝", stats: ["REGISTERED"] },
  { label: "확인함", stats: ["CONFIRMED"] },
  { label: "유추됨", stats: ["INFERRED"] },
  { label: "유추 전·보류", stats: ["NEW", "HOLD"] },
];

/** 상태별 건수(`candSearch.counts`). */
export type CandCounts = Partial<Record<CandTabKey, number>>;

/** 진행 순서 ①~⑤(시안 그대로). */
export const CAND_STEPS: ReadonlyArray<{ title: string; body: string }> = [
  { title: "① 자동 등록", body: "분해에서 모르는 낱말 → 용어 대상 행 생성. 걸린 설명·기존 컬럼명 같이 저장" },
  { title: "② 내용 유추", body: "버튼으로 실행(선택·전체). KURE 로 있는 용어 후보를 찾고, LLM 이 조치(대체·새 용어·합성어)와 항목을 채움" },
  { title: "③ 자동 검사", body: "약어·영문명 겹침(사전·대상끼리), 대표 용어 있음 여부" },
  { title: "④ 사람 확인", body: "유추 값 옆 칸에서 고치거나 그대로 확정. 고친 칸은 「사람 수정」 표시" },
  { title: "⑤ 등록 → 다시 분해", body: "확인함 → 용어 사전 저장 → 걸린 설명 다시 분해. 걸린 컬럼은 가안 → 등록 가능. 새로 나온 낱말은 ①로 (반복)" },
];

// ── 조치·신뢰도 ────────────────────────────────────────────────────────────

/** 조치(`AI_JSON.action`). 설계 §5.2. */
/** SPLIT = 나누기 — 붙여 쓴 덩어리를 조각으로 자르자는 제안(2026-12-21). 등록하면 나눔. */
export const CAND_ACTIONS = ["ALIAS", "SYNONYM", "NEW_TERM", "COMPOUND", "NOT_TERM", "SPLIT"] as const;
export type CandAction = (typeof CAND_ACTIONS)[number];

/** 조치 이름 — 시안 「대체(별칭)」·「새 용어」·「합성어」, 기능설계서 G-105 의 동의어·용어 아님. */
export const CAND_ACTION_LABEL: Record<CandAction, string> = {
  ALIAS: "대체(별칭)",
  SYNONYM: "동의어",
  NEW_TERM: "새 용어",
  COMPOUND: "합성어",
  NOT_TERM: "용어 아님",
  SPLIT: "나누기",
};

/** 조치 고르기 선택지(모듈 상수). 빈 값은 「고르지 않음」. */
export const CAND_ACTION_OPTIONS: ReadonlyArray<{ value: string; label: string }> = CAND_ACTIONS.map((a) => ({ value: a, label: CAND_ACTION_LABEL[a] }));

/** 신뢰도(H·M·L) 이름 — 시안 글자. */
export const CAND_CONF_LABEL: Record<string, string> = { H: "높음", M: "중간", L: "낮음" };

// ── 서버 형(계약) ──────────────────────────────────────────────────────────

/** LLM 유추 값(`AI_JSON`)·사람 확정 값(`FIX_JSON`) — 같은 항목. */
export interface CandAiFields {
  action?: CandAction | string | null;
  termName?: string | null;
  engAbbr?: string | null;
  engName?: string | null;
  definition?: string | null;
  /** 별칭 — MES 안 같은 뜻의 다른 말(소둔 ↔ 어닐링). 서버는 배열, 옛 값은 없을 수 있다. */
  aliases?: string[] | string | null;
  /** 동의어 — 다른 시스템의 말(ANN·Annealing). */
  synonyms?: string[] | string | null;
  repTermId?: number | null;
  /** 서버가 함께 주면 이름으로 보인다. */
  repTermName?: string | null;
  /** 대표가 확인함 대상(등록 전 용어) — 확정 값만. 등록 때 대표를 먼저 등록한다. */
  repCandId?: number | null;
  /** 대표 확인함 대상 이름 「소둔 (ANN)」(서버가 붙임). */
  repCandName?: string | null;
  /** KURE 행 [별칭으로 등록] 이 넣은 값 — [등록 취소] 가 지운다. */
  quick?: boolean | null;
  /** 합성어 구성 약어. 배열 또는 「SHT_CNT」 같은 글. */
  partAbbrs?: string[] | string | null;
  confidence?: string | null;
  reason?: string | null;
  /** 구성 약어로 찾은 사전 용어 ID(서버 검사 결과). */
  partTermIds?: number[] | null;
  model?: string | null;
  /** 유추 일시(서버 `at`). */
  at?: string | null;
  inferredAt?: string | null;
  /** 유추 값 서버 검사(LgcInferCheck) — `{field, code, level, message}`. */
  checks?: CandCheck[] | null;
  /** 이 유추에 넣은 사람 힌트(`AI_JSON.hint`). 힌트 없이 유추했으면 없다. */
  hint?: string | null;
  /** 담당자가 정하고 유추한 조치(합성어). 정하지 않았으면 없다. */
  fixAction?: string | null;
  /** 나누기 조각(조치 SPLIT) — 이으면 낱말과 같다. */
  parts?: string[] | null;
  /** 나누기 조각마다 모델이 본 용어(참고만). */
  partNotes?: CandPartNote[] | null;
}

/** 담당자가 정하고 유추할 수 있는 조치. */
export type InferFixAction = "COMPOUND";

/** LLM 나누기 조각 메모 — 모델이 그 조각이라고 본 용어. 사전 여부는 [제안대로 나누기] 창 미리 보기가 다시 본다. */
export interface CandPartNote {
  word: string;
  termName?: string | null;
  engAbbr?: string | null;
  known?: boolean | null;
}

/** `candSearch` 한 행. */
export interface CandRow {
  candId: number;
  word: string;
  stat?: CandStatKey | string | null;
  srcColCnt?: number | null;
  srcRowCnt?: number | null;
  /** 걸린 설명 종류 수(시안 「걸린 설명·행」 의 앞 수). */
  srcDescCnt?: number | null;
  /** 서버가 칸으로 펴지 않고 JSON 글로 주면 CandApi 가 aiTermName 등으로 편다. */
  aiJson?: string | null;
  fixJson?: string | null;
  aiTermName?: string | null;
  aiAbbr?: string | null;
  aiAction?: string | null;
  aiConfidence?: string | null;
  fixTermName?: string | null;
  fixAbbr?: string | null;
  fixAction?: string | null;
  termId?: number | null;
  inferErr?: string | null;
  /** 있으면 출처 칸에 그대로 보인다. */
  srcKind?: string | null;
  /** 있으면 검사 칸에 보인다 — 글 한 줄 또는 검사 목록. */
  checks?: string | CandCheck[] | null;
  /** 사람 힌트(`HINT`) — 다음 유추에 넣는다. */
  hint?: string | null;
  /** 힌트가 있는가(목록 표시). */
  hasHint?: boolean | null;
  /** 사람이 정한 옛 약어(`OLD_ABBR`) — 있으면 목록 「옛 약어」·유추 약어 단서 첫째. */
  oldAbbr?: string | null;
  /** 옛 약어 단서 첫째(`candSearch`) — 설명 안 낱말 자리에 맞춘 기존 컬럼명 조각 중 행이 가장 많은 것. 예: 링 → SLV. */
  abbrHint?: string | null;
  /** 옛 약어 단서 첫째의 행 수. */
  abbrHintRows?: number | null;
  /** 옛 약어 단서 첫째의 종류 — ALIGNED(자리 맞춤)·MATCHES_TERM(등록 약어와 같음)·LEFTOVER(남은 조각, 자리 불확실). */
  abbrHintKind?: CandHintKind | null;
  /** 주변 말 — 낱말과 앞·뒤 토큰을 이은 설명 글 중 행이 가장 많은 것. 예: 링 → 내경링. */
  wordContext?: string | null;
}

export interface CandSearchParams {
  stat?: CandStatKey;
  keyword?: string;
  /** 1부터. */
  page: number;
  pageSize: number;
}

/** `candSearch.progress` — 머리 글. round·unknownTotal·descLeft·descTotal 은 서버가 주면 보인다. */
export interface CandProgress {
  unknownLeft?: number | null;
  /** 용어 대기 기존 컬럼 행 수. */
  colsBlocked?: number | null;
  /** 용어 대기 설명 종류 수. */
  descsBlocked?: number | null;
  openCands?: number | null;
  round?: number | null;
  unknownTotal?: number | null;
  descLeft?: number | null;
  descTotal?: number | null;
}

/** 찾은 낱말과 같은 말인 등록 용어(`candSearch.keywordInfo.terms`). */
export interface KeywordTerm {
  termId: number;
  termName: string;
  abbr?: string | null;
  /** 무엇이 같은가 — 용어명·약어·별칭·동의어. */
  sameBy?: "NAME" | "ABBR" | "ALIAS" | "SYNONYM" | string | null;
  /** 사용 시스템(예: MES 1차). */
  systems?: string[] | null;
}

/**
 * 찾은 낱말의 등록 판정(`candSearch.keywordInfo`, 2026-12-22). 용어 대상은 사전에 없는 낱말만 모으므로 목록이 비어도 까닭이 다르다.
 * TERM 용어 사전에 있음 · CAND 용어 대상에 있음 · COVERED 등록된 용어로 모두 잘림 · NEW 등록해야 함.
 */
export interface KeywordInfo {
  word: string;
  verdict: "TERM" | "CAND" | "COVERED" | "NEW";
  terms?: KeywordTerm[];
  parts?: SplitPartPreview[];
  candId?: number | null;
  candStat?: string | null;
}

export interface CandSearchResult {
  rows: CandRow[];
  totalCount: number;
  counts: CandCounts;
  progress: CandProgress;
  /** 검색어가 없거나 옛 서버면 null. */
  keywordInfo: KeywordInfo | null;
  /** 찾은 말이 든 등록 용어 — 목록에 수정 불가 행으로 보인다. */
  terms: TermLookupRow[];
}

/** 걸린 기존 컬럼 한 행(`candView.sources`). 칸 이름은 계약에 없어 넉넉히 받는다. */
export interface CandSource {
  lgcColId?: number;
  columnName?: string | null;
  cleanCmt?: string | null;
  comments?: string | null;
  tableName?: string | null;
  owner?: string | null;
  srcSys?: string | null;
}

/** 근거 표 묶음(`candView.sourceGroups`) — (기존 컬럼명, 설명)마다 사용 테이블·원천 시스템·행 수. */
export interface CandSourceGroup {
  columnName?: string | null;
  comment?: string | null;
  srcSys?: string[] | null;
  tables?: Array<{ owner?: string | null; tableName?: string | null; lgcColId?: number | null }> | null;
  rowCnt?: number | null;
  /** 설명 안 낱말 자리 [시작, 끝) — 분해 토큰 자리, 없으면 처음 나온 자리. 못 찾으면 null. */
  wordAt?: [number, number] | number[] | null;
  /** 그 행 기존 컬럼명에서 낱말 단서 조각 자리 — `_` 로 나눈 빈 아닌 조각 순번(0부터). */
  hintAt?: number[] | null;
  /** 그 행 낱말 단서 종류. 없으면 null. */
  hintKind?: CandHintKind | null;
  /** 직접 맞추기 처음 값(2026-12-23) — 이으면 설명(빈칸 뺌)과 같은 낱말들과 그 낱말이 쓰는 컬럼명 조각. */
  parts?: CandAlignPart[] | null;
  /** 사람이 직접 맞춘 행인가. */
  aligned?: boolean | null;
}

/** 설명 낱말 하나와 기존 컬럼명 조각 자리(`_` 로 나눈 빈 아닌 조각 순번, 0부터). 빈 자리면 약어 없음. */
export interface CandAlignPart {
  surface: string;
  /** 등록된 용어의 약어 — 화면 참고용. */
  abbr?: string | null;
  at: number[];
}

/** 직접 맞추기 저장 결과. */
export interface CandAlignResult {
  /** 값을 바꾼 행 수. */
  changed?: number | null;
  /** 다시 분해한 행 수. */
  resplit?: number | null;
  /** 새로 생긴 용어 대상 수. */
  newCands?: number | null;
  /** 보던 용어 대상에 아직 걸린 행 수. */
  left?: number | null;
}

/** 옛 약어 단서 종류 — 자리 맞춤·등록 약어와 같음·남은 조각(자리 불확실). */
/** MANUAL = 사람이 정한 옛 약어(`OLD_ABBR`, 2026-12-22). */
export type CandHintKind = "ALIGNED" | "MATCHES_TERM" | "LEFTOVER" | "MANUAL";

/** 옛 약어 단서 하나(`candView.abbrHints`) — 약어·행 수·예 기존 컬럼명(최대 3)·종류. */
export interface CandAbbrHint {
  abbr: string;
  rows?: number | null;
  samples?: string[] | null;
  kind?: CandHintKind | null;
}

/** 용어 대상 목록 한 쪽 행 수 고르기(기본 200, 서버 상한 2,000). */
export const CAND_PAGE_SIZE_OPTIONS = [100, 200, 500, 1000, 2000];

/** 근거 표 사용 테이블 칸에 이름을 보이는 수 — 넘으면 「외 n」. */
export const EVIDENCE_TABLES_SHOWN = 3;

/** KURE 비슷한 용어 한 행(D-102). */
export interface KureRow {
  /** 사전 용어 ID. 확인함 대상 행이면 null. */
  termId: number | null;
  /** 확인함 대상(등록 전 용어) 행 — 대상 ID·낱말. */
  candId?: number | null;
  provisional?: boolean | null;
  word?: string | null;
  termName: string;
  abbr?: string | null;
  score?: number | null;
  /** 찾은 근거 — 의미·글자. 없으면 점수만으로 진하게 본다. */
  reason?: string | null;
}

/** 참고 사전 한 행(D-103, `TB_MDM_TERM_REF`). 참고만. */
/** 참고 사전 KURE 한 행 — 참고만. */
export interface RefKureRow {
  refId: number;
  srcName?: string | null;
  termName: string;
  engName?: string | null;
  abbr?: string | null;
  /** 용어집 안 구분 — 제미나이 = 도메인, 유니업 = MES·ERP. */
  category?: string | null;
  score?: number | null;
}

export interface CandRef {
  srcName?: string | null;
  word?: string | null;
  engName?: string | null;
  abbr?: string | null;
  category?: string | null;
  synonyms?: string | null;
  /** 표준어·유의어 중 무엇으로 맞았는가. */
  matchKind?: string | null;
  /** 맞은 칸 — WORD(같은 단어)·SYNONYM(유의어)·ABBR(같은 약어). */
  via?: string | null;
}

/** 자동 검사 한 줄(D-105). */
export interface CandCheck {
  code?: string | null;
  /** candView 검사. 없으면 `level`(ERROR·WARN)로 걸림을 본다. */
  ok?: boolean | null;
  /** 유추 값 검사(AI_JSON.checks) — ERROR·WARN. */
  level?: string | null;
  field?: string | null;
  message?: string | null;
}

export interface CandView {
  cand: CandRow & {
    inferredAt?: string | null;
    model?: string | null;
    memo?: string | null;
    /** 사람이 합치거나 자른 낱말(MANUAL_YN = 'Y') — [합치기 취소] 대상. */
    manual?: boolean | null;
  };
  ai?: CandAiFields | null;
  fix?: CandAiFields | null;
  sources?: CandSource[] | null;
  descCount?: number | null;
  kure?: KureRow[] | null;
  /** KURE 점수 기준(지금 모델). 없으면 KURE-v1 기준. */
  kureGuide?: Partial<ScoreGuide> | null;
  /** 참고 사전 단어 중 뜻이 가까운 것(KURE, 참고만). */
  refKure?: RefKureRow[] | null;
  /** 참고 사전 단어 중 비교 준비된 수·전체 수 — 처음에는 서버가 뒤에서 채운다. */
  refKureReady?: number | null;
  refKureTotal?: number | null;
  refs?: CandRef[] | null;
  checks?: CandCheck[] | null;
  /** 근거 표 묶음 — 없으면 `sources` 로 묶는다. */
  sourceGroups?: CandSourceGroup[] | null;
  /** 옛 약어 단서 — 행 많은 순 최대 5. LLM 유추 입력의 약어 단서와 같은 계산. */
  abbrHints?: CandAbbrHint[] | null;
  /** 주변 말(목록 「주변 말」 과 같다). */
  wordContext?: string | null;
  /** 나누기 제안 조각(사전 최장 일치, 나눔이면 나눈 조각). */
  suggestParts?: string[] | null;
}

/** 나누기 조각 종류 — 숫자(무시)·사전에 있음·이미 용어 대상·새 용어 대상. */
export type SplitPartKind = "NUMBER" | "TERM" | "CAND" | "NEW";

/** `candSplit` 조각 미리 보기 한 개. */
export interface SplitPartPreview {
  part: string;
  kind: SplitPartKind;
  termId?: number | null;
  termName?: string | null;
  engAbbr?: string | null;
  candId?: number | null;
  candStat?: string | null;
}

/** `candRename` 미리 보기 덩어리 한 개 — 지금 자름·바꾼 뒤 자름. */
export interface RenameChunkPreview {
  chunk: string;
  /** 이 덩어리가 든 걸린 행 수. */
  rows: number;
  before: string[];
  after: string[];
  /** 바꾼 뒤에도 사전·용어 대상으로 덮지 못한 조각(숫자 뺌). */
  afterUnknown: string[];
}

/** `candRename` 미리 보기(dryRun) — 낱말 검사가 걸리면 `problem`. */
export interface RenamePreview {
  problem: string | null;
  newWords: string[];
  chunks: RenameChunkPreview[];
  /** 옛 낱말의 유추 값·확정 값·힌트·메모를 옮길(일부 바꾸기면 복사할) 새 낱말 — 옮기지 않으면 null. */
  carryTo?: string | null;
  /** 값 옮기기·옛 낱말 지우기 안내 글(「확정 값을 새 낱말 「사용자」로 옮깁니다. 옛 낱말 「용자」는 지웁니다.」). 새 낱말이 없으면 null. */
  carryNote?: string | null;
  /** 옛 낱말을 지운다. */
  oldRemove?: boolean;
}

/** `candRename` 결과. */
export interface RenameResult {
  created?: number;
  linked?: number;
  resplit?: number;
  oldRemoved?: boolean;
  oldLeft?: number;
  /** 새 낱말 대상 ID(사전에 있는 말은 빠짐). */
  candIds?: number[];
  /** 옛 낱말 값을 새 낱말 대상(`carriedTo`)으로 옮겼다(일부 바꾸기면 복사). */
  carried?: boolean;
  carriedTo?: number | null;
  /** 옮긴 값 이름 — 유추 값·확정 값·힌트·메모. */
  carriedFields?: string[];
  /** 새 낱말 대상에 이미 값이 있어 그 값을 뒀다. */
  newKept?: boolean;
  /** 값 옮기기·옛 낱말 안내 글. */
  carryNote?: string | null;
}

/** `wordCut` 미리 보기 설명 한 줄 — 지금 분해·자른 뒤 분해(토큰 표기). */
export interface WordCutSample {
  cleanCmt: string;
  before: string[];
  after: string[];
  afterPhys?: string | null;
}

/** `wordCut` 결과(dryRun 이면 rows·sample 만 뜻이 있다). */
export interface WordCutResult {
  word: string;
  /** 이미 사전 용어 — 대상을 만들지 않는다. */
  term: boolean;
  candId?: number | null;
  rows: number;
  resplit: number;
  newCands: number;
  orphansRemoved?: number;
  sample: WordCutSample[];
}

/** 나누기 창 조각 구분자 — 「수지/구분/전면/1」. */
export const SPLIT_SEPARATOR = "/";
/** 조각 미리 보기 다시 부르는 간격(입력 멈춘 뒤, ms). */
export const SPLIT_PREVIEW_DEBOUNCE_MS = 300;

/** `candSave` 의 확정 값. */
export interface CandFixPayload {
  action: string | null;
  termName: string | null;
  engAbbr: string | null;
  engName: string | null;
  definition: string | null;
  aliases: string[];
  synonyms: string[];
  repTermId: number | null;
  /** 대표 확인함 대상 — 대표 용어 대신. */
  repCandId?: number | null;
  partAbbrs: string[];
  /** 나누기 조각(조치 SPLIT). */
  parts: string[];
}

/** `termLookup` 한 행 — 확정 값 「대표 용어」를 사전 전체에서 고를 때. */
export interface TermLookupRow {
  termId: number;
  termName: string;
  engAbbr?: string | null;
  engName?: string | null;
  // 아래는 `candSearch.terms` 만 준다(읽기 전용 상세)
  senseNo?: number | null;
  definition?: string | null;
  context?: string | null;
  systems?: string[] | null;
  synonyms?: string[] | null;
  aliases?: string[] | null;
  stdBasis?: string | null;
  /** 구성 용어 「시트 (SHT)」 — 순서 있음. */
  partNames?: string[] | null;
}

/** 사람 힌트 최대 글자 수(`TB_MDM_TERM_CAND.HINT`). */
export const CAND_HINT_MAX = 1000;
/** 힌트 칸 안내. */
export const CAND_HINT_PLACEHOLDER = "예: ANN 은 소둔(Annealing) 약어";
/** 대표 용어 사전 찾기 — 입력 뒤 기다리는 시간(ms)·한 번에 받을 수. */
export const TERM_LOOKUP_DEBOUNCE_MS = 300;
export const TERM_LOOKUP_LIMIT = 20;

/** 고를 수 있는 LLM 모델 하나(`inferStatus.models`). 주소·키는 오지 않는다. */
export interface InferModel {
  id: string;
  label: string;
  model: string;
  isDefault: boolean;
}

/** `inferStatus` 응답. `model`·`modelId` 는 지금 도는 묶음의 모델, 쉬는 중이면 기본 모델. */
export interface InferStatus {
  enabled: boolean;
  model: string | null;
  modelId: string | null;
  /** 고를 수 있는 모델. 옛 서버면 빈 목록. */
  models: InferModel[];
  /** 기본 모델 ID. */
  defaultModel: string | null;
  running: boolean;
  jobId: string | null;
  done: number;
  left: number;
  failed: number;
  current: string | null;
}

export interface InferStartResult {
  jobId?: string | null;
  /** 이번에 줄에 넣은 수. 0 이면 유추할 대상이 없다. */
  queued?: number | null;
  /** 고른 대상 중 유추할 수 없는 상태라 뺀 수. */
  skipped?: number | null;
  /** 유추 전 다시 분해하니 걸린 행이 없어져 뺀 낱말(2026-12-23). */
  cleared?: string[] | null;
  enabled?: boolean | null;
  /** 이번에 넣은 대상의 모델. */
  modelId?: string | null;
  model?: string | null;
}

/** `candRegister` 결과 한 줄. */
export interface CandRegisterItem {
  candId: number;
  word?: string | null;
  ok: boolean;
  message?: string | null;
  termId?: number | null;
  /** 이번 등록으로 넣은 별칭·동의어(낱말 포함). */
  aliases?: string[] | null;
  synonyms?: string[] | null;
  /** 용어명이 낱말을 품은 더 긴 말일 때(「재」 → 재처리) — 낱말에 남은 행 수와 안내. */
  wordLeft?: number | null;
  wordInTerm?: string | null;
  /** 낱말이 용어명·별칭·동의어의 일부라 별칭에 넣지 않았을 때의 안내(「낱말 「용자」는 용어명 「사용자」 일부라 …」). */
  wordFragment?: string | null;
  /** 못 한 까닭 코드 — `DUP` 은 겹침 검사로 멈춤([겹쳐도 등록] 대상). */
  code?: string | null;
}

export interface CandRegisterResult {
  results: CandRegisterItem[];
  okCount: number;
  failCount: number;
}

/** `candDelete` 한 대상 — 지운 대상 또는 건너뛴 대상(까닭 「걸린 행 n」·「등록 끝」·「나눔」·「없음」). */
export interface CandDeleteItem {
  candId: number;
  word?: string | null;
  reason?: string | null;
}

/** `candDelete` 결과. */
export interface CandDeleteResult {
  deleted: CandDeleteItem[];
  skipped: CandDeleteItem[];
}

/** `candCollect` 한 번 — 다듬기·분해처럼 done 까지 반복한다. */
export interface CandCollectResult {
  done?: boolean;
  processed?: number;
  remaining?: number;
  /** 새로 만든 용어 대상 수. */
  added?: number;
  newCands?: number;
}

/** `compoundSuggest` 한 행. */
export interface CompoundSuggest {
  word: string;
  abbrGroup: string;
  /** 구성 용어 — 글 또는 { termName, abbr } 목록. */
  parts?: string | Array<{ termName?: string | null; abbr?: string | null }> | null;
  hitRows?: number | null;
  totalRows?: number | null;
  /** 지금 분해 약어(있으면). */
  current?: string | null;
  /** 지금 이 낱말을 별칭으로 가진 용어(있으면). */
  existingTermId?: number | null;
  existingTermName?: string | null;
  /** 등록하면 다시 분해할 설명 수(있으면). */
  descCnt?: number | null;
}

// ── 상세 항목 표(D-101) ─────────────────────────────────────────────────────

/** 고칠 수 있는 글 항목 키. */
export type CandTextKey = "action" | "termName" | "engAbbr" | "engName" | "definition" | "repTermId" | "partAbbrs" | "parts";
/** 고칠 수 있는 말 목록 항목 키 — 별칭·동의어. */
export type CandListKey = "aliases" | "synonyms";
/** 고칠 수 있는 항목 키. */
export type CandEditKey = CandTextKey | CandListKey;
export const CAND_LIST_KEYS: readonly CandListKey[] = ["aliases", "synonyms"];

/** 항목 표의 줄(시안 순서, 「사용 시스템」 포함). 사용 시스템은 계약에 칸이 없어 걸린 컬럼의 원천에서 읽기만 한다. */
export const CAND_FIELD_ROWS: ReadonlyArray<{ key: CandEditKey | "sysUse"; label: string }> = [
  { key: "action", label: "조치" },
  { key: "termName", label: "용어명" },
  { key: "engAbbr", label: "약어" },
  { key: "engName", label: "영문명" },
  { key: "definition", label: "정의" },
  { key: "aliases", label: "별칭(MES 안 다른 말)" },
  { key: "synonyms", label: "동의어(다른 시스템 말)" },
  { key: "repTermId", label: "대표 용어" },
  { key: "partAbbrs", label: "구성 용어" },
  { key: "parts", label: "나눌 조각" },
  { key: "sysUse", label: "사용 시스템" },
];

/** 상세 확정 칸 초안 — 글 항목은 글(대표 용어는 용어 ID 글, 구성 용어는 「SHT + CNT」 글), 별칭·동의어는 말 목록. */
export type CandDraft = Record<CandTextKey, string> & Record<CandListKey, string[]>;

/** 별칭·동의어 상한 — 서버(LgcCandRules)와 같다. */
export const CAND_SURFACES_MAX = 10;

/** 참고 사전 기본 출처 이름(시안). */
export const DEFAULT_REF_SRC = "제미나이";

/** 추천 합성어 기준 비율(설계 §8.2 [70]%). */
export const COMPOUND_MIN_RATIO = 0.7;

/** LLM 이 꺼졌을 때 단추 옆 글(설계 §9.1). */
export const LLM_OFF_TEXT = "LLM 설정이 없습니다";
