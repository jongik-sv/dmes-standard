"use client";

/**
 * AgDataGrid 칸 범위 고르기·복사·붙여넣기(`cellRangeClipboard`, 2026-12-02) — 이벤트 배선. 계산은 `grid-range-clipboard.ts`.
 *
 * 범위 고르기
 * - 칸을 누르고 끌면 범위가 된다. Shift+클릭은 기준 칸(anchor)부터 누른 칸까지, Shift+화살표는 편집 중이 아닐 때 끝 칸을 한 칸씩 늘린다.
 *   그냥 누르면 그 칸 하나로 돌아가고 Esc 는 범위를 지운다. 정렬·필터·열 표시가 바뀌면 범위를 접는다.
 * - 기준 칸은 ag-grid 포커스 칸을 따른다(cellFocused). 편집 칸이 없는 그리드(suppressCellFocus)는 누른 칸이 기준 칸이다.
 * - Shift+클릭은 그리드 컨테이너의 capture 단계에서 막는다(ag-grid 가 누른 칸으로 포커스를 옮기지 않게) — 포커스는 기준 칸에 남는다.
 *   그냥 누르기는 막지 않는다(포커스·편집 시작·행 클릭은 ag-grid 그대로).
 * - 칠하기: 열 정의마다 고정 함수 하나(cellClassRules)가 범위 ref 를 읽는다. 범위가 바뀌면 옛·새 범위의 열만 `refreshCells`(force 없이 —
 *   값이 같으면 칸을 다시 그리지 않고 클래스 규칙만 다시 본다)한다. 보이는 행만 돌아 2,600행 표에서도 싸다. 1칸 범위는 칠하지 않는다.
 *
 * 복사·붙여넣기 — Ctrl/Cmd+C·V 를 편집 중이 아닐 때 받는다.
 * - keydown 에서 그리드 안 숨은 textarea 로 포커스를 옮겨 브라우저 기본 복사·붙여넣기가 그 칸에서 일어나게 한다(포커스가 칸이든 컨테이너든
 *   같은 경로). copy 이벤트에서 `clipboardData.setData("text/plain", TSV)`, paste 이벤트에서 `clipboardData.getData("text/plain")` 를 쓰고
 *   포커스를 되돌린다. 이벤트가 오지 않은 브라우저는 `navigator.clipboard.writeText`·`readText` 로 대신한다.
 * - 누르자마자 열린 편집기(singleClickEdit)에 아직 아무것도 하지 않았으면(글자 입력·값 바꾸기·편집기 안 누르기·다른 키 없음) 엑셀처럼 칸이 골라진
 *   것으로 본다: Shift+화살표는 편집을 취소(값 반영 없음)하고 그 칸부터 범위를 넓히고, Ctrl/Cmd+C 는 편집을 취소하고 그 칸을 복사한다(편집기 글자
 *   일부를 고른 뒤면 브라우저 복사 그대로). 한 번이라도 손댔으면 예전처럼 입력 칸 동작이다(Shift+화살표 = 글자 고르기). 키로 연 편집(Enter·F2·글자)은
 *   대상이 아니다. 콤보·칩 편집기의 ↑·↓·Enter·Tab(`comboSuppressesKey`)은 손댄 것으로 본다.
 * - 편집기가 열린 칸(singleClickEdit 로 누르자마자 열린 칸 포함)에 여러 칸 글(탭·줄바꿈, `isMultiCellText`)을 붙이면 paste 이벤트를 capture 단계에서
 *   막고 편집을 취소(값 반영 없음)한 뒤 그 칸부터 범위 붙여넣기 한다 — 엑셀처럼 「칸 누르고 Ctrl+V」. 한 칸 글은 편집기에 그대로 둔다.
 *   칸 위에 띄운 편집기(칩 popup)도 그리드 안(popupParent 기본값)이라 같은 경로다. 편집기(.ag-cell-inline-editing·.ag-popup-editor) 밖 입력 칸의 붙여넣기는 건드리지 않는다.
 * - 붙여넣기·여러 칸 Delete 는 칸마다 `rowNode.setDataValue(열, 값, GRID_RANGE_EDIT_SOURCE)` 로 쓴다 — ag-grid 셀 값 변경 처리(행 수정 표시·
 *   검증·`onCellValueChanged`)를 그대로 탄다. setDataValue 는 valueParser 를 부르지 않으므로 열의 valueParser(데이터형 파서 포함)를 먼저 부른다.
 *   편집할 수 없는 칸(`column.isCellEditable(rowNode)`)·값으로 읽히지 않는 칸(숫자 칸의 글자)은 건너뛴다.
 * - 화면이 `onCellValuesChanged` 를 주면 바뀐 칸 목록을 한 번에 넘기고 그 칸들은 `onCellValueChanged` 로 따로 보내지 않는다(useGridEditing).
 *   주지 않으면 칸마다 `onCellValueChanged` 가 온다 — ag-grid 가 그리드 옵션 콜백을 한 틱에 모아 부르므로 React 는 한 번에 다시 그린다.
 *
 * 켜짐은 AgDataGrid 가 정한다 — 개발자 기본값 `cellRangeClipboard`(생략 = 끔)를 사용자가 「그리드 설정」 메뉴의 「엑셀식 칸 선택」 으로 바꾼다.
 * 효과는 준비(gridReady)·켜짐이 바뀔 때만 다시 건다. 정리 함수가 건 것을 모두 떼므로 StrictMode 이중 실행에도 남는 상태가 없다.
 */
