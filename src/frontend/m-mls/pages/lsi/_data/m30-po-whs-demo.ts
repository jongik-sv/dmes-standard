/**
 * PO기준 입고(subMatPoWhs) 샘플 표본. 배차정보 조회 표본(m30-mock-data.ts)의 배차 5건을 「반입(B)까지 끝나 입고를 기다리는」
 * 상태로 바꾸고, 부재료코드·공급업체별 PO 와 계량 정보를 지어 붙였다. 차량·업체·품목·배차수량은 표본 그대로이고,
 * PO 번호·잔량·단가·계량중량과 입고 가능 여부는 화면 동작(분할 입고·잔량 0·무상입고·계량 미완료)을 보이려고 정했다.
 */
import { M30_DISPATCH_DETAILS, M30_DISPATCH_ROWS, M30_LOC_OPTIONS, type M30Row } from "./m30-mock-data";

type Plan = {
  /** 계량 완료 여부 — 미완료면 모든 줄이 입고 불가(계량미완료). */
  measured: boolean;
  /** 아직 반입 전(A)인 줄 번호 — 입고 불가(배차 미접수). */
  notArrivedIdx?: number[];
  /** 무상입고(B)인 줄 번호 — PO 를 고를 수 없다. */
  freeIdx?: number[];
};

const PLANS: Record<string, Plan> = {
  "20261124A0022": { measured: true, notArrivedIdx: [9], freeIdx: [14] },
  "20261124A0006": { measured: true },
  "20261119A0004": { measured: true },
  "20261123A0009": { measured: true },
  "20261110A0044": { measured: false },
};

/** 부재료코드 → PO 목록 [PO번호, 행번, 발주량, 입고누적, 단가]. 지정이 없으면 배차수량 합의 3배로 하나 짓는다. */
const PO_PLANS: Record<string, [string, string, number, number, number][]> = {
  S3115867: [
    ["4500182211", "10", 800, 500, 5200],
    ["4500183307", "20", 1500, 500, 5200],
  ],
  S3300005: [
    ["4500181904", "10", 720, 720, 2100],
    ["4500183310", "10", 1200, 300, 2100],
  ],
  S1000003: [["4500180055", "10", 120000, 60000, 3450]],
  S2000014: [["4500180071", "10", 90000, 40000, 3900]],
  S6200075: [["4500182640", "30", 6000, 3500, 820]],
};

const UNIT_PRICE: Record<string, number> = { S31: 5200, S32: 4800, S33: 2100, S36: 310, S37: 6100 };

const locCodeOf = (label: unknown) => M30_LOC_OPTIONS.find((o) => o.value && o.label === String(label ?? ""))?.value ?? "";
const prdNameOf = (spec: unknown) => String(spec ?? "").split(";")[0].trim();
/** 공제물 무게: 「드럼 20(Kg)」 × 개수. */
const deQtyOf = (deTp: unknown, deCnt: unknown) => {
  const m = /([\d.]+)\s*\(Kg\)/i.exec(String(deTp ?? ""));
  return m ? Number(m[1]) * Number(deCnt ?? 0) : 0;
};

/** 기본 적재위치(현행 SQL): S65 → P001, S620001·S620000 → X001, 그 밖은 배차 공정의 위치. */
export function defaultWhsLoc(smtlCd: string, procLoc: string): string {
  if (smtlCd.startsWith("S65")) return "P001";
  if (smtlCd.startsWith("S620001") || smtlCd.startsWith("S620000")) return "X001";
  return procLoc;
}

export const M30_PO_WHS_DISPATCHES: M30Row[] = M30_DISPATCH_ROWS.filter((r) => PLANS[String(r.alcCarNo)]).map((r) => {
  const details = M30_DISPATCH_DETAILS[String(r.alcCarNo)] ?? [];
  const plan = PLANS[String(r.alcCarNo)];
  return {
    alcCarNo: r.alcCarNo,
    meaReqNo: r.meaReqNo || `${String(r.alcCarNo).slice(0, 8)}M${String(r.alcCarNo).slice(-4)}`,
    meaNoList: plan.measured ? `${String(r.alcCarNo).slice(2, 8)}W${String(r.alcCarNo).slice(-3)}` : "",
    smtlPrdNmList: [...new Set(details.map((d) => prdNameOf(d.smtlSpc)))].join(", "),
    smtlSlpCd: r.smtlSlpCd,
    smtlSlpNm: r.smtlSlpNm,
    carNoFul: r.carNoFul,
    alcCarRgsDd: String(r.alcCarRgsDh ?? "").slice(0, 10),
  };
});

