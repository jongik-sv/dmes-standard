"use client";

import "./grid.css";
import React, { useState, useMemo, useRef, useEffect, useLayoutEffect, useCallback, useContext, useDeferredValue, memo } from "react";
import { MantineContext } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { AgGridReact } from "ag-grid-react";
import { AllCommunityModule, ModuleRegistry } from "ag-grid-community";
import type {
  CellClassParams,
  CellFocusedEvent,
  CellValueChangedEvent,
  SelectionChangedEvent,
  GridReadyEvent,
  RowClickedEvent,
  ColDef,
  ColGroupDef,
  GetRowIdParams,
  RowDragEndEvent,
  ColumnState,
  ITooltipParams,
} from "ag-grid-community";
import { GRID_TEMP_ID_FIELD } from "./GridPanel";
import { shallowEqualObject, useStableArray } from "./grid-stable-input";
import { GRID_TOOLTIP_SHOW_DELAY_MS } from "./grid-tooltip";
import { useGridTooltipOutside } from "./grid-tooltip-parent";
import { AgDataGridExcelFrame, useGridExcelExport, type GridExcelExport } from "./AgDataGridExcel";
import type { GridColumn, AgDataGridProps } from "./grid-types";
import { useGridPersonalize, type GridPersonalizeColumn } from "./grid-personalize-hook";
import { useGridPanelRegistry, type GridPanelGridControls } from "./grid-panel-context";
import { GridSettingsOverlay } from "./GridSettingsOverlay";
import { createGridHeaderExtrasStore, GridHeaderSlot, type GridHeaderExtrasStore } from "./grid-header-extras";
import { ColumnSettingsModal } from "./ColumnSettingsModal";
import { MessageModal } from "../modal";
import { GridHeaderContextMenu } from "./GridHeaderContextMenu";
import { GridCellContextMenu } from "./GridCellContextMenu";
import { GRID_SETTINGS_LABELS } from "./grid-settings-labels";
import { gridRowIdOf } from "./field-errors";
import { useGridMdm, mdmHeaderLabelSignature } from "./grid-mdm";
import { buildColumnDefs, hasEditableColumn, resolveRowDrag, rowTooltipText } from "./column-defs";
import { displayedRowKeys, useRowCursor } from "./row-cursor";
import { selectedCellsText } from "./grid-copy";
import { useGridSelection } from "./useGridSelection";
import { useGridRowDropZones } from "./useGridRowDropZones";
import { useGridScreenContext } from "./useGridScreenContext";
import { gridAcceptsValues, useGridScreenOps } from "./useGridScreenOps";
import { SCREEN_WINDOW_ATTR } from "../../screen-ops/auto-form";
import { useGridEditing, useGridRowClass } from "./useGridEditing";
import { useGridAutoSize } from "./useGridAutoSize";
import { useGridCarry } from "./useGridCarry";
import { canReadClipboard, useGridRangeClipboard } from "./useGridRangeClipboard";
import { GRID_FILTER_LOCALE_TEXT, GRID_FILTER_ROW_CLOSED_CLASS, GRID_FILTER_ROW_HEIGHT, useGridFilter } from "./useGridFilter";

export type { GridColumn, AgDataGridProps, AgDataGridFieldError, GridRowDropZone } from "./grid-types";
export { gridRowIdOf, indexFieldErrors } from "./field-errors";
export type { MdmCellCheck, MdmGridTooltipParams } from "./grid-mdm";
export type { BuildColumnDefsOptions } from "./column-defs";
export { resolveRowDrag, buildColumnDefs, hasEditableColumn } from "./column-defs";
export { displayedRowKeys, nextCursorIndex, isCursorRow, selectEditedRow } from "./row-cursor";
export {
  pickCellIssue,
  MDM_INVALID_CELL_CLASS,
  MdmGridTooltip,
  mdmHeaderLabelSignature,
  sameGridMdmValues,
  useResolvedGridColumns,
} from "./grid-mdm";

/** 여러 행을 끌 때 따라다니는 글 — 한 행이면 셀 값, 여러 행이면 「N건」. */
function multiRowDragText(params: { defaultTextValue: string }, dragItemCount: number): string {
  return dragItemCount > 1 ? `${dragItemCount}건` : params.defaultTextValue;
}

/** `rowNumber` 로 넣는 행번호 열의 colId — 테스트·화면이 이 칸을 집을 때 쓴다. */
export const ROW_NUMBER_COL_ID = "__rowNo";

ModuleRegistry.registerModules([AllCommunityModule]);

/** 이 그리드가 놓인 자리와 GridPanel 이 알려 준 대상 여부. host 가 null 이면 아직 정하지 않았다(첫 렌더). */
interface GridPlacement {
  host: "panel" | "dialog" | "standalone" | null;
  isMenuTarget: boolean;
  isFilterTarget: boolean;
}
const INITIAL_PLACEMENT: GridPlacement = { host: null, isMenuTarget: false, isFilterTarget: false };

/**
 * 요소가 대화 상자(Mantine Modal 등 role="dialog") 안에 있는가.
 * 떠 있는 창(FloatingPanel — 바깥 층에 `data-screen-window`)은 화면의 한 자리라 대화 상자로 치지 않는다 — 그 안 그리드는 화면 그리드처럼
 * 개인화·엑셀·걸러 보기 메뉴를 다 갖는다(2026-12-09, 로그 뷰어 「서비스 목록」).
 */
function isInDialog(el: Element): boolean {
  const dialog = el.closest('[role="dialog"]');
  return dialog != null && dialog.closest(`[${SCREEN_WINDOW_ATTR}]`) == null;
}
export { GRID_TOOLTIP_SHOW_DELAY_MS };

/** 본체(AgDataGridInner)가 받는 props — 공개 props 에서 머리줄 전용 `count`·`titleExtra` 를 빼고 그 둘이 담긴 저장소를 더한다(바깥 껍데기 AgDataGrid 참고). */
type AgDataGridInnerProps = Omit<AgDataGridProps, "count" | "titleExtra"> & { headerExtras: GridHeaderExtrasStore };

// 기본값을 렌더마다 새 배열로 만들면 열 정의·행 데이터 참조가 매번 바뀌어 아래 훅들이 헛돈다 — 모듈 상수 하나를 돌려 쓴다.
const EMPTY_COLUMNS: GridColumn[] = [];
const EMPTY_ROWS: Record<string, unknown>[] = [];
const EMPTY_KEYS: string[] = [];