import { useCallback, useEffect, useRef, type RefObject } from "react";
import type { AgGridReact } from "ag-grid-react";
import type { CellClassParams, CellEditingStartedEvent, CellFocusedEvent, Column, GridApi, IRowNode } from "ag-grid-community";
import { GRID_TEMP_ID_FIELD } from "./GridPanel";
import {
  GRID_RANGE_EDIT_SOURCE,
  boxCellCount,
  boxOf,
  copyCellText,
  formatHtmlTable,
  formatTsv,
  isMultiCellText,
  isRangeColumnId,
  moveRangeEnd,
  parseTsv,
  pasteCellText,
  resolveChoice,
  planPaste,
  type GridRangePasteResult,
  type RangeBox,
} from "./grid-range-clipboard";
import type { AgDataGridProps } from "./grid-types";
import { SelectCellEditor } from "./cell-editors";

/** 숨은 textarea 의 data-testid. */
export const GRID_CLIPBOARD_SINK_TESTID = "grid-clipboard-sink";

/** 범위 끝 칸 — 표시 행 번호 + 열 ID. */
interface CellPos {
  row: number;
  colId: string;
}

/** 칸 우클릭 메뉴(GridCellContextMenu)가 부르는 동작 — 엑셀식 칸 선택이 켜져 준비된 동안만 있다. */
export interface GridRangeActions {
  /** 우클릭한 요소의 칸을 고른다 — 지금 범위 밖이면 그 칸 하나로 바꾸고, 안이면 범위를 둔다(엑셀과 같다). 본문 칸이 아니면 false. */
  pick(target: EventTarget | null): boolean;
  /**
   * 범위(없으면 포커스 칸)를 클립보드에 넣는다 — Ctrl+C 와 같은 글(TSV)·HTML 표. 메뉴 누르기 안에서 불러야 한다.
   * `withHeader` 면 범위 열의 머리글 이름을 첫 행으로 더한다(헤더 포함 복사).
   */
  copy(opts?: { withHeader?: boolean }): void;
  /**
   * 클립보드 글을 범위 왼쪽 위 칸부터 붙인다 — 브라우저가 처음 한 번 클립보드 읽기 허락을 물을 수 있다.
   * 읽지 못하면(보안 연결이 아닌 주소·허락 거절) false 로 끝난다 — 부른 쪽이 「Ctrl+V 를 누르세요」 를 알린다.
   */
  paste(): Promise<boolean>;
  /** 범위의 편집할 수 있는 칸을 비운다(Delete 와 같다). */
  clear(): void;
}

/** 메뉴로 클립보드를 읽을 수 있는가 — 보안 연결(https·localhost)에서만 `navigator.clipboard` 가 있다. Ctrl+V 는 이와 무관하게 된다. */
export function canReadClipboard(): boolean {
  return typeof window !== "undefined" && window.isSecureContext !== false && typeof navigator !== "undefined" && typeof navigator.clipboard?.readText === "function";
}

/** 칠하기용 범위(여러 칸일 때만). */
interface PaintBox {
  r0: number;
  r1: number;
  cols: Set<string>;
}

export interface UseGridRangeClipboardOptions {
  enabled: boolean;
  gridRef: RefObject<AgGridReact | null>;
  containerRef: RefObject<HTMLDivElement | null>;
  gridReady: boolean;
  /** 행 키 필드 — 바뀐 칸 목록의 rowKey. optsRef 로 읽어 바뀌어도 이벤트를 다시 걸지 않는다. */
  rowKey: string;
  rowNumberColId: string;
  rowDragField?: string;
  onCellValuesChanged: AgDataGridProps["onCellValuesChanged"];
  onRangePaste: AgDataGridProps["onRangePaste"];
}

/** 혼자 눌린 수정 키 — 누르자마자 열린 편집기에 손댄 것으로 보지 않는다(Shift+화살표의 Shift 등). */
const MODIFIER_KEYS = new Set(["Shift", "Control", "Meta", "Alt", "AltGraph", "CapsLock", "Fn", "OS"]);

/** 입력 칸에서 글자 일부를 골랐는가(전부 고른 것·고르지 않은 것은 아니다). */
function hasPartialTextSelection(el: Element): boolean {
  if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) return false;
  let start: number | null;
  let end: number | null;
  try {
    start = el.selectionStart;
    end = el.selectionEnd;
  } catch {
    return false; // selection 을 지원하지 않는 input(type=number 등)
  }
  if (start == null || end == null || start === end) return false;
  return !(start === 0 && end === el.value.length);
}

/** 편집 입력 요소 — 그 안의 키·마우스는 범위가 받지 않는다. */
function isEditableTarget(el: Element | null): boolean {
  if (!el) return false;
  if (el.closest("input, textarea, select, [contenteditable=''], [contenteditable='true']")) return true;
  return false;
}

function rowKeyOf(data: Record<string, unknown>, rowKey: string): string | number {
  const tempId = data[GRID_TEMP_ID_FIELD];
  return typeof tempId === "string" && tempId ? tempId : ((data[rowKey] as string | number) ?? "");
}

