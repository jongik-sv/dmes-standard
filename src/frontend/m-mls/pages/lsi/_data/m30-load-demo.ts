/**
 * 상하차실적처리(subMatLoadRslt) 샘플 표본. 배차정보 조회 표본(m30-mock-data.ts 의 M30_DISPATCH_ROWS·DETAILS) 중
 * 상세가 있는 배차를 「확정했고 상하차 전」 상태로 바꿔 쓴다. 차량·업체·품목·수량은 표본 그대로이고,
 * 처리 상태(상하차 완료 여부·진행 상태·입문 여부·반입/반출)만 화면 동작을 보이려고 정했다.
 */
import {
  M30_DISPATCH_DETAILS,
  M30_DISPATCH_ROWS,
  M30_KND_TP_OPTIONS,
  M30_LOC_OPTIONS,
  type M30Row,
} from "./m30-mock-data";

type Plan = {
  /** 반입 I · 반출 O */
  cicoTp: "I" | "O";
  /** 차량 입문(계량 시작) 여부 — 도료류는 입문 전이면 상하차를 막는다. */
  meaStarted: boolean;
  /** 이미 상하차한 줄 수(앞에서부터). */
  doneCount: number;
  /** 진행 상태가 처리 불가(C 입고완료)인 줄 번호(0부터). */
  blockedIdx?: number[];
};

const PLANS: Record<string, Plan> = {
  "20261118A0043": { cicoTp: "I", meaStarted: true, doneCount: 0 },
  "20261110A0044": { cicoTp: "I", meaStarted: true, doneCount: 0, blockedIdx: [3] },
  "20261118A0026": { cicoTp: "I", meaStarted: true, doneCount: 5 },
  "20261124A0022": { cicoTp: "I", meaStarted: false, doneCount: 0 },
  "20261123A0009": { cicoTp: "I", meaStarted: true, doneCount: 0 },
  "20261104A0046": { cicoTp: "O", meaStarted: true, doneCount: 0 },
};

const locCodeOf = (label: unknown) => M30_LOC_OPTIONS.find((o) => o.value && o.label === String(label ?? ""))?.value ?? "";
const kndLabelOf = (code: unknown) => M30_KND_TP_OPTIONS.find((o) => o.value === String(code ?? ""))?.label ?? String(code ?? "");

export const M30_LOAD_DISPATCHES: M30Row[] = M30_DISPATCH_ROWS.filter((r) => PLANS[String(r.alcCarNo)]).map((r) => {
  const plan = PLANS[String(r.alcCarNo)];
  const details = M30_DISPATCH_DETAILS[String(r.alcCarNo)] ?? [];
  return {
    alcCarNo: r.alcCarNo,
    alcCarDd: r.alcCarDd,
    alcCarRgsDd: String(r.alcCarRgsDh ?? "").slice(0, 10),
    smtlSlpCd: r.smtlSlpCd,
    smtlSlpNm: r.smtlSlpNm,
    rfidNo: r.rfidNo,
    carNoFul: r.carNoFul,
    smtlMeaYn: details.some((d) => d.deTp || d.pltTp) ? "Y" : "N",
    drvNm: r.drvNm,
    drvTelNo: r.drvTelNo,
    cicoTp: plan.cicoTp === "I" ? "반입" : "반출",
    meaStarted: plan.meaStarted ? "Y" : "",
  };
});

/** 배차번호 → 포장ID 상세. smtlLoc 은 처음에 배차 공정의 위치(반입) 또는 지금 위치(반출)다. */
export const M30_LOAD_DETAILS: Record<string, M30Row[]> = Object.fromEntries(
  Object.entries(PLANS).map(([alcCarNo, plan]) => {
    const rows = (M30_DISPATCH_DETAILS[alcCarNo] ?? []).map((d, i): M30Row => {
      const procLoc = locCodeOf(d.procCd);
      const done = i < plan.doneCount;
      return {
        rowId: d.rowId,
        alcCarNo,
        smtlId: d.smtlId,
        smtlLotNo: d.smtlLotNo,
        smtlKndTp: d.smtlKndTp,
        smtlKndNm: kndLabelOf(d.smtlKndTp),
        smtlCd: d.smtlCd,
        smtlClrCd: d.smtlClrCd,
        smtlCharNo: d.smtlCharNo,
        alcCarQty: d.alcCarQty,
        crynRepQty: d.crynRepQty,
        alcCarUnt: d.alcCarUnt,
        deTp: d.deTp,
        deCnt: d.deCnt,
        pltTp: d.pltTp,
        pltCnt: d.pltCnt,
        procCd: d.procCd,
        procCdCode: procLoc.slice(0, 2),
        cicoTp: plan.cicoTp,
        smtlLoc: plan.cicoTp === "O" ? "A001" : procLoc,
        smtlLocOrg: plan.cicoTp === "O" ? "A001" : procLoc,
        smtlLocAdr: "",
        drumTp: String(d.deTp ?? "").startsWith("드럼") ? "D" : "",
        smtlPrgCd: done ? "B" : plan.blockedIdx?.includes(i) ? "C" : "A",
        carLodCpltYn: done ? "Y" : "",
      };
    });
    return [alcCarNo, rows];
  }),
);
