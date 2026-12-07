/**
 * 소모보고(subMatConsumeRpt) 샘플의 검사 규칙. 현행 MES M302001050.jsp(onCheckEvent·save·checkIns·s10CmpValidation)와
 * M302001050pop01(QR 소모)의 조건·문구를 그대로 옮긴 순수 함수다. 화면과 시험이 함께 쓴다.
 */
import type { M30Row } from "../_data/m30-mock-data";

/** 소모할 수 없는 창고 적재위치. 행을 체크하면 막는다. */
export const NO_CONSUME_LOCS = ["G101", "AZ01", "A001", "B001", "D001", "F001", "S001", "T001", "Y001", "Z001", "SH01"];

/** 조회하면 [저장] 을 끄는 적재위치(입·출측·창고). */
export const SAVE_DISABLED_LOCS = ["A4AA", "A4AB", "A5AA", "A5AB", "A601", "A7AA", "A7AB", "A801", "A001", "A301"];

/** 선입선출(잔량 도료) 검사를 하는 도장 라인. */
export const FIFO_LOCS = ["A900", "A200", "A300", "A400", "A500"];

/** 선입선출에서 빼는 품목(Primer·Thinner). */
const FIFO_EXEMPT_KINDS = ["S32", "S33"];

/** 수입검사 판정을 확인하는 품목: PCM도료·Ink·Clear·보호필름. */
export const INS_CHECK_KINDS = ["S31", "S34", "S35", "S36"];

/** 도금 품목(개수 × 평균중량). */
export const PLATING_KINDS = ["S10", "S20"];

/** 라미나 계열(Top/End Loss·특기사항 칸). */
export const LAMINA_KINDS = ["S38", "S40", "SKV"];

/** 필름 계열(필름폭 칸). */
export const FILM_KINDS = ["S36", "S39", "S49"];

/** 제품구분(SMTL_GIGL_TP). */
export const GIGL_OPTIONS = [
  { value: "E", label: "EG" },
  { value: "G", label: "GI" },
  { value: "L", label: "GL" },
  { value: "V", label: "GIX" },
  { value: "W", label: "GLX" },
];

/** 도금(아연) 라인별 제품구분. 현행 s10CmpValidation 의 허용 값과 문구다. */
const S10_LINE_RULES: Record<string, { allow: string[]; message: string }> = {
  "8200": { allow: ["G", "L"], message: "제품구분을 정확히 선택하세요(GI,GL선택)" },
  "8300": { allow: ["G", "V"], message: "제품구분을 정확히 선택하세요(GI,GIX선택)" },
  "8400": { allow: ["L", "W"], message: "제품구분을 정확히 선택하세요(GL,GLX선택)" },
  "8500": { allow: ["G", "L"], message: "제품구분을 정확히 선택하세요(GI,GL선택)" },
};

const str = (v: unknown) => (v == null ? "" : String(v).trim());
const isBlank = (v: unknown) => str(v) === "";

/**
 * 행을 체크할 때의 검사(현행 onCheckEvent). 통과하면 null, 아니면 보일 문구를 돌려준다.
 * today 는 소모전기일 상한(YYYY-MM-DD)이다. filmPrdKinds 는 FCL 소모라인을 골라야 하는 품목이다.
 */
export function validateCheckedRow(row: M30Row, today: string, filmPrdKinds: readonly string[]): string | null {
  const knd = str(row.smtlKndTp);
  const loc = str(row.smtlLoc);
  const qtyText = str(row.remCsmQty);
  const qty = Number(qtyText);
  if (qtyText && Number.isNaN(qty)) return "숫자를 입력하세요";
  if (qtyText.includes(".")) return "소모처리량은 정수만 입력하세요.";
  if (str(row.csmCnt).includes(".")) return "소모개수는 정수만 입력하세요.";
  if (knd === "S38" && !["A600", "A900", "AA00"].includes(loc)) return "6CCL, 9CCL, S1CCL 라인만 소모처리 가능합니다.";
  if (knd === "S38" && (isBlank(row.csmTopLosQty) || isBlank(row.csmEndLosQty))) return "라미나의 Top/End Loss량은 필수입력입니다.";
  if (knd === "S38" && qty < Number(row.csmTopLosQty) + Number(row.csmEndLosQty)) return "라미나의 Top/End Loss량을 확인하세요.";
  if (knd === "S39" && !["A800", "AA00"].includes(loc)) return "8CCL,S1CCL로 재고이동 후 소모처리 하세요.";
  if (NO_CONSUME_LOCS.includes(loc)) return "재고이동 후 소모처리 하세요/창고 소모 불가";
  if (str(row.pstDd) > today) return "소모전기일은 미래일로 입력 할 수 없습니다.";
  if (!(qty > 0)) return PLATING_KINDS.includes(knd) ? "소모갯수를 확인하세요" : "소모처리량을 확인하세요";
  if (knd === "S10" && isBlank(row.smtlGiglTp)) return "제품구분을 선택하세요";
  if (Number(row.posCsmQty) < qty) return "소모가능량을 초과하였습니다";
  if (knd === "S10") {
    const rule = S10_LINE_RULES[loc];
    if (rule && !rule.allow.includes(str(row.smtlGiglTp))) return rule.message;
  }
  if (filmPrdKinds.includes(knd) && isBlank(row.fmesLineCd)) return "필름용 도료 및  부재료 필름은 소모라인 선택해주세요.";
  return null;
}

