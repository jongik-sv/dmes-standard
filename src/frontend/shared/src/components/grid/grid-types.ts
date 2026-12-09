import type React from "react";
import type { ColDef } from "ag-grid-community";
import type { AgDataGridExcelExport } from "./AgDataGridExcel";
import type { GridPersonalize } from "./grid-personalize";
import type { GridRangePasteResult } from "./grid-range-clipboard";

export interface GridColumn {
  key: string;
  /**
   * 머리글. 비우면(undefined) MDM 공급자 안에서는 컬럼 사전 캡션(labelShort → labelMid → labelLong → columnName), 그 밖에는 `key`.
   * `""` 는 일부러 비운 머리글로 그대로 둔다. 공급자가 `captionPriority="mdm"` 이면 MDM 캡션이 적은 값을 이긴다(spec B1·B2).
   */
  header?: string;
  /**
   * MDM 컬럼 사전 연결 키. 비우면 `key` 를 물리명으로 바꿔(`codeNm` → `CODE_NM`) 찾고, 물리명 문자열을 주면 그것으로, `false` 면 연결하지 않는다
   * (spec B6). 공급자(포털 탭) 밖에서는 쓰지 않는다.
   */
  meta?: string | false;
  /** 커스텀 헤더 컴포넌트 (ag-grid ColDef.headerComponent 패스스루). */
  headerComponent?: ColDef["headerComponent"];
  /** 커스텀 헤더 컴포넌트 파라미터 (ag-grid ColDef.headerComponentParams 패스스루). */
  headerComponentParams?: ColDef["headerComponentParams"];
  width?: number | string;
  minWidth?: number;
  align?: "left" | "center" | "right";
  headerAlign?: "left" | "center" | "right";
  type?: "string" | "number" | "boolean";
  sortable?: boolean;
  /**
   * 셀 툴팁. 기본은 없음 — 칸에 보이는 값을 다시 띄우지 않는다(2026-12-02).
   * - 행에 `{key}_TOOLTIP` 필드가 있으면(예: 쿼리가 `USER_ID_TOOLTIP` 을 실어 보냄) 이 prop 없이도 그 문구를 띄운다.
   * - `true`: 셀 값을 그대로 띄운다. 긴 글이 잘리는 칸(사유·설명)에 쓴다. 행의 `{key}_TOOLTIP` 이 있으면 그것이 먼저다.
   * - 함수 `(value, row) => 문구`: 화면이 정한 문구를 띄운다(코드값의 뜻·풀이 등). 빈 문구·null 이면 행의 `{key}_TOOLTIP` 으로, 그것도 없으면 툴팁이 없다.
   * 값 검증 오류 문구 툴팁은 이 값과 상관없이 먼저 뜬다. 머리글 툴팁은 `headerTooltip` 이 정한다.
   */
  tooltip?: boolean | ((value: unknown, row: Record<string, unknown>) => string | null | undefined);
  render?: (value: unknown, row: Record<string, unknown>) => React.ReactNode;
  /** 인라인 편집 허용 여부.
   * true → 모든 행 편집 가능, false → 모든 행 편집 불가, 함수 → 행별 동적 판단. */
  editable?: boolean | ((row: Record<string, unknown>) => boolean);
  /** 인라인 편집기 종류. 기본 "text".
   *  - "text"     → 기본 input
   *  - "number"   → 숫자만
   *  - "select"   → cellEditorParams.values 로 옵션 지정
   *  - "datetime" → datetime-local 위젯(날짜+시간). 값은 ISO 초단위 문자열로 반환
   *  - "combo"    → 글자 입력 + 후보 목록. 목록에 없는 값도 적는다. 후보는 `cellEditorOptionsGetter`(행별 {value,label}),
   *                 없으면 `cellEditorValues`(·`cellEditorValuesGetter`) + `cellEditorValueLabels`. 셀에 값 그대로 보이려면
   *                 `cellEditorOptionsGetter` 를 쓴다(`cellEditorValueLabels` 는 셀 표시도 라벨로 바꾼다). */
  cellEditor?: "text" | "number" | "select" | "datetime" | "combo";
  /**
   * combo 편집기를 쉼표 목록 칸(값 여러 개, 예 `A, B, C`)으로 쓴다 — 마지막 쉼표 뒤 글자로 거르고, 고르면 마지막 조각을 바꾸고 이어 고른다.
   * 이미 적은 값은 목록에서 뺀다. 함수면 편집을 열 때 그 행으로 정한다(예: 연산자가 IN 인 행만).
   */
  cellEditorComboTokens?: boolean | ((row: Record<string, unknown>) => boolean);
  /** select 편집기일 때 옵션. */
  cellEditorValues?: string[];
  /**
   * select 편집기 옵션을 **행별로 동적** 지정. 지정 시 `cellEditorValues`(정적)보다 우선한다.
   * (예: 창고→렉 캐스케이드처럼 같은 컬럼이라도 행마다 후보 목록이 다른 경우.)
   * 라벨은 `cellEditorValueLabels`(컬럼 단위 refData, 전체 키 상위집합) 로 표시된다.
   */
  cellEditorValuesGetter?: (row: Record<string, unknown>) => string[];
  /**
   * select 편집기 옵션을 **행별 {value,label} 목록**으로 동적 지정 — 라벨까지 행별로 정확해야 할 때 사용.
   * 지정 시 `cellEditorValuesGetter`/`cellEditorValues`/`cellEditorValueLabels`(전역 refData)보다 우선하며,
   * 전용 SelectCellEditor 가 드롭다운을 라벨로 표시하고 셀에는 키를 저장한다.
   * (예: 렉번호는 창고 내에서만 고유 — 같은 R01 이 창고마다 다른 렉명을 가지므로 전역 라벨맵이 불가.)
   * 셀 표시도 동일 라벨로 하려면 `render` 를 함께 지정한다.
   */
  cellEditorOptionsGetter?: (row: Record<string, unknown>) => { value: string; label: string }[];
  /**
   * select 편집기 옵션의 표시 라벨 맵 { 값(키): 표시문구 }. 지정 시 드롭다운은 라벨로 보이되 셀에는 키가 저장된다.
   * (예: { "KR022": "부품창고(KR022)" } → 명칭 표시·키 저장.) 셀 표시도 동일 라벨로 하려면 `render` 를 함께 지정.
   */
  cellEditorValueLabels?: Record<string, string>;
  /**
   * select 편집기를 ag-grid 내장(agSelectCellEditor)으로 강제(옵트아웃).
   * 기본(미지정)은 전용 SelectCellEditor — 단일 클릭 즉시 드롭다운 오픈·선택 즉시 commit.
   */
  selectNativeEditor?: boolean;
  /** 컬럼 숨김 (ag-grid 표준 ColDef.hide 패스스루). 화면이 숨긴 내부 컬럼은 컬럼 설정 창에 나오지 않고 엑셀에서도 빠진다. */
  hide?: boolean;
  /**
   * 컬럼 개인화에서 사용자가 이 컬럼을 숨길 수 있는가.
   * 기본: 편집 가능한 컬럼(`editable` 이 true 또는 함수)은 잠금(숨길 수 없음), 나머지는 숨길 수 있다.
   * `true` 면 편집 가능한 컬럼도 숨길 수 있고, `false` 면 편집 불가 컬럼도 잠근다.
   * 선택 체크박스·행번호·`rowKey`·행 드래그 컬럼은 이 값과 관계없이 늘 잠금이다. 잠긴 컬럼도 순서 이동은 된다.
   */
  hideable?: boolean;
  /** 틀고정(좌/우 pinned) — ag-grid ColDef.pinned 패스스루. 가로 스크롤 시 해당 컬럼 고정. */
  pinned?: "left" | "right";
  /** 셀에 상시 부여할 CSS 클래스 (문자열 또는 행 단위 동적 함수). */
  cellClass?: string | string[] | ((row: Record<string, unknown>) => string | string[] | undefined);
  /** 조건부 셀 클래스 규칙 — { 클래스명: (row) => boolean } 형태. ag-grid 의 cellClassRules 패스스루. */
  cellClassRules?: Record<string, (row: Record<string, unknown>) => boolean>;
  /**
   * 행 드래그 손잡이를 이 컬럼에 둔다(ag-grid ColDef.rowDrag, community managed row drag).
   * 그리드에 `onRowOrderChange` 가 있을 때만 의미가 있다(TSK-05-02 D6).
   */
  rowDrag?: boolean;
  /**
   * 머리 툴팁 (ag-grid ColDef/ColGroupDef.headerTooltip 패스스루). 잎 열은 비우면 MDM 메타 카드, 메타가 없으면 표시 머리글 이름이 기본이다
   * (메타 없는 빈 이름 열·headerComponent 열 제외). `""` 를 주면 끈다.
   */
  headerTooltip?: string;
  /** 머리 칸 인라인 스타일 (ag-grid ColDef/ColGroupDef.headerStyle 패스스루). 색은 의미 토큰(var(--color-*))만 쓴다. */
  headerStyle?: ColDef["headerStyle"];
  /**
   * 하위 열 — 있으면 이 항목은 열 그룹(ColGroupDef, groupId = key)이 되고 잎만 데이터 열이다. 여러 줄 머리를 만든다.
   * 그룹 항목의 `headerComponent`·`headerComponentParams` 는 그룹 머리 컴포넌트(headerGroupComponent)로 쓴다.
   */
  children?: GridColumn[];
  /**
   * 칸별 필터 종류 — 그리드 `filter` 를 켰을 때만 쓴다. 비우면 `type: "number"` 는 숫자 필터(같다·크다·범위), 그 밖은 글자 필터(포함·시작…).
   * `false` 면 이 칸은 필터 입력 줄에 칸이 비고 빠른 검색에서도 빠진다(값이 화면 표시용이 아닌 render 전용 칸·단추 칸).
   */
  filter?: false | "text" | "number";
  /**
   * 정렬 비교 함수(ag-grid `ColDef.comparator`) — 칸 값 둘을 받아 음수·0·양수를 돌려준다. 비우면 ag-grid 기본 비교(값 그대로)다.
   * 숫자를 글자로 들고 있는 칸("10"·"9")을 숫자 순서로 정렬할 때 쓴다.
   */
  comparator?: (a: unknown, b: unknown) => number;
}

