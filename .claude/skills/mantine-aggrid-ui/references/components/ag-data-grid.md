# AgDataGrid

데이터 목록(머리행 + 데이터 행 반복)을 화면에 표로 그릴 때 쓴다. 열 정의는 `GridColumn` 으로 준다.

- import: `import { AgDataGrid, GridBadge, type GridColumn } from "@dk-oasis/shared/grid";` (CSS 는 `AgDataGrid` 가 스스로 불러오므로 화면에서 따로 import 하지 않는다)
- 소스: `src/frontend/shared/src/components/grid/AgDataGrid.tsx` — 훅을 조립하고 `AgGridReact` 를 그리는 본체다. 같은 폴더에 나뉜 부분이 있다: 타입 `grid-types.ts`, 열 정의 `column-defs.ts`, 셀 편집기 `cell-editors.tsx`, MDM 머리글·툴팁·칸 검증 문구 `grid-mdm.tsx`, 서버 오류 칸 `field-errors.ts`, 행 커서·키보드 `row-cursor.ts`, 선택 `useGridSelection.ts`, 편집·행 클래스 `useGridEditing.ts`, 자동 너비 `useGridAutoSize.ts`, 개인화 `grid-personalize*.ts`. 화면은 이 파일들을 직접 import 하지 않고 `@dk-oasis/shared/grid` 만 쓴다
- 내부 구현: ag-grid-community 33 `AgGridReact` (shared 를 고치는 개발자용 참고. 화면은 `ag-grid-react`·`ag-grid-community` 를 import 하지 않는다)
- `DataGrid` 는 `AgDataGrid` 의 별칭이다. 새 화면은 `AgDataGrid` 로 쓴다.

## 언제 쓰나

- 쓴다: 조회 결과 목록, 편집 가능한 목록, 팝업·카드 안의 작은 목록(`height="auto"`).
- 쓰지 않는다: 라벨-값 짝의 상세 폼 표 → [detail-form](detail-form.md). 비교 매트릭스(피벗) 표 → [matrix-table](matrix-table.md).
- 행추가 등 업무 버튼 막대가 필요하면 [GridPanel](grid-panel.md) 안에 넣는다. GridPanel 밖이어도 그리드는 늘 머리줄(그리드명·건수·설정 메뉴)을 스스로 그리므로 `title` 로 그리드명을 준다(§머리줄: title·header). 저장형 화면의 행 상태는 [use-grid-data-manager](use-grid-data-manager.md) 가 맡는다.
- 모든 그리드는 「그리드 설정」(톱니) 메뉴에서 엑셀로 내려받는다(`excelExport={false}`·`settingsMenu={false}` 만 없다). AI 도우미도 그 목록의 `gridMenu(gridId, "excel")` 로 같은 일을 한다. 세 번째 인자로 엑셀 작업 지시서(`ExcelWorkOrder` — 계산 열·필터·정렬·합계 행·피벗, `utils/excel-work`)를 주면 그것까지 넣은 xlsx 를 만들고 요약(`work`)을 돌려준다. 지시서 없는 내려받기는 예전과 같다(SheetJS). 떠 있는 창(`FloatingPanel`) 안 그리드도 오른다.
- 카드·위젯 안의 표처럼 상단 버튼 막대가 없는 자리에서 표 아래에 「N행」과 [엑셀] 단추를 붙이려면 `excelExport` 속성을 준다(아래 §아래 줄과 엑셀 내려받기). [엑셀] 은 「그리드 설정」 메뉴(GridPanel 안·밖 모두 그리드 머리줄)로 옮겨 가고 아래 줄에는 「N행」만 남는다. 메뉴의 「엑셀 출력」 은 `excelExport` 를 주지 않아도 기본으로 켜진다(끄려면 `excelExport={false}`, 메뉴를 통째로 끄려면 `settingsMenu={false}`).

## 표준 사용

```tsx
import { AgDataGrid, GridBadge, GridPanel, type GridColumn } from "@dk-oasis/shared/grid";

type InspRow = { inspNo: string; itemNm: string; inspDt: string; qty: number; judge: string; remark: string };

// 열 정의는 컴포넌트 밖 모듈 상수로 둔다(매 렌더 새 배열을 만들지 않는다).
const COLUMNS: GridColumn[] = [
  { key: "inspNo", header: "검사번호", width: 120, align: "left" },
  { key: "itemNm", header: "품명", width: 180, align: "left" },
  { key: "inspDt", header: "검사일자", width: 100, align: "center" },
  { key: "qty", header: "수량", width: 100, align: "right", type: "number" },
  {
    key: "judge", header: "판정", width: 80, align: "center",
    render: (v) => (
      <GridBadge
        label={String(v)}
        bg={v === "NG" ? "var(--color-danger-soft)" : "var(--color-success-soft)"}
        color={v === "NG" ? "var(--color-danger)" : "var(--color-success)"}
      />
    ),
  },
  { key: "remark", header: "비고" },
];

export function InspList({ rows, selectedId, isBusy, onSelect }: {
  rows: InspRow[]; selectedId: string; isBusy: boolean; onSelect: (id: string) => void;
}) {
  return (
    <GridPanel title="검사 목록" count={rows.length}>
      <AgDataGrid
        rowKey="inspNo"
        columns={COLUMNS}
        data={rows}
        columnSizing="fit"
        highlightedRowKey={selectedId}
        onRowClick={(r) => onSelect(String(r.inspNo))}
        loading={isBusy}
        getRowClassExtra={(r) => (r.judge === "NG" ? "ag-row-error" : undefined)}
      />
    </GridPanel>
  );
}
```

`emptyMessage`·`loadingMessage` 는 주지 않는다(기본값 "데이터가 없습니다."·"조회 중..." 으로 통일).

## 변형

### 열 폭: columnSizing

열이 8개 이하면 `"fit"`(가로 스크롤 없이 꽉 채움), 9개 이상이면 `"fixed"`(가로 스크롤)를 준다. `"fit"` 에서 `width` 는 픽셀이 아니라 비율 가중치다(120:180:100 으로 나눈다).

### 작은 목록

카드·팝업 안의 몇 행짜리 목록은 `height="auto"`(예: `<AgDataGrid height="auto" columnSizing="fit" … />`)로 행 수만큼 높이를 늘린다. 행이 많아질 수 있는 목록에는 쓰지 않는다(가상 스크롤이 꺼진다).

### 셀 편집

`editable: true`(또는 행별 함수)와 `cellEditor`("text"·"number"·"select"·"datetime"·"combo")를 준다. select 는 `cellEditorValues`(문자열 배열), 행별 목록은 `cellEditorValuesGetter`, 라벨이 필요하면 `cellEditorValueLabels`·`cellEditorOptionsGetter` 를 쓴다. 값은 `onCellValueChanged` 로 받는다. 저장형 화면의 연결과 한계는 [use-grid-data-manager](use-grid-data-manager.md) 를 본다.

```tsx
{ key: "qty", header: "수량", width: 100, align: "right", type: "number", editable: true, cellEditor: "number" }
// <AgDataGrid … singleClickEdit onCellValueChanged={(p) => handleCell(p.rowKey, p.field, p.newValue)} />
```

#### 콤보 편집기 (`cellEditor: "combo"`)

글자 입력 + 후보 목록이다(`ComboCellEditor`, `grid/cell-editors.tsx`, 2026-12-02). 목록에 없는 값도 그대로 적을 수 있다. 셀 편집기라 따로 import 하지 않고 열 정의로만 쓴다.

- 쓴다: 후보가 있지만 목록 밖 값도 받아야 하는 칸(예: 코드 칸 — 미래 적용 코드는 저장 때 경고만 한다).
- 쓰지 않는다: 후보 안에서만 고르는 칸 → `cellEditor: "select"`. 그리드 밖 입력 칸 → [ComboBox](combo-box.md).
- 동작: 열면 후보 전부와 지금 값을 보인다. 글자를 치면 값·라벨에 그 글자가 든 후보만 남는다(대소문자 무시). 글자를 치면 걸러진 맨 위(친 글자와 값이 똑같은 후보가 있으면 그것)를 미리 고르고 Enter 가 그 후보를 저장한다(걸러진 후보가 없으면 친 글자). ↑·↓ 로 고른 후보를 옮긴다. **Tab 은 Enter 와 같다** — 저장하고 그 칸에서 끝낸다(다음 칸으로 넘어가지 않는다). 마우스를 올린 후보는 색만 칠한다(Enter 대상 아님). 후보를 누르면 바로 저장하고 끝낸다. Escape 는 그리드가 취소한다. 칸을 떠나면 친 글자가 저장된다(`stopEditingWhenCellsLoseFocus`, 기본 켬). 글자 키로 열면 그 글자로 시작한다.
- 후보: `cellEditorOptionsGetter`(행별 `{ value, label }`)가 먼저, 없으면 `cellEditorValues`(·`cellEditorValuesGetter`) + `cellEditorValueLabels`. **셀에 값 그대로 보이려면 `cellEditorOptionsGetter` 를 쓴다** — `cellEditorValueLabels` 는 셀 표시·걸러 보기 글자도 라벨로 바꾼다(`refData`). 후보 함수는 편집을 열 때 불리므로 바뀌는 목록은 ref 에서 읽으면 열 정의를 다시 만들지 않아도 된다.
- 여러 값 칸(IN 처럼 값 여러 개): `cellEditorComboTokens: true`(또는 행별 함수 `(row) => boolean`, 편집을 열 때 판정). 칸 위에 띄운 상자(popup, 최소 280px, 줄 바꿈)에 고른 값을 **칩**으로 보인다. 칩의 × 로 하나씩 빼고, 입력 칸이 빈 채 Backspace 는 마지막 칩을 뺀다. 입력 칸 글자로 거르고(이미 고른 값은 뺀다) 맨 위를 미리 고른다. 후보를 누르거나 쉼표를 치면 칩을 하나 넣고 이어 간다(쉼표는 고른 후보가 없으면 친 글자 = 목록 밖 값). Enter·Tab 은 고른 후보(없으면 친 글자)가 있으면 칩으로 넣고 이어 간다. 입력 칸이 비면 칩을 `", "` 로 이은 글자로 저장해 끝낸다(값 넣기 = 글자 + Enter, 마치기 = 한 번 더 Enter). 목록은 body 에 띄우고 `ag-custom-component-popup` 표시를 달아, 띄운 편집기가 목록 누름을 「밖 누름」으로 보고 닫히지 않게 한다. 쉼표가 든 글자를 붙여 넣으면 앞 조각은 칩이 된다. 셀 표시는 `", "` 로 이은 글자 그대로다.
- 목록은 셀에 잘리지 않게 body 에 띄운다(`data-testid="grid-combo-list"`). 열 정의에 `suppressKeyboardEvent` 가 붙어 편집 중 ↑·↓·Enter·Tab 은 편집기가 받는다. `editArrowNavigation`(엑셀식 편집 이동)을 켠 그리드도 이 열에서는 ↑·↓ 로 편집을 옮기지 않는다.

```tsx
// 코드 칸 — 「코드 · 이름」 목록, 칸에는 코드. 목록은 ref 로 읽는다(view 를 다시 불러와도 열을 다시 만들지 않게).
{
  key: "procCd", header: "공정", width: 140, editable: true, cellEditor: "combo",
  cellEditorOptionsGetter: () => (codesRef.current ?? []).map((c) => ({ value: c.code, label: `${c.code} · ${c.name}` })),
}
```

#### 칸 범위 복사·붙여넣기: 「엑셀식 복사·붙여넣기」·cellRangeClipboard(2026-12-02, 메뉴 스위치 2026-12-03)

엑셀처럼 칸 범위를 골라 복사·붙여넣기 한다. ag-grid community 에는 칸 범위·클립보드가 없어(Enterprise) shared 가 만든다(`grid/useGridRangeClipboard.ts`, 계산은 `grid/grid-range-clipboard.ts`).

- 켜고 끄기: 모든 그리드의 「그리드 설정」 메뉴(설정 메뉴가 있는 그리드 — `settingsMenu={false}` 만 없다)에 「엑셀식 복사·붙여넣기」 스위치가 있다. 기본은 꺼짐이다. 화면은 따로 할 일이 없다.
  - `cellRangeClipboard` 는 개발자 기본값이다(생략 = 끔). 켠 화면은 룰 편집의 의사결정표다. 사용자가 스위치로 바꾸면 그 값이 이긴다.
  - 개인화가 동작 중인 그리드(`gridId`·사용자 확인)는 값을 옆 키 `dmes:grid-opts:v1:{userId}:{screenKey}:{gridId}` 의 `rangeMode` 에 저장해 다시 열어도 그대로다. 개인화가 꺼진 그리드는 이번 화면에서만 기억한다.
  - 켜고 꺼도 열 정의는 그대로다(칠하기 규칙은 늘 같은 함수) — 사용자가 옮긴 컬럼 순서·너비가 지켜진다. 끄면 칠한 범위를 지운다.
  - 켜진 동안 끌기는 칸 범위 고르기이고, 셀 글자 드래그 복사(`grid-copy.ts`)는 물러난다. 꺼진 동안은 셀 글자를 끌어 복사한다.
- 칸 우클릭 메뉴(켜진 그리드의 본문 칸, `GridCellContextMenu`): [복사]·[헤더 포함 복사]·[붙여넣기]·[지우기]·「엑셀식 복사·붙여넣기」(누르면 끔)·[엑셀 출력]. [붙여넣기]·[지우기] 는 편집 칸이 있는 그리드만, [엑셀 출력] 은 엑셀 출력이 켜진 그리드만이다. [헤더 포함 복사](2026-12-03) 는 범위 열의 머리글 이름(그리드에 보이는 이름)을 첫 행으로 더해 복사한다. 머리글 칸은 HTML 표에서 늘 글자 서식이다(`formatHtmlTable(rows, { headerRows: 1 })`). 단축키는 없다.
  - 범위 안을 우클릭하면 범위를 두고, 밖이면 그 칸 하나를 고른다(엑셀과 같다). 메뉴가 열려 포커스가 그리드 밖으로 나가도 범위는 남는다.
  - [붙여넣기] 는 `navigator.clipboard.readText` 를 쓴다 — 브라우저가 처음 한 번 클립보드 읽기 허락을 묻는다. Ctrl/Cmd+V 는 묻지 않는다.
    보안 연결이 아닌 주소(http 서버 IP)에는 `navigator.clipboard` 가 없어 항목을 비활성으로 두고 「Ctrl+V 를 누르세요」 를 툴팁으로 알린다. 허락을 거절해 읽지 못하면 같은 글을 알림으로 띄운다. [복사] 는 http 에서도 된다(`execCommand("copy")`).
  - 꺼진 그리드는 브라우저 기본 메뉴(셀 글자 복사)가 뜬다. 머리글 우클릭 메뉴(개인화)는 따로다.