/** 배차번호 → 입고대상 줄. 입고수량 기본값은 배차수량, 입고 불가 줄은 사유를 단다. */
export const M30_PO_WHS_LINES: Record<string, M30Row[]> = Object.fromEntries(
  Object.entries(PLANS).map(([alcCarNo, plan]) => {
    const slp = M30_DISPATCH_ROWS.find((r) => r.alcCarNo === alcCarNo);
    const rows = (M30_DISPATCH_DETAILS[alcCarNo] ?? []).map((d, i): M30Row => {
      const notArrived = plan.notArrivedIdx?.includes(i) ?? false;
      const possTxt = notArrived ? "배차 미접수(반입 전)" : !plan.measured ? "계량미완료" : "";
      const smtlCd = String(d.smtlCd);
      return {
        rowId: `${alcCarNo}-${i + 1}`,
        copy: "",
        alcCarNo,
        alcCarLn: i + 1,
        smtlId: d.smtlId,
        smtlCd,
        smtlPrdNm: prdNameOf(d.smtlSpc),
        smtlSpc: d.smtlSpc,
        smtlKndTp: smtlCd.slice(0, 3),
        smtlSlpCd: slp?.smtlSlpCd ?? "",
        whsTp: plan.freeIdx?.includes(i) ? "B" : "A",
        deQty: deQtyOf(d.deTp, d.deCnt),
        alcCarQty: d.alcCarQty,
        alcCarUnt: d.alcCarUnt,
        whsQty: possTxt ? null : d.alcCarQty,
        whsCnt: null,
        smtlLoc: possTxt ? "" : defaultWhsLoc(smtlCd, locCodeOf(d.procCd)),
        smtlLocAdr: "",
        whsPstDd: "",
        smtlPoNo: "",
        smtlPoLn: "",
        whsPossFg: possTxt ? "N" : "Y",
        whsPossTxt: possTxt || "입고가능",
      };
    });
    return [alcCarNo, rows];
  }),
);

/** 계량정보: 배차의 부재료코드마다 한 줄(계량 완료한 배차만). 계량중량 = 배차수량 합 + 공제물. */
export const M30_PO_WHS_MEASURES: Record<string, M30Row[]> = Object.fromEntries(
  M30_PO_WHS_DISPATCHES.map((disp) => {
    const lines = M30_PO_WHS_LINES[String(disp.alcCarNo)] ?? [];
    if (!disp.meaNoList) return [String(disp.alcCarNo), []];
    const byCd = new Map<string, M30Row>();
    for (const [i, l] of lines.entries()) {
      const prev = byCd.get(String(l.smtlCd));
      const proc = String(M30_DISPATCH_DETAILS[String(disp.alcCarNo)]?.[i]?.procCd ?? "");
      byCd.set(String(l.smtlCd), {
        rowId: `${String(disp.alcCarNo)}-${String(l.smtlCd)}`,
        meaNo: disp.meaNoList,
        meaQty: Number(prev?.meaQty ?? 0) + Number(l.alcCarQty ?? 0) + Number(l.deQty ?? 0),
        procCd: proc,
        smtlCd: l.smtlCd,
      });
    }
    return [String(disp.alcCarNo), [...byCd.values()]];
  }),
);

/** PO 목록(부재료코드·공급업체 단위). remainOrgQty = 발주량 − 입고누적. */
export const M30_PO_ROWS: M30Row[] = (() => {
  const out: M30Row[] = [];
  const seen = new Set<string>();
  for (const [alcCarNo, lines] of Object.entries(M30_PO_WHS_LINES)) {
    const slp = M30_DISPATCH_ROWS.find((r) => r.alcCarNo === alcCarNo);
    for (const l of lines) {
      const cd = String(l.smtlCd);
      if (seen.has(cd)) continue;
      seen.add(cd);
      const total = lines.filter((x) => x.smtlCd === cd).reduce((s, x) => s + Number(x.alcCarQty ?? 0), 0);
      const plans = PO_PLANS[cd] ?? [[`45001${String(out.length + 1).padStart(5, "0")}`, "10", total * 3, total, UNIT_PRICE[cd.slice(0, 3)] ?? 1000]];
      for (const [poNo, poLn, pordQty, cmlQty, price] of plans) {
        out.push({
          rowId: `${poNo}-${poLn}`,
          smtlPoNo: poNo,
          smtlPoLn: poLn,
          smtlSpc: l.smtlSpc,
          smtlPordQty: pordQty,
          whsCmlQty: cmlQty,
          remainOrgQty: pordQty - cmlQty,
          smtlPordUntPrc: price,
          smtlPordUnt: l.alcCarUnt,
          smtlFlowChl: "내수",
          poCrtDd: "2026-10-15",
          poCrtPrsId: "구매01",
          dlvSchDd: "2026-11-30",
          smtlSlpCd: slp?.smtlSlpCd ?? "",
          smtlSlpNm: slp?.smtlSlpNm ?? "",
          smtlCd: cd,
        });
      }
    }
  }
  return out;
})();
