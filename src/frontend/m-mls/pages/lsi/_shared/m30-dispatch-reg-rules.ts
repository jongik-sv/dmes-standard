/**
 * 배차등록(일반)(subMatDispatchReg) 샘플 규칙. 현행 MES M301001020.jsp(validationCheck·checkGridData·checkRFID·
 * checkFlowChlAndDup·checkAlcQty·checkSmtlId·copy·onEditCellEvent)의 조건·문구를 옮긴 순수 함수다.
 */
import type { M30Row } from "../_data/m30-mock-data";

const str = (v: unknown) => (v == null ? "" : String(v).trim());
const num = (v: unknown) => (v == null || v === "" ? 0 : Number(v));

export type DispatchCommon = { alcCarDd: string; carNoFul: string; rfidNo: string; drvTelNo: string; drvNm: string };

/** 배차 구분: 1 자재코드 · 2 PR번호 · 3 무상입고 · 4 대체입고. */
export const ALC_CAR_TP_LABEL: Record<string, string> = { "1": "자재코드", "2": "PR", "3": "무상", "4": "대체" };
const PAINT_KINDS = ["S31", "S32", "S33", "S34", "S35", "S37"];
const ZINC_PROCS = ["2CGL", "3CGL", "4CGL", "5CGL"];

/** 한글을 2바이트로 센 길이(현행 hanCheck). */
export const byteLength = (v: string) => [...v].reduce((s, c) => s + (c.charCodeAt(0) > 0x7f ? 2 : 1), 0);

/** 칸 편집 가능 여부(현행 setColType). */
export const editableOf = {
  smtlId: (r: M30Row) => str(r.dirInpYn) === "Y",
  smtlLotNo: (r: M30Row) => str(r.smtlLotNoUseYn) === "Y",
  smtlFlowChl: (r: M30Row) => str(r.alcCarTp) === "2" && str(r.flowFixed) !== "Y" && str(r.smtlMeaYn) === "Y",
  meaPart: (r: M30Row) => str(r.smtlMeaYn) === "Y",
  meaCnt: (r: M30Row) => str(r.smtlMeaYn) === "Y" && str(r.smtlStkMovUnt) !== "P",
};

/** 팝업에서 고른 후보로 새 줄을 만든다(현행 pop01 의 탭별 세팅 값). */
export function newLine(src: M30Row, alcCarTp: "1" | "2" | "3", rowId: string): M30Row {
  const isPr = alcCarTp === "2";
  const lamina = ["FRH", "S41", "S48"].includes(str(src.smtlKndTp));
  const flow = isPr ? str(src.smtlFlowChl) : "";
  return {
    rowId,
    alcCarTp,
    whsTp: alcCarTp === "3" ? "B" : "A",
    smtlCd: src.smtlCd,
    smtlCusCd: alcCarTp === "3" ? "무상샘플" : "",
    smtlSpc: src.smtlSpc,
    smtlKndTp: src.smtlKndTp,
    smtlId: "",
    smtlCharNo: src.smtlCharNo ?? "",
    smtlLotNo: "",
    smtlPrNo: isPr ? src.smtlPrNo : "",
    procCd: isPr && lamina ? "FCL" : src.procCd,
    smtlFlowChl: flow,
    flowFixed: isPr && flow === "내수" ? "Y" : "",
    alcCarQty: null,
    crynRepQty: 0,
    alcCarUnt: src.alcCarUnt,
    deTp: "",
    deCnt: null,
    pltTp: "",
    pltCnt: null,
    sampleYn: alcCarTp === "3" ? "Y" : "",
    smtlMeaYn: src.smtlMeaYn,
    dirInpYn: src.dirInpYn,
    smtlLotNoUseYn: src.smtlLotNoUseYn,
    smtlStkMovUnt: src.smtlStkMovUnt,
    prQty: isPr ? src.prQty : null,
    alcTotQty: isPr ? src.alcTotQty : null,
    useFreqTp: isPr ? src.useFreqTp : "",
  };
}

/** 품목 복사(현행 copy): 대체량이 있으면 막는다. 포장ID 는 비운다. */
export function copyDispatchLine(row: M30Row, rowId: string): { row: M30Row | null; error: string | null } {
  if (num(row.crynRepQty) > 0) return { row: null, error: "대체량이 존재하는 품목은 복사 불가합니다." };
  return { row: { ...row, rowId, smtlId: "" }, error: null };
}