- 편집 칸이 없는 그리드: ag-grid 가 누른 행(`div.ag-row`)에 포커스를 둔다. 키는 칸·행·컨테이너 어디에 포커스가 있어도 받는다.
- 범위: 칸을 누르고 끌기, Shift+클릭(기준 칸부터), Shift+화살표(편집 중이 아닐 때). 그냥 누르면 한 칸, Esc 는 범위를 지운다. 행은 지금 보이는 순서(정렬·필터 뒤), 열은 보이는 데이터 열 순서(열 그룹은 잎 열)다. 행 선택 체크박스·행번호·`rowDragField` 열은 범위에 넣지 않는다. 정렬·필터가 바뀌면 범위를 접는다. 끄는 동안 그리드 끝에서 저절로 굴러가지 않는다(큰 범위는 Shift+클릭).
- 칠하기: `cm-grid-range-cell`(옅은 동작색 겹침, `!important` 상태색 칸 위에도 보인다). 1칸 범위는 칠하지 않는다. 열 정의에 고정 규칙 하나를 달고 바뀐 열만 `refreshCells`(force 없이) 하므로 큰 표에서도 칸을 다시 그리지 않는다.
- 복사(Ctrl/Cmd+C, 편집 중이 아닐 때): 범위(없으면 포커스 칸)를 TSV(칸 사이 탭, 행 사이 `\n`, `text/plain`)와 HTML 표(`text/html`, `formatHtmlTable`)로 넣는다. 엑셀은 HTML 을 먼저 읽는다 — 숫자 칸이 아닌 칸은 글자 서식(`mso-number-format:"\@"`)이라 `=`·`001`·`1-2` 같은 값이 수식·숫자·날짜로 바뀌지 않는다. 앞자리 0 없는 정수·소수만 숫자로 간다. 그리드에 다시 붙일 때는 TSV 만 읽는다. 값은 칸의 원래 값이다. 코드→라벨(`cellEditorValueLabels`) 칸은 보이는 라벨, 숫자 천 단위 쉼표 같은 표시 서식은 넣지 않는다(다시 붙여도 값이 되게). 탭·줄바꿈·큰따옴표가 든 칸은 엑셀처럼 큰따옴표로 감싼다.
- 붙여넣기(Ctrl/Cmd+V, 편집 중이 아닐 때): 엑셀 TSV(`\r\n`·끝 줄바꿈·큰따옴표 칸)를 읽어 범위 왼쪽 위 칸부터 붙인다. 붙일 글이 1칸이고 범위가 여러 칸이면 범위 전체를 채운다. 표 끝을 넘는 행·열은 버리고(행을 만들지 않는다) `onRangePaste({ pasted, skipped, cutRows, cutCols })` 로 알린다 — 안내 문구는 `pasteCutMessage(result)`. 편집할 수 없는 칸(`column.isCellEditable`)·고르기 목록(`cellEditor: "select"`) 칸의 목록 밖 글자·숫자 칸의 글자는 건너뛴다. 라벨 글자는 코드로 되돌린다. 코드 콤보 칸은 글자를 그대로 넣는다(틀린 코드는 화면 검사가 잡는다). 붙인 영역이 범위로 남는다.
- 편집기가 열린 칸에 붙여넣기: 여러 칸 글(탭·줄바꿈으로 칸이 2개 이상, `isMultiCellText`)이면 paste 이벤트를 편집기 전에 막고 편집을 취소한 뒤(편집기 글은 반영하지 않는다) 그 칸부터 범위 붙여넣기 한다. `singleClickEdit` 그리드에서도 「칸 누르고 Ctrl+V」가 엑셀처럼 된다. 한 칸 글(끝 줄바꿈 하나·쉼표 여러 값 포함)은 편집기에 그대로 둔다. 칸 위에 띄운 칩 편집기도 같다 — 쉼표 글은 칩으로 나뉘고 여러 칸 TSV 는 범위 붙여넣기다.
- 누르자마자 열린 편집기(`singleClickEdit`): 칸을 누른 뒤 아직 손대지 않았으면(글자 입력·값 바꾸기·편집기 안 누르기·다른 키 없음) 엑셀처럼 칸이 골라진 것으로 본다 — Shift+화살표는 편집을 취소(값 반영 없음)하고 그 칸부터 범위를 넓히고, Ctrl/Cmd+C 는 편집을 취소하고 그 칸을 복사한다(편집기 글자 일부를 골랐으면 브라우저 복사 그대로). 한 번이라도 손댔으면 입력 칸 동작(Shift+화살표 = 글자 고르기)이다. 키(Enter·F2·글자)나 두 번 누르기로 연 편집은 대상이 아니다. 콤보·칩 편집기의 ↑·↓·Enter·Tab(`comboSuppressesKey`)은 손댄 것으로 본다. 취소 뒤 키 포커스는 그 칸으로 돌아온다(행 커서가 행을 다시 그려 포커스가 body 로 빠져도 다시 둔다).
- 여러 칸 범위의 Delete·Backspace 는 편집 가능한 칸을 비운다. 한 칸이면 예전처럼 편집을 연다.
- 칸은 행마다 왼쪽부터 쓰고, 칸을 쓸 때마다 그 행(`rowNode.data`, 앞 칸을 이미 쓴 행)으로 `column.isCellEditable` 을 본다 — 같은 붙여넣기에서 앞 칸이 뒤 칸의 편집 가능 여부를 바꿀 수 있다(OP 를 고르면 값 칸이 열리는 열). 열의 `editable(row)` 함수는 표시 행 칸 값(`row[field]`)으로 판정해야 한다 — 화면 상태에 따로 든 원본 행만 읽으면 붙여넣기 도중의 값을 보지 못한다(의사결정표 `liveSourceRow`).
- 값 경로: 열의 `valueParser`(데이터형 파서 포함)로 읽은 뒤 `rowNode.setDataValue` 로 쓴다 — 사용자가 칸을 고친 것과 같이 행 수정 표시·검증(`mdmValidate`)·`onCellValueChanged` 를 탄다. 큰 표를 상태로 들고 있는 화면은 `onCellValuesChanged(changes[])` 를 주어 한 번에 받는다(주면 그 칸들은 `onCellValueChanged` 로 따로 오지 않는다).
- 키 처리 순서: 그리드 컨테이너 capture 단계에서 위 키만 먼저 받고 나머지(화살표·Enter·한 칸 Delete·편집 중 키·콤보 편집기 키)는 그대로 ag-grid·행 커서로 흘린다. 복사·붙여넣기는 그리드 안 숨은 textarea(`data-testid="grid-clipboard-sink"`)로 잠깐 포커스를 옮겨 브라우저 copy·paste 이벤트로 한다(권한 창 없음).
- 순수 함수 `parseTsv(text)`(엑셀 TSV → 칸 글자 2차원 배열)·`formatTsv(rows)`(반대)·`formatHtmlTable(rows)`(엑셀용 HTML 표)도 `@dk-oasis/shared/grid` 에서 쓸 수 있다 — 그리드 밖에서 엑셀 붙여넣기 글을 다룰 때 직접 나누지 않는다.

```tsx
// 의사결정표 — 범위 붙여넣기를 한 번에 받아 표 상태를 한 번만 고친다. 잘린 행·열은 토스트.
<AgDataGrid … singleClickEdit cellRangeClipboard
  onCellValueChanged={handleCellChange}
  onCellValuesChanged={(changes) => edit({ type: "editCells", edits: toEdits(changes) })}
  onRangePaste={(r) => { const m = pasteCutMessage(r); if (m) showMessage({ message: m, alertType: "warning", toast: true }); }} />
```

### 셀·행 상태 색

셀은 `cellClassRules` 에 shared grid.css 의 클래스 `cell-light-pink`(오류) · `cell-warning` · `cell-edited` · `cell-emphasis` 를 건다. 입력 칸 색 `cell-input`(`--color-input-cell`)은 `editable` 칸에 그리드가 저절로 단다(행별 함수면 그 행만, 추가·수정·삭제 행은 행 색이 이김). 화면이 달지 않는다. 끄려면 `cellClassRules: { "cell-input": () => false }`. 행은 `getRowClassExtra` 로 `ag-row-error`(NG·오류 행)를 준다. 두 곳 모두 화면 CSS 에 색을 두지 않는다. 편집으로 행 클래스가 바뀔 수 있으면 `rowClassRefreshToken` 에 판정 집합(예: NG 행 키를 이은 문자열)을 넘긴다. 값이 바뀔 때 행을 다시 그린다.

```tsx
{ key: "qty", header: "수량", width: 100, cellClassRules: { "cell-light-pink": (r) => Number(r.qty) <= 0 } }
// <AgDataGrid … rowClassRefreshToken={rows.filter((r) => r.judge === "NG").map((r) => r.inspNo).join(",")} />
```

### 선택·행번호·열 그룹·행 드래그

- 선택: `selectable`(체크박스 열), `multiSelect`(여러 행 + 머리 체크박스. 머리 체크박스는 걸러진 결과의 보이는 행만 고른다), `selectedRows`(제어형), `onRowSelect`, `checkRowOnEdit`(편집한 행을 자동 체크). 걸러 보기로 숨은 행의 선택은 필터가 바뀔 때 풀리고 `onRowSelect`·화면 문맥에 그대로 알려진다(§걸러 보기).
- 셀 글자 드래그 복사(2026-12-02): 칸 글자는 늘 끌어서 고르고 복사할 수 있다(prop 없음). 고르기는 ag-grid `enableCellTextSelection` 이 아니라 `grid.css` 의 `user-select: text` 가 연다 — 그 옵션은 칸마다 감싸개 두 겹(`div.ag-cell-wrapper > span.ag-cell-value`)을 만들어 스크롤을 느리게 하므로 켜지 않는다. 여러 칸에 걸쳐 복사하면 `onCopy`(`grid-copy.ts`)가 칸은 탭, 행은 줄바꿈으로 이어 엑셀에 그대로 붙는 글을 만든다(선택 체크박스 열은 뺀다). 칸 하나 안의 일부 글자나 편집기 입력란은 브라우저 기본 복사다. 엑셀식 칸 선택(`cellRangeClipboard`·설정 메뉴 스위치)이 켜진 동안은 이 복사가 물러난다. 행 끌기 손잡이(`.ag-row-drag`)는 `user-select: none` 이다. `render` 결과는 감싸개 없이 `.ag-cell` 바로 아래에 붙으므로 `height: 100%` 같은 값은 칸 높이를 기준으로 한다.
- 행번호: `rowNumber` 는 맨 앞에 "No" 열(폭 56)을 둔다. 정렬하면 다시 매겨지는 표시 순서다.
- 열 그룹: `GridColumn.children` 이 있으면 그 항목은 열 그룹이고 잎만 데이터 열이다. 모든 열 그룹에는 `marryChildren: true` 가 늘 붙는다 — 머리글 끌기로 잎이 그룹 밖으로 나가거나 남의 열이 그룹 사이에 끼면 ag-grid 가 거절한다. 그룹 아래 잎에는 `lockPinned: true` 가 붙어 머리글 끌기로 고정 구역에 넣을 수 없다(정의에 적은 `pinned` 는 적용된다). 둘 다 개인화 여부와 무관하고 화면이 줄 것은 없다.
- 행 드래그: `rowDragField`(손잡이 열 key)와 `onRowOrderChange(orderedKeys)` 를 항상 함께 준다. 켜면 정렬이 꺼진다. 순서는 호출자가 `data` 를 다시 만들어 넘겨 확정한다.
- AI 순서 바꾸기(2026-12-04): `onRowOrderChange` 를 주면 AI 채팅창이 `screen.moveRows` 로 행 순서를 바꾼다(저장 안 됨, 확인 없음). 지금 보이는 순서에서 옮길 행을 빼고 자리에 끼워 `onRowOrderChange` 를 부르니 화면은 끌기와 똑같이 `data` 를 다시 만들면 된다. 같은 순서면 부르지 않는다. 화면이 `onRowOrderChange` 를 막으면(`undefined`) AI 도 못 바꾼다.
- 셀 툴팁(2026-12-02): 기본으로 없다. **쿼리가 툴팁 문구까지 실어 보내면 화면 코드가 필요 없다** — 행에 `{열 key}_TOOLTIP` 필드(예: `USER_ID` 열이면 `USER_ID_TOOLTIP`, 대소문자는 열 key 그대로)가 있으면 그 칸 툴팁으로 띄운다. 빈 값·null 이면 그 칸은 툴팁이 없다. `_TOOLTIP` 필드는 열로 만들지 않는다(행에만 있으면 된다). 화면이 문구를 만들면 `GridColumn.tooltip` 함수, 긴 글 칸은 `tooltip: true`.
  ```sql
  SELECT U.USER_ID,
         U.USER_NM || ' · ' || D.DEPT_NM AS USER_ID_TOOLTIP,   -- USER_ID 칸 툴팁
         U.MANAGE_TP,
         C.CODE_NM                       AS MANAGE_TP_TOOLTIP  -- 코드값 풀이
    FROM ...
  ```
