/**
 * termMng(용어 관리) 화면 타입 — 정본: docs/mdm/screens/termMng/termMng_기능설계서.md §3~§4.
 * 서버 DTO 필드는 camelCase(unitMng 와 동일 관례).
 */

export interface TermRow {
  termId: number;
  termName: string;
  senseNo: number;
  definition: string;
  context: string | null;
  engName: string | null;
  engAbbr: string | null;
  synonyms: string[];
  aliases: string[];
  systems: string[];
  stdBasis: string | null;
  /** 구성 용어 ID(순서 있음). 비었으면 단일어(D-172). 옛 응답에는 없다. */
  partIds?: number[];
  /** 구성 용어 표시 정보 — partIds 순서. 옛 응답에는 없다. */
  parts?: PartRef[];
  /** 같은 표기의 다른 용어가 있는가(동음이의어, D-172 결정 18). 옛 응답에는 없다. */
  homonym?: boolean;
  /** 조회한 때의 값 지문 — 저장 때 되돌려 보내 그사이 바뀌었으면 서버가 거절한다. 옛 응답에는 없다. */
  rev?: string;
}

/**
 * 구성 용어 한 건의 표시 정보(D-172). homonym 이면 같은 이름의 다른 용어가 있어 의미 번호를 함께 보인다(결정 18).
 * 구성 후보(compare)의 동음이의어 조각은 아직 의미를 고르지 않아 termId·senseNo·engName·engAbbr 가 null 이다.
 */
export interface PartRef {
  termId: number | null;
  termName: string;
  senseNo: number | null;
  engName: string | null;
  engAbbr: string | null;
  compound: boolean;
  homonym: boolean;
}

/** 폼의 구성 용어 — termId 가 null 이면 의미를 아직 고르지 않은 동음이의어이고, candidates 에서 고른다. */
export type TermPart = PartRef & { candidates?: PartRef[] };

/** 구성 후보 한 건(compare 응답 compound.suggestions, 결정 16). abbr 는 고르지 않은 동음이의어가 있으면 null. */
export interface CompoundSuggestion {
  source: "NAME" | "ABBR" | "BOTH";
  parts: Array<PartRef & { surface: string; candidates?: PartRef[] }>;
  abbr: string | null;
  sameAsAbbr: boolean;
}

/** compare 응답의 합성어 확인(withCompound) — 구성 후보·자동 약어·같은 구성 합성어·문제. */
export interface CompoundInfo {
  suggestions: CompoundSuggestion[];
  derivedAbbr: string | null;
  sameCompound: PartRef | null;
  problems: string[];
}

/** 약어 변경 영향(결정 14) — save 가 saved=false 로 돌려준다. */
export interface SaveImpact {
  compounds?: { termId: number; termName: string; senseNo: number; oldAbbr: string | null; newAbbr: string }[];
  /** 함께 바뀌는 사전 컬럼(D-174) — columnName·physName 은 옛 이름, new* 는 새 이름. 옛 서버 응답이면 new* 가 없다. */
  columns?: { columnId: number; columnName: string; physName: string; newColumnName?: string; newPhysName?: string }[];
  columnTotal?: number;
  columnLimit?: number;
  /** 자동 변경 불가 — 지금 사전 분해·TERM_IDS·물리명이 맞지 않아 이름을 바꾸지 않는 컬럼과 까닭. */
  autoFail?: { columnId: number; columnName: string; physName: string; reason: string }[];
  autoFailTotal?: number;
  /** 후속 조치 — 옛 물리명을 쓰는 확정 전문(LAYOUT)·ERD 모델. */
  followUps?: { kind: string; targetId: string; targetName: string; vers: string[]; physNames: string[] }[];
  followUpTotal?: number;
}

export interface TermMngFilters {
  keyword: string;
  systems: string;
  context: string;
}

export function emptyFilters(): TermMngFilters {
  return { keyword: "", systems: "", context: "" };
}

/** 화면을 처음 열 때 「사용 시스템」 값. 용어 개편 중에는 확정 용어(MES 1차, term.csv 307건)만 먼저 보이게 한다(2026-12-18 사용자 결정).
 * 칸을 비우고 [조회]하면 전체가 나온다. 개편이 끝나면 빈 값으로 되돌린다. */
export const DEFAULT_TERM_SYSTEMS = "MES 1차";

export function initialFilters(): TermMngFilters {
  return { ...emptyFilters(), systems: DEFAULT_TERM_SYSTEMS };
}

/** 상세 폼(A-DETAIL). synonyms/aliases/systems 는 콤마 구분 원본 텍스트다(D-006·D-009·D-010,
 * OASIS 가 params 에 배열을 못 실으므로 서버가 콤마로 split 한다 — TSK-04-02 design.md Build 이탈 참고). */
export interface TermForm {
  termId: number | null;
  termName: string;
  senseNo: string;
  definition: string;
  context: string;
  engName: string;
  engAbbr: string;
  synonyms: string;
  aliases: string;
  systems: string;
  stdBasis: string;
  /** 구성 용어(순서 있음, D-172). 비었으면 단일어. 저장 때 ID 를 쉼표로 이어 보낸다. */
  parts: TermPart[];
  /** 이 폼을 채운 행의 값 지문(TermRow.rev). 새 용어는 없다. */
  rev?: string;
}

export function emptyTermForm(): TermForm {
  return {
    termId: null,
    termName: "",
    senseNo: "",
    definition: "",
    context: "",
    engName: "",
    engAbbr: "",
    synonyms: "",
    aliases: "",
    systems: "",
    stdBasis: "",
    parts: [],
  };
}

export function termFormFromRow(row: TermRow): TermForm {
  return {
    termId: row.termId,
    termName: row.termName,
    senseNo: String(row.senseNo),
    definition: row.definition,
    context: row.context ?? "",
    engName: row.engName ?? "",
    engAbbr: row.engAbbr ?? "",
    synonyms: (row.synonyms ?? []).join(","),
    aliases: (row.aliases ?? []).join(","),
    systems: (row.systems ?? []).join(","),
    stdBasis: row.stdBasis ?? "",
    parts: row.parts ?? [],
    rev: row.rev,
  };
}

/** 유사어 추천 후보(A-RECO) — 불변 규칙 I18. stage="1"(문자열)|"2"(임베딩). */
export interface RecommendCandidate {
  termId: number;
  termName: string;
  senseNo: number;
  engName: string | null;
  systems: string[];
  matchedText: string | null;
  score: number;
  stage: "1" | "2";
}