/** 칸 편집 검사(현행 onEditCellEvent): 아연 S1000006 공정. 이동단위 P 는 유형을 고르면 개수 1. */
export function onLineEdit(row: M30Row, field: string, value: string): { patch: M30Row; error: string | null } {
  if (field === "procCd" && str(row.smtlCd) === "S1000006" && !ZINC_PROCS.includes(value))
    return { patch: {}, error: "해당 아연은 2,3,4,5CGL만 선택가능합니다" };
  if ((field === "deTp" || field === "pltTp") && str(row.smtlStkMovUnt) === "P") {
    const cnt = field === "deTp" ? "deCnt" : "pltCnt";
    return { patch: { [field]: value, [cnt]: value ? 1 : null }, error: null };
  }
  if (field === "smtlId") return { patch: { smtlId: value.toUpperCase() }, error: null };
  return { patch: { [field]: value }, error: null };
}

/** 공통 정보 검사(현행 checkGridData — Grid_1). */
export function validateCommon(c: DispatchCommon, today: string): string | null {
  if (!c.alcCarDd) return "입문예정일자을(를) 입력하세요.";
  if (!c.carNoFul.trim()) return "차량번호을(를) 입력하세요.";
  if (!c.drvTelNo.trim()) return "운전자전화번호을(를) 입력하세요.";
  if (!c.drvNm.trim()) return "운전자명을(를) 입력하세요.";
  if (!/^\d+$/.test(c.drvTelNo)) return "운전자전화번호은(는) 숫자만 입력 가능합니다.";
  if (c.drvTelNo.length < 10 || c.drvTelNo.length > 11) return "운전자전화번호가 유효하지 않습니다.";
  if (c.alcCarDd.replaceAll("-", "") < today.replaceAll("-", "")) return `입문예정일자는 [${today}]보다 이전으로 설정할 수 없습니다.`;
  if (byteLength(c.carNoFul) > 20) return "차량번호가 너무 길어서 저장할 수 없습니다.";
  return null;
}

/** 상세 줄 검사(현행 checkGridData — Grid_2). */
export function validateLine(r: M30Row): string | null {
  const mea = str(r.smtlMeaYn) === "Y";
  if (mea && str(r.deTp) && !str(r.deCnt)) return "공제물 수량을 입력하세요.";
  if (mea && str(r.pltTp) && !str(r.pltCnt)) return "파렛트 수량을 입력하세요.";
  if (str(r.alcCarTp) === "4" && num(r.alcCarQty) !== num(r.crynRepQty)) return "배차수량과 대체수량은 같아야 합니다";
  if (editableOf.smtlLotNo(r) && !str(r.smtlLotNo)) return "LOT번호를 입력하세요.";
  if (editableOf.smtlId(r) && !str(r.smtlId)) return "포장ID을(를) 입력하세요.";
  if (!str(r.procCd)) return "공정코드을(를) 입력하세요.";
  if (editableOf.smtlFlowChl(r) && !str(r.smtlFlowChl)) return "유통경로을(를) 입력하세요.";
  if (!str(r.alcCarQty)) return "배차수량을(를) 입력하세요.";
  if (Number.isNaN(Number(r.alcCarQty))) return "배차수량은(는) 숫자만 입력 가능합니다.";
  return null;
}

/** RFID 검사(현행): 계량 품목이 하나라도 있을 때만 검사한다. */
export function validateRfid(rfidNo: string, lines: readonly M30Row[], inUse: ReadonlySet<string>): string | null {
  if (!lines.some((l) => str(l.smtlMeaYn) === "Y")) return null;
  if (!rfidNo) return "RFID 번호를 입력하세요.";
  if (rfidNo.length !== 4) return "RFID 번호는 4자리입니다.";
  if (!/^\d+$/.test(rfidNo)) return "RFID 번호는 숫자만 입력 가능합니다.";
  if (inUse.has(rfidNo)) return `${rfidNo}카드는 사용종료가 되지 않았습니다 <br> 다른 RFID카드를 등록하세요.`;
  return null;
}