- 행 드래그 + 정렬(2026-12-02): `sortWithRowDrag` 를 주면 행 드래그를 켜도 머리글 정렬이 남는다. 정렬·칸별 필터가 걸린 동안은 ag-grid 가 손잡이를 숨기고(managed drag 는 정렬·필터 중 동작하지 않는다), 정렬을 풀면 다시 보인다. 정렬은 보이는 순서만 바꾸고 `data` 순서는 그대로다. 다시 열 때 정렬이 남아 손잡이가 숨지 않게 `personalize={{ sort: false }}`(모듈 상수)와 함께 쓴다 — 예: 의사결정표(`m-mdm/pages/dme/ruleEdit/decision-table/DecisionTableCard.tsx`).
- 여러 행 끌기(2026-11-26): `multiSelect` 와 `rowDragMultiRow` 를 주면 체크한 행을 함께 끈다. 체크하지 않은 행의 손잡이를 끌면 그 행만 끈다. 끄는 글은 여러 행이면 「N건」 이다.
- 그리드 밖에 놓기(2026-11-26): `rowDropZones` 에 놓을 자리(`getContainer`·`onDragging`·`onDragLeave`·`onDrop`)를 준다. 손잡이는 `rowDragField`. `onRowOrderChange` 와 함께 쓰면 그리드 안에서는 순서를 바꾸고, 자리 위에 놓으면 `onDrop(rows, event)` 만 부른다 — 이때 끄는 동안 행을 미리 옮기지 않고 놓을 위치만 표시한다(밖에 놓았는데 순서가 바뀌는 일을 막는다). `onRowOrderChange` 없이 주면 밖에 놓기만 한다. 트리에 놓을 때는 `onDragging`·`onDrop` 의 `event` 로 [Tree](tree.md) 의 `treeNodeIdAt(event, 트리 상자)` 를 불러 노드를 찾고 `dropTargetId` 로 강조한다. 자리 개수가 바뀔 때만 다시 등록하므로 콜백은 인라인 함수여도 된다.
- AI 가 트리 폴더로 옮기기(2026-12-04): 놓을 자리에 `onDropToNode(rows, nodeId)` 와 `treeId` 를 주면 AI 도우미가 `screen.dropRows(gridId, [행 키], 노드 id, treeId)` 로 행을 옮긴다(화면 설명의 `dropTo` 에 `treeId` 가 실린다. `treeId` 가 없으면 싣지 않는다. AI 가 treeId 를 비우면 첫 자리). `onDropToNode` 가 실제로 옮긴 행 수를 돌려주면 AI 결과의 `rowCount` 가 된다. 행은 사람이 끈 것과 같은 행 데이터로 넘어가고, 없는 행·`isRowDraggable` 이 false 인 행이 하나라도 있으면 하나도 옮기지 않는다. 놓을 수 없으면 까닭을 담은 Error 를 던진다 — AI 가 그 글을 읽는다. 마우스 `onDrop` 은 `treeNodeIdAt` 으로 노드 id 를 구한 뒤 같은 함수를 부르게 둔다(막는 규칙을 한 곳에 둔다. 예: 메뉴 관리 `dropMenusToFolder`). AI 는 확인 없이 바로 놓으므로 놓기가 화면 값만 바꾸는 자리(저장은 [저장])에만 준다. 옮긴 행은 `nativeeditor_status`(또는 `_rowState`)를 바꿔 두어야 AI 가 저장하지 않은 변경으로 센다(다시 조회하기 전에 사용자에게 묻는다).

### MDM 캡션·머리글 툴팁(2026-10-03)

포털 탭은 본문을 `MdmMetaProvider` 로 감싼다([mdm-meta](mdm-meta.md)). 그래서 화면이 아무것도 하지 않아도 다음이 된다.

- `header` 를 **비운(생략한)** 열은 MDM 컬럼 사전 캡션(`labelShort` → `labelMid` → `labelLong` → `columnName`)으로 머리글을 채운다. MDM 에 없으면 `key`.
  열 `key` 를 물리명으로 바꿔(`noticeTitle` → `NOTICE_TITLE`, 대문자는 그대로) 찾는다. 다른 물리명이면 `meta: "TITLE"`, 끄려면 `meta: false`.
- `header` 를 적은 열은 그대로다. 공급자가 `captionPriority="mdm"` 이면 MDM 캡션이 이긴다. `header: ""` 는 일부러 비운 머리글로 그대로 둔다.
- MDM 메타가 있는 열은 머리글에 마우스를 올리면 `MdmMetaCard`(형식·필수·도메인·허용 코드 등) 툴팁이 뜬다. 화면이 `headerTooltip`·`headerComponent` 를 주면 그대로 둔다.
- 그리드 툴팁(머리글·셀 값·MDM 검증 오류)의 바탕은 폼 라벨 툴팁과 같은 어두운 색(`--ag-tooltip-background-color`·`-text-color` = `--shell-header-bg`·`-fg`, 테두리 `--ag-tooltip-border`)이다. `grid.css` 의 `.cm-data-grid.ag-theme-alpine` 에서 정하므로 화면이 색을 따로 주지 않는다. MDM 카드의 흐린 글자는 이 바탕 위 opacity 로 읽힌다.
- 툴팁은 그리드 밖(`document.body`)에 뜬다. 그리드(`.cm-data-grid`·`.grid-panel`)는 `overflow: hidden`·`contain: strict` 라서 안에 그리면 좁은 그리드에서 오른쪽이 잘렸다. 내부 훅 `useGridTooltipOutside`(`grid-tooltip-parent.ts`)가 머리글·셀 위에 마우스가 오르면 ag-grid `popupParent` 를 body 로 바꾸고, 눌림(mousedown)·키 입력·그리드를 떠남에서 되돌린다(`tooltipHide` 에서는 되돌리지 않는다 — 이전 칸의 늦은 숨김 이벤트가 새 칸의 body 설정을 되돌려 둘째 툴팁부터 잘렸다). 필터·열 메뉴·셀 편집기 팝업은 눌림이나 키 입력으로 시작하므로 늘 그리드 안(기본값)에 붙는다. 화면은 `popupParent` 를 따로 주지 않는다(body 가 아닌 값을 주면 이 훅은 건드리지 않아 툴팁도 그 부모 안에 뜬다. 호출자 `popupParent` 와 함께 쓰지 않는다). body 쪽 팝업 감싸개에는 `ag-theme-alpine` 이 아니라 Theming API 의 `ag-theme-params-N` 클래스만 붙으므로 grid.css 의 `body > .ag-popup` 규칙이 같은 툴팁 색·글꼴 변수를 준다.
- MDM 메타가 없는 잎 열도 머리글 툴팁에 표시 머리글 이름이 기본으로 뜬다. 빈 이름(공백만 포함) 열·화면이 `headerTooltip`·`headerComponent` 를 준 열·메타 카드 열(글자·HTML 카드)은 제외한다. 끄려면 열에 `headerTooltip: ""`. 열 그룹 머리·No 열은 기본 툴팁이 없다.
- 설명이 HTML(`descriptionHtml`)인 열은 머리글 칸 전체(`.ag-header-cell` — 글자 밖 빈 곳·정렬·필터·메뉴 아이콘 둘레 포함, 글자 머리글 툴팁과 같은 범위)에 마우스를 올리면 HTML 카드(최대 폭 640px, 마우스가 들어갈 수 있음, 150ms 유예·Escape 로 닫힘)가 ag-grid 머리글 툴팁과 같은 지연(`tooltipShowDelay`, 기본 500ms) 뒤 body 포털로 뜨고(위치는 캡션 글자 기준), 칸 안을 누르면 닫힌다(칸 안에서 옮겨 다니는 동안은 유지). 그리드 `tooltipInteraction` 은 쓰지 않아 셀 툴팁과 HTML 설명 열이 없는 그리드는 예전과 같다 — [mdm-meta](mdm-meta.md) §HTML 설명·상호작용 툴팁.
- 포털 밖(단독 실행·시험)에서는 예전과 똑같다. 단 `header` 를 비우면 `key` 가 머리글이다.
- 메타가 도착하면 캡션·툴팁은 열 정의에 한 렌더 늦게(`useDeferredValue`) 따로 커밋해 넣는다. 메타 응답과 ag-grid 의 첫 머리 그룹 칸 마운트가 한 커밋에 겹치면 StrictMode 재실행이 파기된 머리 그룹 ctrl 을 다시 붙여 `getProvidedColumnGroup` of null 로 죽기 때문이다(2026-12-02, `grid-mdm-group-strict.unit.test.ts`). 화면이 할 일은 없다.
- 엑셀 내보내기처럼 화면이 `header` 를 직접 읽으면 `useResolvedGridColumns(columns)` 로 그리드와 같은 캡션을 받는다.

```tsx
import { AgDataGrid, useResolvedGridColumns, type GridColumn } from "@dk-oasis/shared/grid";

const COLUMNS: GridColumn[] = [
  { key: "TITLE", width: 300 },              // 머리글 = MDM "제목", 툴팁 = MdmMetaCard
  { key: "CATEGORY", meta: "CATEGORY" },     // 명시 물리명
  { key: "regDt", header: "등록일", meta: false }, // MDM 연결 끔
];

const excelColumns = useResolvedGridColumns(COLUMNS); // header 가 그리드와 같은 캡션으로 채워진다
```

### 칸 검증 표시: mdmValidate·fieldErrors(2026-10-03)

- `mdmValidate`: 포털 탭 공급자 안에서, 편집 가능하고 MDM 에 연결된 열의 값이 바뀌면 그 칸을 MDM 정의로 검사한다([mdm-meta](mdm-meta.md) §화면 값 검증). 기본 꺼짐 — 컬럼 사전은 테이블 구분 없는 전역 물리명이라 화면이 고른다.
- `fieldErrors`: 서버 저장 검증 오류(`toFieldErrors(error, grid)` 결과)나 저장 전 `validateRows` 결과를 칸에 표시한다. 공급자 밖에서도 동작한다. 행은 `rowKey`(그리드 `rowKey` 칸·행의 `rowKey` 값·임시 ID)로 먼저, 없으면 `rowIndex` 를 `data` 의 자리로 찾는다. `field` 는 열 `key` 와 같거나 물리명이 같은 잎 열(`title` ↔ `TITLE`).
- 오류 칸에는 `cell-mdm-invalid` 클래스(옅은 위험 배경 + 안쪽 테두리)와 셀 툴팁(오류 문구)이 붙는다. 같은 칸이면 서버 문구가 이긴다. 사용자가 서버 오류 칸을 다시 고치면 서버 표시를 내리고 화면 검사로 돌아간다(새 `fieldErrors` 배열을 받으면 다시 처음부터).
- 두 prop 이 없으면 열 정의·렌더는 예전과 같다.

```tsx
<AgDataGrid columns={COLUMNS} data={rows} rowKey="NOTICE_ID" mdmValidate fieldErrors={fieldErrors} />
```

### 아래 줄과 엑셀 내려받기: excelExport

카드·위젯 안의 표 바로 아래에 「N행」과 [엑셀] 단추 줄([GridExcelFoot](grid-excel-foot.md))을 붙이고, 누르면 그리드의 컬럼·행을 엑셀로 내려받게 한다. 사용자가 숨긴 컬럼은 엑셀에도 숨긴 열로 들어간다. 속성을 주지 않으면 아래 줄도 [엑셀] 단추도 없다. 단 그리드는 속성을 주지 않아도 「그리드 설정」 메뉴에 「엑셀 출력」 항목이 기본으로 나온다(GridPanel 안이면 머리줄, 밖이면 그리드 머리글 줄 오른쪽 끝의 아이콘. 아래 줄·「N행」 안내·감싸개 없이 메뉴 항목만). 끄려면 `excelExport={false}` 를 준다(타입 `AgDataGridExcelExport | false`). 메뉴 전체를 끄는 `settingsMenu={false}` 도 엑셀 항목을 함께 뺀다.

- [GridPanel](grid-panel.md) 안의 그리드가 설정 메뉴 대상(먼저 등록된 그리드)이면 같은 내려받기를 머리줄 「그리드 설정」 메뉴의 「엑셀 출력」(`data-testid` `grid-excel`, 행 0 이면 비활성)으로 부르고 아래 줄의 [엑셀] 단추는 뺀다(「N행」 안내만 남고 줄·감싸개 모양은 그대로, `GridExcelFoot` 의 `hideButton`). GridPanel 밖의 그리드도 같은 규칙이다. 그리드 머리글 줄 오른쪽 끝의 「그리드 설정」 아이콘 메뉴(§그리드 설정 아이콘: GridPanel 밖)가 같은 「엑셀 출력」(`grid-excel`)을 맡고, `excelExport` 객체를 준 곳은 아래 줄에 「N행」 안내만 남는다. 대화 상자 안의 그리드도 같은 규칙이다(아이콘 메뉴에 엑셀 항목만 있다). 대상이 아닌 둘째 그리드(GridPanel 안)와 `settingsMenu={false}` 인 그리드는 아래 줄 [엑셀] 단추가 그대로 남는다. 어느 쪽이든 내려받는 내용은 같다(내부 훅 `useGridExcelExport`). GridPanel 의 `serverPaged` 를 주면 메뉴 항목 이름이 「엑셀 출력 (현재 페이지)」 가 된다.
- 이 규칙으로 홈 위젯 세 곳(m-mcm 의 `widgets/home/workOrders`·`shipments`, `widget-types/query-table/renderer`)의 아래 줄 [엑셀] 단추가 메뉴 항목으로 옮겨 갔다. 그 단추를 위젯이 넘긴 `testId` 로 찾던 시험은 메뉴 항목 `grid-excel` 로 찾는다(아이콘 `grid-settings-menu` 를 열고 항목을 누른다).
- 파일 이름은 `excelExport.title`, 없으면 GridPanel 의 `title`, 없으면 `fallbackName` 또는 「목록」 이다(`excelExport` 를 주지 않은 메뉴 전용도 같다).

