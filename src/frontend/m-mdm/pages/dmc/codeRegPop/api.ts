/**
 * codeRegPop(새 마루 코드 팝업)의 OASIS 호출 래퍼(D-168).
 * `POST /api/mdm/oasis/codeRegPop/{search|reg|confirm}` — 봉투 해제 규칙은 columnMng 과 같다.
 * 코드값 목록은 그리드 `items` 로 보낸다(서버 메서드 파라미터 이름과 글자 단위로 같다).
 */
import { callOasis } from "../../dma/columnMng/api";

/** 비슷한 마루 코드 한 줄(MasterCodePicker 행). */
export interface SimilarCodeRow {
  maruCodeId: string;
  maruCodeName: string | null;
  status: string | null;
  currentVerLabel: string | null;
  /** RELEASED 버전이 아직 없고 DRAFT 만 있다. */
  pending: boolean;
  sampleCodes: string[];
}

/** 컬럼 칸에 넣을 코드. */
export interface PickedCode {
  maruCodeId: string;
  maruCodeName: string | null;
  pending: boolean;
}

export type CodeRegOutcome = "CONFIRMED" | "CHECK_FAILED" | "NOT_CONFIRMER" | "DRAFT";

export interface CheckRow {
  no: number;
  item: string;
  severity: string;
  status: string;
  issues: Array<{ message?: string | null }>;
}

export interface CodeRegResult {
  code: PickedCode & { ver: string; verLabel: string; rowVersion: number; codeLen: number };
  outcome: CodeRegOutcome;
  applyFrom: string | null;
  checks: { rows: CheckRow[]; rejectedCount: number; warnedCount: number } | null;
}

export interface CodeRegParams {
  maruCodeId: string;
  maruCodeName: string;
  description: string | null;
  codeLen: number | null;
}

export interface CodeItemInput {
  code: string;
  name: string;
  alterName: string;
}

export async function searchSimilarCodes(maruCodeId: string, maruCodeName: string): Promise<SimilarCodeRow[]> {
  const res = await callOasis<{ similar?: SimilarCodeRow[] }>("codeRegPop", "search", {
    maruCodeId: maruCodeId.trim() === "" ? null : maruCodeId.trim(),
    maruCodeName: maruCodeName.trim() === "" ? null : maruCodeName.trim(),
  });
  return res.similar ?? [];
}

/** `confirm` = 등록 뒤 검사가 통과하면 바로 확정, `reg` = DRAFT 로 등록만. */
export function regCode(
  action: "reg" | "confirm",
  params: CodeRegParams,
  items: CodeItemInput[],
): Promise<CodeRegResult> {
  return callOasis<CodeRegResult>("codeRegPop", action, { ...params }, {
    items: { rows: items.map((i) => ({ ...i })) },
  });
}
