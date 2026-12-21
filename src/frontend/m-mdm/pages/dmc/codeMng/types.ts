/**
 * codeMng — 마루 코드 조회·등록 화면 타입(TSK-06-02 design.md §6.7·§6.11). 서버 DTO 와 이름이 같다.
 */

/** 목록 한 행 — 현재 버전·미적용·상태는 서버 계산값이다(I17·I18). */
export interface CodeMngRow {
  maruCodeId: string;
  maruCodeName: string;
  sourceKind: string;
  status: string;
  storedStatus: string;
  currentVer: string | null;
  currentVerLabel: string;
  pending: boolean;
  unappliedLabel: string;
  unappliedCount: number;
  /** 보호 코드(서버 PROTECT_YN = 'Y', V16) — 삭제·폐기를 서버가 막는다. 목록에 「보호」 배지를 그린다. */
  protectedCode?: boolean;
  /** 사용 모듈 코드(콤마로 이음, V21) — 목록 조회용 참조 값. 없으면 null. */
  moduleCds?: string | null;
}

/** 조회 조건. 빈 글자는 전체. */
export interface CodeMngQuery {
  keyword: string;
  status: string;
  /** Y 보호 코드만, N 일반 코드만. */
  protectYn: string;
  /** 사용 모듈 코드 하나. */
  moduleCd: string;
}

export const EMPTY_QUERY: CodeMngQuery = { keyword: "", status: "", protectYn: "", moduleCd: "" };

export interface CodeMngSearchResult {
  rows?: CodeMngRow[];
  totalCount?: number;
}

export interface CodeRegForm {
  maruCodeId: string;
  maruCodeName: string;
  description: string;
  lvlCnt: string;
  /** 사용 모듈 코드(콤마로 이음). */
  moduleCds: string;
}

export interface CodeRegResult {
  maruCodeId: string;
  ver: string;
  rowVersion: number;
  ownerId: string;
}

export const STATUS_OPTIONS = [
  { value: "", label: "전체" },
  { value: "CREATED", label: "CREATED" },
  { value: "INUSE", label: "INUSE" },
  { value: "DEPRECATED", label: "DEPRECATED" },
];

export const PROTECT_OPTIONS = [
  { value: "", label: "전체" },
  { value: "Y", label: "보호" },
  { value: "N", label: "일반" },
];

export const LVL_CNT_OPTIONS = ["0", "1", "2", "3", "4", "5"].map((v) => ({ value: v, label: v }));

export function emptyRegForm(): CodeRegForm {
  return { maruCodeId: "", maruCodeName: "", description: "", lvlCnt: "0", moduleCds: "" };
}