- 속성을 주면 그리드를 세로 flex 상자로 감싸 표가 남은 높이를 채우고 아래 줄이 바닥에 붙는다. `height` 는 표와 아래 줄을 감싼 상자의 높이다(기본 부모 높이 100%). 스스로 머리줄을 그리는 그리드(GridPanel 밖)는 머리줄·칩 줄이 그 위에 더해진다(§머리줄). `height="auto"` 일 때는 flex 대신 block 감싸개(`cm-grid-excel--auto`)이고, 표가 행 수만큼 늘어난 바로 뒤에 아래 줄이 온다.
- 컬럼: 모든 데이터 열을 사용자가 정한 순서(왼쪽 고정 → 가운데 → 오른쪽 고정)로 내보낸다. 사용자가 컬럼 설정에서 숨긴 열도 엑셀에는 숨긴 열(`!cols` 의 `hidden`, 열은 있고 접힌 상태)로 들어가니 엑셀에서 펼쳐 볼 수 있다. 화면 정의에서 `hide: true` 인 내부 열, `field` 가 없는 그리드 내부 열(행번호 `rowNumber`·선택 체크박스)은 빠진다. 단추·링크처럼 `render` 로만 그리는 열은 `excludeKeys` 에 key 를 넣어 뺀다(화면에 보이는 열이어도 엑셀에는 나가지 않는다). 같은 제목이 겹치면 「(2)」가 붙되 보이는 열이 먼저 원래 제목을 갖는다(숨긴 열이 번호를 받는다). 열 폭은 제목과 앞 100행 값의 길이로 어림한다(8~50).
- 행: 그리드의 정렬·필터 순서. 값은 `render` 결과가 아니라 행의 원래 값이다(숫자는 숫자, 배지 열은 상태 글). 그리드 API 가 아직 없으면 그리드가 화면에 쓰는 행 순서(정렬된 `data`, 추가한 행은 맨 뒤)이고 열은 `columns` 에서 숨긴 열을 뺀 잎 열이다. 「{n}행」과 단추 비활성은 늘 전체 `data` 수로 정한다.
- 행이 0이면 단추(메뉴 항목 포함)는 비활성이다. 아래 줄의 모양·`data-testid`(줄 `grid-foot`, 글 `grid-foot-note`)는 [GridExcelFoot](grid-excel-foot.md) 과 같다.
- [엑셀] 단추·설정 메뉴가 Mantine 컴포넌트라 `MantineProvider` 안에서만 그린다(포털에서는 늘 감싸져 있다).
- 객체를 렌더마다 새로 만들면 `memo` 가 깨진다. 모듈 상수로 두거나 값이 바뀔 때만 `useMemo` 로 만든다.

```tsx
import { useMemo } from "react";
import { AgDataGrid, type GridColumn } from "@dk-oasis/shared/grid";

const COLUMNS: GridColumn[] = [
  { key: "woNo", header: "작업지시번호", width: 130 },
  { key: "qty", header: "수량(t)", width: 80, align: "right", type: "number" },
];

export function OrderTable({ rows, title }: { rows: Record<string, unknown>[]; title?: string }) {
  // 파일 이름은 「{title}_{yyyyMMdd}.xlsx」, title 이 비면 fallbackName.
  const excelExport = useMemo(() => ({ title, fallbackName: "작업지시" }), [title]);
  return <AgDataGrid rowKey="woNo" columns={COLUMNS} data={rows} columnSizing="fit" excelExport={excelExport} />;
}
```

| 키 | 타입 | 기본값 | 설명 |
|---|---|---|---|
| title | `string` | - | 파일 이름 앞부분. 파일에 못 쓰는 글자는 `_` 로 바뀌고 80자까지만 쓴다. 비우면 GridPanel 의 `title`(GridPanel 안일 때) |
| fallbackName | `string` | `"목록"` | `title` 이 없거나 공백뿐일 때의 이름 |
| note | `string` | `"{n}행"`(천 단위 쉼표) | 아래 줄 왼쪽 글. 「N건」「상위 500행만 표시합니다」처럼 바꿀 때 준다 |
| sheetName | `string` | `"Sheet1"` | 시트 이름 |
| testId | `string` | `"grid-excel"` | 아래 줄 [엑셀] 단추의 `data-testid`. 「그리드 설정」 메뉴(GridPanel 안·밖 모두)의 「엑셀 출력」 항목은 늘 `grid-excel` 이고, 메뉴가 엑셀을 맡으면 이 단추는 없어 `testId` 는 쓰이지 않는다(단추가 남는 `settingsMenu={false}` 에서만 쓰인다) |
| excludeKeys | `string[]` | - | 엑셀에서 뺄 열 key. `render` 전용 열(단추·링크)에 쓴다. 상수나 `useMemo` 로 둔다 |

화면 전체 목록의 엑셀은 PageLayout 상단 「엑셀」 버튼(`action: "export"`)과 [exportToExcel](export-to-excel.md) 을 쓴다. 엑셀 내용을 직접 정해야 하면(열을 골라 바꾸거나 코드 대신 명칭으로 변환) 이 속성 대신 [GridExcelFoot](grid-excel-foot.md) 에 `onExcel` 을 넘긴다.

### 머리줄: title·header(2026-10-08)

GridPanel 밖의 AgDataGrid 도 GridPanel 과 같은 머리줄을 스스로 그린다(내부 공통 부품 `GridHeaderBar`, GridPanel 과 클래스·`data-testid` 가 같다). GridPanel 안이면 GridPanel 이 그리므로 그리지 않는다.

- 구성: 그리드명(`title`), 건수 배지(`N건`, 걸러지면 `보이는 / 전체건`), 「그리드 설정」 메뉴, 빠른 검색 칸(`filter={false}`·`settingsMenu={false}` 제외). 대화 상자 안에도 검색 칸·칩 줄이 있고, 메뉴는 칸별 필터 보기·엑셀 출력만 둔다. 떠 있는 창(`FloatingPanel`)은 대화 상자로 치지 않는다 — 화면 그리드와 같은 메뉴다.
- `title?: ReactNode`: 그리드명. 없으면 이름을 지어내지 않고 배지와 메뉴만 그린다. 문자열이면 엑셀 파일 이름의 기본값도 된다(`excelExport.title` 이 먼저).
- `count?: number`: GridPanel `count` 와 같은 이름·뜻. 주면 건수 배지가 그 값을 보인다(서버 페이징 목록의 총건수 등). 걸러져 있는 동안은 GridPanel 처럼 그리드가 받은 행 기준 `보이는 / 전체건` 이 대신 보이고 풀면 `count` 로 돌아온다. 생략하면 그리드가 받은 행 수. shared `LookupModal` 은 서버 페이징이라 아래 Pagination 과 같은 총건수를 넘긴다.
- `titleExtra?: ReactNode`: GridPanel `titleExtra` 와 같은 이름·뜻·자리(제목·건수 배지 오른쪽). 예: 첫 조회 상한 안내 [GridLimitNotice](grid-limit-notice.md) 를 그리드 위에 따로 두지 말고 이 자리에 넣는다. `count`·`titleExtra` 는 머리줄 부품으로만 흘러, 바뀌어도 AgGridReact 는 다시 그려지지 않는다.
- `header?: boolean`(기본 `true`): `false` 면 머리줄 없이 예전처럼 머리글 줄 오른쪽 끝에 설정 아이콘을 둔다(§그리드 설정 아이콘과 settingsMenu). 최소로만 쓴다.
- 「걸린 조건」 칩 줄: 머리줄 아래에, 검색어와 칸별 필터가 걸려 있을 때만 칩으로 보인다. × 는 그 조건만 지운다. 조건이 없으면 줄이 없다. 대화 상자 안에는 없다.
- `height` 숫자(또는 `"400px"` 같은 CSS 길이)는 **표 높이**다 — GridPanel 안 그리드에서 `height` 가 표 상자 높이인 것과 같은 뜻이다. 머리줄(약 34px)과 걸린 조건 칩 줄(조건이 걸린 동안 약 29px)은 그 위에 **더해지므로** 전체는 숫자보다 커진다. 고정 높이 상자(카드·패널·대화 상자 안 고정 높이 칸) 안에 넣을 때는 숫자에서 머리줄 높이를 뺀다 — 숫자 34 를 직접 쓰지 말고 `import { GRID_HEADER_HEIGHT } from "@dk-oasis/shared/grid"` 상수로 `height={420 - GRID_HEADER_HEIGHT}` 처럼 쓴다(`.page-layout`·모달 기준 머리줄 32px + 바깥 상자 테두리 2px = 34, `grid.css` 의 머리줄 높이와 짝). 칩 줄은 대화 상자 밖에서 조건이 걸릴 때만 생기므로 자리를 미리 비워 두지 않는다. 「칸별 필터 보기」 입력 줄(28px, `GRID_FILTER_ROW_HEIGHT`)은 줄이 펴져 있는 동안 그리드가 숫자 `height` 에 스스로 더하므로 보이는 행 수는 그대로다 — 화면이 따로 더하지 않되, 숫자에서 높이를 직접 계산해 바깥 상자 높이를 고정하는 화면은 바깥 상자를 고정하지 말고(내용만큼 늘어나게) 두거나 바깥 상자 안에서 `height="100%"` 로 그리드가 채우게 해 입력 줄이 아래 요소와 겹치지 않게 한다. `excelExport` 를 주면 숫자는 표 + 아래 줄 감싸개의 높이다. 생략·`"100%"` 는 부모 높이를 채우고 머리줄을 뺀 나머지가 표다(GridPanel 안과 같다). `"auto"` 는 머리줄 + 행 수만큼이다.
- 판정은 GridPanel 등록부 유무다. GridPanel 안에서 포털로 띄운 shared 부품(`Modal`·`FloatingPanel`·`DetailPopover`)은 등록부를 끊어 주므로 그 안 그리드도 자기 머리줄을 그리고(대화 상자 판정은 그대로라 검색 칸·칩은 없다) 바깥 GridPanel 의 건수·검색 칸·설정 메뉴 대상으로 등록되지 않는다. shared 부품이 아닌 Mantine `Modal`·`Drawer` 를 직접 쓰면 끊기지 않는다.
- 화면 규칙: 그리드는 늘 머리줄(그리드명)을 가지며 GridPanel 밖 그리드에는 `title` 을 준다. 그리드 바로 위에 이름만 있는 구역 제목을 따로 두지 않고 `title` 로 쓴다. 카드 번호 머리글(① ②)·단추·안내가 함께 있는 카드 제목, 대화 상자·떠 있는 창·위젯 틀 제목이 이미 있으면 그리드에 `title` 을 주지 않는다(같은 이름이 두 번 나오지 않게). PageLayout `title`(화면 이름)은 그리드명이 아니다.

### 그리드 설정 아이콘과 settingsMenu(2026-10-06)

「그리드 설정」 메뉴(칸별 필터 보기·컬럼 설정…·자동 설정 저장·설정 초기화…·엑셀 출력)는 [GridPanel](grid-panel.md) 머리줄에만 붙던 것을 GridPanel 밖에 놓인 그리드도 스스로 단다. 항목·순서·이름·`data-testid` 는 GridPanel 안과 같은 `GridSettingsMenu` 다(§GridPanel 「그리드 설정 메뉴」 표).

- 자리: `header={false}` 인 GridPanel 밖 그리드(그 밖에는 머리줄의 메뉴)는 그리드 머리글 줄 오른쪽 끝 위에 겹친 작은 아이콘(내부 부품 `GridSettingsOverlay`, `data-testid="grid-settings-overlay"` 안에 `grid-settings-menu` 버튼, `aria-label` 「그리드 설정」)이다. 화면이 따로 줄 prop 은 `settingsMenu` 와 `excelExport={false}` 뿐이다.
- 항목: 엑셀 출력은 GridPanel 안과 같은 기본 켬 규칙이라 `excelExport` 를 주지 않아도 나오고 `excelExport={false}` 로 끈다. 개인화가 동작하지 않는 그리드(`personalize={false}`, 포털 밖·사용자 확인 전, 같은 키의 먼저 뜬 그리드가 있어 대기 중인 그리드)는 엑셀 항목만 나온다. 「칸별 필터 보기」 는 `filter={true}` 일 때만 나온다(GridPanel 밖에서 `filter` 를 생략하면 걸러 보기가 없다). 항목이 하나도 없으면(개인화도 엑셀도 끔, `filter` 도 `true` 아님) 아이콘도 없다.
- 모양: 그리드 높이를 늘리는 새 막대는 없다. 머리글 높이(28px) 안에 놓이고, 아이콘이 있는 그리드는 루트에 `cm-grid-settings-on` 클래스가 붙어 마지막 열 머리글(`ag-column-last`)에 오른쪽 여백 28px 이 생기므로 글자·정렬·필터 표시를 가리지 않는다. 평소에는 흐리고(투명도 0.45), 그리드에 마우스가 오거나 키보드 초점이 들어오거나 메뉴가 열려 있으면 진하다.
- 한계: 가로 스크롤로 마지막 열이 아닌 열이 오른쪽 끝에 오면 아이콘이 그 머리글의 오른쪽 끝(정렬·필터 표시)을 가릴 수 있다. 가로 스크롤이 생기는 넓은 표에서 문제가 되면 `settingsMenu={false}` 로 끄고 머리글 우클릭 메뉴를 쓴다.
- 대화 상자(`role="dialog"`, 떠 있는 창 `FloatingPanel` 은 빼고) 안의 그리드도 같은 메뉴를 자기 머리줄(`header={false}` 면 머리글 줄 아이콘)에 달지만 메뉴 항목은 「칸별 필터 보기」·「엑셀 출력」(과 엑셀식 복사·붙여넣기)뿐이다(머리줄이 있으면 검색 칸·칩 줄도 있다. `excelExport={false}` 와 `filter={false}` 를 함께 주거나 `settingsMenu={false}` 면 아이콘이 없다). 컬럼 설정…·자동 설정 저장·설정 초기화… 는 대화 상자 안에서 뺀다. 설정 창(모달)이 대화 상자 위에 겹쳐 Esc 한 번에 바깥 창까지 닫히고 Tab 이 갇히기 때문이며, 머리글 우클릭 메뉴가 대화 상자 안에 없는 것과 같은 이유다(겹친 모달의 Esc·Tab 처리는 후속 과제).
- 아래 줄: `excelExport` 객체를 준 GridPanel 밖 그리드는 아래 줄에 「N행」 안내만 남고 [엑셀] 단추는 이 메뉴로 옮겨 간다(`GridExcelFoot` 의 `hideButton`, GridPanel 안과 같은 규칙). 대화 상자 안의 그리드도 같다(`settingsMenu={false}` 일 때만 단추가 남는다).
- `settingsMenu?: boolean`(기본 `true`): `false` 면 이 그리드의 설정 메뉴를 통째로 끈다. GridPanel 안이면 GridPanel 머리줄 메뉴의 대상에서 빠지고(다른 그리드가 있으면 그 그리드가 대상이 된다), GridPanel 밖이면 아이콘이 없다. 읽기 전용 작은 표처럼 설정이 필요 없는 그리드에 쓴다. 이때 `excelExport` 객체가 있으면 아래 줄 [엑셀] 단추는 그대로 남는다. 개인화(저장·복원)와 머리글 우클릭 메뉴는 `personalize` 가 따로 정하므로 `settingsMenu={false}` 로 꺼지지 않는다.
- `resetColumnsMenu?: boolean`(기본 `true`): `false` 면 개인화가 꺼진 그리드 설정 메뉴의 [컬럼 원래대로] 항목만 뺀다. 열 순서·너비를 사용자가 바꿀 일이 없는 고정 표에 쓴다. 개인화가 켜진 그리드에는 영향이 없다.

