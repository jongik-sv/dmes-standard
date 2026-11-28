/**
 * 작성일: 2026-11-28
 * 내용: 대표 메뉴 경로 뒤 「외 N곳」 — 한 오브젝트가 여러 메뉴 자리(셋·폴더)에 놓일 때 (메뉴 셋 시안 D10)
 *
 * 서버는 대표 메뉴 하나(WEB 먼저, 트리 순서)의 경로와 MENU_CNT(이 오브젝트를 가리키는 메뉴 행 수, 모든 셋)를 낸다.
 * 화면은 대표 경로를 그대로 보이고, 나머지 자리 수를 「외 N곳」으로 덧붙인다.
 */

/** MENU_CNT 로 「외 N곳」 꼬리. 2곳 이상일 때만 값이 있다(앞에 공백 하나). 빈 값·숫자 아님·0·1 = "". */
export function morePlacesSuffix(menuCnt: unknown): string {
  const n = Number(menuCnt);
  if (!Number.isFinite(n) || n < 2) return "";
  return ` 외 ${Math.floor(n) - 1}곳`;
}