function AgDataGridInner({
  columns: columnsProp = EMPTY_COLUMNS,
  data: dataProp = EMPTY_ROWS,
  rowKey = "id",
  height,
  selectable = false,
  multiSelect = false,
  checkRowOnEdit = false,
  selectedRows,
  isRowSelectable,
  onRowSelect,
  onRowClick,
  onRowDoubleClick,
  aiDoubleClick = "allow",
  onFocusedRowChange,
  editArrowNavigation = false,
  sortable = true,
  emptyMessage = "데이터가 없습니다.",
  emptyTestId,
  className = "",
  rowNumber = false,
  // 기본값을 `null` 이 아니라 `undefined` 로 둔다 — "화면이 넘기지 않았다"와 "화면이 커서를 지냈다"를 구분해야
  // 커서를 자체 관리하는 기본 동작과 controlled 계약을 동시에 살릴 수 있다.
  highlightedRowKey,
  pinnedBottomRows,
  scrollToRow = null,
  loading = false,
  loadingMessage = "조회 중...",
  autoSizeColumns,
  alwaysShowHorizontalScroll = false,
  autoSizeOnDataUpdate = true,
  ariaLabel,
  getRowHeight,
  enableRowClickSelect = false,
  selectExcludeColumns = EMPTY_KEYS,
  publishScreenContext = true,
  acceptScreenApply,
  rowClickCheck = false,
  onCellValueChanged,
  onCellValuesChanged,
  cellRangeClipboard = false,
  onRangePaste,
  singleClickEdit = false,
  stopEditingWhenCellsLoseFocus = true,
  columnSizing = "auto",
  getRowClassExtra,
  rowClassRefreshToken,
  onRowExpandCollapse,
  wrapHeaderText = false,
  autoHeaderHeight = false,
  tooltipShowDelay = GRID_TOOLTIP_SHOW_DELAY_MS,
  rowDragField,
  isRowDraggable,
  onRowOrderChange,
  rowDragMultiRow = false,
  sortWithRowDrag = false,
  rowDropZones,
  mdmValidate = false,
  fieldErrors,
  excelExport,
  settingsMenu = true,
  resetColumnsMenu = true,
  gridId,
  personalize,
  filter,
  title,
  header = true,
  headerExtras,
}: AgDataGridInnerProps) {
  // 화면이 렌더마다 새 배열로 넘겨도 원소가 그대로면 이전 배열을 쓴다 — 아래 훅·memo 와 ag-grid rowData 가 입력이 같으면 돌지 않는다(grid-stable-input.ts).
  // 입력 행(상세 입력마다 rows 를 새로 만드는 화면)은 바뀐 행만 새 객체라 그 행만 달라 보이고, ag-grid 는 getRowId 로 바뀐 행만 갱신한다.
  const columns = useStableArray(columnsProp, shallowEqualObject);
  const data = useStableArray(dataProp);
  const gridRef = useRef<AgGridReact>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  // 툴팁은 그리드 밖(body)에 띄워 좁은 그리드에서 잘리지 않게 한다 — 툴팁이 뜰 수 있는 동안에만 popupParent 를 바꾼다.
  useGridTooltipOutside(containerRef, gridRef);
  const hasEditableColumns = useMemo(() => hasEditableColumn(columns), [columns]);
  // 이 그리드가 놓인 자리 — panel(GridPanel 그리드 영역: 메뉴는 GridPanel 머리줄), dialog(대화 상자 안: 엑셀·걸러 보기만 있는 메뉴), standalone(그 밖: 이 그리드의 머리글 줄 아이콘).
  // DOM 을 봐야 알 수 있어 페인트 전에 한 번 정한다(null 인 첫 렌더에는 아이콘을 그리지 않아 깜빡이지 않는다).
  const gridPanelRegistry = useGridPanelRegistry();
  // 스스로 머리줄을 그리는가 — GridPanel 등록부(context)가 없고 header={false} 가 아닐 때. 렌더 중에 정해지고 마운트 뒤 바뀌지 않아(바깥 상자가 처음부터 있다) 그리드가 다시 마운트되지 않는다.
  // GridPanel 안(등록부 있음)이면 GridPanel 머리줄이 이 그리드의 메뉴·검색 칸·건수·칩을 맡으므로 그리지 않는다.
  // GridPanel 안에서 포털로 띄운 대화 상자·떠 있는 창·상세 팝오버는 shared 부품(Modal·FloatingPanel·DetailPopover)이 등록부를 끊어 주므로(GridPanelBoundary) 그 안 그리드는 여기서 자기 머리줄을 그린다.
  const selfHeader = header !== false && gridPanelRegistry === null;
  // GridPanel 이 정한 이 그리드의 자리 — 설정 메뉴 대상인가(대상이면 아래 줄 [엑셀] 단추를 뺀다), 걸러 보기 대상인가(filter 생략 그리드는 이것일 때만 켜진다).
  // 한 패널에 그리드가 하나면 둘 다 그 그리드다. 등록 효과(아래)가 채운다.
  // 자리(host)와 두 대상 값을 상태 하나로 묶는다 — 마운트 때 세 값이 같은 커밋의 layout effect 에서 정해지므로 한 번의 다시 그리기로 끝나고,
  // 갱신 함수가 값이 같으면 이전 객체를 돌려주므로 해제 뒤 다시 등록하는 같은 커밋에서도 새 객체가 생기지 않는다.
  const [placement, setPlacement] = useState<GridPlacement>(INITIAL_PLACEMENT);
  const { host, isMenuTarget, isFilterTarget } = placement;
  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const nextHost = isInDialog(el) ? "dialog" : gridPanelRegistry && el.closest(".grid-panel-content") ? "panel" : "standalone";
    setPlacement((prev) => (prev.host === nextHost ? prev : { ...prev, host: nextHost }));
  }, [gridPanelRegistry]);
  // 걸러 보기(빠른 검색 + 칸별 입력 줄) — filter 세 상태(true·false·생략)와 꺼진 동안의 비용은 useGridFilter.ts 머리 주석.
  // filter 를 생략하면 자리와 상관없이 걸러 보기가 있다(막으려면 filter={false}). GridPanel 그리드 영역 밖이면 걸러 보기 대상은 자기 자신이다.
  // 빠른 검색 칸은 머리줄(GridPanel·스스로 그린 머리줄)이 있을 때만 — 머리글 줄 아이콘 그리드는 「칸별 필터 보기」 만 둔다.
  const gridFilter = useGridFilter({
    filter,
    settingsMenu,
    host,
    isFilterTarget: selfHeader ? true : isFilterTarget,
    searchBox: selfHeader || host === "panel",
    gridRef,
    gridId,
    editable: hasEditableColumns,
    serverPaged: gridPanelRegistry?.isServerPaged?.() ?? false,
  });
  const [gridReady, setGridReady] = useState(false);
  const resolvedColumnSizing = columnSizing ?? "auto";
  const shouldAutoSizeColumns = resolvedColumnSizing === "auto" && autoSizeColumns !== false;

  // 행 드래그(TSK-05-02 D6) — onRowOrderChange 가 없으면 핸들러를 만들지 않고 AgGridReact 에 더 넘기는 prop 이 없어 기존 그리드와
  // 렌더가 같다. managed row drag 가 끝나면 화면에 보이는 행 순서대로 행 키를 모아 알린다. 드래그를 켠 그리드와
  // rowDragField 를 준 그리드는 정렬을 끈다(sortWithRowDrag 면 정렬을 두고, 정렬·필터 중에는 ag-grid 가 손잡이를 숨긴다).
  // 끝 콜백은 ref 로 읽어 참조를 고정한다 — 호출자가 인라인 함수를 넘겨도 AgGridReact 의 onRowDragEnd prop 이 렌더마다 바뀌지 않는다.
  const onRowOrderChangeRef = useRef(onRowOrderChange);
  onRowOrderChangeRef.current = onRowOrderChange;
  const handleRowDragEnd = useCallback(
    (event: RowDragEndEvent) => {
      onRowOrderChangeRef.current?.(displayedRowKeys(event.api, rowKey));
    },
    [rowKey]
  );
  const rowDrag = resolveRowDrag(onRowOrderChange, sortable, handleRowDragEnd, sortWithRowDrag);
  const effectiveSortable = rowDrag.sortable && (!rowDragField || sortWithRowDrag);
  // isRowDraggable 은 ref 로 읽는다 — 호출자가 인라인 함수를 넘겨도 열 정의를 다시 만들지 않게 한다(열 그룹 정의가 렌더마다
  // 바뀌면 ag-grid 가 머리 그룹 셀을 다시 붙이고, React 개발 모드 효과 재실행에서 null 그룹을 읽어 죽는다 — mdm TSK-08-02 실측).
  const isRowDraggableRef = useRef(isRowDraggable);
  isRowDraggableRef.current = isRowDraggable;
  const hasRowDraggable = !!isRowDraggable;
  const stableIsRowDraggable = useMemo(
    () => (hasRowDraggable ? (row: Record<string, unknown>) => isRowDraggableRef.current?.(row) ?? true : undefined),
    [hasRowDraggable]
  );
  // MDM 화면 메타(포털 탭 공급자 안에서만) — 비운 머리글 캡션·머리글 툴팁. 메타가 실제로 바뀔 때만 값이 바뀐다.
  const mdm = useGridMdm(columns);
  // 열 정의에는 메타를 한 렌더 늦춰(useDeferredValue) 따로 커밋한다. 메타 응답 setState 는 ag-grid 의 머리 행 setState(첫 머리 그룹 칸 마운트)와
  // 같은 렌더로 묶일 수 있다. 그 커밋에서 열 정의가 바뀌면 AgGridReact 효과가 막 붙은 머리 그룹 ctrl 을 파기하고, 이어지는 StrictMode 재실행이
  // 파기된 ctrl 에 ref 를 다시 붙여 `getProvidedColumnGroup` of null 로 죽는다(느린 PC 에서 반쯤 — grid-mdm-group-strict 시험).
  // 늦춘 값은 낮은 우선순위의 다음 렌더에서 따로 커밋되고, 그 전에 앞 커밋의 효과·StrictMode 재실행이 끝난다. 첫 렌더는 늦추지 않는다.
  const columnMdm = useDeferredValue(mdm);

  // 칸 편집·검증(useGridEditing.ts) — 검증 상태는 ref 에 두고 열 정의에는 고정 함수 cellIssue 만 넘긴다.
  const { issuesEnabled, cellIssue, handleCellValueChanged } = useGridEditing({
    gridRef,
    gridReady,
    columns,
    data,
    rowKey,
    mdm,
    mdmValidate,
    fieldErrors,
    checkRowOnEdit,
    selectable,
    onCellValueChanged,
    onCellValuesChanged,
  });

  // 칸 범위 칠하기 규칙 — 열 정의에는 늘 같은 함수를 단다(엑셀식 칸 선택을 켜고 끌 때 열 정의가 바뀌지 않게). 실제 규칙은 아래 useGridRangeClipboard 가 준다(개인화 뒤에 부른다).
  const rangeCellRuleRef = useRef<((params: CellClassParams) => boolean) | null>(null);
  const rangeCellRule = useCallback((params: CellClassParams) => rangeCellRuleRef.current?.(params) ?? false, []);

  // 열 그룹 묶기는 개인화 여부와 무관하게 늘 켠다. 개인화 상태(실행 중)로 판정하면 개인화 훅 ↔ 열 정의 순환이 생기고, personalize prop 으로
  // 판정하면 숨은 탭처럼 prop 이 켜지고 꺼질 때마다 열 정의가 다시 들어가 ag-grid 가 컬럼 상태를 정의값으로 되돌린다. 그룹 묶기는 그룹 머리를
  // 가르는 이동·고정만 막으므로 개인화를 끈 그룹 그리드에도 해가 없다. 그룹 없는 그리드는 열 정의에 영향이 없다.
  const columnDefs = useMemo<(ColDef | ColGroupDef)[]>(() => {
    const defs = buildColumnDefs(columns, {
      sortable: effectiveSortable,
      columnSizing: resolvedColumnSizing,
      shouldAutoSizeColumns,
      rowDragField,
      sortWithRowDrag,
      isRowDraggable: stableIsRowDraggable,
      ...(columnMdm ? { mdm: columnMdm } : {}),
      ...(issuesEnabled ? { cellIssue } : {}),
      lockGroups: true,
      ...(gridFilter.filterColumns ? { filter: true } : {}),
      rangeCellRule,
    });
    // 체크박스는 rowSelection 설정에서 자동 관리 (수동 컬럼 불필요)
    if (!rowNumber) return defs;
    const noOpt = typeof rowNumber === "object" ? rowNumber : {};
    // 정렬·필터 뒤의 표시 순서를 1부터 매긴다.
    // 주의: ag-grid 33 community 에는 `rowNumber` ColDef 속성도 `RowNumberColumn` 컴포넌트도 없다
    // (설치본 colDef.d.ts 에 `rowNumber` 없음 — `A types rowNumber` 로 확인). `valueGetter` 가 받는
    // `params.node.rowIndex`(설치본 colDef.d.ts:852, rowNode.d.ts:69) 로 직접 만든다.
    // 이 번호는 표시 순서이지 저장 값이 아니다 — 정렬하면 다시 매겨진다.
    const noCol: ColDef = {
      colId: ROW_NUMBER_COL_ID,
      headerName: noOpt.header ?? "No",
      width: noOpt.width ?? 56,
      minWidth: 40,
      maxWidth: 120,
      pinned: "left",
      sortable: false,
      resizable: false,
      suppressMovable: true,
      cellStyle: { textAlign: "center" },
      headerClass: "header-center",
      valueGetter: (params: { node: { rowIndex: number | null } | null }) =>
        (params.node?.rowIndex ?? -1) + 1,
      // 표시 순서라 빠른 검색에서 뺀다 — 넣으면 "1" 이 모든 행의 번호에 걸린다.
      getQuickFilterText: () => "",
    };
    return [noCol, ...defs];
  }, [columns, effectiveSortable, shouldAutoSizeColumns, resolvedColumnSizing, rowDragField, sortWithRowDrag, stableIsRowDraggable, rowNumber, columnMdm, issuesEnabled, cellIssue, gridFilter.filterColumns, rangeCellRule]);

  // 셀 값 툴팁은 기본으로 없다(2026-12-02) — 칸에 보이는 값을 다시 띄우지 않는다. 머리글 툴팁·값 검증 오류 문구는 열 정의가 단다.
  // 행에 `{열 key}_TOOLTIP` 필드가 있으면(쿼리가 툴팁 문구까지 실어 보냄) 그 칸의 툴팁으로 띄운다 — 화면이 열에 아무것도 주지 않아도 된다.
  // 긴 글이 잘리는 칸은 GridColumn.tooltip=true(값), 코드값 풀이 같은 문구는 tooltip=(value, row) => 문구. 지연은 그리드 tooltipShowDelay(기본 GRID_TOOLTIP_SHOW_DELAY_MS).
  const defaultColDef = useMemo<ColDef>(
    () => ({
      sortable: effectiveSortable,
      resizable: true,
      wrapHeaderText,
      autoHeaderHeight,
      tooltipValueGetter: (params: ITooltipParams) =>
        rowTooltipText(
          params.data as Record<string, unknown> | undefined,
          params.colDef && "field" in params.colDef ? params.colDef.field : undefined
        ),
    }),
    [effectiveSortable, wrapHeaderText, autoHeaderHeight]
  );

  // HTML 설명 머리글 라벨(MdmHeaderLabel)을 단 열이 바뀌면 머리글을 한 번 다시 만든다. ag-grid 는 만든 뒤 colDef 에 innerHeaderComponent 가
  // 생기거나 빠져도 기본 머리글을 다시 만들지 않는다(tests/unit/aggrid-inner-header-capability.unit.test.ts 3). 메타는 늘 그리드를 만든 뒤 오므로
  // HTML 열이 있는 그리드에서 한 번 일어난다 — 그때 화면의 상태 있는 머리글 컴포넌트도 다시 마운트된다. HTML 열이 없는 그리드는 부르지 않는다.
  const headerLabelSignature = useMemo(() => mdmHeaderLabelSignature(columnDefs), [columnDefs]);
  /** 지금 머리글 칸들이 만들어질 때의 라벨 서명. 그리드는 첫 렌더 값으로 만들어진다. */
  const appliedHeaderLabelRef = useRef(headerLabelSignature);
  useEffect(() => {
    if (!gridReady || appliedHeaderLabelRef.current === headerLabelSignature) return;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const apply = (triesLeft: number) => {
      const api = gridRef.current?.api;
      if (!api || api.isDestroyed()) return;
      // ag-grid-react 는 바뀐 열 정의를 자기 효과(이 효과보다 먼저 돈다)에서 넘긴다 — 아직 대기 중이면 잠깐 뒤에 다시 본다.
      const current = mdmHeaderLabelSignature((api.getColumns() ?? []).map((c) => c.getColDef()));
      if (current !== headerLabelSignature && triesLeft > 0) {
        retry = setTimeout(() => apply(triesLeft - 1), 0);
        return;
      }
      appliedHeaderLabelRef.current = headerLabelSignature;
      api.refreshHeader();
    };
    apply(3);
    return () => clearTimeout(retry);
  }, [gridReady, headerLabelSignature]);

  const getRowId = useCallback(
    (params: GetRowIdParams) => gridRowIdOf(params.data as Record<string, unknown>, rowKey),
    [rowKey]
  );

  const onGridReady = useCallback((_params: GridReadyEvent) => {
    setGridReady(true);
  }, []);

  // 그리드 밖 놓을 자리(rowDropZones) — 준비 뒤·자리 개수가 바뀔 때만 등록한다(useGridRowDropZones.ts).
  useGridRowDropZones(gridRef, gridReady, rowDropZones);
  const hasDropZones = (rowDropZones?.length ?? 0) > 0;

  // 행 선택(useGridSelection.ts) — 제어형 선택 동기화·선택 변경 알림·행 클릭의 선택 토글.
  const { handleSelectionChanged, applyRowClickSelection } = useGridSelection({
    gridRef,
    data,
    rowKey,
    selectable,
    selectedRows,
    onRowSelect,
    enableRowClickSelect,
    rowClickCheck,
    selectExcludeColumns,
  });

  // 자동 너비·여백 분배(useGridAutoSize.ts) — 개인화 훅에 넘길 sizedColumnsRef·다시 맞춤 콜백을 만들므로 개인화 훅보다 먼저 부른다.
  const {
    sizedColumnsRef,
    rerunAutoSizeAfterRestore,
    rerunAutoSizeAfterReset,
    autoSizeNowAfterColumnReset,
    onFirstDataRendered,
    onRowDataUpdated,
    onGridSizeChanged,
    handleColumnResized,
  } = useGridAutoSize({
    gridRef,
    containerRef,
    gridReady,
    data,
    columns,
    // 열 정의가 실제로 바뀐 뒤 폭을 다시 맞추도록 열 정의와 같은 늦춘 값을 준다.
    mdm: columnMdm,
    resolvedColumnSizing,
    shouldAutoSizeColumns,
    autoSizeOnDataUpdate,
  });

  // 화면 문맥 자동 게시(useGridScreenContext.ts) — 선택 행(없으면 포커스 행)을 도구 창 위젯에 넘긴다. 아래 이벤트 처리기에 덧붙이며, 끄면(false) 이벤트 배선이 예전과 같다.
  const screenCtx = useGridScreenContext({ gridRef, containerRef, enabled: publishScreenContext, acceptApply: acceptScreenApply === true });
  const gridControlsRef = useRef<GridPanelGridControls>({});
  // 화면 조작 등록(useGridScreenOps.ts) — 도우미(AI 채팅창)가 행을 읽고 값을 넣는 손잡이. 구독·상태가 없어 렌더를 늘리지 않는다.
  const recordScreenOpsEdit = useGridScreenOps({
    gridRef,
    containerRef,
    gridId,
    // 제목 없는 목록(떠 있는 창 안 등)은 화면 읽기 이름을 도우미에게 제목으로 보인다.
    title: title ?? gridPanelRegistry?.getTitle ?? ariaLabel,
    columns,
    data,
    rowKey,
    loading,
    acceptValues: () => gridAcceptsValues(acceptScreenApply, columns),
    mdm,
    applyColumns: (state) => {
      const handle = personalizeHandleRef.current;
      if (!handle.enabled) return false;
      handle.apply(state);
      return true;
    },
    getControls: () => (settingsMenu ? gridControlsRef.current : null),
    getLocked: () => personalizeHandleRef.current.locked,
    getPaged: () => gridPanelRegistry?.isServerPaged?.() ?? false,
    selectable,
    multiSelect,
    openRow: onRowClick && ((row) => notifyRowClick(row, new MouseEvent("click"))),
    // 도우미 더블클릭 — 사람이 더블클릭한 것처럼 처리 함수를 그 행으로 부른다. 화면이 "never" 로 막으면 도우미에게 내세우지 않는다.
    doubleClickRow: onRowDoubleClick && aiDoubleClick !== "never" ? (row) => onRowDoubleClick(row, new MouseEvent("dblclick")) : undefined,
    onRowOrderChange,
    dropZones: rowDropZones,
    isRowDraggable,
  });
  const onSelectionChangedWithCtx = useCallback(
    (event: SelectionChangedEvent) => {
      handleSelectionChanged(event);
      // 새 데이터를 받으며 옛 선택이 사라지는 변경은 사용자 조작이 아니라 데이터 갱신이다(다른 그리드의 문맥을 빼앗지 않는다).
      if (event.source === "rowDataChanged" || event.source === "gridInitializing") screenCtx.onDataChange();
      else screenCtx.onUserPick();
    },
    [handleSelectionChanged, screenCtx]
  );
  const onRowDataUpdatedWithCtx = useCallback(
    () => {
      onRowDataUpdated();
      screenCtx.onDataChange();
    },
    [onRowDataUpdated, screenCtx]
  );
  const onCellValueChangedWithCtx = useCallback(
    (event: CellValueChangedEvent) => {
      recordScreenOpsEdit(event);
      handleCellValueChanged(event);
      if (publishScreenContext) screenCtx.onDataChange();
    },
    [handleCellValueChanged, screenCtx, recordScreenOpsEdit, publishScreenContext]
  );

  // 컬럼 개인화(gridId·personalize) — 복원·자동 저장·열 정의 재주입 뒤 재적용. 결과(handle)는 컬럼 설정 창(C3)이 쓴다.
  const getGridApi = useCallback(() => gridRef.current?.api, []);
  const personalizeHandle = useGridPersonalize({
    getApi: getGridApi,
    gridReady,
    gridId,
    personalize,
    columns,
    columnDefs,
    selectable,
    rowKey,
    rowDragField,
    sizedColumnsRef,
    onRestored: rerunAutoSizeAfterRestore,
    onReset: rerunAutoSizeAfterReset,
  });

  // 엑셀식 칸 선택(칸 범위 고르기·복사·붙여넣기, useGridRangeClipboard.ts) — 개발자 기본값은 `cellRangeClipboard`(생략 = 끔).
  // 사용자는 「그리드 설정」 메뉴의 스위치로 바꾼다. 이번 화면에서 바꾼 값 → 저장해 둔 값(개인화가 동작 중인 그리드만) → 기본값 순서로 정한다.
  // 꺼진 동안은 이벤트를 걸지 않고 칠하기 규칙은 늘 false 다(셀 글자 끌어 고르기는 켜져 있다).
  const [rangeModeToggled, setRangeModeToggled] = useState<boolean | null>(null);
  const rangeMode = rangeModeToggled ?? personalizeHandle.rangeMode ?? cellRangeClipboard;
  const rangeModeRef = useRef(rangeMode);
  rangeModeRef.current = rangeMode;
  const rangeModeListenersRef = useRef(new Set<() => void>());
  useEffect(() => {
    for (const fn of [...rangeModeListenersRef.current]) fn();
  }, [rangeMode]);
  const setRangeMode = useCallback((next: boolean) => {
    if (rangeModeRef.current === next) return;
    // 열린 편집기는 먼저 닫는다(값 반영) — 켜짐에 따라 편집기 안 키 처리가 달라진다.
    const api = gridRef.current?.api;
    if (api && !api.isDestroyed()) api.stopEditing();
    personalizeHandleRef.current.setRangeMode(next);
    setRangeModeToggled(next);
  }, []);
  const { rangeCellRule: activeRangeCellRule, actionsRef: rangeActionsRef } = useGridRangeClipboard({
    enabled: rangeMode,
    gridRef,
    containerRef,
    gridReady,
    rowKey,
    rowNumberColId: ROW_NUMBER_COL_ID,
    rowDragField,
    onCellValuesChanged,
    onRangePaste,
  });
  rangeCellRuleRef.current = activeRangeCellRule;

  // 컬럼 설정 창·머리글 우클릭 메뉴·GridPanel [컬럼 설정] 단추 — 개인화가 동작 중(handle.enabled)일 때만 생긴다. 꺼진 그리드는 DOM·핸들러가 예전과 같다.
  // 창·메뉴는 열렸을 때만 그린다(닫힌 동안은 상태가 null 이라 Mantine 부품을 만들지 않는다).
  const personalizeEnabled = personalizeHandle.enabled;
  const personalizeHandleRef = useRef(personalizeHandle);
  personalizeHandleRef.current = personalizeHandle;
  const [settingsColumns, setSettingsColumns] = useState<GridPersonalizeColumn[] | null>(null);
  const [headerMenu, setHeaderMenu] = useState<{ x: number; y: number; nonce: number } | null>(null);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const headerMenuNonceRef = useRef(0);
  const openSettings = useCallback(() => {
    const handle = personalizeHandleRef.current;
    if (!handle.enabled) return;
    const cols = handle.getColumns();
    if (cols.length === 0) return;
    setHeaderMenu(null);
    setSettingsColumns(cols);
  }, []);
  const closeSettings = useCallback(() => setSettingsColumns(null), []);
  const closeHeaderMenu = useCallback(() => setHeaderMenu(null), []);
  const resetPersonalize = useCallback(() => personalizeHandleRef.current.reset(), []);
  // 초기화 — 바로 되돌리지 않고 확인 창을 거친다(저장한 설정을 지우므로). 설정 창의 [기본값 복원] 은 창 안에서 하는 일이라 확인 없이 resetPersonalize 를 쓴다.
  const requestReset = useCallback(() => {
    if (!personalizeHandleRef.current.enabled) return;
    setHeaderMenu(null);
    setResetConfirmOpen(true);
  }, []);
  const closeResetConfirm = useCallback(() => setResetConfirmOpen(false), []);
  const confirmReset = useCallback(() => {
    setResetConfirmOpen(false);
    personalizeHandleRef.current.reset();
  }, []);
  const resetColumnsAutoSizeRef = useRef(autoSizeNowAfterColumnReset);
  resetColumnsAutoSizeRef.current = autoSizeNowAfterColumnReset;
  // [컬럼 원래대로](개인화가 꺼진 그리드) — 칸 순서·너비·숨김·고정을 열 정의대로 되돌리고 정렬은 지킨다. 저장값이 없어 확인 창을 띄우지 않는다.
  // resetColumnState 는 정렬까지 정의대로 지우므로(정렬 되살리기가 sortChanged 를 두 번 낸다) 정렬을 뺀 정의 상태를 한 번에 적용한다 — state 에 sort 키가 없으면 ag-grid 는 정렬을 건드리지 않는다.
  // 선택 체크박스 열 같은 자동 열은 정의가 없어 맨 앞에 그대로 둔다(applyOrder 가 목록에 없는 열을 뒤로 보내므로). 정의에 너비가 없는 열(auto 그리드)은 너비를 건드리지 않고 바로 자동 너비를 잰다.
  const resetColumns = useCallback(() => {
    const api = gridRef.current?.api;
    if (!api || api.isDestroyed()) return;
    const defCols = api.getColumns() ?? [];
    const lead = api.getAllGridColumns().filter((c) => !defCols.includes(c));
    const state: ColumnState[] = [
      ...lead.map((c) => ({ colId: c.getColId() })),
      ...defCols.map((c) => {
        const d = c.getColDef();
        return {
          colId: c.getColId(),
          hide: d.hide ?? d.initialHide ?? false,
          pinned: d.pinned ?? d.initialPinned ?? null,
          width: d.width ?? d.initialWidth ?? undefined,
          flex: d.flex ?? d.initialFlex ?? null,
        };
      }),
    ];
    api.applyColumnState({ state, applyOrder: true });
    resetColumnsAutoSizeRef.current();
  }, []);
  const toggleAutoSave = useCallback(() => {
    const handle = personalizeHandleRef.current;
    handle.setAutoSave(!handle.autoSave);
  }, []);
  // 창에서 숨기거나 다시 켠 뒤에는 복원 때와 같은 갈래로 자동 너비·여백 분배를 다시 돌린다(auto 그리드의 오른쪽 빈 공간·다시 켠 컬럼 너비).
  // 저장 너비가 있는 컬럼은 sizedColumnsRef 가 지킨다.
  const rerunAfterApplyRef = useRef(rerunAutoSizeAfterRestore);
  rerunAfterApplyRef.current = rerunAutoSizeAfterRestore;
  const applyPersonalize = useCallback((state: ColumnState[]) => {
    personalizeHandleRef.current.apply(state);
    rerunAfterApplyRef.current();
  }, []);
  // 설정 창 [지금 상태 저장](자동 저장이 꺼진 그리드에만 보인다) — 적용한 뒤 바로 저장한다.
  const savePersonalize = useCallback((state: ColumnState[]) => {
    personalizeHandleRef.current.apply(state);
    personalizeHandleRef.current.saveNow();
    rerunAfterApplyRef.current();
  }, []);
  // GridPanel 의 자동 저장 스위치 구독 — 스위치 값이 바뀐 렌더 뒤에 알린다(읽기 함수는 그 렌더가 갱신한 handle ref 를 읽는다).
  const autoSaveListenersRef = useRef(new Set<() => void>());
  const autoSave = personalizeHandle.autoSave;
  useEffect(() => {
    for (const fn of [...autoSaveListenersRef.current]) fn();
  }, [autoSave]);
  // GridPanel 에 올리는 명령 — 켜짐 상태(개인화·엑셀)가 같은 동안 같은 객체(렌더마다 새로 만들지 않는다). 개인화 명령은 개인화가 켜진 동안만,
  // 엑셀 명령은 엑셀 출력이 켜진 그리드만 채운다. 엑셀 함수·행 수는 ref 로 읽어 명령 객체가 바뀌지 않게 한다.
  // 엑셀 항목은 excelExport 를 주지 않아도 켠다(메뉴 항목만 — 아래 줄·행 수 안내는 excelExport 객체를 줄 때만). excelExport={false}·settingsMenu={false} 는 끈다.
  // 메뉴는 GridPanel 안이면 GridPanel 머리줄이, 밖이면 이 그리드 머리글 줄의 아이콘(GridSettingsOverlay)이 맡는다.
  const excelOptions = excelExport || undefined;
  const hasExcel = excelExport !== false && settingsMenu;
  const exportExcelRef = useRef<GridExcelExport>(() => undefined);
  const rowCountRef = useRef(0);
  // 「엑셀식 칸 선택」 스위치 명령 — 설정 메뉴가 있는 그리드는 모두 가진다(읽기 전용 그리드도 범위를 엑셀로 복사할 수 있다).
  const rangeModeControls = useMemo<GridPanelGridControls>(
    () => ({
      getRangeMode: () => rangeModeRef.current,
      setRangeMode,
      subscribeRangeMode: (listener: () => void) => {
        rangeModeListenersRef.current.add(listener);
        return () => {
          rangeModeListenersRef.current.delete(listener);
        };
      },
    }),
    [setRangeMode],
  );
  const baseControls = useMemo<GridPanelGridControls>(
    () => ({
      ...(personalizeEnabled && settingsMenu
        ? {
            openSettings,
            requestReset,
            getAutoSave: () => personalizeHandleRef.current.autoSave,
            setAutoSave: (next: boolean) => personalizeHandleRef.current.setAutoSave(next),
            subscribeAutoSave: (listener: () => void) => {
              autoSaveListenersRef.current.add(listener);
              return () => {
                autoSaveListenersRef.current.delete(listener);
              };
            },
          }
        : {}),
      ...(!personalizeEnabled && settingsMenu && resetColumnsMenu ? { resetColumns } : {}),
      ...(settingsMenu ? rangeModeControls : {}),
      ...(hasExcel
        ? { exportExcel: (order?: unknown) => exportExcelRef.current(order), canExportExcel: () => rowCountRef.current > 0 }
        : {}),
    }),
    [personalizeEnabled, settingsMenu, resetColumnsMenu, hasExcel, openSettings, requestReset, resetColumns, rangeModeControls],
  );
  // GridPanel 에 올리는 명령 = 기본 명령 + 걸러 보기 명령. 머리글 줄 설정 아이콘(overlay, header={false})에는 filter={true} 의 걸러 보기만 보인다(filter 생략의 걸러 보기는 머리줄이 있는 그리드 전용).
  // 스스로 머리줄을 그리는 그리드의 머리줄 메뉴·검색 칸은 이 gridControls 전체를 쓴다.
  const gridControls = useMemo<GridPanelGridControls>(() => ({ ...gridFilter.controls, ...baseControls }), [gridFilter.controls, baseControls]);
  gridControlsRef.current = gridControls;
  const overlayControls = useMemo<GridPanelGridControls>(() => ({ ...gridFilter.overlayControls, ...baseControls }), [gridFilter.overlayControls, baseControls]);
  // 이 그리드가 GridPanel 설정 메뉴의 대상이면 아래 줄 [엑셀] 단추를 뺀다(메뉴가 엑셀을 맡는다). 한 패널에 그리드가 여럿이면 대상이 아닌 그리드는 단추를 그대로 둔다.
  // 페인트 전에 등록해야 대상이 된 그리드의 아래 줄 [엑셀] 단추가 첫 프레임에 보였다 사라지지 않는다.
  useLayoutEffect(() => {
    // 설정 메뉴 항목(개인화·엑셀·칸별 필터)이 있거나 빠른 검색 칸을 둘 그리드(filter={true})만 올린다. settingsMenu={false} 면 gridControls 에 메뉴 명령이 없다.
    // filter 생략 그리드(mode optional)는 설정 메뉴가 있으면 「칸별 필터 보기」 항목을 가지므로 늘 올린다 — 실제 GridPanel 안 그리드인지는 아래 DOM 검사가 가린다.
    // settingsMenu 가 켜진 그리드는 늘 항목이 있다(개인화 항목 또는 [컬럼 원래대로]). GridPanel 밖 아이콘(showSettingsOverlay)은 [컬럼 원래대로] 하나만으로는 새로 생기지 않는다.
    if (!gridPanelRegistry || !(settingsMenu || gridFilter.mode !== "off")) {
      setPlacement((prev) => (prev.isMenuTarget || prev.isFilterTarget ? { ...prev, isMenuTarget: false, isFilterTarget: false } : prev));
      return;
    }
    // React context 는 포털을 넘어 오므로, GridPanel 안에서 띄운 팝업(룩업 등)의 그리드도 여기로 온다. 실제로 그 패널의
    // 그리드 영역 안에 있고 대화 상자 안이 아닌 그리드만 등록한다 — 개인화가 꺼진 패널에 남의 설정 메뉴가 생기지 않게.
    const el = containerRef.current;
    if (!el || !el.closest(".grid-panel-content") || isInDialog(el)) {
      setPlacement((prev) => (prev.isMenuTarget || prev.isFilterTarget ? { ...prev, isMenuTarget: false, isFilterTarget: false } : prev));
      return;
    }
    const unregister = gridPanelRegistry.register(gridControls, (menu, filterTarget) => {
      setPlacement((prev) => (prev.isMenuTarget === menu && prev.isFilterTarget === filterTarget ? prev : { ...prev, isMenuTarget: menu, isFilterTarget: filterTarget }));
    });
    // 해제만 한다 — 대상 값을 여기서 false 로 되돌리면 명령 객체가 바뀌어 곧바로 다시 등록하는 경우 false → true 로 두 번 흔들린다.
    // 다시 등록하면 onTargetChange 가 새 값을 알려 주고, 등록이 끝나는 경우(위 조기 반환·언마운트)는 위 분기가 값을 비운다.
    return unregister;
  }, [gridPanelRegistry, settingsMenu, personalizeEnabled, hasExcel, gridFilter.mode, gridControls]);
  // 개인화가 꺼지면(탭 비활성·키 충돌로 대기) 열려 있던 창·메뉴를 닫는다. 처음부터 꺼진 그리드는 아무 상태도 건드리지 않는다.
  const wasPersonalizeEnabledRef = useRef(false);
  useEffect(() => {
    if (!personalizeEnabled && wasPersonalizeEnabledRef.current) {
      setSettingsColumns(null);
      setHeaderMenu(null);
      setResetConfirmOpen(false);
    }
    wasPersonalizeEnabledRef.current = personalizeEnabled;
  }, [personalizeEnabled]);
  // 머리글 우클릭 — 머리글이면 브라우저 기본 메뉴를 막고 마우스 위치에 메뉴를 띄운다. 셀·그 밖의 영역·머리글 안의 입력 칸(필터 입력 등)은
  // 브라우저 기본 동작을 그대로 둔다.
  // 칸 우클릭 — 엑셀식 복사·붙여넣기가 켜진 그리드의 본문 칸이면 브라우저 기본 메뉴 대신 칸 메뉴(GridCellContextMenu)를 띄운다.
  // 꺼진 그리드는 브라우저 기본 메뉴(셀 글자 복사)를 그대로 둔다. 편집 중인 입력 칸 우클릭도 기본 메뉴다.
  const [cellMenu, setCellMenu] = useState<{ x: number; y: number; nonce: number } | null>(null);
  const closeCellMenu = useCallback(() => setCellMenu(null), []);
  const hasMantineRef = useRef(false);
  const handleContextMenu = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target;
    if (!(target instanceof Element)) return;
    if (
      rangeModeRef.current &&
      hasMantineRef.current &&
      target.closest(".ag-body .ag-cell") &&
      !target.closest("input, textarea, select, [contenteditable]") &&
      rangeActionsRef.current?.pick(target)
    ) {
      e.preventDefault();
      headerMenuNonceRef.current += 1;
      setHeaderMenu(null);
      setCellMenu({ x: e.clientX, y: e.clientY, nonce: headerMenuNonceRef.current });
      return;
    }
    if (!personalizeHandleRef.current.enabled) return;
    if (!target.closest(".ag-header")) return;
    if (target.closest("input, textarea, select, [contenteditable]")) return;
    // 대화 상자(룩업 창 등) 안의 그리드는 설정 창을 겹쳐 띄우지 않는다 — 겹친 창에서는 Esc 한 번에 바깥 창까지 닫히고 Tab 이 갇힌다.
    if (isInDialog(target)) return;
    e.preventDefault();
    headerMenuNonceRef.current += 1;
    setHeaderMenu({ x: e.clientX, y: e.clientY, nonce: headerMenuNonceRef.current });
  }, []);

  // ★행 커서(row-cursor.ts) — 커서 상태·커서/스크롤 효과·키 처리. 강조 ref 는 아래 getRowClass·rowClassRefreshToken 효과가 함께 쓴다.
  const {
    cursorControlled,
    setOwnCursorKey,
    highlightedRowKeyRef,
    pendingHighlightRedrawRef,
    handleCellEditingStopped,
    handleContainerKeyDown,
    handleCellFocused,
    handleCellKeyDown,
    handleRowDoubleClicked,
  } = useRowCursor({
    gridRef,
    gridReady,
    data,
    rowKey,
    highlightedRowKey,
    scrollToRow,
    editArrowNavigation,
    onRowClick,
    onRowDoubleClick,
    onFocusedRowChange,
    onRowExpandCollapse,
  });

  // 칸 포커스 — 화면이 onFocusedRowChange 를 받지 않고 문맥 게시도 끈 그리드는 예전처럼 처리기를 달지 않는다.
  const onCellFocusedWithCtx = useCallback(
    (event: CellFocusedEvent) => {
      handleCellFocused(event);
      screenCtx.onUserPick();
    },
    [handleCellFocused, screenCtx]
  );
  // 행 클래스(useGridEditing.ts) — 커서 훅 바로 뒤에서 불러 커서 → rowClassRefreshToken → _rowState 효과 순서를 지킨다.
  const getRowClass = useGridRowClass({
    gridRef,
    gridReady,
    data,
    rowKey,
    getRowClassExtra,
    rowClassRefreshToken,
    highlightedRowKeyRef,
    pendingHighlightRedrawRef,
  });

  // 새 창 분리 때 선택·스크롤·포커스·자체 커서 이어받기(useGridCarry.ts) — gridId 가 없거나 carry 컨텍스트 밖이면 하는 일이 없다. 커서 훅 뒤에서 부른다.
  const { initialState } = useGridCarry({
    gridRef,
    containerRef,
    gridReady,
    gridId,
    data,
    rowKey,
    selectable,
    selectedRows,
    cursorControlled,
    highlightedRowKeyRef,
    setOwnCursorKey,
    onRowClick,
  });

  /** 행을 눌렀을 때 커서를 옮기고 화면에 알린다. */
  const notifyRowClick = useCallback(
    (rowData: Record<string, unknown>, event: Event) => {
      const tempId = rowData[GRID_TEMP_ID_FIELD];
      const rowId = typeof tempId === "string" && tempId ? tempId : String(rowData[rowKey] ?? "");
      // 자체 관리 모드면 클릭이 커서를 옮긴다 — 화면이 `highlightedRowKey` 를 넘기면 그쪽이 소유라 건드리지 않는다.
      if (!cursorControlled && rowId) setOwnCursorKey(rowId);
      if (typeof tempId === "string" && tempId) {
        onRowClick?.({ ...rowData, [rowKey]: tempId }, event as never);
      } else {
        onRowClick?.(rowData, event as never);
      }
    },
    [onRowClick, rowKey, cursorControlled]
  );

  const handleRowClicked = useCallback(
    (event: RowClickedEvent) => {
      // 행 클릭 시 컨테이너로 focus 이동 → 이후 ArrowUp/Down 키보드 네비게이션이 동작.
      // preventScroll: focus 호출이 페이지 스크롤을 유발하지 않도록.
      // 단, cellEditor 가 활성 상태(편집 중)면 input focus 를 빼앗지 않도록 skip.
      const editingCells = gridRef.current?.api?.getEditingCells?.();
      if (!editingCells || editingCells.length === 0) {
        containerRef.current?.focus({ preventScroll: true });
      }

      applyRowClickSelection(event);
      notifyRowClick(event.data, event.event!);
    },
    [notifyRowClick, applyRowClickSelection]
  );

  const sortedData = useMemo(() => {
    const addedRows = data.filter((row) => row.nativeeditor_status === "inserted");
    const otherRows = data.filter((row) => row.nativeeditor_status !== "inserted");
    return [...otherRows, ...addedRows];
  }, [data]);

  const noRowsOverlayComponent = useMemo(
    () =>
      function NoRowsOverlay() {
        return (
          <div className="ag-overlay-no-rows-wrapper">
            <span data-testid={emptyTestId}>{emptyMessage}</span>
          </div>
        );
      },
    [emptyMessage, emptyTestId]
  );

  const loadingOverlayComponent = useMemo(
    () =>
      function LoadingOverlay() {
        return (
          <div className="ag-overlay-loading-wrapper">
            <div className="loading-spinner"></div>
            <span>{loadingMessage}</span>
          </div>
        );
      },
    [loadingMessage]
  );

  const isDataEmpty = sortedData.length === 0;

  // 조회 중 표시·데이터 없음 안내를 상태에 맞게 맞춘다(noRowsOverlayComponent 정의 뒤에 둬야 의존성에 쓸 수 있다).
  useEffect(() => {
    if (!gridReady || !gridRef.current?.api) return;
    const api = gridRef.current.api;
    if (loading) {
      api.showLoadingOverlay();
      return;
    }
    // hideOverlay 는 "데이터 없음" 안내까지 숨긴다 — 조회가 끝났는데 행이 없으면 안내를 다시 띄운다.
    // 안내가 이미 떠 있어도 거둔 뒤 다시 띄운다: ag-grid 는 떠 있는 오버레이 부품을 새 옵션(emptyMessage)으로
    // 갱신하지 않으므로, 문구가 바뀌거나 비어 있음 여부가 바뀔 때마다 새로 만들어야 최신 문구가 보인다.
    api.hideOverlay();
    if (api.getDisplayedRowCount() === 0) api.showNoRowsOverlay();
  }, [loading, gridReady, isDataEmpty, noRowsOverlayComponent]);

  const isAutoHeight = height === "auto";
  // 스스로 머리줄을 그릴 때 `height` 의 뜻 — GridPanel 안 그리드와 같다: 숫자(또는 CSS 길이 문자열)는 표 높이이고 머리줄·걸린 조건 칩 줄은 그 위에 더해진다(바깥 상자는 내용 높이).
  // 생략·"100%" 는 부모 높이를 채우고(머리줄을 뺀 나머지가 표), "auto" 는 머리줄 + 행 수만큼이다.
  const isSizedTable = selfHeader && !isAutoHeight && !!height && height !== "100%";
  const fillsParent = selfHeader && !isAutoHeight && !isSizedTable;
  // 숫자 `height` 는 칸별 필터 입력 줄을 뺀 표 높이다 — 줄이 펴져 있는 동안은 그 높이만큼 더해 보이는 행 수가 줄지 않게 한다(아래 버튼 줄과 겹치지도 않는다). CSS 길이 문자열은 그대로 쓴다.
  const tableHeight = typeof height === "number" && gridFilter.rowOpen ? height + GRID_FILTER_ROW_HEIGHT : height;
  const getExcelApi = useCallback(() => gridRef.current?.api, []);
  const headerTitleText = selfHeader && typeof title === "string" ? title : undefined;
  const getPanelTitle = useCallback(() => gridPanelRegistry?.getTitle() ?? headerTitleText, [gridPanelRegistry, headerTitleText]);
  const exportExcel = useGridExcelExport(excelOptions, columns, sortedData, getExcelApi, getPanelTitle);
  exportExcelRef.current = exportExcel;
  rowCountRef.current = data.length;

  // 머리줄이 없는 GridPanel 밖 그리드(header={false} 등)의 설정 아이콘 — 항목(개인화·엑셀)이 하나라도 있을 때만. 있으면 아래 줄 [엑셀] 단추는 메뉴가 맡는다.
  // 스스로 머리줄을 그리는 그리드(selfHeader)는 이 아이콘 없이 머리줄 settings-slot 의 메뉴가 같은 일을 한다(아래 headerMenuControls).
  // 대화 상자 안 그리드는 걸러 보기·엑셀 항목만 둔다 — 컬럼 설정·초기화는 모달을 하나 더 띄우는데, 겹친 모달에서는 Esc 한 번에 바깥 창까지 닫히고 Tab 이 갇힌다(머리글 우클릭 메뉴를 뺀 이유와 같다).
  // MantineProvider 밖(Mantine Menu 을 못 쓰는 자리)이면 아이콘을 그리지 않는다 — 아래 줄 [엑셀] 단추도 그대로 둔다.
  const hasMantine = useContext(MantineContext) !== null;
  hasMantineRef.current = hasMantine;
  // 대화 상자 안 메뉴 — 걸러 보기(검색·칸별 입력 줄은 모달을 더 띄우지 않는다)·엑셀·칸 범위. 컬럼 설정·초기화(모달)는 뺀다.
  const dialogControls = useMemo<GridPanelGridControls>(
    () => ({
      ...gridFilter.controls,
      exportExcel: gridControls.exportExcel,
      canExportExcel: gridControls.canExportExcel,
      getRangeMode: gridControls.getRangeMode,
      setRangeMode: gridControls.setRangeMode,
      subscribeRangeMode: gridControls.subscribeRangeMode,
    }),
    [gridControls, gridFilter.controls],
  );
  const hasFilterMenu = gridFilter.mode !== "off";
  const showSettingsOverlay =
    !selfHeader &&
    settingsMenu &&
    hasMantine &&
    ((host === "standalone" && (personalizeEnabled || hasExcel || hasFilterMenu)) || (host === "dialog" && (hasExcel || hasFilterMenu)));
  // 스스로 그리는 머리줄의 메뉴·검색 칸 — host 가 정해진 뒤에 켠다(첫 렌더에 깜빡이지 않게). 대화 상자 안은 엑셀·걸러 보기만 있는 메뉴다.
  const headerMenuControls =
    selfHeader && settingsMenu && hasMantine
      ? host === "standalone"
        ? gridControls
        : host === "dialog" && (hasExcel || hasFilterMenu)
          ? dialogControls
          : null
      : null;
  // 검색 명령이 없는 그리드(filter={false}·settingsMenu={false})는 걸러 보기 대상이 아니다 — GridPanel 의 걸러 보기 대상과 같은 기준.
  const headerFilterControls = selfHeader && (host === "standalone" || host === "dialog") && gridControls.setQuickFilter ? gridControls : null;

  // 행 선택 — 머리글 전체 선택은 보이는 행(걸러진 결과)만 고른다(selectAll "filtered"). 거르지 않을 때는 모든 행이라 전과 같다.
  // 걸러져 숨은 행의 선택은 필터가 바뀔 때 풀린다(useGridFilter 의 handleFilterChanged).
  // isRowSelectable 은 ref 로 감싸지 않고 참조 그대로 의존성에 둔다 — ag-grid 는 이 콜백 참조가 바뀔 때만 모든 행의 선택 가능 여부를 다시 계산하므로,
  // 행 밖 상태(잠금 플래그 등)에 의존하는 화면이 새 함수를 넘겨 다시 계산시킬 길을 막으면 안 된다. 화면이 useCallback 으로 고정하면 rowSelection 도 고정된다.
  const rowSelection = useMemo(() => {
    if (!selectable) return undefined;
    const rowSelectable = isRowSelectable ? (node: { data?: Record<string, unknown> }) => isRowSelectable(node.data ?? {}) : undefined;
    return multiSelect
      ? {
          mode: "multiRow" as const,
          enableClickSelection: false,
          checkboxes: true,
          headerCheckbox: true,
          selectAll: "filtered" as const,
          isRowSelectable: rowSelectable,
        }
      : {
          mode: "singleRow" as const,
          enableClickSelection: false,
          checkboxes: true,
          headerCheckbox: false,
          isRowSelectable: rowSelectable,
        };
  }, [selectable, multiSelect, isRowSelectable]);
  // getRowHeight 는 ag-grid 가 참조 변경에 반응하지 않으므로(행 높이를 다시 재지 않는다) ref 로 읽어 참조를 고정한다.
  const getRowHeightRef = useRef(getRowHeight);
  getRowHeightRef.current = getRowHeight;
  const hasGetRowHeight = !!getRowHeight;
  const stableGetRowHeight = useCallback(
    (params: { data?: Record<string, unknown> }) => getRowHeightRef.current?.(params.data ?? {}),
    []
  );

  // 셀 드래그 복사 — 여러 칸에 걸친 선택은 칸 탭·행 줄바꿈 글로 낸다(grid-copy.ts). 편집기 입력란·칸 하나 안의 선택은 기본 복사.
  const handleCopy = useCallback((e: React.ClipboardEvent<HTMLDivElement>) => {
    // 엑셀식 칸 선택이 켜졌으면 useGridRangeClipboard 가 복사를 맡는다.
    if (rangeModeRef.current) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest("input, textarea, [contenteditable='true']")) return;
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return;
    const text = selectedCellsText(e.currentTarget, selection.getRangeAt(0));
    if (text == null) return;
    e.clipboardData.setData("text/plain", text);
    e.preventDefault();
  }, []);

  const grid = (
    <div
      ref={containerRef}
      className={`cm-data-grid ag-theme-alpine${showSettingsOverlay ? " cm-grid-settings-on" : ""}${isAutoHeight ? " cm-data-grid-auto-height" : ""}${isAutoHeight && sortedData.length === 0 ? " cm-data-grid-empty" : ""}${gridFilter.filterColumns && !gridFilter.rowOpen ? ` ${GRID_FILTER_ROW_CLOSED_CLASS}` : ""} ${className}`.trim()}
      style={
        fillsParent && !excelOptions
          ? // 바깥 상자(머리줄 + 표)가 부모 높이를 채우고 표는 남은 높이를 채운다.
            { flex: "1 1 0", minHeight: 0, width: "100%" }
          : {
              // 숫자 height 는 표 상자 높이 그대로(머리줄은 위에 더해진다). excelExport 가 있으면 감싸개가 그 높이를 갖고 표는 100% 다.
              height: isAutoHeight ? "auto" : excelOptions ? "100%" : fillsParent ? undefined : tableHeight || "100%",
              ...(isSizedTable && !excelOptions ? { flex: "none" } : null),
              width: "100%",
            }
      }
      aria-label={ariaLabel || (typeof title === "string" && title !== "" ? title : "데이터 목록")}
      aria-busy={loading}
      tabIndex={-1}
      onKeyDown={handleContainerKeyDown}
      onCopy={handleCopy}
      onContextMenu={handleContextMenu}
    >
      <AgGridReact
        ref={gridRef}
        rowData={sortedData}
        pinnedBottomRowData={pinnedBottomRows}
        columnDefs={columnDefs}
        defaultColDef={defaultColDef}
        getRowId={getRowId}
        getRowClass={getRowClass}
        initialState={initialState}
        rowSelection={rowSelection}
        onGridReady={onGridReady}
        onFirstDataRendered={onFirstDataRendered}
        onRowDataUpdated={publishScreenContext ? onRowDataUpdatedWithCtx : onRowDataUpdated}
        onGridSizeChanged={onGridSizeChanged}
        onColumnResized={handleColumnResized}
        onRowClicked={handleRowClicked}
        onRowDoubleClicked={handleRowDoubleClicked}
        onCellFocused={publishScreenContext ? onCellFocusedWithCtx : onFocusedRowChange ? handleCellFocused : undefined}
        onCellKeyDown={handleCellKeyDown}
        onCellEditingStopped={handleCellEditingStopped}
        onSelectionChanged={publishScreenContext ? onSelectionChangedWithCtx : handleSelectionChanged}
        onCellValueChanged={onCellValueChangedWithCtx}
        singleClickEdit={singleClickEdit}
        suppressClickEdit={false}
        stopEditingWhenCellsLoseFocus={stopEditingWhenCellsLoseFocus}
        suppressAutoSize={false}
        noRowsOverlayComponent={noRowsOverlayComponent}
        loadingOverlayComponent={loadingOverlayComponent}
        animateRows={false}
        tooltipShowDelay={tooltipShowDelay}
        suppressCellFocus={!hasEditableColumns}
        /*
         * ★셀 텍스트 드래그 선택·복사는 항상 허용(2026-08-07 사용자 요구).
         *   선택은 ag-grid 옵션 enableCellTextSelection 이 아니라 grid.css 의 user-select: text 로 연다. 옵션을 켜면
         *   ag-grid-react 가 칸마다 감싸개 두 겹(div.ag-cell-wrapper > span.ag-cell-value)을 더 만들어 스크롤이 느려진다
         *   (C10B1040 실측 2026-12-02: 화면 DOM 10,113 → 8,085, 스크롤 메인 스레드 시간 약 20% 감소).
         *   감싸개가 없으면 기본 복사가 칸 사이 구분을 넣지 않으므로 onCopy(handleCopy → grid-copy.ts)가 칸 탭·행 줄바꿈 글을 만든다.
         *   ensureDomOrder 는 화면 순서대로 선택·복사되도록 DOM 순서를 보장한다.
         * 엑셀식 칸 선택(cellRangeClipboard·설정 메뉴 스위치)이 켜진 동안은 끌기가 칸 범위 고르기이고 복사는 Ctrl/Cmd+C 가 범위를 TSV 로 넣는다 — handleCopy 는 물러난다(2026-12-02).
         */
        ensureDomOrder
        headerHeight={28}
        rowHeight={26}
        getRowHeight={hasGetRowHeight ? stableGetRowHeight : undefined}
        suppressColumnVirtualisation={resolvedColumnSizing === "auto"}
        suppressHorizontalScroll={false}
        // 머리글을 그리드 밖으로 끌어도 컬럼이 숨겨지지 않는다(개인화 여부와 무관) — 실수 숨김이 자동 저장되어 계속 사라지거나,
        // 개인화가 꺼진 그리드에서 되살릴 길 없이 사라지는 것을 막는다(2026-10-08 DB 뷰어 결함). 숨김은 컬럼 설정 창으로만 한다.
        suppressDragLeaveHidesColumns
        alwaysShowHorizontalScroll={alwaysShowHorizontalScroll}
        domLayout={isAutoHeight ? "autoHeight" : "normal"}
        localeText={gridFilter.filterColumns ? GRID_FILTER_LOCALE_TEXT : undefined}
        {...gridFilter.gridProps}
        {...rowDrag.gridProps}
        // 여러 행 끌기(rowDragMultiRow) — 끄는 글은 여러 행이면 「N건」. 밖에 놓을 자리가 있으면 끄는 동안 행을 미리 옮기지 않는다(grid-types 참고).
        rowDragMultiRow={rowDragMultiRow || undefined}
        rowDragText={rowDragMultiRow ? multiRowDragText : undefined}
        suppressMoveWhenRowDragging={hasDropZones && onRowOrderChange ? true : undefined}
      />
      {showSettingsOverlay ? <GridSettingsOverlay controls={host === "dialog" ? dialogControls : overlayControls} /> : null}
    </div>
  );

  const body = excelOptions ? (
    <AgDataGridExcelFrame
      options={excelOptions}
      data={data}
      onExcel={() => void exportExcel()}
      height={fillsParent ? undefined : tableHeight}
      fill={fillsParent}
      hideButton={isMenuTarget || showSettingsOverlay || headerMenuControls !== null}
    >
      {grid}
    </AgDataGridExcelFrame>
  ) : (
    grid
  );
  // 스스로 머리줄을 그리면 바깥을 세로 flex 상자로 감싼다 — 머리줄(+ 걸린 조건 칩 줄) 아래에 표가 온다. 생략·"100%" 면 바깥 상자가 부모를 채우고 표가 남은 높이를 채운다.
  // 숫자 `height` 면 바깥 상자는 내용 높이(auto)이고 표(excelExport 가 있으면 표 + 아래 줄 감싸개)가 그 높이를 갖는다 — 머리줄이 그 위에 더해진다.
  // 건수·검색 칸·메뉴·칩의 구독은 GridHeaderBar 안에 있어 그리드(AgGridReact)를 다시 그리지 않는다.
  const framed = selfHeader ? (
    <div
      className={`cm-grid-with-header${isAutoHeight ? " cm-grid-with-header--auto" : ""}${isSizedTable ? " cm-grid-with-header--sized" : ""}`}
      data-testid="grid-with-header"
      style={{ height: isAutoHeight || isSizedTable ? "auto" : "100%" }}
    >
      <GridHeaderSlot
        store={headerExtras}
        title={title}
        fallbackCount={sortedData.length}
        filterControls={headerFilterControls}
        menuControls={headerMenuControls}
      />
      {body}
    </div>
  ) : (
    body
  );
  // 늘 같은 모양(Fragment)으로 돌려준다 — 개인화가 켜지고 꺼질 때 그리드가 다시 마운트되지 않게. 꺼진 동안 덧붙는 DOM 은 없다.
  return (
    <>
      {framed}
      {cellMenu && rangeMode ? (
        <GridCellContextMenu
          x={cellMenu.x}
          y={cellMenu.y}
          nonce={cellMenu.nonce}
          editable={hasEditableColumns}
          onCopy={() => rangeActionsRef.current?.copy()}
          onCopyWithHeader={() => rangeActionsRef.current?.copy({ withHeader: true })}
          onPaste={() => {
            void rangeActionsRef.current?.paste().then((ok) => {
              if (!ok) notifications.show({ message: GRID_SETTINGS_LABELS.pasteByKey, color: "yellow" });
            });
          }}
          pasteAvailable={canReadClipboard()}
          onClear={() => rangeActionsRef.current?.clear()}
          onTurnOffRangeMode={settingsMenu ? () => setRangeMode(false) : undefined}
          onExportExcel={gridControls.exportExcel ? () => void gridControls.exportExcel?.() : undefined}
          excelDisabled={!(gridControls.canExportExcel?.() ?? true)}
          onClose={closeCellMenu}
        />
      ) : null}
      {personalizeEnabled && headerMenu ? (
        <GridHeaderContextMenu
          x={headerMenu.x}
          y={headerMenu.y}
          nonce={headerMenu.nonce}
          autoSave={autoSave}
          onOpenSettings={openSettings}
          onToggleAutoSave={toggleAutoSave}
          onReset={requestReset}
          onClose={closeHeaderMenu}
        />
      ) : null}
      {personalizeEnabled && settingsColumns ? (
        <ColumnSettingsModal
          opened
          columns={settingsColumns}
          onApply={applyPersonalize}
          onReset={resetPersonalize}
          onSave={autoSave ? undefined : savePersonalize}
          onClose={closeSettings}
        />
      ) : null}
      {personalizeEnabled && resetConfirmOpen ? (
        <MessageModal
          open
          title="초기화"
          alertType="confirm"
          message={
            <span data-testid="grid-reset-confirm">
              이 그리드의 컬럼 순서·너비·표시·고정·정렬을 기본값으로 되돌리고 저장한 설정을 지웁니다. 계속할까요?
            </span>
          }
          onClose={closeResetConfirm}
          onConfirm={confirmReset}
        />
      ) : null}
    </>
  );
}