export function useGridRangeClipboard(opts: UseGridRangeClipboardOptions) {
  const { enabled, gridRef, containerRef, gridReady, rowNumberColId, rowDragField } = opts;
  const optsRef = useRef(opts);
  optsRef.current = opts;
  const anchorRef = useRef<CellPos | null>(null);
  const endRef = useRef<CellPos | null>(null);
  const paintRef = useRef<PaintBox | null>(null);
  const actionsRef = useRef<GridRangeActions | null>(null);

  // 열 정의의 칠하기 규칙 — 고정 함수 하나가 ref 를 읽는다(범위가 바뀌어도 열 정의를 다시 만들지 않는다).
  const rangeCellRule = useCallback((params: CellClassParams): boolean => {
    const box = paintRef.current;
    if (!box) return false;
    const node = params.node;
    if (!node || node.rowPinned || node.rowIndex == null) return false;
    return node.rowIndex >= box.r0 && node.rowIndex <= box.r1 && box.cols.has(params.column.getColId());
  }, []);

  useEffect(() => {
    if (!enabled || !gridReady) return;
    const container = containerRef.current;
    const api: GridApi | undefined = gridRef.current?.api;
    if (!container || !api || api.isDestroyed()) return;

    const isRangeCol = (colId: string) => isRangeColumnId(colId, rowNumberColId, optsRef.current.rowDragField);
    const dataColumns = (): Column[] => api.getAllDisplayedColumns().filter((c) => isRangeCol(c.getColId()));
    const cellFocusOn = () => !api.getGridOption("suppressCellFocus");
    const editing = () => (api.getEditingCells?.() ?? []).length > 0;

    /** 지금 범위 → 열 번호 상자. 기준 칸이 없거나 열이 사라졌으면 null. */
    const resolveBox = (): { box: RangeBox; cols: Column[] } | null => {
      const a = anchorRef.current;
      const e = endRef.current ?? a;
      if (!a || !e) return null;
      const cols = dataColumns();
      const ac = cols.findIndex((c) => c.getColId() === a.colId);
      const ec = cols.findIndex((c) => c.getColId() === e.colId);
      const rowCount = api.getDisplayedRowCount();
      if (ac < 0 || ec < 0 || rowCount <= 0) return null;
      const clampRow = (r: number) => Math.min(Math.max(r, 0), rowCount - 1);
      return { box: boxOf({ row: clampRow(a.row), col: ac }, { row: clampRow(e.row), col: ec }), cols };
    };

    /** 범위를 다시 칠한다 — 옛·새 범위의 열만 refreshCells(force 없이). */
    const repaint = () => {
      const prev = paintRef.current;
      const r = resolveBox();
      const next: PaintBox | null =
        r && boxCellCount(r.box) > 1
          ? { r0: r.box.r0, r1: r.box.r1, cols: new Set(r.cols.slice(r.box.c0, r.box.c1 + 1).map((c) => c.getColId())) }
          : null;
      paintRef.current = next;
      if (!prev && !next) return;
      const colIds = new Set<string>([...(prev?.cols ?? []), ...(next?.cols ?? [])]);
      if (api.isDestroyed()) return;
      api.refreshCells({ columns: [...colIds] });
    };

    const setRange = (anchor: CellPos | null, end: CellPos | null) => {
      anchorRef.current = anchor;
      endRef.current = end;
      repaint();
    };
    /** 범위를 기준 칸 하나로 접는다. */
    const collapse = () => {
      if (!paintRef.current && endRef.current === anchorRef.current) return;
      setRange(anchorRef.current, anchorRef.current);
    };

    /** 눌린 요소 → 칸 위치(이 그리드 본문의 칸만 — 머리글·고정 행·다른 그리드 제외). */
    const cellAt = (target: EventTarget | null): CellPos | null => {
      if (!(target instanceof Element)) return null;
      const cellEl = target.closest(".ag-cell");
      if (!cellEl || !container.contains(cellEl)) return null;
      const body = cellEl.closest(".ag-body");
      if (!body || !container.contains(body)) return null;
      const rowEl = cellEl.closest(".ag-row");
      const colId = cellEl.getAttribute("col-id");
      const rowIndex = Number(rowEl?.getAttribute("row-index"));
      if (!colId || !Number.isInteger(rowIndex) || rowIndex < 0) return null;
      return { row: rowIndex, colId };
    };
    const samePos = (a: CellPos | null, b: CellPos | null) => !!a && !!b && a.row === b.row && a.colId === b.colId;
    /** 칸이 지금 범위 안인가(여러 칸 범위일 때만 — 한 칸 범위는 그 칸으로 옮겨도 같다). */
    const inBox = (pos: CellPos): boolean => {
      const box = paintRef.current;
      return !!box && pos.row >= box.r0 && pos.row <= box.r1 && box.cols.has(pos.colId);
    };
    /** 범위 안을 우클릭한 칸 — 그 칸으로 오는 포커스 알림은 범위를 접지 않는다. 다음 누르기·키 입력·다른 칸 포커스에서 푼다. */
    let rightPressInside: CellPos | null = null;

    // ── 누르자마자 열린 편집기(singleClickEdit) — 아직 손대지 않았으면 Shift+화살표·Ctrl+C 를 칸에 준다 ──
    /** 마지막으로 누른 칸 — 그 칸 편집이 열리면 「누르자마자 열린 편집」이다. 키를 누르면 지운다(Enter·F2·글자로 연 편집과 나눈다). */
    let pressPos: CellPos | null = null;
    /** 누르자마자 열린 편집기에 아직 손대지 않았다. */
    let pristine = false;
    const onEditingStarted = (e: CellEditingStartedEvent) => {
      const colId = e.column.getColId();
      const p = pressPos;
      pressPos = null;
      pristine = !!p && !!api.getGridOption("singleClickEdit") && e.rowPinned == null && p.row === e.rowIndex && p.colId === colId;
    };
    const onEditingStopped = () => {
      pristine = false;
    };
    const touch = () => {
      pristine = false;
    };
    // 편집기 밖(body 에 띄운 콤보 후보 목록 등)을 누르면 손댄 것이다.
    const onDocMouseDown = (e: MouseEvent) => {
      if (pristine && !(e.target instanceof Node && container.contains(e.target))) pristine = false;
    };
    /**
     * 칸 요소에 키 포커스를 둔다 — `onlyIfLost` 면 포커스가 body 로 빠졌을 때만(다른 곳으로 옮긴 포커스는 건드리지 않는다). 칸이 그려지지 않았거나,
     * 편집 중이거나, ag-grid 포커스 칸이 다른 칸이면 그대로 둔다.
     */
    const focusCellEl = (pos: CellPos, onlyIfLost: boolean) => {
      if (api.isDestroyed() || editing()) return;
      const active = document.activeElement;
      if (onlyIfLost && active && active !== document.body) return;
      const el = container.querySelector<HTMLElement>(`.ag-body .ag-row[row-index="${pos.row}"] .ag-cell[col-id="${CSS.escape(pos.colId)}"]`);
      // 칸 안 요소(사라질 편집기 감싸개 등)에 남은 포커스도 칸으로 옮긴다.
      if (!el || active === el) return;
      const f = api.getFocusedCell();
      if (!f || f.rowIndex !== pos.row || f.column.getColId() !== pos.colId) return;
      el.focus({ preventScroll: true });
    };
    /** 손대지 않은 편집을 취소하고 그 칸을 기준 칸으로 둔다. 범위 열이 아니면 null(편집 그대로). */
    const cancelPristineEdit = (): CellPos | null => {
      const ec = (api.getEditingCells?.() ?? [])[0];
      if (!ec || ec.rowPinned != null || !isRangeCol(ec.column.getColId())) return null;
      const pos = { row: ec.rowIndex, colId: ec.column.getColId() };
      pristine = false;
      anchorRef.current = pos;
      endRef.current = pos;
      api.stopEditing(true);
      // 키 포커스를 칸으로 되돌린다 — 이어지는 Shift+화살표·Ctrl+C 가 칸 키 경로를 탄다(기준 칸 그대로라 범위는 지킨다).
      // 편집기 입력 칸이 사라지면 포커스가 body 로 빠질 수 있어 칸 요소에 직접도 둔다(편집기를 떼는 React 렌더 뒤에 한 번 더).
      if (cellFocusOn()) {
        api.setFocusedCell(pos.row, pos.colId);
        focusCellEl(pos, false);
        // 편집이 끝나면 행 커서가 그 행을 다시 그린다(row-cursor 의 미룬 redrawRows) — 칸 요소가 바뀌어 포커스가 body 로 빠지면 새 칸에 다시 둔다.
        for (const ms of [0, 30, 100, 250]) after(ms, () => focusCellEl(pos, true));
      }
      repaint();
      return pos;
    };

    // ── 마우스: 누르고 끌기·Shift+클릭 ──
    let dragging = false;
    let suppressClick = false;
    const onMove = (e: MouseEvent) => {
      if (!dragging) return;
      if ((e.buttons & 1) === 0) {
        stopDrag();
        return;
      }
      const pos = cellAt(e.target);
      if (!pos || !isRangeCol(pos.colId) || samePos(pos, endRef.current)) return;
      endRef.current = pos;
      repaint();
      // 끄는 동안 브라우저 글자 고르기가 남지 않게 한다(편집 칸이 있는 그리드도 cellRangeClipboard 면 칸 글자 고르기를 끈다).
      if (paintRef.current) window.getSelection?.()?.removeAllRanges();
    };
    const stopDrag = () => {
      dragging = false;
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseup", stopDrag);
    };
    const startDrag = () => {
      if (dragging) return;
      dragging = true;
      document.addEventListener("mousemove", onMove);
      document.addEventListener("mouseup", stopDrag);
    };
    const onMouseDown = (e: MouseEvent) => {
      suppressClick = false;
      if (e.button === 2) {
        // 범위 안 우클릭 — ag-grid 가 누른 칸으로 포커스를 옮겨도(cellFocused) 범위를 접지 않는다(엑셀과 같다. 칸 메뉴의 [복사]·[붙여넣기] 대상).
        const pos = cellAt(e.target);
        rightPressInside = pos && inBox(pos) ? pos : null;
        return;
      }
      rightPressInside = null;
      if (e.button !== 0) return;
      const target = e.target instanceof Element ? e.target : null;
      if (pristine && target?.closest(".ag-cell-inline-editing, .ag-popup-editor")) pristine = false; // 편집기 안을 누름(글자 고르기·커서 옮기기)
      const pos = cellAt(target);
      pressPos = pos;
      if (!pos || !target) return;
      // 칸 안의 입력·단추·링크·행 끌기 손잡이·체크박스·편집 중인 칸은 그 동작에 둔다.
      if (
        isEditableTarget(target) ||
        target.closest("button, a, .ag-row-drag, .ag-selection-checkbox, .ag-checkbox, .ag-cell-inline-editing, .ag-cell-popup-editing")
      )
        return;
      if (!isRangeCol(pos.colId)) {
        setRange(null, null);
        return;
      }
      if (e.shiftKey && anchorRef.current && !e.ctrlKey && !e.metaKey && !e.altKey) {
        // 기준 칸부터 누른 칸까지. ag-grid 에는 보내지 않는다 — 포커스가 기준 칸에 남는다(편집 중이면 값을 반영하고 닫는다).
        e.preventDefault();
        e.stopPropagation();
        suppressClick = true;
        const anchor = anchorRef.current;
        if (editing()) {
          api.stopEditing();
          if (cellFocusOn()) api.setFocusedCell(anchor.row, anchor.colId);
        }
        endRef.current = pos;
        repaint();
        startDrag();
        return;
      }
      setRange(pos, pos);
      startDrag();
    };
    const onClickCapture = (e: MouseEvent) => {
      if (!suppressClick) return;
      suppressClick = false;
      e.stopPropagation();
    };

    // 기준 칸 = ag-grid 포커스 칸. 기준 칸 그대로면(포커스를 되돌린 경우) 범위를 지킨다.
    const onCellFocused = (e: CellFocusedEvent) => {
      if (dragging) return;
      const colId = e.column == null ? null : typeof e.column === "string" ? e.column : e.column.getColId();
      // 범위 안 우클릭 뒤 그 칸으로 오는 포커스 알림은 범위를 둔다 — ag-grid 는 포커스를 늦게(다음 틱 이후) 알릴 수 있어 다음 누르기·키까지 기억한다.
      if (rightPressInside) {
        if (e.rowIndex === rightPressInside.row && colId === rightPressInside.colId) return;
        rightPressInside = null;
      }
      if (e.rowPinned || e.rowIndex == null || !colId || !isRangeCol(colId)) {
        if (anchorRef.current) setRange(null, null);
        return;
      }
      const pos = { row: e.rowIndex, colId };
      if (samePos(pos, anchorRef.current)) return;
      setRange(pos, pos);
    };
    // 정렬·필터가 바뀌면 같은 표시 번호가 다른 행이 된다 — 범위를 기준 칸 하나로 접는다.
    const onLayoutChanged = () => collapse();
    // 열 표시·순서가 바뀌면(열 그룹 접기·숨김·이동, 자동 너비 뒤 다시 알림 등) 열 ID 로 다시 찾아 칠한다. 범위 끝 열이 숨으면 범위가 사라진다.
    const onColumnsChanged = () => repaint();
    // 행이 늘거나 줄면(행 추가·삭제) 표시 번호가 밀린다 — 칠한 칸을 다시 본다. 범위는 지운다(칸 값 갱신만으로는 지우지 않는다).
    let modelTimer: ReturnType<typeof setTimeout> | undefined;
    const onModelUpdated = () => {
      if (!paintRef.current) return;
      clearTimeout(modelTimer);
      modelTimer = setTimeout(() => {
        if (!api.isDestroyed()) repaint();
      }, 0);
    };

    // ── 값 쓰기 ──
    /** 고르기 목록 편집기(SelectCellEditor·agSelectCellEditor) 칸의 목록 — 편집을 열 때와 같은 cellEditorParams 로 그 행의 목록을 얻는다. 그 밖의 칸은 null. */
    const selectOptions = (colDef: ReturnType<Column["getColDef"]>, node: IRowNode, column: Column): { value: string; label?: string }[] | null => {
      const editor = colDef.cellEditor;
      if (editor !== SelectCellEditor && editor !== "agSelectCellEditor") return null;
      const raw = colDef.cellEditorParams;
      const params = (typeof raw === "function" ? raw({ data: node.data, node, colDef, column, api, context: api.getGridOption("context") }) : raw) as
        | { options?: { value: string; label?: string }[]; values?: unknown[] }
        | undefined;
      if (params?.options) return params.options;
      if (params?.values) return params.values.map((v) => ({ value: String(v), label: colDef.refData?.[String(v)] }));
      return null;
    };
    /** 칸 하나에 글자를 쓴다(text=null 이면 지우기). 쓴 칸이면 바뀐 내용, 건너뛰면 "skip". */
    const writeCell = (node: IRowNode, column: Column, text: string | null) => {
      if (!node.data || node.rowPinned || !column.isCellEditable(node)) return "skip" as const;
      const colDef = column.getColDef();
      const oldValue = api.getCellValue({ rowNode: node, colKey: column });
      const parser = colDef.valueParser;
      // ag-grid 편집기와 같은 값 경로 — 열의 valueParser(데이터형 파서 포함)로 글자를 값으로 읽는다. 지우기는 ag-grid Delete 처럼 빈 글자를 읽은 값(없으면 null).
      const parse = (newValue: unknown) =>
        typeof parser === "function"
          ? parser({ node, data: node.data, oldValue, newValue, colDef, column, api, context: api.getGridOption("context") } as Parameters<typeof parser>[0])
          : newValue;
      let pasteText = text == null ? null : pasteCellText(text, colDef.refData);
      if (pasteText != null) {
        // 고르기 목록 칸은 목록 값(또는 라벨)만 받는다 — 편집기로 넣을 수 없는 값을 붙여넣기로 넣지 않는다.
        const options = selectOptions(colDef, node, column);
        if (options) {
          const picked = resolveChoice(pasteText, options);
          if (picked === undefined) return "skip" as const;
          pasteText = picked;
        }
      }
      const value: unknown = pasteText == null ? (typeof parser === "function" ? (parse("") ?? null) : null) : parse(pasteText);
      if (typeof value === "number" && Number.isNaN(value)) return "skip" as const;
      const changed = node.setDataValue(column, value, GRID_RANGE_EDIT_SOURCE);
      if (!changed) return null;
      const data = node.data as Record<string, unknown>;
      return {
        rowKey: rowKeyOf(data, optsRef.current.rowKey),
        field: colDef.field ?? column.getColId(),
        newValue: api.getCellValue({ rowNode: node, colKey: column }),
        oldValue,
        row: data,
      };
    };
    type Change = Exclude<ReturnType<typeof writeCell>, "skip" | null>;
    const writeCells = (cells: { row: number; col: number; text: string | null }[], cols: Column[]) => {
      const changes: Change[] = [];
      let pasted = 0;
      let skipped = 0;
      for (const c of cells) {
        const node = api.getDisplayedRowAtIndex(c.row);
        const column = cols[c.col];
        if (!node || !column) {
          skipped++;
          continue;
        }
        const r = writeCell(node, column, c.text);
        if (r === "skip") skipped++;
        else {
          pasted++;
          if (r) changes.push(r);
        }
      }
      if (changes.length > 0) optsRef.current.onCellValuesChanged?.(changes);
      return { pasted, skipped };
    };

    /** 복사·붙여넣기 기준 범위 — 범위가 없으면 ag-grid 포커스 칸. */
    const targetBox = (): { box: RangeBox; cols: Column[] } | null => {
      if (!anchorRef.current) {
        const f = api.getFocusedCell();
        if (f && f.rowPinned == null && isRangeCol(f.column.getColId())) {
          anchorRef.current = { row: f.rowIndex, colId: f.column.getColId() };
          endRef.current = anchorRef.current;
        }
      }
      return resolveBox();
    };

    /** 열 머리글 이름 — 그리드가 보이는 이름, 없으면 열 정의 headerName, 그것도 없으면 열 ID. */
    const headerText = (column: Column): string => {
      const display = api.getDisplayNameForColumn(column, "header");
      if (typeof display === "string" && display.trim() !== "") return display.trim();
      const name = column.getColDef().headerName;
      return typeof name === "string" && name.trim() !== "" ? name.trim() : column.getColId();
    };

    const copyText = (withHeader = false): { tsv: string; html: string } | null => {
      const r = targetBox();
      if (!r) return null;
      const out: string[][] = [];
      if (withHeader) out.push(r.cols.slice(r.box.c0, r.box.c1 + 1).map(headerText));
      for (let i = r.box.r0; i <= r.box.r1; i++) {
        const node = api.getDisplayedRowAtIndex(i);
        const line: string[] = [];
        for (let c = r.box.c0; c <= r.box.c1; c++) {
          const column = r.cols[c];
          line.push(node ? copyCellText(api.getCellValue({ rowNode: node, colKey: column }), column.getColDef().refData) : "");
        }
        out.push(line);
      }
      return { tsv: formatTsv(out), html: formatHtmlTable(out, { headerRows: withHeader ? 1 : 0 }) };
    };

    const applyPaste = (text: string, target: { box: RangeBox; cols: Column[] }) => {
      if (api.isDestroyed()) return;
      const block = parseTsv(text);
      if (block.length === 0) return;
      const plan = planPaste(block, target.box, api.getDisplayedRowCount(), target.cols.length);
      const { pasted, skipped } = writeCells(plan.cells, target.cols);
      if (plan.box) {
        // 붙인 영역을 범위로 남긴다 — 기준 칸은 왼쪽 위.
        const tl = { row: plan.box.r0, colId: target.cols[plan.box.c0].getColId() };
        setRange(tl, { row: plan.box.r1, colId: target.cols[plan.box.c1].getColId() });
        // 포커스가 이미 왼쪽 위 칸이면 다시 두지 않는다(setFocusedCell 은 그 칸으로 화면을 굴린다 — 큰 범위를 채운 뒤 맨 위로 튀지 않게).
        const f = api.getFocusedCell();
        const focusedTl = !!f && f.rowPinned == null && f.rowIndex === tl.row && f.column.getColId() === tl.colId;
        if (cellFocusOn() && !focusedTl) api.setFocusedCell(tl.row, tl.colId);
      }
      const result: GridRangePasteResult = { pasted, skipped, cutRows: plan.cutRows, cutCols: plan.cutCols };
      optsRef.current.onRangePaste?.(result);
    };

    const clearRange = () => {
      const r = resolveBox();
      if (!r) return;
      const cells: { row: number; col: number; text: null }[] = [];
      for (let i = r.box.r0; i <= r.box.r1; i++) for (let c = r.box.c0; c <= r.box.c1; c++) cells.push({ row: i, col: c, text: null });
      writeCells(cells, r.cols);
    };

    // ── 숨은 textarea(브라우저 기본 복사·붙여넣기를 받는 칸) ──
    let sink: HTMLTextAreaElement | null = null;
    const getSink = () => {
      if (sink && sink.isConnected) return sink;
      sink = document.createElement("textarea");
      sink.setAttribute("aria-hidden", "true");
      sink.setAttribute("tabindex", "-1");
      sink.dataset.testid = GRID_CLIPBOARD_SINK_TESTID;
      sink.style.cssText = "position:fixed;left:-10000px;top:0;width:1px;height:1px;opacity:0;pointer-events:none;";
      container.appendChild(sink);
      return sink;
    };
    const timers = new Set<ReturnType<typeof setTimeout>>();
    const after = (ms: number, fn: () => void) => {
      const t = setTimeout(() => {
        timers.delete(t);
        fn();
      }, ms);
      timers.add(t);
    };
    const later = (fn: () => void) => {
      const t = setTimeout(() => {
        timers.delete(t);
        fn();
      }, 0);
      timers.add(t);
    };
    const restoreFocus = (box: HTMLTextAreaElement, prev: Element | null) => {
      box.value = "";
      if (document.activeElement === box && prev instanceof HTMLElement && prev.isConnected) prev.focus({ preventScroll: true });
    };

    const startCopy = (withHeader = false) => {
      const copied = copyText(withHeader);
      if (copied == null) return;
      const { tsv, html } = copied;
      const prev = document.activeElement;
      const box = getSink();
      box.value = tsv;
      box.focus({ preventScroll: true });
      box.select();
      let done = false;
      const onCopy = (ev: ClipboardEvent) => {
        done = true;
        if (ev.clipboardData) {
          ev.clipboardData.setData("text/plain", tsv);
          // 엑셀은 HTML 을 먼저 읽는다 — 글자 칸을 글자 서식으로 넣어 `=`·`001` 같은 값이 수식·숫자로 바뀌지 않게 한다(formatHtmlTable).
          ev.clipboardData.setData("text/html", html);
          ev.preventDefault();
        }
        restoreFocus(box, prev);
      };
      box.addEventListener("copy", onCopy, { once: true });
      later(() => {
        box.removeEventListener("copy", onCopy);
        if (done) return;
        restoreFocus(box, prev);
        void navigator.clipboard?.writeText?.(tsv).catch(() => undefined);
      });
    };

    const startPaste = () => {
      const target = targetBox();
      if (!target) return;
      const prev = document.activeElement;
      const box = getSink();
      box.value = "";
      box.focus({ preventScroll: true });
      let done = false;
      const onPaste = (ev: ClipboardEvent) => {
        done = true;
        const text = ev.clipboardData?.getData("text/plain") ?? "";
        ev.preventDefault();
        restoreFocus(box, prev);
        applyPaste(text, target);
      };
      box.addEventListener("paste", onPaste, { once: true });
      later(() => {
        box.removeEventListener("paste", onPaste);
        if (done) return;
        const typed = box.value;
        restoreFocus(box, prev);
        if (typed) applyPaste(typed, target);
        else
          void navigator.clipboard
            ?.readText?.()
            .then((t) => applyPaste(t, target))
            .catch(() => undefined);
      });
    };

    // ── 편집기에 여러 칸 글 붙여넣기 → 편집 취소 후 그 칸부터 범위 붙여넣기 ──
    const onPasteCapture = (e: ClipboardEvent) => {
      const target = e.target instanceof Element ? e.target : null;
      if (!target || target === sink || !container.contains(target)) return;
      // 편집기 안의 붙여넣기만 — 머리 거르기 칸 같은 그리드 안 다른 입력 칸은 건드리지 않는다.
      if (!target.closest(".ag-cell-inline-editing, .ag-popup-editor")) return;
      const editingCell = (api.getEditingCells?.() ?? [])[0];
      if (!editingCell || editingCell.rowPinned != null) return;
      const colId = editingCell.column.getColId();
      if (!isRangeCol(colId)) return;
      const text = e.clipboardData?.getData("text/plain") ?? "";
      if (!isMultiCellText(text)) return;
      // 편집기(입력 칸·칩 쪼개기)에 닿지 않게 막는다.
      e.preventDefault();
      e.stopPropagation();
      api.stopEditing(true);
      const pos = { row: editingCell.rowIndex, colId };
      anchorRef.current = pos;
      endRef.current = pos;
      const box = resolveBox();
      if (box) applyPaste(text, box);
    };

    /** Shift+화살표 — 범위 끝 칸을 한 칸 옮긴다. 옮겼으면 키를 먹는다. */
    const extendRange = (e: KeyboardEvent) => {
      const r = targetBox();
      if (!r) return;
      const end = endRef.current ?? anchorRef.current!;
      const endCol = r.cols.findIndex((c) => c.getColId() === end.colId);
      const next = moveRangeEnd({ row: end.row, col: endCol }, e.key, api.getDisplayedRowCount(), r.cols.length);
      if (!next) return;
      e.preventDefault();
      e.stopPropagation();
      const colId = r.cols[next.col].getColId();
      endRef.current = { row: next.row, colId };
      api.ensureIndexVisible(next.row);
      api.ensureColumnVisible(colId);
      repaint();
    };

    /**
     * 누르자마자 열린 편집기에 손대기 전 키 — Shift+화살표는 편집을 취소하고 범위를 넓히고, Ctrl/Cmd+C 는 편집을 취소하고 칸을 복사한다(참).
     * 그 밖의 키(수정 키 혼자는 빼고)는 손댄 것으로 표시하고 그대로 흘린다(거짓).
     */
    const pristineKey = (e: KeyboardEvent, target: Element): boolean => {
      if (!target.closest(".ag-cell-inline-editing, .ag-popup-editor") || !editing()) return false;
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      if (!mod && !e.altKey && e.shiftKey && e.key.startsWith("Arrow")) {
        if (!cancelPristineEdit()) return false;
        extendRange(e);
        e.preventDefault();
        e.stopPropagation();
        return true;
      }
      if (mod && !e.altKey && !e.shiftKey && (e.code === "KeyC" || k === "c")) {
        if (hasPartialTextSelection(target)) {
          pristine = false;
          return false;
        }
        if (!cancelPristineEdit()) return false;
        // 기본 동작은 막지 않는다 — 브라우저가 숨은 textarea 에서 copy 이벤트를 낸다.
        e.stopPropagation();
        startCopy();
        return true;
      }
      if (!MODIFIER_KEYS.has(e.key)) pristine = false;
      return false;
    };

    // ── 키: capture 단계에서 ag-grid·행 커서보다 먼저 본다. 범위 키가 아니면 그대로 흘려보낸다. ──
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target instanceof Element ? e.target : null;
      rightPressInside = null;
      if (!MODIFIER_KEYS.has(e.key)) pressPos = null;
      if (!target || e.isComposing) return;
      if (pristine && container.contains(target) && pristineKey(e, target)) return;
      // 본문(칸 — 편집 칸이 있는 그리드, 행 — 편집 칸이 없는 그리드는 ag-grid 가 누른 행에 포커스를 둔다) 또는 컨테이너에 포커스가 있을 때만.
      // 행을 빼면 조회 전용 그리드에서 범위는 칠해져도 Ctrl+C 가 아무것도 넣지 않는다(2026-12-03 실측: 포커스 = div.ag-row).
      const onBody = !!target.closest(".ag-body .ag-cell, .ag-body .ag-row") && container.contains(target);
      if (!(onBody || target === container) || isEditableTarget(target)) return;
      if (editing()) return;
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      if (mod && !e.altKey && !e.shiftKey && (e.code === "KeyC" || k === "c")) {
        startCopy();
        return;
      }
      if (mod && !e.altKey && (e.code === "KeyV" || k === "v")) {
        startPaste();
        return;
      }
      if (mod || e.altKey) return;
      if (e.shiftKey && e.key.startsWith("Arrow")) {
        extendRange(e);
        return;
      }
      if (!paintRef.current) return;
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        collapse();
        return;
      }
      if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        e.stopPropagation();
        clearRange();
      }
    };

    actionsRef.current = {
      pick(target) {
        const pos = cellAt(target);
        if (!pos || !isRangeCol(pos.colId)) return false;
        if (editing()) api.stopEditing();
        if (!inBox(pos) && !samePos(pos, anchorRef.current)) setRange(pos, pos);
        return true;
      },
      copy(opts) {
        startCopy(opts?.withHeader === true);
        // 메뉴 누르기는 키 입력이 아니라 브라우저 복사가 저절로 일어나지 않는다 — 숨은 칸을 고른 채 copy 명령을 내어 같은 copy 이벤트 경로를 탄다.
        // 명령이 막힌 브라우저는 startCopy 의 대비 경로(navigator.clipboard.writeText)가 글만 넣는다.
        try {
          document.execCommand("copy");
        } catch {
          // 대비 경로가 맡는다
        }
      },
      async paste() {
        const target = targetBox();
        if (!target) return true;
        if (!canReadClipboard()) return false;
        try {
          applyPaste(await navigator.clipboard.readText(), target);
          return true;
        } catch {
          return false;
        }
      },
      clear() {
        clearRange();
      },
    };

    container.addEventListener("mousedown", onMouseDown, true);
    container.addEventListener("click", onClickCapture, true);
    container.addEventListener("keydown", onKeyDown, true);
    container.addEventListener("paste", onPasteCapture, true);
    container.addEventListener("input", touch, true);
    container.addEventListener("change", touch, true);
    document.addEventListener("mousedown", onDocMouseDown, true);
    api.addEventListener("cellEditingStarted", onEditingStarted);
    api.addEventListener("cellEditingStopped", onEditingStopped);
    api.addEventListener("cellFocused", onCellFocused);
    api.addEventListener("sortChanged", onLayoutChanged);
    api.addEventListener("filterChanged", onLayoutChanged);
    api.addEventListener("displayedColumnsChanged", onColumnsChanged);
    api.addEventListener("modelUpdated", onModelUpdated);
    return () => {
      stopDrag();
      clearTimeout(modelTimer);
      for (const t of timers) clearTimeout(t);
      timers.clear();
      container.removeEventListener("mousedown", onMouseDown, true);
      container.removeEventListener("click", onClickCapture, true);
      container.removeEventListener("keydown", onKeyDown, true);
      container.removeEventListener("paste", onPasteCapture, true);
      container.removeEventListener("input", touch, true);
      container.removeEventListener("change", touch, true);
      document.removeEventListener("mousedown", onDocMouseDown, true);
      if (!api.isDestroyed()) {
        api.removeEventListener("cellEditingStarted", onEditingStarted);
        api.removeEventListener("cellEditingStopped", onEditingStopped);
        api.removeEventListener("cellFocused", onCellFocused);
        api.removeEventListener("sortChanged", onLayoutChanged);
        api.removeEventListener("filterChanged", onLayoutChanged);
        api.removeEventListener("displayedColumnsChanged", onColumnsChanged);
        api.removeEventListener("modelUpdated", onModelUpdated);
      }
      sink?.remove();
      sink = null;
      actionsRef.current = null;
      // 꺼지면(설정 메뉴 「엑셀식 칸 선택」) 칠한 범위를 지운다 — 칠하기 규칙은 열 정의에 그대로 남아 범위가 없으면 false 다.
      const painted = paintRef.current;
      paintRef.current = null;
      anchorRef.current = null;
      endRef.current = null;
      if (painted && !api.isDestroyed()) api.refreshCells({ columns: [...painted.cols] });
    };
  }, [enabled, gridReady, gridRef, containerRef, rowNumberColId, rowDragField]);

  // 칠하기 규칙은 켜짐과 무관하게 늘 같은 함수다 — 설정 메뉴에서 켜고 끌 때 열 정의가 바뀌면 ag-grid 가 컬럼 상태(순서·너비)를 정의값으로 되돌린다.
  return { rangeCellRule, actionsRef };
}
