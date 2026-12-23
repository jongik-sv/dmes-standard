/**
 * columnMng 응답·폼 타입(TSK-04-04 design.md §6.1·§6.5). 서버 응답 `data.result.{…}` 의 모양과 같다.
 */
export type TokenStatus =
  "MATCHED" | "SYNONYM" | "AMBIGUOUS" | "NO_ABBR" | "UNKNOWN";
export type Direction = "FORWARD" | "REVERSE";

export interface TermCandidate {
  termId: number;
  termName: string;
  senseNo: number;
  definition?: string | null;
  context?: string | null;
  engAbbr?: string | null;
  via: "NAME" | "SYNONYM" | "ALIAS";
  /** 이 용어의 별칭 낱말(끝의 시스템 괄호를 뗀 것). 「사용할 말」 후보다(D-170). 키 이름은 옛 계약 그대로 — 2026-12-21 부터 값은 별칭이다. */
  synonyms?: string[];
}

export interface NameToken {
  seq: number;
  surface: string;
  status: TokenStatus;
  termId: number | null;
  termName: string | null;
  senseNo: number | null;
  engAbbr: string | null;
  abbr: string;
  /** 논리명에 쓰는 낱말 — 별칭으로 찾았으면 입력한 말, 표기·동의어(다른 시스템 말)면 대표 용어 이름(D-170, 2026-12-21 역할 교체). 옛 응답에는 없다. */
  word?: string;
  /** 용어 뒤에 붙은 숫자 또는 {N}(없으면 null). surface·termName·engAbbr·abbr·word·후보에는 이미 붙어 있다. */
  number?: string | null;
  candidates: TermCandidate[];
}

/** 팝업·후보 선택이 돌려주는 용어 한 건. */
export interface PickedTerm {
  termId: number;
  termName: string;
  senseNo: number;
  engAbbr: string | null;
}

export interface LabelSet {
  labelLong: string;
  labelMid: string;
  labelShort: string;
}

export interface DomainMatchRow {
  domainId: number;
  domainName: string;
  stdName: string;
  matchLength: number;
}

export interface DuplicateRow {
  columnId: number;
  columnName: string;
  physName: string;
  usageNote: string | null;
  domainId: number | null;
  domainName: string | null;
  matchedBy: "COLUMN_NAME" | "PHYS_NAME" | "SYSTEM_FIELD";
  systemCode: string | null;
}

export interface CompareResult {
  direction: Direction;
  input: string;
  tokens: NameToken[];
  logicalName: string;
  physName: string;
  placeholder: boolean;
  labels?: LabelSet;
  domains: DomainMatchRow[];
  recommendedDomainId: number | null;
  duplicates: DuplicateRow[];
}

export interface ColumnListRow {
  columnId: number;
  columnName: string;
  physName: string;
  labelLong: string | null;
  labelMid: string | null;
  labelShort: string | null;
  domainId: number | null;
  domainName: string | null;
  domainStdName: string | null;
  required: "Y" | "N";
  termNames: string;
  systemFields: string;
}

export interface SystemOption {
  systemCode: string;
  systemName: string;
}

export interface SearchResult {
  list: ColumnListRow[];
  systems: SystemOption[];
  /** limit 을 보냈을 때만 온다 — 조건에 맞는 전체 건수. */
  totalCount?: number;
  /** limit 을 보냈을 때만 온다 — 상한으로 잘렸는지. */
  truncated?: boolean;
}

export interface ColumnDetail {
  columnId: number;
  columnName: string;
  physName: string;
  labelLong: string | null;
  labelMid: string | null;
  labelShort: string | null;
  description: string | null;
  domainId: number | null;
  required: boolean;
  defaultValue: string | null;
  refKind: string | null;
  refTarget: string | null;
  refCateId: string | null;
  /** 코드 컬럼이 가리키는 마루 코드에 RELEASED 버전이 아직 없다(D-168 확정 대기). */
  refCodePending?: boolean;
  usageNote: string | null;
}

export interface SystemMappingRow {
  systemCode: string;
  physName: string;
  transform: string | null;
  note: string | null;
}

export interface ViewResult {
  column: ColumnDetail;
  systems: SystemMappingRow[];
  terms: Array<{
    termId: number;
    termName: string | null;
    senseNo: number | null;
    engAbbr: string | null;
    missing: boolean;
  }>;
}

/** 상세 폼 상태. 입력칸은 모두 문자열로 다룬다. */
export interface ColumnForm {
  columnId: number | null;
  columnName: string;
  physName: string;
  labelLong: string;
  labelMid: string;
  labelShort: string;
  description: string;
  domainId: string;
  required: "Y" | "N";
  defaultValue: string;
  refKind: string;
  refTarget: string;
  refCateId: string;
  /** 표시 전용 — 저장하지 않는다(D-168 확정 대기). */
  refCodePending: boolean;
  usageNote: string;
}

export function emptyForm(): ColumnForm {
  return {
    columnId: null,
    columnName: "",
    physName: "",
    labelLong: "",
    labelMid: "",
    labelShort: "",
    description: "",
    domainId: "",
    required: "N",
    defaultValue: "",
    refKind: "",
    refTarget: "",
    refCateId: "",
    refCodePending: false,
    usageNote: "",
  };
}