const AgDataGridInnerMemo = memo(AgDataGridInner);

/**
 * 공개 그리드 — 머리줄 전용 `count`·`titleExtra` 는 렌더마다 바뀌기 쉬운 값(요소)이라 본체 props 로 넘기지 않고 저장소로 머리줄 부품에만 흘린다.
 * 그래서 이 둘이 바뀌어도 본체(AgGridReact)는 다시 그려지지 않는다. 껍데기는 가벼워서 부른 쪽이 다시 그릴 때 같이 다시 그려져도 비용이 거의 없다.
 */
function AgDataGridComponent({ count, titleExtra, ...rest }: AgDataGridProps) {
  const storeRef = useRef<GridHeaderExtrasStore | null>(null);
  if (storeRef.current === null) storeRef.current = createGridHeaderExtrasStore({ count, titleExtra });
  const store = storeRef.current;
  // 페인트 전에 머리줄로 흘린다(첫 렌더 값은 저장소 생성 때 이미 들어가 있어 이 호출은 건너뛴다).
  useLayoutEffect(() => {
    store.set({ count, titleExtra });
  }, [store, count, titleExtra]);
  return <AgDataGridInnerMemo {...rest} headerExtras={store} />;
}

export const AgDataGrid = memo(AgDataGridComponent);
export { AgDataGrid as DataGrid };
