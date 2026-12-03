/**
 * 그리드 셀 드래그 복사 — 여러 칸에 걸친 선택을 「칸은 탭, 행은 줄바꿈」 글로 바꾼다(엑셀에 그대로 붙는 모양).
 *
 * AgDataGrid 는 셀 글자 선택을 ag-grid 옵션(enableCellTextSelection)이 아니라 CSS(grid.css 의 user-select: text)로 연다.
 * 옵션을 켜면 ag-grid-react 가 칸마다 감싸개 두 겹(div.ag-cell-wrapper > span.ag-cell-value)을 더 만들어 스크롤 비용이
 * 커진다(C10B1040 실측: 화면 DOM 10,113 → 8,085, 스크롤 메인 스레드 시간 약 20% 감소, 2026-12-02). 감싸개가 없으면
 * 브라우저 기본 복사가 칸 사이에 구분을 넣지 않아 값이 붙어 나오므로, 그리드의 copy 이벤트에서 이 함수로 글을 만든다.
 */

/** 드래그 선택 대상이 아닌 열 — 체크박스 선택 열(grid.css 의 user-select: none 과 같은 대상). */
const SKIP_COL_IDS = new Set(["ag-Grid-SelectionColumn"]);

/** 행 번호 문자열 → 정렬 값. 위 고정 행(`t-0`)은 본문 앞, 아래 고정 행(`b-0`)은 본문 뒤. */
function rowOrder(rowIndex: string): number {
  const pinned = /^([tb])-(\d+)$/.exec(rowIndex);
  if (pinned) return (pinned[1] === "t" ? -1e9 : 1e9) + Number(pinned[2]);
  const n = Number(rowIndex);
  return Number.isFinite(n) ? n : 0;
}

function cellText(cell: HTMLElement): string {
  const raw = cell.innerText || cell.textContent || "";
  return raw.replace(/[\t\r\n]+/g, " ").trim();
}

/**
 * `root`(그리드 상자) 안에서 `range` 에 걸친 칸을 모아 탭·줄바꿈 글로 만든다.
 * 걸친 칸이 둘 미만이면 null — 칸 하나 안의 일부 글자 선택이나 그리드 밖 선택은 브라우저 기본 복사에 맡긴다.
 * 행은 `row-index`(고정 열 컨테이너의 같은 행과 합친다), 칸은 `aria-colindex` 순이다.
 */
export function selectedCellsText(root: HTMLElement, range: Range): string | null {
  const rows = new Map<string, Array<{ col: number; text: string }>>();
  let count = 0;
  for (const el of Array.from(root.querySelectorAll<HTMLElement>(".ag-row .ag-cell"))) {
    if (!range.intersectsNode(el)) continue;
    if (SKIP_COL_IDS.has(el.getAttribute("col-id") ?? "")) continue;
    const rowIndex = el.closest(".ag-row")?.getAttribute("row-index");
    if (rowIndex == null) continue;
    const list = rows.get(rowIndex) ?? [];
    list.push({ col: Number(el.getAttribute("aria-colindex") ?? 0), text: cellText(el) });
    rows.set(rowIndex, list);
    count++;
  }
  if (count < 2) return null;
  return [...rows.entries()]
    .sort((a, b) => rowOrder(a[0]) - rowOrder(b[0]))
    .map(([, cells]) => cells.sort((a, b) => a.col - b.col).map((c) => c.text).join("\t"))
    .join("\n");
}