### 걸러 보기: filter(2026-10-08)

받아 둔 행 안에서 글자·조건으로 걸러 보게 한다. `filter` 는 세 상태다(`boolean | undefined`). **화면이 아무것도 주지 않아도** GridPanel 안 그리드는 「그리드 설정」 메뉴에서 사용자가 켤 수 있다.

| `filter` | 대상 | 처음 | 「칸별 필터 보기」 를 켜면 | 끄면 |
|---|---|---|---|---|
| 생략(기본) | 모든 그리드(`settingsMenu={false}` 제외, 2026-12-09 — 막으려면 `false`). 한 GridPanel 에 여럿이면 걸러 보기 대상 하나 | 머리줄(GridPanel·스스로 그린 머리줄, 대화 상자·떠 있는 창 안 포함)이 있으면 빠른 검색 칸이 기본으로 늘 보이고(`header={false}` 는 검색 칸 없이 아이콘 메뉴의 「칸별 필터 보기」 만) 입력 줄은 접힘. 입력 줄을 켜기 전까지 열 정의는 걸러 보기가 없던 때와 같다 | 입력 줄만 펴진다 | 입력 줄만 접히고 칸별 조건만 지운다(검색어는 그대로). 예외: `serverPaged` GridPanel 은 검색 칸이 기본으로 없고 항목 이름이 「필터 창 보기」 이며, 켜면 검색 칸과 입력 줄이 함께 나타나고 끄면 둘 다 사라지며 조건과 검색어를 모두 지운다 |
| `true` | 모든 그리드 | 빠른 검색 칸이 처음부터 늘 보인다 | 입력 줄만 펴진다 | 입력 줄만 접히고 칸별 조건만 지운다(검색어는 그대로) |
| `false` | — | 메뉴 항목·검색 칸·필터 열 정의가 모두 없다 | — | — |

```tsx
// 생략 — 설정 메뉴에서 켠다. 화면은 아무것도 하지 않는다
<GridPanel title="조회 결과" count={rows.length}>
  <AgDataGrid rowKey="id" columns={COLUMNS} data={rows} />
</GridPanel>

// true — 검색 칸이 처음부터 보인다
<AgDataGrid rowKey="id" columns={COLUMNS} data={rows} filter />

// false — 걸러 보기가 필요 없는 작은 표
<AgDataGrid rowKey="id" columns={COLUMNS} data={rows} filter={false} />
```

- 빠른 검색: GridPanel 머리줄(업무 버튼 앞)에 검색 칸(`data-testid="grid-quick-filter-input"`, 안내 「그리드에서 찾기」)이 늘 보인다(`true` 와 생략 모두 기본으로. `serverPaged` 의 생략 그리드만 「필터 창 보기」 를 켠 동안). 검색어는 저장하지 않고 데이터가 바뀌어도 유지된다. GridPanel 의 내장 행추가·행복사 단추는 누를 때 검색어를 비우고, `headerExtra` 의 사용자 버튼 등으로 넣은 행은 조건에 안 맞으면 숨을 수 있다(검색 칸 툴팁이 안내한다). 넣은 글자가 보이는 칸 어디에든 들어 있는 행만 남긴다. 띄어 쓴 낱말은 모두 들어 있어야 한다. 입력은 200ms 모았다가 넣고, Esc·× 로 비운다. 숨긴 칸·행 번호·`filter: false` 칸은 찾지 않는다.
- 칸별 입력 줄: 「그리드 설정」 메뉴 맨 위의 「칸별 필터 보기」(`grid-filter-row-item`, 스위치 `grid-filter-row-switch`)를 켜면 머리글 아래에 칸별 입력 줄이 펼쳐진다. 입력 줄 오른쪽 깔때기를 누르면 「크다」·「범위」·「그리고/또는」 같은 조건 창이 열린다. 접힌 동안 머리글은 필터가 없는 그리드와 같다. 항목은 개인화·엑셀이 모두 꺼진 그리드에도 있다(그 경우 메뉴에는 이 항목만 남는다).
- 칸 종류: `type: "number"` 칸은 숫자 필터(문자열 숫자 `"1,234"` 도 숫자로 비교), 그 밖은 글자 필터다. 글자 필터·빠른 검색은 화면에 보이는 글자로 찾는다(`cellEditorValueLabels` 라벨, boolean 의 Y/N). 칸별로 바꾸거나 빼려면 `GridColumn.filter`(`"text"`·`"number"`·`false`).
- 건수: 거른 동안 GridPanel 건수가 「보이는 행 / 전체 행」(`grid-panel-filter-count`)으로 바뀐다. 엑셀 출력도 걸러진 행만 내보낸다.
- 필터 창 문구는 한국어다(내부 상수 `GRID_FILTER_LOCALE_TEXT`). 필터 조건·검색어는 개인화에 저장하지 않는다.
- **켜짐은 기억하지 않는다**: 「칸별 필터 보기」(서버 페이징 생략 그리드는 「필터 창 보기」)는 화면을 열 때마다 늘 꺼진 채 시작한다. 켜고 끈 값은 그 마운트 안에서만 유지하고(같은 화면에서 다시 그려져도 유지) 저장하지 않으며, 화면·`gridId` 가 바뀌면 버린다. 조건값·검색어도 기억하지 않는다. 예전에 저장된 `filterOpen`(`dmes:grid-opts:v1:…` 객체·`dmes:grid-filter:v1:…` 키)은 지우지 않고 읽지 않는다.
- **받아 둔 행 안에서만 찾는다**: 켠 검색 칸의 툴팁(title)과 안내 글(화면 낭독기용 보조 설명), 메뉴 항목 툴팁이 「받아 둔 행 안에서만 찾습니다.」 를 알린다. 서버 페이징(GridPanel `serverPaged`)이면 「지금 쪽에서만 찾습니다.」, 편집 칸이 있는 그리드면 「새로 넣은 행도 조건에 맞지 않으면 숨습니다.」 를 덧붙인다. 서버 전체에서 찾을 일은 조회 조건(SearchArea)으로 한다. 이런 그리드도 메뉴로 켤 수 있다.
- GridPanel 밖의 그리드는 머리줄이 있으면(`header` 기본, 대화 상자 안 포함) GridPanel 처럼 검색 칸이 기본으로 보인다. `header={false}` 인 그리드는 검색 칸 없이 머리글 줄 설정 아이콘 메뉴의 「칸별 필터 보기」 만 있다(생략·`true` 모두). `settingsMenu={false}` 면 `true` 그리드도 검색 칸만 있고 입력 줄은 펼 수 없으며 생략 그리드는 걸러 보기가 없다.
- 대화 상자(`role="dialog"`) 안의 그리드는 GridPanel 안에 있어도 `true` 가 아니면 아무것도 생기지 않고, `true` 여도 GridPanel 에는 올라가지 않아 검색 칸·「칸별 필터 보기」 가 없다. 머리글 우클릭 메뉴에도 이 항목은 없다. 필터 조건은 새 창 분리 때 이어받지 않는다.
- 한 GridPanel 에 그리드가 여럿이면 **걸러 보기 대상은 하나**다 — `filter={true}` 그리드 중 먼저 등록한 것, 없으면 설정 메뉴 대상(개인화가 켜진 그리드 → 엑셀이 켜진 그리드 → 먼저 등록한 그리드). 「칸별 필터 보기」·검색 칸·거른 건수는 모두 이 한 그리드를 가리킨다. 대상이 아닌 `filter` 생략 그리드는 저장된 켜짐을 무시하고 꺼진 채 시작한다(끌 메뉴 항목이 그 그리드를 가리키지 않으므로). 대상을 잃어 접히면 그 그리드의 조건도 지워진다. 그리드마다 따로 쓰려면 그리드마다 GridPanel 을 둔다.
- **조건을 지우는 때**: 입력 줄이 펼침에서 접힘으로 바뀌는 모든 경로(메뉴 토글·화면·gridId 변경·대상 상실)에서 칸별 조건을 지운다(`filter` 생략 그리드는 검색어도, `filter={true}` 는 검색어를 남긴다). 개인화 여부(`personalize`)는 저장 위치만 고르고 켜짐의 기억 키에는 들어가지 않아, 숨은 탭처럼 `personalize` 만 오가도 켜 둔 상태·검색어가 유지된다. 검색 칸이 다시 마운트되면 그리드에 걸린 검색어로 시작한다.
- **숨은 행의 선택**: `multiSelect` 의 머리 체크박스는 걸러진 결과만 고르고(`selectAll: "filtered"`, 거르지 않을 때는 전과 같다), 먼저 골라 둔 행이 걸러져 사라지면 필터가 바뀔 때 그 선택을 푼다. 푼 선택은 `onRowSelect`·화면 문맥·`acceptScreenApply` 에 반영돼 숨은 행이 문맥이 되거나 값을 받지 않는다.
- **꺼진 동안의 비용(결정)**: 모든 GridPanel 그리드가 대상이라, 생략 그리드는 한 번도 켜지 않은 동안 열 정의에 필터 속성을 달지 않는다. 열 정의·`AgGridReact` prop·DOM(입력 줄 칸, `cm-grid-filter-row-closed` 클래스)이 걸러 보기가 없던 때와 같다(실측 12칸·5행: 꺼진 생략 = 입력 줄 칸 0·그리드 안 노드 535, 늘 달기 = 입력 줄 칸 12·노드 632, 약 +18%). 처음 켤 때(메뉴 토글이든 저장된 켜짐이 그리드 준비 뒤에 들어오든) 열 정의에 필터 속성이 더해지는데, ag-grid 는 새 열 정의의 `width`·정의 순서를 다시 적용해 사용자가 바꾼 너비·순서가 정의값으로 돌아가므로, 열 정의가 바뀌는 커밋의 레이아웃 효과에서 칸 상태를 잡아 두었다가 `newColumnsLoaded` 에서 한 번 돌려놓는다(숨김·고정·정렬은 정의에 없어 그대로다). 한 번 켠 뒤에는 열 정의를 다시 바꾸지 않고 `floatingFiltersHeight`(0 ↔ 28)로만 접고 편다(`useGridFilter.ts` 머리 주석).

### 컬럼 개인화: gridId·personalize(2026-10-06)

사용자가 바꾼 컬럼 순서·너비·표시 여부·좌우 고정·정렬을 저장했다가 같은 화면을 다시 열 때 복원한다. **기본 켬**이라 전 화면에 자동으로 적용되고, 화면은 아무것도 주지 않아도 된다.

- 저장: 브라우저 `localStorage` 에만 둔다(서버에 보내지 않아 PC·브라우저를 바꾸면 공유되지 않는다). 키는 `dmes:grid:v1:{사용자ID}:{화면}:{gridId}` 이고 화면은 포털 탭의 `pageId`(없으면 `location.pathname`)다.
- 자동 저장: 헤더 조작(컬럼 이동·너비 끌기·고정·정렬)은 바로 저장된다. 사용자는 그리드마다 「자동 설정 저장」 스위치로 끄고 켤 수 있다(§자동 설정 저장 스위치·초기화).
- 컬럼 설정 창: 표시 여부·순서를 한 줄씩 바꾸고 [적용]으로 저장하거나 [기본값 복원]으로 저장값을 지운다(자동 저장을 끈 그리드는 [적용]이 화면에만 반영하고 [지금 상태 저장]이 따로 보인다). 공통 컴포넌트 [ColumnSettingsModal](column-settings-modal.md)을 AgDataGrid 가 스스로 소유하므로 화면은 아무것도 연결하지 않는다. 여는 길은 둘이다.
  - 헤더 우클릭 메뉴: 머리글 영역을 우클릭하면 마우스 위치에 「컬럼 설정…」·「자동 설정 저장」·「설정 초기화…」 메뉴가 뜬다(GridPanel 설정 메뉴와 같은 이름, `grid-settings-labels.ts`). 셀·빈 영역 우클릭과 머리글 안 입력 칸(필터 입력 등)은 브라우저 기본 메뉴 그대로다.
  - 「그리드 설정」 메뉴의 「컬럼 설정…」: 개인화가 켜진 동안 자동으로 붙는다. 그리드 머리줄 맨 오른쪽 아이콘이다([GridPanel](grid-panel.md) 안은 GridPanel 머리줄, 밖은 그리드 자신의 머리줄. `header={false}` 면 머리글 줄 오른쪽 끝에 겹친 작은 아이콘, §그리드 설정 아이콘과 settingsMenu). 대화 상자 안의 그리드는 아이콘 메뉴에 엑셀 항목만 있어 이 항목이 없다.
- 자동 설정 저장 스위치·초기화(2026-10-06): 개인화가 켜진 그리드마다 사용자가 저장 여부를 정한다.
  - 위치: 「그리드 설정」 메뉴([GridPanel](grid-panel.md) 머리줄 또는 GridPanel 밖 그리드 자신의 머리줄)의 「자동 설정 저장」(스위치가 항목 안에 있고 누르면 메뉴가 닫히지 않는다)·「설정 초기화…」(`id: "btn_grid_reset"`), 헤더 우클릭 메뉴의 「자동 설정 저장」(켜져 있으면 체크 표시)·「설정 초기화…」. 개인화가 꺼진 그리드에는 둘 다 없다.
  - 스위치 값: 사용자·화면·그리드마다 옆 키 `dmes:grid-opts:v1:{사용자ID}:{화면}:{gridId}` = `{"autoSave":boolean}` 에 저장한다. 컬럼 저장값(`dmes:grid:v1:…`)과 키가 달라서 「초기화」가 지워도 스위치 값은 남고 용량 초과 정리 대상도 아니다. 값이 없으면(옛 저장값 포함) `personalize.autoSave`(개발자 기본값, 기본 켬)를 쓴다.
  - 끄면: 순서·너비·표시·고정·정렬은 화면에 바로 적용되지만 저장하지 않는다. 열 정의가 다시 들어와도 저장 안 한 모습은 유지되고, 탭을 닫거나 새로 고치면 마지막 저장 상태로 돌아간다. 이미 저장된 값은 지우지 않고 다음에 열 때 그대로 복원한다. 설정 창의 [지금 상태 저장]으로 직접 저장한다.
  - 전환 규칙: 켬 → 끔은 대기 중인 저장을 먼저 쓴다(켜져 있던 동안의 변경은 남긴다). 끔 → 켬은 저장 안 한 변경이 있을 때만 지금 모습을 한 번 저장한다(다시 켠다는 것은 지금 모습을 남기겠다는 뜻으로 본다).
  - 초기화: 확인 창(「이 그리드의 컬럼 순서·너비·표시·고정·정렬을 기본값으로 되돌리고 저장한 설정을 지웁니다. 계속할까요?」)에서 [확인]하면 저장값을 지우고 화면 정의 기본값으로 되돌린다. 스위치 값은 건드리지 않고 자동 저장이 꺼져 있어도 동작한다. 설정 창의 [기본값 복원]은 창 안에서 하는 일이라 확인 없이 같은 복원을 한다.
  - 대화 상자 안의 그리드는 스위치·초기화 UI 가 없다(머리줄 메뉴는 칸별 필터·엑셀 항목만 있고 설정 메뉴 등록·우클릭 메뉴가 없다). 개발자 기본값과 옆 키 값을 따른다.
