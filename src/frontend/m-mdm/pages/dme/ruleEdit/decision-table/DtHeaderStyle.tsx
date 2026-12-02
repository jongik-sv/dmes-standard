/**
 * 의사결정표 머리글 구분선 — 공통 그리드는 아래 줄 칸 머리글(.ag-header-cell)에만 오른쪽 구분선을 긋고, 위 줄 묶음 머리글(변수·조건/결과·결과 그룹)에는
 * 긋지 않는다. 의사결정표는 변수 묶음이 많아 머리글끼리 구분이 안 되므로(2026-12-02 사용자 지적) 이 표에서만 묶음 머리글에도 같은 선을 긋는다.
 * 포털이 dist 의 page.css 를 불러오지 않으므로 React 19 `<style href precedence>` 로 문서에 한 번만 넣는다. 표를 감싼 상자에 DT_GRID_BOX_CLASS 를 단다.
 */
export const DT_GRID_BOX_CLASS = "dt-grid-box";

const DT_HEADER_CSS = `
.${DT_GRID_BOX_CLASS} .cm-data-grid .ag-header-group-cell {
  border-right: 1px solid var(--color-border);
}
`;

export function DtHeaderStyle() {
  return (
    <style href="mdm-dt-header-style" precedence="default">
      {DT_HEADER_CSS}
    </style>
  );
}