/** 그리드 행을 끌어 놓을 그리드 밖 자리(`AgDataGridProps.rowDropZones`). */
export interface GridRowDropZone {
  /** 놓을 자리 요소. 아직 그려지지 않았으면 null — 그동안은 놓을 수 없다. */
  getContainer: () => HTMLElement | null;
  /** 자리 위에서 끄는 동안 여러 번 부른다. 강조 표시에 쓴다. `event` 로 마우스 아래 요소를 찾을 수 있다. */
  onDragging?: (rows: Record<string, unknown>[], event: MouseEvent) => void;
  /** 자리를 벗어나거나 끌기를 취소했을 때. 강조를 지운다. */
  onDragLeave?: () => void;
  /** 자리 위에 놓았을 때. `rows` 는 끈 행들의 데이터(여러 행 끌기면 체크한 행 모두). */
  onDrop: (rows: Record<string, unknown>[], event: MouseEvent) => void;
  /**
   * 마우스 없이 트리 노드 id 로 놓는다. AI 도우미(`screen.dropRows`)가 부른다. 있는 자리만 AI 가 행을 옮길 수 있다.
   * 놓을 수 없으면 까닭을 담은 Error 를 던진다 — AI 가 그 글을 읽는다. 마우스 `onDrop` 도 같은 함수를 부르게 두면 막는 규칙이 한 곳에 있다.
   * 실제로 옮긴 행 수를 돌려주면 AI 결과의 `rowCount` 가 된다(돌려주지 않으면 넘긴 행 수).
   */
  onDropToNode?: (rows: Record<string, unknown>[], nodeId: string) => void | number | Promise<void | number>;
  /** 놓을 트리의 이름(AI 화면 설명의 `dropTo`). 없으면 AI 화면 설명에 싣지 않는다. */
  treeId?: string;
}