- 헤더를 그리드 밖으로 끌어도 컬럼이 숨겨지지 않는다(개인화 여부와 무관, 숨김은 컬럼 설정 창으로만). 예전에는 `personalize={false}` 인 그리드가 ag-grid 기본대로 끌어서 숨겨졌는데, 되살릴 창이 없어 2026-10-08 부터 모든 그리드에서 막았다.
- 컬럼 설정 창 규칙: 숨길 수 없는 열(`hideable` 잠금)은 체크가 고정이고 순서만 옮긴다. 선택 체크박스·행번호·화면이 숨긴 열은 창에 나오지 않지만 원래 자리를 지킨다. 고정 열은 구역(왼쪽 고정·일반·오른쪽 고정)별로 모여 같은 구역 안에서만 순서를 옮긴다. [적용]은 너비를 저장하지 않는다(너비는 헤더 경계를 끌 때만).
- 열 그룹(`children`) 규칙: 컬럼 설정 창은 그룹 이름을 제목 줄로 앞에 보이고(중첩 그룹은 바깥 → 안쪽), 순서는 **같은 그룹 안에서만** 옮긴다(그룹 경계의 위로·아래로 단추 비활성, 그룹 밖 열이 그룹 안으로 들어가거나 그 반대도 안 된다). 그룹을 통째로 옮기는 기능은 없고, 그룹 밖 열이 그룹 건너편으로 건너뛰는 이동은 창에서 안 되며 머리글 끌기로만 된다. 저장값 순서가 그룹을 가르면(예전 저장값·화면이 그룹 구조를 바꾼 경우) 복원 때 각 그룹의 잎을 그 그룹의 첫 잎 자리로 모은다(그룹 안 순서는 저장 순서). ag-grid 는 그룹을 가르는 `applyOrder` 를 받으면 순서 전체를 버리므로 이 모으기가 필요하다.
- 너비: 사용자가 머리글 경계를 끌어 바꾼 컬럼만 저장되고 그 컬럼은 폭이 고정된다. 나머지 컬럼은 예전처럼 자동 너비 맞춤(`columnSizing`)을 받고, 저장값이 없으면 동작은 예전과 같다.
- 숨김 잠금: 편집 가능한 열은 기본으로 숨길 수 없다(`GridColumn.hideable: true` 로 푼다). 선택 체크박스·행번호·`rowKey`·행 드래그 열은 늘 잠금이다. 잠긴 열도 순서는 옮길 수 있다.
- `gridId`: 한 화면(탭)에 그리드가 하나면 생략한다(`"main"`). 둘 이상이면 그리드마다 다른 고정 문자열을 준다. 같은 탭에 같은 키의 그리드가 이미 떠 있으면 나중 그리드는 개인화를 끈다(개발 모드 경고). **모달 안 그리드는 반드시 본 화면과 다른 `gridId`**(예: `"modal-user"`)를 준다. `LookupModal`·`EditableRowList` 는 자기 `gridId` prop 으로 안쪽 그리드에 넘긴다.
- `personalize`: 생략·`true` 켬, `false` 끔, `{ sort: false }` 는 정렬만 저장하지 않는다. 서버 페이징 그리드는 정렬이 서버 조회 조건이므로 `{ sort: false }` 를 준다. `{ autoSave: false }` 는 사용자가 스위치를 정하기 전의 기본값을 끔으로 둔다(사용자가 정한 값이 이긴다).
- 동작 조건: 포털 안에서 사용자가 확인된 뒤에만 동작한다. 포털 밖이거나 확인 전이면 저장도 복원도 하지 않는다(그리드는 사용자 확인을 요청하지 않고 포털이 확인한 값을 구독만 한다).
- 엑셀: 사용자가 숨긴 컬럼도 `excelExport` 엑셀에는 숨긴 열로 들어간다(§아래 줄과 엑셀 내려받기).

```tsx
// 마스터-디테일 — 한 화면에 그리드 둘. 서버 페이징인 마스터는 정렬을 저장하지 않는다.
<AgDataGrid columns={MASTER_COLUMNS} data={masters} rowKey="woNo" gridId="master" personalize={{ sort: false }} />
<AgDataGrid columns={DETAIL_COLUMNS} data={details} rowKey="seq" gridId="detail" />

// 편집 열을 사용자가 숨겨도 되는 경우만 hideable 로 푼다.
{ key: "remark", header: "비고", editable: true, hideable: true }
```

### 새 창 분리 때 이어받기(2026-10-06)

포털 탭을 「새 창으로 분리」 하면 `gridId` 를 준 그리드가 체크 선택·스크롤 위치·자체 관리 행 커서를 자동으로 이어받는다([useCarryState](use-carry-state.md) 장치). 화면이 더 할 일은 없다(새 prop 도 없다).

- 하지 않는 경우: `gridId` 가 없는 그리드, 대화 상자 안 그리드, `selectedRows`(제어형 선택)를 넘긴 그리드의 체크 선택(화면 값이 소유), `highlightedRowKey` 를 넘긴 그리드의 커서(화면이 선택 키를 carry 해야 한다).
- 자체 커서(`highlightedRowKey` 를 안 넘김)를 되살린 그리드는 화면 `onRowClick(row, 합성 click)` 을 마운트 뒤 한 번 부른다(상세 폼 되살리기). `onRowClick` 이 같은 키에 상세를 다시 조회·초기화하면 같은 키 가드를 둔다.
- 체크 선택을 되살리면 화면 `onRowSelect` 가 한 번 불린다(그리드 체크와 화면 상태가 어긋나지 않게).
- 열 상태(너비·순서·정렬)는 이어받지 않는다(컬럼 개인화 소관). 행이 첫 렌더에 없으면(재조회) 체크 선택·스크롤은 되살리지 않는다. 포커스 칸은 이어받지 않는다. 자체 커서는 첫 렌더 또는 처음 도착한 목록에 그 행이 있을 때만 되살리고, 그 뒤 조회 결과에서는 되살리지 않는다.
- 소스: `src/frontend/shared/src/components/grid/useGridCarry.ts`, 시험 `tests/unit/grid-carry.unit.test.ts`.

## Props

자주 쓰는 props. 기본값은 소스의 구조분해 기본값이다.

| Prop | 타입 | 기본값 | 설명 |
|---|---|---|---|
| columns | `GridColumn[]` | `[]` | 열 정의. 모듈 상수로 둔다 |
| data | `Record<string, unknown>[]` | `[]` | 행 데이터. 값을 바꿀 때는 새 배열·새 객체로 교체한다 |
| rowKey | `string` | `"id"` | 행 식별 열 key. 값이 비면 행이 서로 겹친다 |
| columnSizing | `"auto" \| "fixed" \| "fit"` | `"auto"` | 열 폭 방식. 표준은 8열 이하 fit, 9열 이상 fixed |
| height | `string \| number` | 부모 높이 100% | `"auto"` 면 머리줄 + 행 수만큼 늘어난다. 숫자는 표 높이이고 머리줄(약 34px)·칩 줄이 그 위에 더해진다(GridPanel 안과 같은 뜻) |
| title | `ReactNode` | - | 그리드명(머리줄 제목). GridPanel 밖 그리드에 준다. 없으면 건수 배지와 메뉴만 그린다. 문자열이면 엑셀 파일명 기본값. GridPanel 안이면 GridPanel 의 title 을 쓴다 |
| count | `number` | 받은 행 수 | 머리줄 건수 배지의 건수(GridPanel `count` 와 같은 뜻). 걸러진 동안은 `보이는 / 전체건` 이 대신 보인다. 서버 페이징 목록은 총건수를 준다. 스스로 머리줄을 그릴 때만 쓴다 |
| titleExtra | `ReactNode` | - | 제목·건수 배지 오른쪽에 놓는 추가 노드(GridPanel `titleExtra` 와 같은 자리). 예: `GridLimitNotice`. 스스로 머리줄을 그릴 때만 쓴다 |
| header | `boolean` | `true` | GridPanel 밖에서 스스로 머리줄(그리드명·건수·설정 메뉴·검색 칸)을 그린다. `false` 면 머리글 줄 오른쪽 끝 설정 아이콘만. 최소로만 쓴다 |
| highlightedRowKey | `string \| number \| null` | `undefined` | 값을 주면 화면이 커서를 소유하고(`null` 은 지움), 안 주면 그리드가 클릭·↑↓ 로 스스로 관리한다 |
| scrollToRow | `string \| number \| null` | `null` | 이 행이 가운데 오도록 스크롤한다 |
| pinnedBottomRows | `Record<string, unknown>[]` | 없음 | 표 아래에 고정되는 행(합계 줄 등). AG `pinnedBottomRowData` 로 그대로 넘긴다. 선택·편집·정렬·필터 대상이 아니고 엑셀 출력에도 안 들어간다. 예: `pinnedBottomRows={[{ qty: 1234.5, plan: 2000 }]}` |
| onRowClick · onRowDoubleClick | `(row, event) => void` | - | 행 클릭·↑↓ 이동 시 호출 · 행 더블클릭 |
| loading | `boolean` | `false` | 로딩 오버레이. 로딩이 끝나고 0건이면 안내 문구를 다시 띄운다 |
| sortable | `boolean` | `true` | 머리 클릭 정렬. 열마다 `GridColumn.sortable: false` 로 끈다 |
| getRowClassExtra | `(row) => string \| string[] \| undefined` | - | 행에 추가할 클래스 |
| rowClassRefreshToken | `unknown` | - | 값이 바뀌면 행을 다시 그려 남은 클래스를 지운다 |
| onCellValueChanged | `(p: { rowKey, field, newValue, oldValue, row }) => void` | - | 편집 확정 시 호출. 열의 `editable` 이 참일 때만 발화 |
| singleClickEdit | `boolean` | `false` | 한 번 클릭으로 편집 시작 |
| cellRangeClipboard | `boolean` | `false` | 「엑셀식 복사·붙여넣기」 의 개발자 기본값 — 칸 범위 고르기·Ctrl+C/V(TSV·HTML)·여러 칸 Delete·칸 우클릭 메뉴. 사용자가 「그리드 설정」 스위치로 바꾼 값이 이긴다(§칸 범위 복사·붙여넣기) |
| onCellValuesChanged | `(changes: { rowKey, field, newValue, oldValue, row }[]) => void` | - | 범위 붙여넣기·지우기로 바뀐 칸을 한 번에 받는다. 주면 그 칸들은 `onCellValueChanged` 로 오지 않는다 |
| onRangePaste | `(r: GridRangePasteResult) => void` | - | 붙여넣기 결과 `{ pasted, skipped, cutRows, cutCols }`. 문구는 `pasteCutMessage(r)` |
| rowNumber | `boolean \| { header?: string; width?: number }` | `false` | 맨 앞 행번호 열 |
| selectable | `boolean` | `false` | 행 체크박스 |
| multiSelect | `boolean` | `false` | 여러 행 선택. `selectable` 과 함께 쓴다 |
| selectedRows | `(string \| number)[]` | - | 제어형 선택 키 목록 |
| onRowSelect | `(ids, data) => void` | - | 선택 변경. 1건이면 data 가 객체, 아니면 배열이다 |
| checkRowOnEdit | `boolean` | `false` | 편집한 행을 자동 체크. `selectable` 이 있어야 한다 |
| emptyMessage · loadingMessage | `string` | `"데이터가 없습니다."` · `"조회 중..."` | 표준 화면은 주지 않는다. 0건 안내가 떠 있는 동안 `emptyMessage` 가 바뀌거나 `data` 가 `undefined`→`[]` 로 바뀌어도 안내가 새 문구로 다시 뜬다(빈 문구를 상수로 고정하는 우회 불필요) |
| rowDragField | `string` | - | 행 드래그 손잡이를 둘 열 key. 정렬이 꺼진다(`sortWithRowDrag` 면 남는다) |
| sortWithRowDrag | `boolean` | `false` | 행 드래그를 켜도 정렬을 둔다. 정렬·필터 중에는 손잡이가 숨는다 |
| isRowDraggable | `(row) => boolean` | - | 행별 드래그 허용 |
| onRowOrderChange | `(orderedKeys) => void` | - | 드래그 후 새 순서의 행 키 목록. 이 prop 이 있어야 그리드 안 순서 바꾸기가 동작한다 |
| rowDragMultiRow | `boolean` | `false` | 체크한 여러 행을 함께 끈다. `multiSelect` 와 함께 쓴다 |
| rowDropZones | `GridRowDropZone[]` | - | 그리드 밖 놓을 자리. `{ getContainer: () => HTMLElement | null; onDragging?(rows, event); onDragLeave?(); onDrop(rows, event); onDropToNode?(rows, nodeId); treeId?: string }`. 손잡이는 `rowDragField`. `onDropToNode`·`treeId` 는 AI 놓기(`screen.dropRows`)용 |
| mdmValidate | `boolean` | `false` | 편집 가능 + MDM 연결 열의 바뀐 값을 MDM 정의로 검사해 `cell-mdm-invalid`·셀 툴팁을 단다(포털 탭 안에서만) |
| fieldErrors | `Array<{ rowKey?; rowIndex?; field; message }>` | - | 서버 오류 칸 표시(`toFieldErrors` 결과). rowKey → rowIndex(data 자리) 순으로 행을 찾는다 |
| excelExport | `{ title?; fallbackName?; note?; sheetName?; testId?; excludeKeys? } \| false` | 켬(메뉴 항목) | 주지 않아도 「그리드 설정」 메뉴(GridPanel 안·밖 모두 그리드 머리줄)에 「엑셀 출력」 항목이 기본으로 생긴다(아래 줄 없이 항목만). 끄려면 `false`. 객체를 주면 표 아래에 「N행」 줄을 붙이고 컬럼·행을 내려받는다(사용자가 숨긴 열은 엑셀에도 숨긴 열). [엑셀] 단추는 메뉴가 맡아 아래 줄에는 「N행」만 남는다(`settingsMenu={false}` 면 단추가 남는다; §아래 줄과 엑셀 내려받기). 상수나 `useMemo` 로 둔다 |
| filter | `boolean \| undefined` | 생략 | 걸러 보기. **생략**: GridPanel 안 그리드는 검색 칸이 기본으로 늘 보이고 「그리드 설정」 메뉴 「칸별 필터 보기」 가 입력 줄만 펴고 접는다(끄면 칸별 조건만 지움, 켜짐은 기억, 검색어는 저장 안 함). `serverPaged` GridPanel 은 검색 칸이 기본으로 없고 항목 「필터 창 보기」 를 켜면 검색 칸 + 입력 줄이 함께 나타난다. `true`: 서버 페이징이어도 검색 칸이 늘 보이고 입력 줄만 편다. `false`: 항목·검색 칸·필터 열 정의 없음. 받아 둔 행 안에서만 거른다(§걸러 보기: filter) |
| settingsMenu | `boolean` | `true` | 「그리드 설정」 메뉴(칸별 필터 보기·컬럼 설정…·자동 설정 저장·설정 초기화…·엑셀 출력, 개인화가 꺼진 그리드는 컬럼 설정 대신 [컬럼 원래대로])를 이 그리드에 둔다. GridPanel 밖 그리드는 [컬럼 원래대로] 하나만으로는 아이콘이 생기지 않는다. `false` 면 통째로 끈다(GridPanel 안이면 머리줄 메뉴 대상에서 빠지고, 밖이면 머리글 줄 아이콘이 없다). 대화 상자 안의 그리드는 메뉴 항목이 엑셀 출력 하나뿐이다(`excelExport={false}` 면 아이콘도 없다). `excelExport` 객체가 있으면 아래 줄 [엑셀] 단추는 남는다(§그리드 설정 아이콘과 settingsMenu) |
| resetColumnsMenu | `boolean` | `true` | 개인화가 꺼진 그리드의 「그리드 설정」 메뉴에서 [컬럼 원래대로] 항목(`grid-columns-reset-button`)을 둔다. `false` 면 그 항목만 뺀다(칸별 필터 보기·엑셀 출력은 그대로, 남는 항목이 없으면 GridPanel 밖 아이콘도 없다). 개인화가 켜진 그리드는 원래 이 항목이 없어 영향 없음 |
| gridId | `string` | `"main"` | 한 화면(탭)에 그리드가 여럿일 때 컬럼 개인화 저장을 나누는 이름. 화면 안에서 그리드마다 다른, 렌더마다 바뀌지 않는 고정 문자열로 준다(§컬럼 개인화) |
| personalize | `boolean \| { sort?: boolean; autoSave?: boolean }` | 켬 | 사용자별 컬럼 개인화. `false` 면 끈다. `{ sort: false }` 면 정렬은 저장·복원하지 않는다(서버 페이징 그리드). `{ autoSave: false }` 면 「자동 설정 저장」 스위치의 개발자 기본값이 끔이다(사용자가 정한 값이 이긴다) |

