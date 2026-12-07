/**
 * 배차등록(일반)(subMatDispatchReg) 샘플 표본. 배차정보 조회 표본(m30-mock-data.ts)의 배차 상세에서
 * 공급업체별 부재료(자재코드 검색)와 PR(PR번호 검색) 후보를 뽑는다. 부재료 속성(계량·직접입고·LOT 사용·이동단위)과
 * PR 발주량·기배차량·사용빈도는 화면 검사(배차총량·RFID·포장ID)를 보이려고 품목 구분에 따라 정했다.
 */
import { M30_DISPATCH_DETAILS, M30_DISPATCH_ROWS, M30_KND_TP_OPTIONS, type M30Row } from "./m30-mock-data";

const str = (v: unknown) => (v == null ? "" : String(v).trim());
const PAINT_KINDS = ["S31", "S32", "S33", "S34", "S35", "S37"];

/** 품목 구분으로 정한 부재료 속성. */
function attrsOf(kind: string) {
  const paint = PAINT_KINDS.includes(kind);
  return {
    smtlMeaYn: kind === "S36" ? "N" : "Y",
    dirInpYn: paint ? "Y" : "N",
    smtlLotNoUseYn: paint ? "Y" : "N",
    smtlStkMovUnt: kind === "S62" ? "P" : "Q",
  };
}

const slpOf = (alcCarNo: string) => M30_DISPATCH_ROWS.find((r) => r.alcCarNo === alcCarNo);

/** 공급업체 선택 목록(상세가 있는 배차의 업체만). */
export const M30_REG_SUPPLIERS: { value: string; label: string }[] = [
  ...new Map(
    Object.keys(M30_DISPATCH_DETAILS)
      .map((no) => slpOf(no))
      .filter((r): r is M30Row => !!r)
      .map((r) => [str(r.smtlSlpCd), { value: str(r.smtlSlpCd), label: str(r.smtlSlpNm) }]),
  ).values(),
];

/** 자재코드 검색 후보: 업체 × 부재료코드 한 줄. */
export const M30_REG_MATERIALS: M30Row[] = (() => {
  const out = new Map<string, M30Row>();
  for (const [no, lines] of Object.entries(M30_DISPATCH_DETAILS)) {
    const slp = slpOf(no);
    for (const d of lines) {
      const key = `${str(slp?.smtlSlpCd)}|${str(d.smtlCd)}`;
      if (out.has(key)) continue;
      const kind = str(d.smtlKndTp);
      out.set(key, {
        rowId: key,
        smtlSlpCd: str(slp?.smtlSlpCd),
        smtlCd: d.smtlCd,
        smtlSpc: d.smtlSpc,
        smtlKndTp: kind,
        smtlKndNm: M30_KND_TP_OPTIONS.find((o) => o.value === kind)?.label ?? kind,
        smtlCharNo: d.smtlCharNo,
        alcCarUnt: d.alcCarUnt,
        procCd: d.procCd,
        ...attrsOf(kind),
      });
    }
  }
  return [...out.values()];
})();

/** PR번호 검색 후보: PR 마다 발주량·기배차량(다른 배차 합)·유통경로·사용빈도. */
export const M30_REG_PRS: M30Row[] = (() => {
  const out = new Map<string, M30Row>();
  for (const [no, lines] of Object.entries(M30_DISPATCH_DETAILS)) {
    const slp = slpOf(no);
    for (const d of lines) {
      const pr = str(d.smtlPrNo);
      if (!pr) continue;
      const prev = out.get(pr);
      const qty = Number(d.alcCarQty ?? 0);
      if (prev) {
        prev.alcTotQty = Number(prev.alcTotQty) + qty;
        continue;
      }
      const kind = str(d.smtlKndTp);
      out.set(pr, {
        rowId: pr,
        smtlPrNo: pr,
        smtlSlpCd: str(slp?.smtlSlpCd),
        smtlCd: d.smtlCd,
        smtlSpc: d.smtlSpc,
        smtlKndTp: kind,
        alcCarUnt: d.alcCarUnt,
        procCd: d.procCd,
        smtlFlowChl: str(d.smtlFlowChl) || "내수",
        alcTotQty: qty,
        prQty: 0,
        useFreqTp: "",
        ...attrsOf(kind),
      });
    }
  }
  // 발주량은 기배차량에 여유를 둔다: 도료는 한 드럼(200)만, 그 밖은 2배. 첫 도료 PR 은 사용빈도 A(초과허용량 문구).
  let firstPaint = true;
  for (const pr of out.values()) {
    const paint = PAINT_KINDS.includes(str(pr.smtlKndTp));
    pr.prQty = paint ? Number(pr.alcTotQty) + 200 : Number(pr.alcTotQty) * 2;
    if (paint && firstPaint) {
      pr.useFreqTp = "A";
      firstPaint = false;
    }
  }
  return [...out.values()];
})();

/** 이미 있는 포장ID(중복 검사용). */
export const M30_REG_EXISTING_IDS: ReadonlySet<string> = new Set(
  Object.values(M30_DISPATCH_DETAILS)
    .flat()
    .map((d) => str(d.smtlId))
    .filter(Boolean),
);

/** 아직 사용종료되지 않은 RFID 카드(11-24 이후 배차에 쓰인 카드). */
export const M30_REG_RFID_IN_USE: ReadonlySet<string> = new Set(
  M30_DISPATCH_ROWS.filter((r) => str(r.alcCarDd) >= "2026-11-24")
    .map((r) => str(r.rfidNo))
    .filter(Boolean),
);

export const M30_REG_PROC_OPTIONS: string[] = [
  ...new Set(Object.values(M30_DISPATCH_DETAILS).flat().map((d) => str(d.procCd)).filter(Boolean)),
].sort();
export const M30_REG_DE_TP_OPTIONS = ["드럼 18(Kg)", "드럼 20(Kg)", "TOTE 220(Kg)"];
export const M30_REG_PLT_TP_OPTIONS = ["목재 파렛트 15(Kg)", "플라스틱 파렛트 20(Kg)"];
export const M30_REG_FLOW_OPTIONS = ["내수", "로컬", "구매확인서"];