/** 저장 직전 검사(현행 checkIns). 포장재(Steel) 코스트센터와 수입검사 불합격을 본다. */
export function validateBeforeSave(row: M30Row): string | null {
  const knd = str(row.smtlKndTp);
  if (knd === "S65" && isBlank(row.smtlCostCenter)) return "코스트센터를 지정해 주세요";
  if (INS_CHECK_KINDS.includes(knd) && str(row.insRlt) === "2") {
    return `포장ID [ ${str(row.smtlId)} ]는 수입검사 불합격 판정입니다. 특채 판정 후 소모처리 해주세요.`;
  }
  return null;
}

/**
 * 선입선출 1단계(현행 saveChk): 같은 칼라·같은 위치에 더 먼저 들어온 재고가 남아 있으면 그 재고를 「칼라,LOT,포장ID」 로 돌려준다.
 * 도장 라인(FIFO_LOCS)이 아니거나 Primer·Thinner 면 검사하지 않는다.
 */
export function findEarlierStock(row: M30Row, all: readonly M30Row[]): string | null {
  const knd = str(row.smtlKndTp);
  const loc = str(row.smtlLoc);
  if (!FIFO_LOCS.includes(loc) || FIFO_EXEMPT_KINDS.includes(knd) || isBlank(row.smtlClrCd)) return null;
  const earlier = all
    .filter(
      (o) =>
        str(o.smtlLoc) === loc &&
        str(o.smtlClrCd) === str(row.smtlClrCd) &&
        str(o.smtlId) !== str(row.smtlId) &&
        str(o.smtlLotNo) !== str(row.smtlLotNo) &&
        Number(o.curQty) > 0 &&
        str(o.whsPstDd) < str(row.whsPstDd),
    )
    .sort((a, b) => str(a.whsPstDd).localeCompare(str(b.whsPstDd)))[0];
  return earlier ? `${str(earlier.smtlClrCd)},${str(earlier.smtlLotNo)},${str(earlier.smtlId)}` : null;
}

/** 선입선출 2단계(현행 saveChk2): 직전 소모에서 잔량을 남겼으면 사유(5자 이상)를 받아야 한다. */
export function needsRemainReason(row: M30Row): boolean {
  const knd = str(row.smtlKndTp);
  return FIFO_LOCS.includes(str(row.smtlLoc)) && !FIFO_EXEMPT_KINDS.includes(knd) && str(row.prevRemain) === "Y";
}

/** QR 코드에서 포장ID 를 꺼낸다: 14~21번째 글자, 비면(중고입고 도료) 앞 8자. */
export function packageIdFromQr(qr: string): string {
  const text = qr.trim();
  return (text.substring(13, 21) || text.substring(0, 8)).toUpperCase();
}

/** Drum 규격 → 공차중량(kg). 현행 팝업의 라디오 값 1~5 다. */
export const DRUM_OPTIONS = [
  { value: "1", label: "0kg", tare: 0 },
  { value: "2", label: "20kg", tare: 2 },
  { value: "3", label: "50kg", tare: 5 },
  { value: "4", label: "100kg", tare: 8 },
  { value: "5", label: "200kg", tare: 21 },
];

/** QR 소모 계산: 소모량 = 재고량 + Drum 공차 − 측정량, 잔량 = 재고량 − 소모량. */
export function drumConsumption(curQty: number, tare: number, measured: number) {
  const csmQty = curQty + tare - measured;
  return { csmQty, remQty: curQty - csmQty };
}

/** QR 소모 저장 전 검사(현행 pop01 save). 통과하면 null. */
export function validateQrSave(stockStatus: string, curQty: number, measuredText: string, tare: number): string | null {
  const measured = Number(measuredText);
  if (!measuredText.trim() || !Number.isInteger(measured)) return "측정량이 정수가 아닙니다.";
  if (stockStatus !== "가용재고") return "가용재고가 아닙니다.";
  const { csmQty, remQty } = drumConsumption(curQty, tare, measured);
  if (csmQty < 0) return "소모량을 확인하세요.";
  if (remQty < 0) return "잔량을 확인하세요.";
  if (curQty < csmQty) return "소모량을 확인하세요.";
  return null;
}