나머지 props.

| Prop | 타입 | 기본값 | 설명 |
|---|---|---|---|
| isRowSelectable · onFocusedRowChange | `(row) => boolean` · `(row) => void` | - | 행별 체크 허용 · 칸 포커스가 다른 행으로 옮겨 갈 때 호출 |
| editArrowNavigation | `boolean` | `false` | 글자 편집 중 ↑↓ 로 같은 열의 다음 행 편집을 연다 |
| stopEditingWhenCellsLoseFocus | `boolean` | `true` | 칸이 포커스를 잃으면 편집을 끝낸다 |
| enableRowClickSelect · rowClickCheck | `boolean` | `false` | 행 클릭으로 선택·체크를 토글한다. `rowClickCheck` 는 편집 열이 있는 그리드에 쓰지 않는다 |
| selectExcludeColumns | `string[]` | `[]` | 클릭 선택에서 뺄 열 key |
| publishScreenContext | `boolean` | `true` | 선택 행(없으면 포커스 행)의 colDef field 값을 화면 문맥으로 자동 게시해 도구 창 위젯이 받게 한다. 화면 모양·이벤트는 그대로다. 대화 상자 안 그리드는 게시하지 않는다. 자세한 것은 [screen-context](screen-context.md) |
| acceptScreenApply | `boolean` | 자동 | 값을 받을지 정한다. 안 주면 「자동」 — 편집 가능한 열이 하나라도 있으면 포털 AI 도우미([screen-ops](screen-ops.md))가 보이는 행의 편집 가능한 칸에 값을 넣는다(그리드 설정 「자동 저장」은 열 배치 저장이라 무관). `true`/`false` 를 주면 그대로 따른다. **칸을 고치자마자 서버에 저장하는 그리드에는 `false` 를 준다.** 도구 창 위젯이 보낸 값(선택 행·포커스 행의 편집 가능한 열 중 field 가 맞는 칸, 행 수정 표시·`onCellValueChanged` 는 사용자 편집과 같은 경로)은 `true` 를 줬을 때만 받는다 |
| aiDoubleClick | `"allow" \| "never"` | `"allow"` | AI 도우미가 `screen.doubleClickRow` 로 이 그리드의 행을 더블클릭할 수 있는가. `onRowDoubleClick` 이 있으면 기본 「allow」 — 확인 카드 없이 사람처럼 행을 누른 뒤(`onRowClick` 이 있으면) `onRowDoubleClick(row)` 를 부른다. 도우미 화면 설명에 `canDoubleClick: true` 가 붙는다. **더블클릭이 곧 저장·삭제·서버 처리인 그리드에는 `"never"` 를 준다**(GridButton `aiPress: "never"` 와 같은 뜻). 사람의 더블클릭은 바뀌지 않는다 |
| (AI 행 체크) | — | — | `selectable` 그리드는 AI 도우미가 `screen.checkRows` 로 체크 칸을 누른 것과 같이 행을 체크한다(ag-grid 선택 → `onRowSelect`, `multiSelect` 가 아니면 한 행). 체크한 행은 AI 가 읽는 행의 `__checked` 로 보인다. 화면이 따로 할 일 없음 |
| (AI 대화 상자 안) | — | — | 모달 창(공통 `Modal`·`LookupModal`) 안 그리드도 창이 열린 동안 AI 도우미에게 오른다(화면 설명의 `place` = 창 제목). 읽기·체크·행 누르기(`onRowClick`)·행추가·값 넣기가 화면 그리드와 같다. 창이 열린 동안 뒤 화면 그리드는 AI 가 고치지 못한다(읽기만). 창 안 [저장] 의 확인 카드에는 창 그리드의 고친 칸이 실린다. 저장 중에 `loading` 을 주어야 저장 뒤 고친 칸 기록이 지워진다 |
| getRowHeight | `(row) => number \| undefined` | 26 | 행별 높이(여러 줄 셀) |
| wrapHeaderText · autoHeaderHeight | `boolean` | `false` | 머리 글자 줄바꿈 · 머리 높이를 내용에 맞춤 |
| alwaysShowHorizontalScroll | `boolean` | `false` | 가로 스크롤 막대를 항상 표시 |
| autoSizeColumns · autoSizeOnDataUpdate | `boolean` | `undefined` · `true` | auto 방식에서 내용 기반 폭을 끔 · 데이터가 바뀔 때 폭을 다시 잼 |
| onRowExpandCollapse | `(rowKey, expand) => void` | - | 트리형 목록에서 ←→ 로 펼침·접힘 |
| ariaLabel · emptyTestId · className | `string` | `"데이터 목록"`(문자열 `title` 이 있으면 그 title) · - · `""` | 접근성 라벨 · 빈 상태 문구의 `data-testid` · 루트 클래스. 머리줄 빠른 검색 칸의 aria-label 은 `<title> 그리드에서 찾기`(title 이 문자열일 때)라 한 화면의 검색 칸이 구별된다 |
| tooltipShowDelay | `number` | `GRID_TOOLTIP_SHOW_DELAY_MS`(500) | 머리글 툴팁·MDM 글자 카드·셀 값 툴팁·HTML 설명 머리글 카드가 뜨기까지의 지연(ms). 예전 ag-grid 기본은 2000. ag-grid 하한 200. 상수는 `@dk-oasis/shared/grid` 에서 export. 셀 툴팁은 기본으로 없고 `GridColumn.tooltip` 을 준 열에만 뜬다. 그리드 전체를 늦추려면 이 prop |
| sizeToFit | `boolean` | 효과 없음 | 폐기됨. 선언만 있고 구현이 읽지 않는다 |

### GridColumn

| 필드 | 타입 | 기본값 | 설명 |
|---|---|---|---|
| key | `string` | 필수 | 행 데이터의 필드 이름 |
| header | `string` | 생략 가능 | 머리 글자. 생략하면 MDM 캡션(포털 탭 안), 그 밖에는 `key`. `""` 는 빈 머리글 |
| meta | `string \| false` | `key` 의 물리명 | MDM 컬럼 사전 연결 물리명. `false` 면 끈다 |
| width | `number \| string` | 방식별 | fixed 는 픽셀(생략하면 120), fit 은 가중치(생략하면 1) |
| minWidth | `number` | 50 | 최소 폭 |
| align | `"left" \| "center" \| "right"` | `"left"` | 셀 정렬 |
| headerAlign | `"left" \| "center" \| "right"` | `"center"` | 머리 정렬 |
| type | `"string" \| "number" \| "boolean"` | - | number 는 천 단위 구분, boolean 은 Y/N 으로 표시(`render` 가 없을 때) |
| render | `(value, row) => ReactNode` | - | 셀 내용을 직접 그린다. 상태 값은 `GridBadge` |
| sortable | `boolean` | 그리드 값 | `false` 면 이 열만 정렬을 끈다 |
| tooltip | `boolean \| (value, row) => string \| null` | 없음 | 셀 툴팁. 기본은 없다(보이는 값을 다시 띄우지 않는다, 2026-12-02). `true` 는 셀 값(긴 글이 잘리는 사유·설명 칸), 함수는 화면이 정한 문구(코드값 풀이 등 — `row` 로 `hide: true` 내부 열 값도 쓸 수 있다). 행에 `{key}_TOOLTIP` 필드가 있으면 이 prop 없이도 그 문구가 뜬다(아래 §셀 툴팁). 우선순위: 값 검증 오류 → 함수 결과 → 행의 `{key}_TOOLTIP` → `true` 의 셀 값. 모두 비면 툴팁 없음 |
| editable | `boolean \| (row) => boolean` | - | 인라인 편집 허용 |
| cellEditor | `"text" \| "number" \| "select" \| "datetime" \| "combo"` | `"text"` | 편집기 종류. datetime 은 `YYYY-MM-DDTHH:mm:00` 문자열을 돌려준다. combo 는 글자 입력 + 후보 목록(§셀 편집 「콤보 편집기」) |
| cellEditorValues · cellEditorValuesGetter | `string[]` · `(row) => string[]` | - | select·combo 정적 옵션 · 행별 옵션 |
| cellEditorOptionsGetter · cellEditorValueLabels | `(row) => { value, label }[]` · `Record<string, string>` | - | select·combo 행별 값·라벨 옵션 · 값 → 표시 라벨 맵 |
| cellEditorComboTokens | `boolean \| (row) => boolean` | - | combo 를 쉼표 목록 칸으로(조각 단위로 거르고 고른다) |
| selectNativeEditor | `boolean` | - | ag-grid 내장 select 편집기를 쓴다 |
| hide | `boolean` | - | 열 숨김. 화면이 숨긴 내부 열은 컬럼 설정 창에 나오지 않고 엑셀에서도 빠진다 |
| hideable | `boolean` | 편집 열은 `false`, 나머지 `true` | 컬럼 개인화에서 사용자가 이 열을 숨길 수 있는가. 편집 가능한 열(`editable` 이 참 또는 함수)은 기본 잠금이고 `true` 로 풀며, `false` 면 편집 불가 열도 잠근다. 선택 체크박스·행번호·`rowKey`·행 드래그 열은 늘 잠금. 잠긴 열도 순서 이동은 된다 |
| pinned | `"left" \| "right"` | - | 틀고정 |
| cellClass | `string \| string[] \| (row) => …` | - | 셀 상시 클래스 |
| cellClassRules | `Record<string, (row) => boolean>` | - | 조건부 셀 클래스 |
| rowDrag · headerTooltip | `boolean` · `string` | - | 이 열에 행 드래그 손잡이(`onRowOrderChange` 필요) · 머리 툴팁(주면 MDM 툴팁 대신 이것. 생략하면 표시 머리글 이름이 기본, `""` 면 끔) |
| headerStyle · headerComponent · headerComponentParams | ag-grid 패스스루 | - | 머리 인라인 스타일(색은 의미 토큰만) · 커스텀 머리 컴포넌트 |
| filter | `"text" \| "number" \| false` | `type` 따라 | 걸러 보기(그리드 `filter` 가 `true` 이거나 설정 메뉴에서 입력 줄을 켠 뒤)의 칸별 필터 종류. 생략하면 `type: "number"` 는 숫자, 그 밖은 글자. `false` 면 필터·빠른 검색에서 뺀다(render 전용·단추 칸) |
| comparator | `(a: unknown, b: unknown) => number` | - | 정렬 비교 함수(ag-grid `ColDef.comparator`). 숫자를 글자로 든 칸("10"·"9")을 수 순서로 정렬할 때 준다. 생략하면 기본 비교 |
| children | `GridColumn[]` | - | 있으면 열 그룹. `groupId` 는 `key`, 열 정의에 `marryChildren: true`, 그룹 아래 잎에 `lockPinned: true` 가 붙는다 |

## 표준값: 모든 화면 동일

