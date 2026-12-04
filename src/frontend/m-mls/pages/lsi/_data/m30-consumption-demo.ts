/**
 * 소모실적 조회 샘플을 늘린 예시 400행 — 표본 60행 뒤에 지어낸 340행(2026-09-01 ~ 2026-11-30)을 붙인다.
 * 규칙으로 만들어 늘 같은 값이다. 업체·품목·번호는 지어낸 것이다.
 */
import { M30_CONSUMPTION_ROWS, type M30Row } from "./m30-mock-data";

const EXTRA_COUNT = 340;

/** 품목구분(조회 조건의 이름과 같다), 규격, 단가, 단위, 업체. */
const ITEMS = [
  ["PCM도료", "예시 PCM 도료 A-100 무광", 3800, "KG", "(주)예시도료"],
  ["PCM도료", "예시 PCM 도료 B-200 유광", 4100, "KG", "가상페인트(주)"],
  ["Primer", "예시 프라이머 P-10", 5200, "KG", "(주)예시도료"],
  ["Thinner", "예시 신너 T-5", 1500, "KG", "샘플케미칼(주)"],
  ["Clear", "예시 클리어 C-30 고광택", 4800, "KG", "가상페인트(주)"],
  ["보호필름", "예시 보호필름 60um 1250mm", 620, "M", "(주)견본필름"],
  ["UV필름", "예시 UV필름 80um 1000mm", 1400, "M", "(주)견본필름"],
  ["화공약품", "예시 약품 CH-7", 900, "KG", "샘플케미칼(주)"],
] as const;
const LOCS = ["2CCL", "3CCL", "5CCL", "7CCL", "8CCL", "9CCL", "A동(도료)", "통합(필름)"] as const;
/** 소모구분 — 일반소모가 많고 나머지가 섞인다. */
const CSM_TYPES = ["일반소모", "일반소모", "일반소모", "폐기소모", "일반소모", "반품소모", "일반소모", "조정소모", "폐기소모", "반출소모"] as const;
const DISC_REASONS = ["유효기간 경과", "색상 불량", "용기 파손", "잔량 부족"] as const;
const JUDGE_REASONS = ["색차 기준 초과", "점도 이상", "이물 혼입"] as const;

/** 작은 고정 난수(같은 번호면 같은 값). */
function pick(i: number, salt: number, size: number): number {
  let x = (i * 2654435761 + salt * 40503) >>> 0;
  x = Math.imul(x ^ (x >>> 15), 2246822519) >>> 0;
  x ^= x >>> 13;
  return (x >>> 0) % size;
}

const day = (offset: number): string => new Date(Date.UTC(2026, 8, 1 + offset)).toISOString().slice(0, 10);

function extraRow(i: number): M30Row {
  const [knd, spec, price, unit, vendor] = ITEMS[pick(i, 1, ITEMS.length)];
  const loc = LOCS[pick(i, 2, LOCS.length)];
  const csmTp = CSM_TYPES[pick(i, 3, CSM_TYPES.length)];
  // 2026-09-01 부터 91일(11-30 까지).
  const date = day(Math.floor((i * 91) / EXTRA_COUNT));
  const hour = String(pick(i, 4, 24)).padStart(2, "0");
  const minute = String(pick(i, 5, 60)).padStart(2, "0");
  const qty = unit === "M" ? (pick(i, 6, 20) + 1) * 100 : (pick(i, 6, 34) + 1) * 5;
  const disc = csmTp === "폐기소모";
  // 폐기·반품은 판정사유가 있는 것과 빈 것이 섞인다.
  const judged = (disc || csmTp === "반품소모") && pick(i, 7, 3) > 0;
  const no = String(i + 1).padStart(4, "0");
  return {
    csmDocNo: `${date.replaceAll("-", "")}X${no} - 1`,
    smtlKndTp: knd,
    smtlSpc: spec,
    smtlGiglTpNm: "",
    smtlSlpNm: vendor,
    whsPrsDh: day(Math.floor((i * 91) / EXTRA_COUNT) - 10),
    whsTpNm: "일반입고",
    untPrc: price,
    priceUnit: "KRW",
    whsQty: qty * 2,
    invenCurQty: qty * 2,
    csmQty: qty,
    csmUnt: unit,
    csmCnt: 0,
    csmTopLosQty: null,
    csmEndLosQty: null,
    remark: "",
    smtlFlmWth: null,
    smtlLoc: loc,
    procCd: "",
    smtlLotNo: `EX${no}`,
    smtlId: `XS${no}`,
    csmPrsId: `X${String(pick(i, 8, 9) + 1).padStart(4, "0")}`,
    csmPrsDh: `${date} ${hour}:${minute}`,
    csmPstDd: date,
    csmTp,
    csmWay: "재고소모",
    pdaUiTp: pick(i, 9, 2) === 0 ? "화면" : "PDA",
    smtlCd: `X${String(pick(i, 1, ITEMS.length) + 1).padStart(7, "0")}`,
    smtlCharNo: "",
    discYn: disc ? "Y" : "",
    discCmt: disc ? DISC_REASONS[pick(i, 10, DISC_REASONS.length)] : "",
    badJdgCmt: judged ? JUDGE_REASONS[pick(i, 11, JUDGE_REASONS.length)] : "",
    badRmnCmt: "",
    useFreqTp: pick(i, 12, 4) === 0 ? "비상비" : "상비",
    unitSmtlId: "",
    unitSmtlFlmWth: "",
    unitSmtlFlmLth: "",
    smtlPrNo: "",
    smtlChgCmt: csmTp === "조정소모" ? "수량 정정" : "",
    ordChrUid: "",
    moNo: "",
  };
}

/** 표본 60행 + 지어낸 340행. */
export const M30_CONSUMPTION_DEMO_ROWS: M30Row[] = [...M30_CONSUMPTION_ROWS, ...Array.from({ length: EXTRA_COUNT }, (_, i) => extraRow(i))];
