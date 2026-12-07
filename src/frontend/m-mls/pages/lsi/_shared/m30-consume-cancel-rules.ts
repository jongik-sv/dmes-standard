/**
 * 소모취소처리(subMatConsumeCnl) 샘플 규칙. 현행 MES M302001090 의 조회(select·selectDetail)와 save() 검사를 옮겼다.
 * 소모실적 표본 줄(csmDocNo = "문서번호 - 줄번호")을 문서 단위로 묶는다.
 */
import type { M30Row } from "../_data/m30-mock-data";

const str = (v: unknown) => (v == null ? "" : String(v).trim());

/** 규격 「PCM;N9015,EPOXY…」 에서 칼라코드(; 다음 첫 조각)를 읽는다. */
export const colorFromSpec = (spec: unknown) => /;([^,;]+),/.exec(str(spec))?.[1]?.trim() ?? "";

/** 소모 뒤 불량판정을 받은 것으로 둘 표본 문서 — 일반소모 문서인데 취소를 막는 경우를 보이려고 골랐다. */
export const SAMPLE_BAD_JUDGED_DOCS = ["20261124C0783", "20261124C0387"];

/** 불량판정·반출완료로 보는 줄 — 현행은 마스터 진도코드 E~K 다. 표본에서는 판정사유·폐기대상·반출소모·위 표본 문서로 가린다. */
const isBadLine = (line: M30Row, docNo: string) =>
  str(line.badJdgCmt) !== "" || str(line.discYn) === "Y" || line.csmTp === "반출소모" || SAMPLE_BAD_JUDGED_DOCS.includes(docNo);

/**
 * 소모실적 줄을 소모문서로 묶는다. 원재료소모(FMES 자동소모)는 뺀다(현행 CSM_TP != 'G').
 * 취소가능(cnlPrsYn) = 모든 줄이 일반소모, 불량판정(badJdgYn) = 불량판정·반출완료 줄이 있음.
 */
export function buildConsumeDocs(rows: readonly M30Row[]) {
  const lines: Record<string, M30Row[]> = {};
  for (const row of rows) {
    if (row.csmTp === "원재료소모") continue;
    const docNo = str(row.csmDocNo).split(" - ")[0];
    const bad = isBadLine(row, docNo);
    const remain = Number(row.invenCurQty ?? 0) - Number(row.csmQty ?? 0);
    (lines[docNo] ??= []).push({
      ...row,
      smtlClrCd: colorFromSpec(row.smtlSpc),
      smtlPrgNm: bad ? (row.csmTp === "반출소모" ? "반출완료" : "불량판정") : remain > 0 ? "입고완료" : "소모완료",
      badJdgYn: bad ? "Y" : "",
    });
  }
  const docs: M30Row[] = Object.entries(lines).map(([docNo, ls]) => {
    const first = ls[0];
    const prsId = str(first.csmPrsId);
    return {
      csmDocNo: docNo,
      csmPstDd: first.csmPstDd,
      csmPrsDh: first.csmPrsDh,
      csmPrsId: prsId,
      csmPrsNm: prsId ? `작업자${prsId.slice(-2)}` : "",
      pdaUiTp: str(first.pdaUiTp) === "PDA" ? "PDA소모" : "화면소모",
      badJdgYn: ls.some((l) => l.badJdgYn === "Y") ? "Y" : "",
      cnlPrsYn: ls.every((l) => l.csmTp === "일반소모") ? "Y" : "N",
      spcCmt: str(first.discCmt) || str(first.remark),
    };
  });
  docs.sort((a, b) => str(b.csmPrsDh).localeCompare(str(a.csmPrsDh)));
  return { docs, lines };
}

/** [저장] 전 검사(현행 save). 통과하면 null. */
export function validateCancel(targets: readonly M30Row[]): string | null {
  if (!targets.length) return "선택을 클릭 후 취소 하세요";
  if (targets.some((d) => d.badJdgYn === "Y")) return "불량판정 또는 반출완료한 품목은 소모취소가 불가능 합니다";
  if (targets.some((d) => d.cnlPrsYn !== "Y")) return "취소할 수 없는 소모문서가 있습니다(폐기·반출·반품·조정 포함).";
  return null;
}