- 열 폭: 코드·ID 120 left / 명칭 180 left / 날짜 100 center / 수량·금액 100 right(`type: "number"`) / 상태·여부 80 center / 비고 폭 생략.
- 표준 props: `rowKey`, `columns`, `data`, `columnSizing`(8열 이하 `"fit"`, 9열 이상 `"fixed"`), `highlightedRowKey`, `onRowClick`, `loading`.
- 목록은 항상 `<GridPanel title count>` 안에 둔다. NG·오류 행은 `ag-row-error`, 상태 값은 `GridBadge`.

## 흔한 실수

| 실수 | 바로잡기 |
|---|---|
| 소스의 JSDoc("columnSizing 기본 fixed")을 믿고 생략한다 | 실제 기본값은 `"auto"` 다. auto 에서는 `width` 가 무시되고 내용 폭으로 잰다. 표준대로 항상 명시한다 |
| 비고·제목 열을 폭 생략하고 남는 폭을 기대한다 | fit 에서는 가중치 1 이라 최소 폭 50px 까지 줄고, fixed 에서는 120px 이 된다. 넓게 보이려면 fit 의 `width` 를 큰 가중치(예: `100`)로 주고 `minWidth`(예: `180`)를 함께 준다. 좁은 목록이면 짧은 열은 가중치 `1` + 내용 폭 `minWidth` 로 둔다([screen-patterns](../screen-patterns.md) §목록 그리드) |
| 숫자 `height` 로 고정 높이 상자(`height: N`)를 만들고 안에 `height={N - GRID_HEADER_HEIGHT}` 그리드를 넣는다 | 칸별 필터 입력 줄을 펴면 그리드가 28px 커져 상자를 넘고 아래 버튼과 겹친다(룰 의사결정표 결함, 2026-10-08). 높이를 직접 계산하는 화면은 입력 줄 높이를 포함하게: 바깥 상자는 높이를 고정하지 않거나 `height="100%"` 로 채우게 한다 |
| `useGridDataManager` 의 추가·수정 행에 배경이 자동으로 칠린다고 본다 | 소스는 `nativeeditor_status === "deleted"` 만 `ag-row-deleted` 로 칠하고, 추가·수정 배경은 `_rowState`(`useRowStateManager`)일 때만 칠한다. UI-Visual-Standard §7 과 어긋나는 shared 결함이다. 자세한 내용은 [use-grid-data-manager](use-grid-data-manager.md) |
| `columns` 를 렌더 안에서 새로 만든다 | 열 정의가 한 칸이라도 다르면(인라인 `render`·`options` 등) 열 상태가 초기화된다. 모듈 상수로 둔다. 내용이 모두 같은 새 배열은 이전 배열을 재사용한다(열 정의를 다시 넣지 않는다) |
| `data` 의 행을 제자리에서 바꾼다 | 참조 비교라 갱신되지 않는다. 새 객체로 교체한다. 행 객체가 모두 같은 새 배열은 이전 배열을 재사용한다(상세 입력마다 `rows.map` 으로 새 배열을 만들어도 바뀐 행만 갱신) |
| `isRowSelectable` 을 렌더마다 새 함수로 준다 | 참조가 바뀌면 ag-grid 가 모든 행의 선택 가능 여부를 다시 계산한다. 행 데이터만 보고 정하면 `useCallback`/모듈 함수로 고정한다. 행 밖 상태에 의존하면 그 상태가 바뀔 때만 새 함수가 되게 한다 |
| `rowDragField` 만 주고 `onRowOrderChange` 를 안 준다 | 손잡이만 생기고 정렬만 꺼진다. 항상 함께 준다(밖에 놓기만 하는 그리드는 `rowDropZones` 와 함께 준다) |
| `rowDragMultiRow` 만 주고 `multiSelect` 를 안 준다 | 체크할 수 없어 늘 한 행만 끌린다. 둘을 함께 준다 |
| 밖에 놓을 자리 요소를 `document.querySelector` 로 찾는다 | 화면에 같은 그리드가 둘이면 엉뚱한 요소가 잡힌다. `useRef` 로 잡은 요소를 `getContainer` 에서 돌려준다 |
| 추가한 행이 맨 앞에 있을 줄 안다 | `nativeeditor_status: "inserted"` 행은 항상 맨 뒤로 정렬되고, `onRowClick` 에는 그 행의 rowKey 칸이 임시 ID(`__new_N`)로 바뀌어 온다 |
| `cellRangeClipboard` 그리드에서 붙여넣기를 `onCellValueChanged` 만으로 받아 칸마다 큰 상태를 다시 만든다 | `onCellValuesChanged` 로 한 번에 받는다(의사결정표 `editCells`) |
| `cellRangeClipboard` 그리드의 `editable(row)` 가 행 객체에 든 원본(화면 상태)만 읽는다 | 붙여넣기는 칸마다 표시 행 칸 값(`row[field]`)을 먼저 고친다. 다른 칸 값으로 편집 가능 여부를 정하면 `row[field]` 를 읽는다 — 원본만 읽으면 「OP·값」 묶음을 붙일 때 값 칸이 건너뛰어진다 |
| `onRowSelect` 의 두 번째 인자를 항상 배열로 쓴다 | 1건이면 객체, 그 밖에는 배열이다 |
| `rowClickCheck` 를 편집 열이 있는 그리드에 쓴다 | `checkRowOnEdit` 을 쓴다 |
| MDM 캡션을 쓰려고 `header: ""` 를 준다 | `header` 를 생략한다. `""` 는 빈 머리글로 그대로 남는다 |
| 엑셀 내보내기에서 `c.header` 를 그대로 읽는다(`header` 생략 열은 undefined) | `useResolvedGridColumns(COLUMNS)` 결과의 `header` 를 쓴다 |
| 오류 칸을 칠하려고 `cellClassRules` 에 직접 검사를 넣는다 | `mdmValidate`·`fieldErrors` 를 쓴다. 클래스·툴팁·서버 우선 규칙이 들어 있다 |
| 저장 실패 오류의 `rowIndex`(요청 목록 자리)를 바뀐 행만 보낸 화면에서 그대로 넘긴다 | 그리드는 `data` 자리로 본다. `rowKey` 를 쓰거나 자리를 바꿔 넘긴다 |
| 표 아래 줄을 직접 만들려고 감싸개 CSS 와 `GridExcelFoot` 을 따로 붙인다 | `excelExport` 를 준다. 감싸개·아래 줄·내려받기를 그리드가 맡는다 |
| 대화 상자 안 그리드에서 컬럼 설정 메뉴를 찾는다 | 대화 상자 안의 메뉴에는 「칸별 필터 보기」·「엑셀 출력」 항목만 있다(떠 있는 창 `FloatingPanel` 안은 화면과 같다). 컬럼 설정·자동 설정 저장·초기화는 겹친 모달의 Esc·Tab 문제로 뺐다 |
| `excelExport={{ … }}` 를 렌더 안에서 인라인으로 넘긴다 | 렌더마다 새 객체라 `memo` 가 깨진다. 모듈 상수 또는 `useMemo` |
| `excelExport` 객체를 조건부로 줬다 뺐다 한다 | 루트 요소가 바뀌어 그리드가 다시 마운트된다(정렬·선택·스크롤 초기화). 객체는 항상 주거나 항상 뺀다. 메뉴 항목만 끄고 켜는 것(`false` ↔ 생략)은 감싸개가 없어 다시 마운트되지 않는다 |
| 한 화면에 그리드가 여럿인데 `gridId` 를 안 준다 | 모두 `"main"` 이라 먼저 뜬 그리드만 개인화되고 나중 그리드는 개인화가 꺼진다(개발 모드 경고). 그리드마다 다른 고정 `gridId` 를 준다 |
| 모달 안 그리드에 `gridId` 를 안 준다 | 본 화면 그리드와 저장 키(`"main"`)가 겹쳐 나중에 뜬 모달 그리드의 개인화가 꺼진다(개발 모드 경고). `"modal-user"` 처럼 다른 이름을 준다(`LookupModal`·`EditableRowList` 는 `gridId` prop) |
| `gridId` 를 렌더마다 바뀌는 값(행 번호·시각)으로 준다 | 저장 키가 계속 바뀌어 복원이 안 된다. 코드에 박은 고정 문자열을 쓴다 |
| 서버 페이징 그리드에 `personalize={{ sort: false }}` 를 안 준다 | 저장된 정렬이 복원되면서 서버 조회 조건과 어긋난다. 정렬이 서버 조건이면 `{ sort: false }` |
| 편집 컬럼을 사용자가 숨겨야 하는데 `hideable` 을 안 준다 | 편집 가능한 열은 기본으로 숨길 수 없다. 숨겨도 되는 열만 `hideable: true`. 반대로 편집 불가 열을 못 숨기게 하려면 `hideable: false` |
| 헤더를 밖으로 끌어 열을 숨기려 한다 | 숨겨지지 않는다(모든 그리드). 숨김은 컬럼 설정 창으로만 한다 |
| 목록 걸러 보기를 화면에서 따로 만든다(검색 `TextInput` + `data.filter(...)`) | GridPanel 안 그리드의 빠른 검색 칸과 「그리드 설정」 > 「칸별 필터 보기」 를 쓴다(`filter` 생략이면 이미 있다). 서버 페이징에서도 검색 칸이 처음부터 보여야 하면 `filter` 를 준다. 검색 칸·칸별 필터·거른 건수·엑셀 반영을 그리드가 맡는다 |
| 서버 페이징·편집 그리드의 걸러 보기를 전체에서 찾는다고 안내한다 | 받아 둔 행 안에서만 거른다. 서버 페이징은 지금 쪽만, 편집 그리드는 새로 넣은 행도 조건에 안 맞으면 숨는다. 전체를 찾을 일은 조회 조건(SearchArea)으로 한다 |
| GridPanel 밖 그리드 바로 위에 이름만 있는 제목 줄(`Text`·`Title`)을 따로 둔다 | 그리드가 머리줄을 그리므로 `title="…"` 로 쓴다. 이름이 두 번 나온다. 단 번호 머리글(① ②)·단추·안내가 함께 있는 카드 제목, 대화 상자·떠 있는 창·위젯 틀 제목이 이미 있으면 그리드에 `title` 을 주지 않는다 |
| PageLayout `title`(화면 이름)을 그리드명으로 쓰거나 그리드 `title` 에 같은 화면 이름을 넣는다 | 화면 이름은 그리드명이 아니다. 그리드명은 그리드가 담은 대상(예: 「항목 — 고객사코드」) |
| GridPanel 밖 그리드에 `header={false}` 를 습관으로 준다 | 그리드는 늘 머리줄(그리드명·건수·검색·칩 줄)을 가진다. 머리줄이 정말 들어갈 수 없는 최소한의 자리에만 쓴다 |
| 고정 높이 상자(카드·패널·`height: N` 래퍼) 안의 그리드에 상자 높이와 같은 숫자 `height` 를 준다 | 숫자 `height` 는 표 높이이고 머리줄(약 34px)이 그 위에 더해져 상자를 넘친다(아래가 잘리거나 겹친다). 숫자에서 머리줄 높이를 빼 준다. 칩 줄은 조건이 걸릴 때만 생기는 일시적 증가라 자리를 비우지 않는다 |
| 그리드 설정 아이콘을 `className`·CSS 로 옮기거나 숨기려 한다 | 아이콘은 그리드가 그린다(머리줄 오른쪽 끝, `header={false}` 면 머리글 줄 오른쪽 끝 고정). 필요 없는 그리드(읽기 전용 작은 표 등)는 `settingsMenu={false}`, 엑셀만 빼려면 `excelExport={false}` |
| GridPanel 밖 그리드의 아래 줄 [엑셀] 단추를 `testId` 로 찾는 시험을 그대로 둔다 | 메뉴가 엑셀을 맡으면 단추가 없다. `grid-settings-menu` 를 열어 항목 `grid-excel` 을 누른다(`settingsMenu={false}` 이면 단추가 그대로다) |
| 오른쪽 끝 열이 설정 아이콘에 가린다고 머리글 오른쪽 여백 CSS 를 따로 준다 | 마지막 열 머리글에 이미 오른쪽 여백 28px 이 붙는다(`cm-grid-settings-on`). 가로 스크롤로 가운데 열이 끝에 오는 경우만 가릴 수 있으니 그런 표는 `settingsMenu={false}` |
| `excelExport` 를 쓰는 표의 `height="100%"` 가 감싸개 높이를 정해 줄 거라 본다 | `height` 는 표 + 아래 줄 감싸개의 높이다. 부모가 높이를 정하는 자리(위젯·패널 본문)에서만 기본값으로 쓴다 |

## 실제 사용 예

- `src/frontend/m-mcm/page-components/lsh/noticeMgmt/page.tsx:286`: 목록 + `highlightedRowKey` + `onRowClick` + `loading` 의 MES 기준 모양. 단, `:295-296` 에서 `emptyMessage`·`loadingMessage` 를 주는 점은 표준과 다름.
- `src/frontend/m-mdm/pages/dme/ruleConfirm/page.tsx:457-464`: `height="auto"` + `columnSizing="fit"` + `ag-row-error`.
- `src/frontend/m-mdm/pages/dme/ruleEdit/sections/columns/column-grid.tsx:366-374`: 편집 열(select, `cellEditorValuesGetter`)과 `cellClassRules`.
- `src/frontend/m-mdm/pages/dme/ruleEdit/sections/columns/ColumnSettingsSection.tsx:336-344`: `onCellValueChanged` 와 `rowClassRefreshToken`. 단, `getRowClassExtra` 로 `ag-row-inserted`·`ag-row-deleted` 를 직접 준다(위 함정 참고).
- `src/frontend/m-mdm/pages/dmc/codeItemEdit/page.tsx:498-505`: `rowDragField` + `isRowDraggable` + `onRowOrderChange`. `rowNumber` 는 `src/frontend/m-mdm/pages/dmd/dataItemMng/page.tsx:698`.
- `src/frontend/m-mcm/page-components/csa/commUserMng/page.tsx:1029-1031`: `selectable` + `multiSelect` + `onRowSelect`(선택 키를 `Set` 으로 보관).
- `excelExport`: `src/frontend/m-mcm/widget-types/query-table/renderer.tsx`(쿼리 표, 잘리면 `note` 를 「상위 N행만 표시합니다」로), `src/frontend/m-mcm/widgets/home/workOrders/widget.tsx`·`shipments/widget.tsx`(홈 기본 표, `note` 「N건」·기본 이름 「작업지시」「출하」·`testId: "wq-excel"`).