export interface AgDataGridProps {
  columns?: GridColumn[];
  data?: Record<string, unknown>[];
  rowKey?: string;
  /**
   * 그리드 높이. 기본 "100%"(부모 높이를 채우고 행은 안에서 스크롤).
   * `"auto"` 는 행 수만큼 높이가 늘어난다(ag domLayout="autoHeight") — 카드·패널 안의 몇 행짜리 작은 목록용.
   * 행이 많아질 수 있는 목록에는 쓰지 않는다(가상 스크롤이 꺼져 모든 행을 그린다).
   * 숫자(또는 `"400px"` 같은 CSS 길이)는 **표(그리드 본문) 높이**다 — GridPanel 안 그리드와 같은 뜻이다(`excelExport` 를 주면 표 + 아래 줄 감싸개의 높이).
   * 스스로 머리줄을 그리는 그리드(`header` 참고)는 머리줄(약 34px)과 걸린 조건 칩 줄(조건이 걸린 동안 약 29px)이 그 위에 **더해진다** —
   * 고정 높이 상자 안에 넣는다면 머리줄 높이를 빼고 숫자를 준다. 생략·`"100%"` 는 부모 높이를 채우고 머리줄을 뺀 나머지가 표다.
   */
  height?: string | number;
  selectable?: boolean;
  multiSelect?: boolean;
  /** 편집이 완료된 행을 자동 선택한다. 일괄 처리 대상의 인라인 입력 화면에서 사용한다. */
  checkRowOnEdit?: boolean;
  isRowSelectable?: (row: Record<string, unknown>) => boolean;
  /**
   * ★제어형 선택(2026-07-28 구현): 제공 시 그리드 체크 상태를 이 키 목록과 동기화한다.
   * 페이지가 선택을 프로그램으로 교체(예: 헤더 전체선택 → 필요수량 맞춤 자동선택)할 수 있게 하는 옵션.
   * undefined = 비제어(기존 동작). (기존에 선언만 있고 미구현이던 prop 을 실제 배선.)
   */
  selectedRows?: (string | number)[];
  onRowSelect?: (
    selectedIds: (string | number)[],
    selectedData: Record<string, unknown> | Record<string, unknown>[]
  ) => void;
  onRowClick?: (row: Record<string, unknown>, event: Event) => void;
  onRowDoubleClick?: (row: Record<string, unknown>, event: Event) => void;
  /**
   * AI 도우미가 이 그리드의 행을 더블클릭(`onRowDoubleClick`)할 수 있는가. 기본 "allow" — 확인 카드 없이 사람이 더블클릭한 것처럼 처리 함수를 부른다.
   * 더블클릭이 바로 저장·삭제·서버 처리를 하는 그리드는 "never" 로 둔다(GridButton `aiPress: "never"` 와 같은 뜻). 사람이 더블클릭하는 동작은 바뀌지 않는다.
   */
  aiDoubleClick?: "allow" | "never";
  /**
   * 칸 포커스가 옮겨 간 행(편집 그리드에서 ↑/↓·Tab·클릭으로 포커스 칸이 바뀔 때). 편집 컬럼이 있으면 ag-grid 가 화살표를
   * 먼저 처리해 컨테이너 ↑/↓(onRowClick) 가 돌지 않으므로, 커서 행을 따라가야 하는 화면이 이것으로 받는다. 같은 행이어도 부를 수 있다.
   */
  onFocusedRowChange?: (row: Record<string, unknown>) => void;
  /**
   * 글자 입력 칸을 편집하는 중 ↑/↓ 로 같은 열의 이전·다음 행으로 옮겨 편집을 이어 연다(엑셀식). 옮기기 전 칸은 편집을 마쳐 값을 반영한다.
   * 선택 목록 편집기처럼 ↑/↓ 를 스스로 쓰는 편집기는 건드리지 않는다. 기본 false.
   */
  editArrowNavigation?: boolean;
  sortable?: boolean;
  emptyMessage?: string;
  /** 데이터 없음 안내 문구에 붙일 data-testid(화면·E2E 가 빈 상태를 확인할 때). */
  emptyTestId?: string;
  className?: string;
  /**
   * 맨 앞에 행번호(No) 열을 둔다 — 목록에서 "이게 몇 번째 행인지" 를 바로 읽게 한다(ERP 목록 표준).
   *
   * <p>`true` 면 머리는 "No", 폭 56px. `{ header, width }` 로 바꿀 수 있다. 정렬하면 값이 다시 매겨진다
   * (저장 값이 아니라 ag-grid 의 표시 순서다).
   */
  rowNumber?: boolean | { header?: string; width?: number };
  /**
   * ★행 커서(`.ag-row-highlighted`) 위치 — **값을 넘기면 controlled**, 안 넘기면 그리드가 자체 관리한다.
   *
   * - controlled: 화면이 커서를 소유한다. `null` 로 주면 커서를 지운다(옛 계약 그대로).
   * - 자체 관리(기본값): 클릭한 행에 커서가 붙고 ↑/↓ 로 이전·다음 행으로 옮겨 간다(2026-09-30 기본 기능).
   *   목록이 있으면 어느 화면이든 "지금 어느 행이지" 가 보인다 — 화면마다 `onRowClick` + `highlightedRowKey` 를
   *   붙여야 했던 반복을 없앤다.
   * - 값을 넘기다가 `undefined` 로 바꾸면(`selectedId ?? undefined` 처럼) 커서를 지우고 자체 관리로 돌아간다.
   */
  highlightedRowKey?: string | number | null;
  /**
   * 표 아래에 고정되는 행(합계 줄 등). AG Grid `pinnedBottomRowData` 로 그대로 넘긴다. 기본 없음.
   * 고정 행은 선택·편집·정렬·필터 대상이 아니고(AG 기본), 엑셀 출력에도 들어가지 않는다. 열은 `columns` 의 field 로 값을 읽는다.
   */
  pinnedBottomRows?: Record<string, unknown>[];
  scrollToRow?: string | number | null;
  loading?: boolean;
  loadingMessage?: string;
  autoSizeColumns?: boolean;
  /** @deprecated columnSizing="fit" 또는 명시 컬럼 폭을 사용한다. 이 prop 단독으로는 컨텐츠 기반 자동 폭을 켜지 않는다. */
  sizeToFit?: boolean;
  /**
   * 컬럼 합계가 화면보다 넓은 업무 그리드에서 가로 스크롤 영역을 항상 표시한다.
   * AG Grid `alwaysShowHorizontalScroll` 패스스루.
   */
  alwaysShowHorizontalScroll?: boolean;
  /**
   * columnSizing="auto" 일 때 데이터 변경마다 컨텐츠 기반 열폭을 다시 계산할지 여부.
   * 기본 true: 재조회 시 기존 셀보다 큰 데이터가 들어오면 컬럼을 자동 확장한다.
   * (50ms 디바운스 + userResizedRef 가드로 반복 측정/수동 폭은 보호됨)
   */
  autoSizeOnDataUpdate?: boolean;
  ariaLabel?: string;
  /**
   * 행 단위 높이 산출 (ag-grid getRowHeight 패스스루). 미지정/undefined 반환 시 기본 26px.
   * 한 셀에 여러 줄(개행)이 들어가는 그리드에서 사용한다 —
   * 예: SampleErp ManagedGrid 의 `row.Height = CountRow * 20` 재현.
   */
  getRowHeight?: (row: Record<string, unknown>) => number | undefined;
  /** 로우 클릭 시 선택 토글 (enableClickSelection 대신 직접 제어) */
  enableRowClickSelect?: boolean;
  /** 클릭 시 선택을 하지 않을 컬럼 key 목록 */
  selectExcludeColumns?: string[];
  /**
   * 선택 행(없으면 포커스 행)의 colDef field 값을 화면 문맥(`@dk-oasis/shared/screen-context`)으로 자동 게시한다.
   * 업무 화면 위 도구 창(도크)의 위젯이 이 값을 받아 입력 칸을 채운다. 화면 모양·기존 이벤트 동작은 바뀌지 않는다.
   * 선택 행이 여럿이면 마지막으로 고른 행, 화면에 그리드가 여럿이면 마지막으로 행을 고른 그리드가 이긴다. 대화 상자 안 그리드는 게시하지 않는다.
   * 기본 true. `false` 로 끈다.
   */
  publishScreenContext?: boolean;
  /**
   * 도구 창(도크) 위젯이 보낸 값(예: 계산기 결과)을 이 그리드에 받는다. 선택 행(없으면 포커스 행)의 **편집 가능한 열** 중 field 가
   * (대소문자·밑줄 차이를 무시하고) 맞는 칸에 넣고, 편집 불가·없는 키는 건너뛴다. 사용자가 칸을 고친 것과 같은 경로(행 수정 표시·`onCellValueChanged`)를 탄다.
   * 대화 상자 안 그리드는 받지 않는다. 한 화면에 여러 그리드가 켜져 있으면 마지막으로 행을 고른 그리드가 받는다.
   *
   * 도우미(AI 채팅창)가 칸에 값을 넣는 일도 이 값을 따른다. 안 주면 「자동」이다 — 편집 가능한 열이 하나라도 있으면 받는다
   * (그리드 설정 「자동 저장」은 열 배치 저장이라 무관). `true`/`false` 를 주면 그대로 따른다.
   * 위젯 값 받기(위 설명)는 `true` 를 줬을 때만 켜진다. 칸을 고치면 바로 서버에 저장하는 화면은 `false` 를 준다.
   */
  acceptScreenApply?: boolean;
  /**
   * 행 아무 곳이나 클릭 시 그 행의 체크박스를 토글한다(기본 false). `selectable` 과 함께 사용.
   * 단 클릭 대상이 입력요소(input/select/textarea/button/a·contentEditable)·편집 중 셀·행 선택 체크박스면
   * 토글하지 않는다(이벤트 타깃 검사). `selectExcludeColumns` 도 함께 적용된다.
   * ★편집 가능 컬럼이 있는 그리드에는 사용하지 말 것 — 대신 `checkRowOnEdit` 을 쓴다.
   */
  rowClickCheck?: boolean;
  /** 셀 편집(인라인) 값 변경 콜백 — 컬럼의 editable 이 true 일 때만 발화. */
  onCellValueChanged?: (params: {
    rowKey: string | number;
    field: string;
    newValue: unknown;
    oldValue: unknown;
    row: Record<string, unknown>;
  }) => void;
  /**
   * 범위 붙여넣기·여러 칸 지우기(`cellRangeClipboard`)로 바뀐 칸을 한 번에 받는다. 주면 그 칸들은 `onCellValueChanged` 로 따로 오지 않는다 —
   * 큰 표를 들고 있는 화면이 상태를 한 번에 고치게 한다. 주지 않으면 칸마다 `onCellValueChanged` 가 온다(React 는 한 번에 다시 그린다).
   * 값이 실제로 바뀐 칸만 담는다. 모양은 `onCellValueChanged` 인자와 같다.
   */
  onCellValuesChanged?: (
    changes: { rowKey: string | number; field: string; newValue: unknown; oldValue: unknown; row: Record<string, unknown> }[]
  ) => void;
  /**
   * 엑셀처럼 칸 범위를 골라 복사·붙여넣기 한다(기본 false, 2026-12-02). 켜면:
   * - 칸을 누르고 끌기·Shift+클릭·Shift+화살표로 범위를 고르고(편집 중이 아닐 때), 그냥 누르면 한 칸, Esc 는 범위를 지운다. 범위는 지금 보이는
   *   행 순서(정렬·필터 뒤)와 보이는 데이터 열 순서(열 그룹은 잎 열)를 따른다. 행 선택 체크박스·행번호·`rowDragField` 열은 범위에 넣지 않는다.
   * - Ctrl/Cmd+C 는 범위(없으면 포커스 칸)를 TSV 로 복사한다. 값은 칸의 원래 값이다. 코드→라벨(`cellEditorValueLabels`) 칸은 보이는 라벨,
   *   숫자 천 단위 쉼표 같은 표시 서식은 넣지 않는다.
   * - Ctrl/Cmd+V 는 범위 왼쪽 위 칸부터 붙인다(엑셀 TSV·큰따옴표 칸을 읽는다). 붙일 글이 1칸이면 범위 전체를 채운다. 표 끝을 넘는 행·열은
   *   버리고(행을 만들지 않는다) `onRangePaste` 로 알린다. 편집할 수 없는 칸은 건너뛴다.
   * - 여러 칸 범위에서 Delete·Backspace 는 편집 가능한 칸을 비운다. 한 칸이면 예전처럼 편집을 연다.
   * - 셀 글자 끌어 고르기와 그 복사(grid-copy.ts)는 쓰지 않는다 — 끌기는 범위 고르기다.
   * 값은 사용자가 칸을 고친 것과 같은 경로(행 수정 표시·검증·`onCellValueChanged`/`onCellValuesChanged`)로 들어간다.
   */
  cellRangeClipboard?: boolean;
  /** `cellRangeClipboard` 붙여넣기 결과(넣은 칸·건너뛴 칸·표 끝을 넘어 버린 행·열 수). 안내 문구는 `pasteCutMessage(result)`. */
  onRangePaste?: (result: GridRangePasteResult) => void;
  /** 한 번 클릭으로 편집 시작 (기본 false — 더블클릭으로 진입). */
  singleClickEdit?: boolean;
  /**
   * 셀이 포커스를 잃을 때 편집 모드를 자동 종료할지 (기본 true).
   * `false` 설정 시 행추가 직후 React re-render 로 cell 이 잠시 unmount/focus 이동되어도 편집 유지.
   * cma 4 화면 (Master Code 관리 등) 처럼 행추가 후 즉시 입력 시작이 필요한 경우 사용.
   */
  stopEditingWhenCellsLoseFocus?: boolean;
  /**
   * 컬럼 폭 모드 (기본 "fixed").
   *  - "auto" : autoSizeColumns 옵션 기반. 컨텐츠 폭을 DOM 측정하므로 필요한 화면에서만 명시 사용.
   *  - "fixed": col.width 픽셀 그대로. 합계가 그리드 폭 초과 시 좌우 스크롤. 데이터 변경에도 폭 유지.
   *  - "fit"  : col.width 를 비율(flex 가중치) 로 환산해 그리드 폭 100% 꽉 차게. 좌우 스크롤 없음.
   *
   * 예) col.width=[100, 200, 300] + columnSizing="fit" → 16.7% / 33.3% / 50% 분배.
   *     col.width 미지정 컬럼은 flex=1 로 동등 분배.
   */
  columnSizing?: "auto" | "fixed" | "fit";
  /** 행 단위 추가 클래스 (예: row 상태에 따른 색상 시각화). 내부 ag-row-* 와 병합됨. */
  getRowClassExtra?: (row: Record<string, unknown>) => string | string[] | undefined;
  /**
   * 동적인 `getRowClassExtra` 조건이 바뀌었음을 알리는 토큰.
   * 값이 바뀌면 AG Grid 행을 다시 그려 이전 행에 남은 클래스를 제거한다.
   * 드래그 오버처럼 rowData 자체는 그대로이고 행 분류만 빠르게 바뀌는 화면에서 사용한다.
   */
  rowClassRefreshToken?: unknown;
  /**
   * 트리(계층) 그리드에서 ←/→ 키로 현재 포커스(highlightedRowKey) 행을 펼침/접힘 할 때 호출.
   * expand=true(→ 펼침), false(← 접힘). 이 콜백이 있을 때만 ←/→ 를 가로채며, 없으면 ag-grid 기본 동작을 유지한다.
   * 트리 평탄화·펼침 상태 자체는 호출자가 관리한다(이 컴포넌트는 트리 구조를 모른다).
   */
  onRowExpandCollapse?: (rowKey: string | number, expand: boolean) => void;
  /**
   * 헤더 텍스트가 컬럼 폭보다 길면 줄바꿈(여러 줄) 표시. 좁은 고정폭 컬럼에서 헤더가 잘리는 것을 방지.
   * autoHeaderHeight 와 함께 쓰면 줄바꿈된 헤더 높이에 맞춰 헤더 행이 자동으로 커진다.
   */
  wrapHeaderText?: boolean;
  /** 헤더 높이를 헤더 내용(줄바꿈 포함)에 맞춰 자동 계산. wrapHeaderText 와 함께 사용. */
  autoHeaderHeight?: boolean;
  /**
   * 머리글·셀 툴팁이 뜨기까지의 지연(ms, ag-grid tooltipShowDelay). 비우면 `GRID_TOOLTIP_SHOW_DELAY_MS`(500).
   * HTML 설명 머리글 카드(MdmHeaderLabel)는 머리글을 그릴 때의 이 값을 쓴다(실행 중에 바꾸면 이미 그린 카드는 예전 값). ag-grid 는 200 아래로 내리지 않는다.
   */
  tooltipShowDelay?: number;
  /**
   * 행 드래그 손잡이를 둘 열의 key — `GridColumn.rowDrag` 대신 그리드에서 지정한다. 지정하면 정렬(sortable)을 끈다
   * (ag-grid managed row drag 는 정렬 중 동작하지 않는다). `onRowOrderChange` 와 함께 쓴다.
   */
  rowDragField?: string;
  /** 행마다 드래그 가능 여부(rowDragField 와 함께). */
  isRowDraggable?: (row: Record<string, unknown>) => boolean;
  /**
   * 행을 끌어 순서를 바꾸면 끝난 뒤 새 순서의 행 키(rowKey 값, 임시 ID 칸이 있으면 그 값) 목록으로 호출한다(TSK-05-02 D6).
   * 이 prop 이 있을 때만 ag-grid managed row drag(rowDragManaged·onRowDragEnd)를 켜고 정렬을 끈다
   * (managed drag 는 정렬 중 동작하지 않는다). 손잡이는 `GridColumn.rowDrag` 또는 `rowDragField` 로 둔다. 없으면 기존 동작 그대로다.
   * 순서 상태의 주인은 호출자다 — 콜백에서 data 를 새 순서로 바꿔 넘긴다.
   */
  onRowOrderChange?: (orderedKeys: (string | number)[]) => void;
  /**
   * 체크한 여러 행을 함께 끈다(ag-grid rowDragMultiRow). `multiSelect` 와 함께 쓴다. 체크하지 않은 행의 손잡이를 끌면 그 행만 끈다.
   * 끄는 동안 따라다니는 글은 여러 행이면 「N건」 이다.
   */
  rowDragMultiRow?: boolean;
  /**
   * 행 끌기(`rowDragField`·`onRowOrderChange`)를 켠 그리드에서도 머리글 정렬을 둔다. 기본 false(행 끌기가 있으면 정렬을 끈다).
   * 켜면 정렬·칸별 필터가 걸린 동안 ag-grid 가 끌기 손잡이를 스스로 숨긴다(managed drag 는 정렬·필터 중 동작하지 않는다).
   * 정렬은 보이는 순서만 바꾸고 `data` 순서는 그대로다. 정렬을 풀면 손잡이가 다시 나온다.
   */
  sortWithRowDrag?: boolean;
  /**
   * 행을 그리드 밖(트리·다른 목록 등)에 끌어 놓을 자리. 손잡이는 `rowDragField` 로 둔다.
   * `onRowOrderChange` 와 함께 쓰면 그리드 안에서는 순서를 바꾸고, 자리 위에 놓으면 그 자리의 `onDrop` 만 부른다.
   * 이때 끄는 동안 행을 미리 옮기지 않고 놓을 위치만 표시한다(ag-grid suppressMoveWhenRowDragging) — 밖에 놓았는데 그리드 순서가 바뀌는 일을 막는다.
   * `onRowOrderChange` 없이 쓰면 그리드 안 순서는 그대로이고 밖에 놓기만 한다.
   * 자리 개수가 바뀔 때만 다시 등록한다. 콜백은 늘 최신 값을 쓰므로 인라인 함수를 넘겨도 된다.
   */
  rowDropZones?: GridRowDropZone[];
  /**
   * MDM 화면 값 검증(spec C2) — 켜면 편집 가능하고 MDM 컬럼 사전에 연결된 칸(포털 탭 공급자 안에서만)의 값이 바뀔 때 그 칸을 검사해
   * 오류 칸에 `cell-mdm-invalid` 클래스와 셀 툴팁(문구)을 단다. 기본 꺼짐. 저장 전 전체 검사는 화면이 `useMdmValidation().validateRows` 로 한다.
   */
  mdmValidate?: boolean;
  /**
   * 서버 오류 칸 표시(spec C9) — `toFieldErrors(error, grid)` 결과를 넘긴다. 공급자 밖에서도 동작한다.
   * 행은 `rowKey`(그리드 `rowKey` 칸·행의 `rowKey` 값·임시 ID)로 먼저 찾고, 없으면 `rowIndex` 를 `data` 의 자리로 본다 — 바뀐 행만 보낸 화면은
   * 서버 rowIndex 를 data 자리로 바꿔 넘긴다. `field` 는 열 key 와 같거나 물리명(`codeNm` ↔ `CODE_NM`)이 같은 잎 열에 붙는다.
   * 같은 칸에 화면 검사 오류가 있어도 서버 문구를 보인다. 사용자가 그 칸을 다시 고치면 서버 표시는 내리고 화면 검사로 돌아간다
   * (새 fieldErrors 를 받으면 다시 처음부터).
   */
  fieldErrors?: Array<{ rowKey?: string; rowIndex?: number; field: string; message: string }>;
  /**
   * 표 아래에 「N행」과 [엑셀] 단추 줄(GridExcelFoot)을 붙이고, 누르면 그리드의 컬럼·행을 엑셀로 내려받는다. 주지 않으면 줄도 단추도 없다.
   * 주면 바깥을 세로 flex 상자로 감싸 표가 남은 높이를 채우고 아래 줄이 바닥에 붙는다(`height` 는 표 + 이 아래 줄을 감싼 상자의 높이이고, 스스로 그리는 머리줄은 그 위에 더해진다).
   * 컬럼은 모든 데이터 열을 사용자 순서(왼쪽 고정 → 가운데 → 오른쪽 고정)·제목으로 내보내고, 사용자가 숨긴 열은 엑셀에도 숨긴 열로 넣는다.
   * 화면 정의에서 `hide: true` 인 내부 열·행 번호·체크박스는 뺀다(`excludeKeys` 로 render 전용 열도 뺄 수 있다). 행은 정렬·필터 순서, 값은 `render` 가 아니라 행의 원래 값이다.
   * 객체를 렌더마다 새로 만들면 memo 가 깨지니 상수나 `useMemo` 로 둔다.
   *
   * GridPanel 안의 그리드는 이 속성을 주지 않아도 「그리드 설정」 메뉴에 [엑셀 출력] 이 기본으로 나온다(아래 줄·「N행」 없이 메뉴 항목만).
   * 파일 이름은 GridPanel `title` → 「목록」, 내용 규칙은 위와 같다. 메뉴 항목까지 끄려면 `excelExport={false}`.
   * GridPanel 밖의 그리드도 같다: 이 속성을 주지 않아도 이 그리드의 머리줄(`header={false}` 면 머리글 줄 오른쪽 끝의 아이콘)의 「그리드 설정」 메뉴에 [엑셀 출력] 이 기본으로 나온다.
   * 객체를 주면 아래 줄은 「N행」 안내만 남고 [엑셀] 단추는 메뉴로 옮겨 간다(`settingsMenu={false}` 로 메뉴를 끄면 단추가 그대로 남는다).
   */
  excelExport?: AgDataGridExcelExport | false;
  /**
   * 그리드명 — GridPanel `title` 과 이름을 맞춘 머리줄의 제목(예: 「항목 — 고객사코드」). GridPanel 밖에서 스스로 머리줄을 그리는 그리드에만 쓴다(GridPanel 안이면 GridPanel 의 title 을 쓴다).
   * 없으면 이름을 지어내지 않고 건수 배지와 설정 메뉴만 있는 머리줄을 그린다. 문자열이면 엑셀 파일 이름의 기본값도 된다(`excelExport.title` 이 먼저).
   */
  title?: React.ReactNode;
  /**
   * 머리줄 건수 배지에 보일 건수 — GridPanel `count` 와 같은 이름·뜻. 주면 그리드가 받은 행 수 대신 이 값을 보인다(서버 페이징 목록의 총건수 등).
   * 걸러져 있는 동안은 GridPanel 처럼 「보이는 행 / 전체 행」(그리드가 받은 행 기준)이 대신 보이고, 거름을 풀면 이 값으로 돌아온다. 스스로 머리줄을 그리는 그리드에만 쓴다(GridPanel 안이면 GridPanel 의 `count`).
   * 값이 바뀌어도 AgGridReact 는 다시 그려지지 않는다(머리줄 부품만).
   */
  count?: number;
  /**
   * 그리드명·건수 배지 오른쪽(제목 옆)에 놓을 추가 노드 — GridPanel `titleExtra` 와 같은 이름·뜻·자리(예: 「최대 N건」 안내 GridLimitNotice). 업무 단추와는 다른 영역이라 겹치지 않는다.
   * 스스로 머리줄을 그리는 그리드에만 쓴다(GridPanel 안이면 GridPanel 의 `titleExtra`). 렌더마다 새로 만들어도 AgGridReact 는 다시 그려지지 않는다(머리줄 부품만).
   */
  titleExtra?: React.ReactNode;
  /**
   * 스스로 머리줄을 그리는가. 기본 `true`. **GridPanel 안이 아닌** 그리드(대화 상자 안·카드 안의 작은 목록·`height="auto"` 포함)는 표 위에 GridPanel 과 같은 머리줄을 그린다 —
   * 그리드명(`title`)·건수 배지(`N건`, 걸러지면 `보이는 / 전체건`)·「그리드 설정」 메뉴, 조건이 맞으면 빠른 검색 칸, 그 아래 「걸린 조건」 칩 줄(검색어·칸별 조건, × 로 그 조건만 지움, 조건이 없으면 줄 없음).
   * GridPanel 안이면 GridPanel 이 머리줄을 그리므로 이 그리드는 그리지 않는다(겹치지 않는다). `false` 면 머리줄 없이 예전처럼 머리글 줄 오른쪽 끝의 설정 아이콘을 쓴다.
   * 대화 상자 안 그리드의 머리줄에도 검색 칸이 있고, 설정 메뉴는 걸러 보기·엑셀 출력만 둔다(컬럼 설정·초기화 모달은 겹친 모달이 되어 뺀다). 떠 있는 창(FloatingPanel)은 대화 상자로 치지 않는다 — 화면 그리드와 같다. 판정은 GridPanel 등록부(context) 유무인데, GridPanel 안에서 포털로 띄운 shared 대화 상자(Modal)·떠 있는 창(FloatingPanel)·상세 팝오버(DetailPopover)는 등록부를 끊어 주므로 그 안 그리드도 자기 머리줄을 그린다(바깥 GridPanel 의 건수·검색 칸·메뉴 대상이 되지 않는다).
   */
  header?: boolean;
  /**
   * 「그리드 설정」 메뉴(컬럼 설정…·자동 설정 저장·설정 초기화…·엑셀 출력)를 이 그리드에 두는가. 기본 켬 — GridPanel 안이면 GridPanel 머리줄 맨 오른쪽,
   * GridPanel 밖이면 이 그리드의 머리줄(`header={false}` 면 머리글 줄 오른쪽 끝의 작은 아이콘)에 나온다(대화 상자 안의 그리드는 칸별 필터 보기·엑셀 출력 항목만 둔다). 항목이 하나도 없으면(개인화·엑셀 모두 끔) 아이콘도 없다.
   * `false` 면 이 그리드의 메뉴를 통째로 끈다(읽기 전용 작은 표 등). 아래 줄 [엑셀] 단추는 `excelExport` 객체를 준 경우 그대로 남는다.
   */
  settingsMenu?: boolean;
  /**
   * 개인화가 꺼진 그리드의 「그리드 설정」 메뉴에 [컬럼 원래대로] 항목을 두는가. 기본 켬. `false` 면 그 항목만 뺀다(개인화가 켜진 그리드에는 원래 없다).
   * 다른 항목(칸별 필터 보기·엑셀 출력)은 그대로이고, 남는 항목이 없으면 메뉴 아이콘도 없다.
   */
  resetColumnsMenu?: boolean;
  /**
   * 한 화면(탭)에 그리드가 여럿일 때 개인화 저장을 나누는 이름. 비우면 `"main"`. 화면 안에서 그리드마다 다르게, 렌더마다 바뀌지 않는 고정 문자열로 준다.
   * 저장 키는 `dmes:grid:v1:{사용자ID}:{화면}:{gridId}` 다. 같은 키의 그리드가 이미 떠 있으면 나중 그리드는 개인화를 끈다.
   */
  gridId?: string;
  /**
   * 사용자별 컬럼 개인화(순서·너비·표시 여부·좌우 고정·정렬을 브라우저에 저장하고 다시 열 때 복원). 기본 켬.
   * `false` 면 끈다. `{ sort: false }` 면 정렬은 저장·복원하지 않는다(서버 페이징 그리드 — 정렬이 서버 조회 조건이라서).
   * 너비는 사용자가 머리글 경계를 끌어 바꾼 컬럼만 저장되고, 그 컬럼만 자동 너비 맞춤에서 빠진다(나머지는 예전처럼 자동).
   */
  personalize?: GridPersonalize;
  /**
   * 그리드 안 걸러 보기(빠른 검색 + 칸별 입력 줄). **세 상태**다.
   * - **생략(기본)**: 모든 그리드에 걸러 보기가 있다(2026-12-09 — 막으려면 `false`, `settingsMenu={false}` 그리드는 메뉴가 없어 제외). 머리줄이 있는 그리드(GridPanel 안·스스로 머리줄을 그리는 그리드, 대화 상자·떠 있는 창 안 포함)는 머리줄에 **빠른 검색 칸이 늘 보이고**(메뉴를 켤 필요 없음),
   *   「그리드 설정」 메뉴 맨 위에 「칸별 필터 보기」 가 있다. 이 항목은 머리글 아래 칸별 입력 줄(칸 종류는 `GridColumn.filter`)만 펴고 접는다 — 처음에는 접혀 있고
   *   (열 정의는 입력 줄을 켜기 전까지 걸러 보기가 없던 때와 같다), 끄면 칸별 조건만 지우고 검색어는 그대로다. 검색어는 저장하지 않는다(새로 열면 빈 칸, 데이터가 바뀌어도 유지).
   *   입력 줄을 켠 상태는 기억하지 않는다 — 화면을 열 때마다 접힌 채 시작한다. 예외: 서버 페이징 GridPanel(`serverPaged`)은 지금 쪽만 걸러 오해를 주므로 검색 칸이 기본으로 없고, 메뉴 항목(이름 「필터 창 보기」)을 켜면
   *   검색 칸과 입력 줄이 함께 나타나며 끄면 둘 다 사라지고 조건·검색어를 모두 지운다. `header={false}` 인 GridPanel 밖 그리드는 검색 칸을 둘 자리가 없어 머리글 줄 설정 아이콘 메뉴의 「칸별 필터 보기」 만 있다.
   * - **`true`**: 빠른 검색 칸이 처음부터 늘 보이고(서버 페이징이어도), 「칸별 필터 보기」 는 입력 줄만 펴고 접는다(끄면 칸별 조건만 지우고 검색어는 그대로). `header={false}` 인 GridPanel 밖 그리드는 검색 칸 없이
   *   설정 아이콘 메뉴의 「칸별 필터 보기」 만 있다.
   * - **`false`**: 메뉴 항목·검색 칸·필터 열 정의가 모두 없다(걸러 보기가 필요 없는 작은 표).
   * 거른 동안 GridPanel 건수는 「보이는 행 / 전체 행」 으로 바뀌고 엑셀 출력도 걸러진 행만 내보낸다.
   * 받아 둔 행 안에서만 거른다 — 서버 페이징 그리드(GridPanel `serverPaged`)는 지금 쪽만, 편집 칸이 있는 그리드는 새로 넣은 행도 조건에 안 맞으면 숨는다
   * (검색 칸의 툴팁과 안내 글이 이를 알린다. GridPanel 의 내장 행추가·행복사 단추는 누를 때 검색어를 비워 새 행이 보이게 한다). `settingsMenu={false}` 면 입력 줄을 펼 수 없다.
   */
  filter?: boolean;
}

/** 칸 검증 표시 한 건 — `AgDataGridProps.fieldErrors` 의 항목. */
export type AgDataGridFieldError = NonNullable<AgDataGridProps["fieldErrors"]>[number];
