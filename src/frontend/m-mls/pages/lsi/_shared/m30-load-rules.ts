/**
 * 상하차실적처리(subMatLoadRslt) 샘플 규칙. 현행 MES M301002020.jsp(setColVal·onEditCellEvent·checkAdr·validationCheck)와
 * 서버 checkError 의 조건·문구를 옮긴 순수 함수다.
 */
import type { M30Row } from "../_data/m30-mock-data";

const str = (v: unknown) => (v == null ? "" : String(v).trim());

/** 상하차를 처리할 수 있는 부재료 진행 상태(A 입고대기·E 가입고·G 수불확정·J 재고). */
export const LOADABLE_PRG_CDS = ["A", "E", "G", "J"];

/** 공정과 하차위치가 다르면 확인을 받는 품목(도료류 S3*, 화공약품 S62, FCL 필름 FRH·S41·S48). */
export function needsProcMatch(smtlCd: string): boolean {
  return smtlCd.startsWith("S3") || ["S62", "FRH", "S41", "S48"].includes(smtlCd.slice(0, 3));
}

/** FCL 품목은 공정 확인을 취소하면 하차위치를 FCL(FL00)로 되돌린다. 그 밖은 비운다. */
export function fallbackLoc(smtlCd: string): string {
  return ["FRH", "S41", "S48"].includes(smtlCd.slice(0, 3)) ? "FL00" : "";
}

/** 행을 체크할 수 있는가(현행 setColVal): 처리 가능한 상태이고 아직 상하차하지 않은 행. */
export function isLoadable(row: M30Row): boolean {
  return LOADABLE_PRG_CDS.includes(str(row.smtlPrgCd)) && str(row.carLodCpltYn) !== "Y";
}

/** 하(상)차위치를 고칠 수 있는가: 체크할 수 있는 반입 행만. 반출은 위치를 고치지 않는다. */
export function isLocEditable(row: M30Row): boolean {
  return isLoadable(row) && str(row.cicoTp) === "I";
}

/** 하차위치가 배차한 공정과 다른가(현행: 위치 코드 앞 2자 ≠ 공정 코드). */
export function isProcMismatch(row: M30Row, newLoc: string): boolean {
  return str(row.cicoTp) === "I" && needsProcMatch(str(row.smtlCd)) && newLoc.slice(0, 2) !== str(row.procCdCode);
}

/** 번지 검사(현행 checkAdr, 반입만): 빈 값이거나 A1~H4. 통과하면 null. */
export function validateAddress(value: string): string | null {
  const v = value.toUpperCase();
  if (!v) return null;
  if (v.length !== 2) return "번지는 2자리로 설정해주시기 바랍니다.";
  if (!/^[A-H][1-4]$/.test(v)) return "번지는 A1~H4 범위내에서만 지정 가능합니다.";
  return null;
}

/** [저장] 전 화면 검사(현행 validationCheck). rows 는 보이는 품목상세, checked 는 체크한 행 키(rowId). */
export function validateLoadSave(rows: readonly M30Row[], checked: ReadonlySet<string>): string | null {
  if (!rows.length) return "실적처리할 배차번호를 선택하세요.";
  for (const row of rows) {
    const id = str(row.smtlId);
    if (!checked.has(str(row.rowId)) || str(row.cicoTp) !== "I") continue;
    if (str(row.smtlLoc) === "B001" && !str(row.smtlLocAdr)) return `[${id}]의 번지를 입력하세요.`;
    if (!str(row.smtlLoc)) return `[${id}]의 하차위치를 입력하세요.`;
  }
  if (!checked.size) return "처리할 포장ID 를 체크하세요.";
  return null;
}

/** 서버 검사(현행 checkError) 중 표본으로 보일 수 있는 것: 도료류(S31~S37) 차량이 입문 전이면 막는다. */
export function serverCheckError(row: M30Row, meaStarted: boolean): string | null {
  const id = str(row.smtlId);
  if (!LOADABLE_PRG_CDS.includes(str(row.smtlPrgCd))) return `[${id}]은(는) 처리할 수 없는 상태입니다`;
  const knd = str(row.smtlKndTp);
  if (/^S3[1-7]$/.test(knd) && !meaStarted) return `[${id}]은(는) 입문이 완료되지 않았습니다`;
  return null;
}
