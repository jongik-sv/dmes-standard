/** 화면 설명 — 1차 시험은 시험 화면 두 개만 둔다(설계 §6.2). */
const PAGE_HELP: Readonly<Record<string, string>> = {
  "mls:lsi/subMatConsumeInq":
    "소모실적 조회(샘플): 부재료(도료·필름·화공약품 등)를 공정에서 소모한 실적을 처리일·품목구분·적재위치·소모구분 등으로 조회한다. 판정사유와 A급잔량발생사유만 고칠 수 있다. 샘플 화면이라 저장해도 실제로 저장되지 않는다.",
  "mdm:dmd/dataItemMng":
    "항목 편집: 고른 마스터데이터의 항목 값을 조회하고 고친다. 마스터데이터는 찾기 칸에서 사용자가 직접 골라야 한다. 저장은 행의 저장 단추로 사용자가 한다.",
};

export function pageHelp(pageId: string): string | null {
  return Object.prototype.hasOwnProperty.call(PAGE_HELP, pageId) ? PAGE_HELP[pageId] : null;
}