/** 유통경로 통일·중복 검사(현행 checkFlowChlAndDup). 중복은 이동단위 Q 품목의 9개 칸 조합. */
export function validateFlowAndDup(lines: readonly M30Row[]): string | null {
  const flowByPr = new Map<string, string>();
  for (const l of lines) {
    const pr = str(l.smtlPrNo);
    if (!pr || !str(l.smtlFlowChl)) continue;
    const prev = flowByPr.get(pr);
    if (prev && prev !== str(l.smtlFlowChl)) return `PR번호 [${pr}]의 유통 경로를 내수 또는 로컬 중 한가지로 통일하세요.`;
    flowByPr.set(pr, str(l.smtlFlowChl));
  }
  const seen = new Set<string>();
  for (const l of lines) {
    if (str(l.smtlStkMovUnt) !== "Q") continue;
    const key = ["smtlCd", "smtlId", "smtlLotNo", "smtlPrNo", "procCd", "smtlFlowChl", "deTp", "pltTp", "whsTp"].map((k) => str(l[k])).join("|");
    if (seen.has(key)) return `${str(l.smtlCd)}의 배차 상세 정보중에 중복되는 내용이 존재합니다.`;
    seen.add(key);
  }
  return null;
}

/** 배차총량 검사(현행 checkAlcQty): PR 별 기배차량 + 이번 배차량을 발주량과 비교. */
export function validateAlcTotal(lines: readonly M30Row[]): string | null {
  const sum = new Map<string, number>();
  for (const l of lines) {
    const pr = str(l.smtlPrNo);
    if (!pr) continue;
    const total = (sum.get(pr) ?? 0) + num(l.alcCarQty);
    sum.set(pr, total);
    const all = total + num(l.alcTotQty);
    const prQty = num(l.prQty);
    const over = all - prQty;
    if (PAINT_KINDS.includes(str(l.smtlKndTp))) {
      if (all > prQty) {
        return ["A", "B"].includes(str(l.useFreqTp))
          ? `PR번호 [${pr}]의 배차 총 수량이 초과허용량을 (${over})초과하였습니다.`
          : `PR번호 [${pr}]의 배차 총 수량이 발주량을 (${over})초과하였습니다.`;
      }
    } else if (str(l.alcCarUnt).toUpperCase() !== "KG" && all > prQty * 1.2) {
      return `PR번호 [${pr}]의 배차 총 수량이 발주량의 20%를 초과하였습니다.`;
    } else if (str(l.alcCarUnt).toUpperCase() === "KG" && all > prQty * 1.05) {
      return `PR번호 [${pr}]의 배차 총 수량이 발주량의 5%를 초과하였습니다.`;
    }
  }
  return null;
}

/** 포장ID 검사(현행 checkSmtlId): 8자리, 이미 있는 ID·같은 배차 안 중복 금지. */
export function validateSmtlIds(lines: readonly M30Row[], existing: ReadonlySet<string>): string | null {
  const mine = new Set<string>();
  for (const l of lines) {
    const id = str(l.smtlId);
    if (!id) continue;
    if (id.length !== 8) return "포장ID의 길이는 8자리입니다.";
    if (existing.has(id) || mine.has(id)) return `포장ID [${id}]는 이미 존재하는 ID입니다.`;
    mine.add(id);
  }
  return null;
}

/** [임시저장] 전 전체 검사(현행 validationCheck 순서). */
export function validateDispatch(
  slpCd: string,
  common: DispatchCommon,
  lines: readonly M30Row[],
  today: string,
  ctx: { existingIds: ReadonlySet<string>; rfidInUse: ReadonlySet<string> },
): { error: string | null; rowId?: string } {
  if (!slpCd) return { error: "공급업체코드를 입력하세요." };
  const commonError = validateCommon(common, today);
  if (commonError) return { error: commonError };
  for (const l of lines) {
    const e = validateLine(l);
    if (e) return { error: e, rowId: str(l.rowId) };
  }
  if (!lines.length) return { error: "배차 상세 정보를 등록하세요." };
  return {
    error:
      validateRfid(common.rfidNo, lines, ctx.rfidInUse) ??
      validateFlowAndDup(lines) ??
      validateAlcTotal(lines) ??
      validateSmtlIds(lines, ctx.existingIds),
  };
}

/** 수량 합계(현행 pop02): 부재료 규격별·공제물 유형별·파렛트 유형별 합. */
export function summarize(lines: readonly M30Row[]): M30Row[] {
  const acc = new Map<string, M30Row>();
  const add = (group: string, name: string, qty: number, unt: string) => {
    if (!name) return;
    const key = `${group}|${name}`;
    const prev = acc.get(key);
    acc.set(key, { rowId: key, group, name, qty: num(prev?.qty) + qty, unt });
  };
  for (const l of lines) {
    add("부재료", str(l.smtlSpc), num(l.alcCarQty), str(l.alcCarUnt));
    add("공제물", str(l.deTp), num(l.deCnt), "개");
    add("파렛트", str(l.pltTp), num(l.pltCnt), "개");
  }
  return [...acc.values()];
}
