"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useRef, type RefObject } from "react";
import type { AgGridReact } from "ag-grid-react";
import type { CellValueChangedEvent, Column, ColumnState, GridApi, IRowNode } from "ag-grid-community";
import { useTabPage } from "../../portal-shell/tab-page-context";
import { dialogLayer, dialogTitle, SCREEN_WINDOW_ATTR, screenWindowTitle } from "../../screen-ops/auto-form";
import { screenOpsKey } from "../../screen-ops/hooks";
import { placeRows } from "../../screen-ops/row-order";
import { sameCellValue } from "../../screen-ops/session";
import { screenOpsStore } from "../../screen-ops/store";
import type { ScreenArrangeResult, ScreenColumn, ScreenDropResult, ScreenGridHandle, ScreenRowPlace } from "../../screen-ops/types";
import type { GridPanelGridControls } from "./grid-panel-context";
import { createGridScreenMenu } from "./grid-screen-menu";
import { ROW_STATUS } from "./useGridDataManager";
import { displayedRowKeys } from "./row-cursor";
import { columnCaption, type useGridMdm } from "./grid-mdm";
import { readCellText, selectOptionsOf } from "./grid-cell-text";
import type { GridColumn, GridRowDropZone } from "./grid-types";

export interface UseGridScreenOpsOptions {
  gridRef: RefObject<AgGridReact | null>;
  containerRef: RefObject<HTMLElement | null>;
  gridId: string | undefined;
  /** 그리드 이름 — 글자 또는 글자를 주는 함수(GridPanel 제목). 글자가 아니면 빈 이름. */
  title: unknown;
  columns: GridColumn[];
  data: Record<string, unknown>[];
  rowKey: string;
  loading: boolean;
  /** 밖에서 값을 넣을 수 있는가. 부를 때마다 본다. */
  acceptValues: () => boolean;
  mdm: ReturnType<typeof useGridMdm>;
  /** 열 상태를 개인화에 적용한다(사람이 바꾼 것처럼 저장). 개인화가 꺼져 있으면 false — 그리드에 바로 적용한다. */
  applyColumns: (state: ColumnState[]) => boolean;
  /** 설정 메뉴 명령. 설정 메뉴가 없는 그리드는 null. */
  getControls: () => GridPanelGridControls | null;
  /** 숨길 수 없는 열. */
  getLocked: () => ReadonlySet<string>;
  /** 쪽으로 나눠 받는 목록인가. */
  getPaged: () => boolean;
  /** 체크 칸이 있는 그리드인가(prop `selectable`). */
  selectable?: boolean;
  /** 여러 행을 함께 체크할 수 있는가(prop `multiSelect`). */
  multiSelect?: boolean;
  /** 행을 누른 것과 같은 일(체크·포커스는 건드리지 않는다). 행을 눌러 여는 그리드가 아니면 없다. */
  openRow?: (row: Record<string, unknown>) => void;
  /** 행을 더블클릭한 것과 같은 일(prop `onRowDoubleClick`). 더블클릭 처리가 없거나 화면이 `aiDoubleClick: "never"` 로 막았으면 없다. */
  doubleClickRow?: (row: Record<string, unknown>) => void;
  /** 행 순서를 바꾸는 화면 함수(prop `onRowOrderChange`). 없으면 AI 가 순서를 바꿀 수 없다. */
  onRowOrderChange?: (orderedKeys: (string | number)[]) => void;
  /** 그리드 밖 놓을 자리(prop `rowDropZones`). `onDropToNode` 가 있는 자리만 AI 가 쓴다. */
  dropZones?: GridRowDropZone[];
  /** 행마다 끌 수 있는가(prop `isRowDraggable`). 없으면 모두 끌 수 있다. */
  isRowDraggable?: (row: Record<string, unknown>) => boolean;
}

/** 숨기지 않은 잎 열. */
function leafColumns(columns: GridColumn[], out: GridColumn[] = []): GridColumn[] {
  for (const c of columns) {
    if (c.children && c.children.length > 0) leafColumns(c.children, out);
    else if (!c.hide) out.push(c);
  }
  return out;
}

/**
 * AI 가 이 그리드에 값을 넣을 수 있는가. prop `acceptScreenApply` 를 주면 그대로 따른다.
 * 안 주면 「자동」 — 편집 가능한 잎 열이 있으면 받는다(그리드 설정 「자동 저장」은 열 배치 저장이라 무관).
 */
export function gridAcceptsValues(explicit: boolean | undefined, columns: GridColumn[]): boolean {
  if (explicit !== undefined) return explicit;
  return leafColumns(columns).some((c) => !!c.editable);
}

/**
 * 저장하지 않은 행 단위 변경(추가·수정·지움 표시)이 있는 행인가 — 화면이 칸 편집 없이 행을 바꾼 경우(폴더로 옮기기 등).
 * useGridDataManager 의 `nativeeditor_status` 와 useRowStateManager 의 `_rowState` 를 둘 다 본다(useGridEditing 과 같음).
 */
function rowStatusChanged(row: Record<string, unknown>): boolean {
  return rowChangeKind(row) !== null;
}

/** 행 상태가 말하는 변경 — 추가·바뀜·지움. 바뀌지 않았으면 null. */
function rowChangeKind(row: Record<string, unknown>): "inserted" | "updated" | "deleted" | null {
  const st = row.nativeeditor_status;
  const rs = row._rowState;
  if (st === ROW_STATUS.DELETED || rs === "deleted") return "deleted";
  if (st === ROW_STATUS.INSERTED || rs === "added" || rs === "copied") return "inserted";
  if (st === ROW_STATUS.UPDATED || rs === "modified") return "updated";
  return null;
}

/** 격리 실행 자리로 넘길 수 있는 값만 남긴다. */
function plainValue(v: unknown): unknown {
  if (v === null || typeof v === "string" || typeof v === "number" || typeof v === "boolean") return v;
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v.toISOString();
  if (Array.isArray(v)) return v.map(plainValue);
  return undefined;
}

function optionsOf(c: GridColumn): ScreenColumn["options"] {
  const labels = c.cellEditorValueLabels;
  const values = c.cellEditorValues ?? (labels ? Object.keys(labels) : undefined);
  return values?.map((value) => ({ value, label: labels?.[value] ?? value }));
}

/**
 * AgDataGrid 를 화면 조작 등록소(screen-ops)에 올린다. 포털 탭 밖과 모달이 아닌 대화 상자(펼친 목록 등) 안은 올리지 않는다. 상태·구독이 없어 렌더를 일으키지 않는다.
 * 모달 창(공통 Modal) 안 목록은 창이 열린 동안 올라온다 — `layers()`·`place()` 로 그 창을 알린다. 창이 열린 동안 뒤 화면 목록은 고칠 수 없다(session 이 막는다).
 * 행은 지금 보이는 것(그리드 필터 적용, 고정 행 제외)만 낸다. 값 넣기는 `acceptValues()` 이고 보이는 행·보이는 열·편집 가능한 칸일 때만
 * `setDataValue` 로 한다 — 사용자가 칸을 고친 것과 같은 `cellValueChanged` 경로가 그대로 돈다.
 * 돌려주는 함수는 칸이 바뀔 때마다 부른다(저장 전에 고친 칸을 세려고 처음 값을 적는다).
 */
export function useGridScreenOps(opts: UseGridScreenOpsOptions): (event: CellValueChangedEvent) => void {
  const { gridRef, containerRef, data, loading } = opts;
  const { tabId, pageId } = useTabPage();
  const owner = useId();
  const key = screenOpsKey(tabId, pageId);
  const optsRef = useRef(opts);
  optsRef.current = opts;
  const versionRef = useRef(0);
  /** 행 id → (열 → 처음 값). */
  const originalsRef = useRef(new Map<string, Map<string, unknown>>());

  useLayoutEffect(() => {
    versionRef.current += 1;
  }, [data]);

  /**
   * 행 키 → 저장 전 변경이 없던 때의 행 객체. 화면이 칸 편집 없이 행을 새 객체로 바꾼 변경(메뉴 폴더 옮기기·번호 다시 매김)의
   * 바뀐 칸을 견줄 때 쓴다(13g A4). 지금 행에 없는 키는 버린다.
   */
  const cleanRowsRef = useRef(new Map<string, Record<string, unknown>>());
  useLayoutEffect(() => {
    const { rowKey } = optsRef.current;
    const before = cleanRowsRef.current;
    const next = new Map<string, Record<string, unknown>>();
    for (const r of data ?? []) {
      const id = String(r[rowKey] ?? "");
      const clean = rowChangeKind(r) === null ? r : before.get(id);
      if (clean) next.set(id, clean);
    }
    cleanRowsRef.current = next;
  }, [data]);

  // 조회가 끝났다(loading 이 꺼짐) — 새로 받은 행이므로 고친 칸 기록을 지운다.
  const wasLoadingRef = useRef(loading);
  useLayoutEffect(() => {
    if (wasLoadingRef.current && !loading) originalsRef.current.clear();
    wasLoadingRef.current = loading;
  }, [loading]);

  const recordEdit = useCallback((event: CellValueChangedEvent) => {
    const field = event.colDef.field;
    const id = event.node.id;
    if (!field || id == null || event.node.rowPinned) return;
    let cells = originalsRef.current.get(id);
    if (!cells) originalsRef.current.set(id, (cells = new Map()));
    if (!cells.has(field)) cells.set(field, event.oldValue);
    else if (sameCellValue(cells.get(field), event.newValue)) cells.delete(field);
    if (cells.size === 0) originalsRef.current.delete(id);
  }, []);

  useEffect(() => {
    const dialog = containerRef.current?.closest('[role="dialog"]');
    // 모달이 아닌 대화 상자(펼친 목록 등) 안은 올리지 않는다 — 화면이 띄운 떠 있는 창(FloatingPanel) 안 목록은 화면 것이라 올린다.
    const screenWindow = !!dialog?.closest(`[${SCREEN_WINDOW_ATTR}]`);
    if (!key || (dialog && dialog.getAttribute("aria-modal") !== "true" && !screenWindow)) return undefined;
    const api = (): GridApi | null => {
      const a = gridRef.current?.api;
      return a && !a.isDestroyed() ? a : null;
    };
    const columnOf = (a: GridApi, field: string): Column | null =>
      (a.getColumns() ?? []).find((c) => c.getColDef().field === field && c.isVisible()) ?? null;
    /** 지금 보이는 행. */
    const nodeOf = (a: GridApi, rowKey: string): IRowNode | null => {
      const node = a.getRowNode(rowKey);
      return node?.data && !node.rowPinned && node.displayed && node.rowIndex != null ? node : null;
    };
    const editedFields = (node: IRowNode): string[] => {
      const cells = node.id == null ? undefined : originalsRef.current.get(node.id);
      if (!cells) return [];
      const row = node.data as Record<string, unknown>;
      return [...cells].filter(([f, before]) => !sameCellValue(before, row[f])).map(([f]) => f);
    };
    const fail = (reason: string): ScreenArrangeResult => ({ ok: false, reason });
    const applyState = (a: GridApi, state: ColumnState[]) => {
      if (!optsRef.current.applyColumns(state)) a.applyColumnState({ state, applyOrder: true });
    };
    const menu = createGridScreenMenu({
      api,
      controls: () => optsRef.current.getControls() ?? {},
      locked: () => optsRef.current.getLocked(),
      paged: () => optsRef.current.getPaged(),
      applyState,
    });
    /** AI 가 행을 놓을 수 있는 자리 — `onDropToNode` 가 있는 자리. */
    const nodeDropZones = () => (optsRef.current.dropZones ?? []).filter((z) => z.onDropToNode);
    /** 행을 끌어 트리 노드에 놓은 것과 같다. 사람이 끌 수 없는 행이 하나라도 있으면 아무것도 옮기지 않는다. */
    const dropRows = async (rowKeys: readonly string[], nodeId: string, treeId?: string): Promise<ScreenDropResult> => {
      const a = api();
      const zones = nodeDropZones();
      const zone = treeId === undefined ? zones[0] : zones.find((z) => z.treeId === treeId);
      const drop = zone?.onDropToNode;
      if (!a) return fail("목록이 닫혔습니다.");
      if (zones.length === 0) return fail("트리 폴더로 옮길 수 없는 목록입니다.");
      if (!drop) return fail(`없는 트리입니다: ${String(treeId)}. 쓸 수 있는 트리: ${zones.flatMap((z) => (z.treeId ? [z.treeId] : [])).join(", ") || "없음"}`);
      if (optsRef.current.loading) return fail("조회 중인 목록입니다.");
      const rows: Record<string, unknown>[] = [];
      for (const k of rowKeys) {
        const node = nodeOf(a, k);
        if (!node) return fail(`없는 행이거나 지금 보이지 않는 행입니다: ${k}.`);
        const row = node.data as Record<string, unknown>;
        if (optsRef.current.isRowDraggable && !optsRef.current.isRowDraggable(row)) return fail(`옮길 수 없는 행입니다: ${k}.`);
        rows.push(row);
      }
      let moved: void | number;
      try {
        moved = await drop(rows, nodeId);
      } catch (e) {
        return fail(e instanceof Error && e.message ? e.message : "화면이 놓기를 받지 않았습니다.");
      }
      return typeof moved === "number" ? { ok: true, rowCount: moved } : { ok: true };
    };
    const handle: ScreenGridHandle = {
      el: () => containerRef.current,
      layers: () => dialogLayer(containerRef.current),
      place: () => dialogTitle(containerRef.current) || screenWindowTitle(containerRef.current),
      get menu() {
        return optsRef.current.getControls() ? menu : undefined;
      },
      get dropRows() {
        return nodeDropZones().length > 0 ? dropRows : undefined;
      },
      dropTo() {
        return (optsRef.current.dropZones ?? []).flatMap((z) => (z.onDropToNode && z.treeId ? [z.treeId] : []));
      },
      get gridId() {
        return optsRef.current.gridId ?? "main";
      },
      get rowKey() {
        return optsRef.current.rowKey;
      },
      title() {
        const t = optsRef.current.title;
        const v: unknown = typeof t === "function" ? (t as () => unknown)() : t;
        return typeof v === "string" ? v : "";
      },
      columns() {
        const { columns, mdm } = optsRef.current;
        const shown = new Map<string, { at: number; sort: "asc" | "desc" | undefined; pinned: "left" | "right" | undefined }>();
        (api()?.getAllDisplayedColumns() ?? []).forEach((c, at) => {
          const field = c.getColDef().field;
          const sort = c.getSort();
          if (field) shown.set(field, { at, sort: sort === "asc" || sort === "desc" ? sort : undefined, pinned: c.getPinned() === "left" ? "left" : c.getPinned() === "right" ? "right" : undefined });
        });
        const at = (c: GridColumn) => shown.get(c.key)?.at ?? Number.MAX_SAFE_INTEGER;
        const ordered = leafColumns(columns).sort((x, y) => at(x) - at(y));
        return ordered.map((c) => {
          const info = mdm?.infoByKey.get(c.key)?.column;
          const meaning = info?.description;
          return {
            key: c.key,
            label: columnCaption(c, mdm) || c.key,
            type: c.type,
            editable: typeof c.editable === "function" ? true : !!c.editable,
            options: optionsOf(c),
            sort: shown.get(c.key)?.sort,
            hidden: shown.size > 0 && !shown.has(c.key) ? true : undefined,
            pinned: shown.get(c.key)?.pinned,
            meaning: typeof meaning === "string" && meaning && !meaning.includes("<") ? meaning.slice(0, 200) : undefined,
          };
        });
      },
      rows() {
        const a = api();
        if (!a) return { rows: [], hidden: 0 };
        const fields = leafColumns(optsRef.current.columns).map((c) => c.key);
        const { rowKey } = optsRef.current;
        if (!fields.includes(rowKey)) fields.push(rowKey);
        const rows: Record<string, unknown>[] = [];
        let total = 0;
        a.forEachNode((n) => {
          if (n.data) total += 1;
        });
        a.forEachNodeAfterFilterAndSort((node) => {
          const src = node.data as Record<string, unknown> | undefined;
          if (!src) return;
          const out: Record<string, unknown> = {};
          for (const f of fields) {
            const v = plainValue(src[f]);
            if (v !== undefined) out[f] = v;
          }
          // 행 키 — 그리드 행 이름(node.id)을 늘 준다. 키 칸이 빈 새 행도 openRow·checkRows·fillCell 이 이 값을 받는다(13h 고침 1회 #5).
          if (node.id != null) out.__key = node.id;
          // 저장 전 행 상태(추가·바뀜·지움) — 칸은 그대로인 셔틀·행추가 행도 확인 카드에 이름으로 싣는다.
          const status = rowChangeKind(src);
          // 고친 칸 — 칸 편집으로 고친 것과, 화면이 행을 새 객체로 바꿔 처음 값과 달라진 칸(폴더 옮기기 등, 13g A4).
          const cells = editedFields(node);
          const base = status === "updated" ? cleanRowsRef.current.get(String(src[rowKey] ?? "")) : undefined;
          const replaced = base && base !== src ? fields.filter((f) => f !== rowKey && !cells.includes(f) && !sameCellValue(base[f], src[f])) : [];
          const edited = [...cells, ...replaced];
          if (edited.length > 0) {
            out.__edited = edited;
            // 고친 칸의 처음 값 — 확인 카드가 「이전 → 새」 로 보인다(13h H3a). 칸 편집은 처음 값, 바뀐 행은 변경 전 행의 값.
            const was = node.id == null ? undefined : originalsRef.current.get(node.id);
            out.__was = Object.fromEntries(edited.map((f) => [f, plainValue(was?.has(f) ? was.get(f) : base?.[f]) ?? null]));
          }
          if (status) out.__status = status;
          // 지움 표시 행 — 저장 전이라 목록에 남는다(회색 줄). 행 수로는 알 수 없어 따로 단다(13i I2).
          if (status === "deleted") out.__deleted = true;
          if (node.isSelected()) out.__checked = true;
          rows.push(out);
        });
        return { rows, hidden: total - rows.length };
      },
      rowCount() {
        const a = api();
        if (!a) return 0;
        let n = 0;
        a.forEachNodeAfterFilter((node) => {
          if (node.data) n += 1;
        });
        return n;
      },
      loading: () => optsRef.current.loading,
      version: () => versionRef.current,
      /** 고친 칸 수 + 칸은 그대로지만 행 상태가 바뀐 행 수(행마다 한 번만 센다). */
      editedCount() {
        const a = api();
        if (!a) return 0;
        let n = 0;
        a.forEachNode((node) => {
          const row = node.data as Record<string, unknown> | undefined;
          if (!row) return;
          const cells = editedFields(node).length;
          n += cells > 0 ? cells : rowStatusChanged(row) ? 1 : 0;
        });
        return n;
      },
      /** 저장 전 변경을 행마다 한 번 센다. 걸러져 숨은 행도 센다(저장은 숨은 행도 쓴다). */
      changes() {
        const out = { cellRows: 0, inserted: 0, updated: 0, deleted: 0, hidden: 0 };
        const a = api();
        if (!a) return out;
        const shown = new Set<string>();
        a.forEachNodeAfterFilter((node) => {
          if (node.data && node.id != null) shown.add(node.id);
        });
        a.forEachNode((node) => {
          const row = node.data as Record<string, unknown> | undefined;
          if (!row) return;
          const cells = editedFields(node).length > 0;
          const kind = rowChangeKind(row) ?? (cells ? "updated" : null);
          if (!kind) return;
          out[kind] += 1;
          if (cells) out.cellRows += 1;
          if (node.id == null || !shown.has(node.id)) out.hidden += 1;
        });
        return out;
      },
      acceptsValues: () => optsRef.current.acceptValues(),
      checkCell(rowKey, column, value) {
        const a = api();
        if (!a) return { ok: false, reason: "목록이 닫혔습니다." };
        if (!optsRef.current.acceptValues()) return { ok: false, reason: "이 목록에는 값을 넣을 수 없습니다." };
        if (optsRef.current.loading) return { ok: false, reason: "조회 중인 목록입니다." };
        const node = nodeOf(a, rowKey);
        if (!node) return { ok: false, reason: "없는 행이거나 지금 보이지 않는 행입니다." };
        const col = columnOf(a, column);
        if (!col) {
          const can = leafColumns(optsRef.current.columns).filter((c) => c.editable);
          const list = can.slice(0, 30).map((c) => `${c.key}(${columnCaption(c, optsRef.current.mdm) || c.key})`);
          return { ok: false, reason: `없는 열이거나 숨긴 열입니다. 값을 넣을 수 있는 열: ${list.join(", ") || "없음"}` };
        }
        if (!col.isCellEditable(node)) return { ok: false, reason: "고칠 수 없는 칸입니다." };
        const read = readCellText(a, node, col, value === null || value === "" ? null : String(value));
        if (!read.ok) {
          const list = selectOptionsOf(a, node, col);
          return { ok: false, reason: list ? `고를 수 있는 값: ${list.slice(0, 30).map((o) => `${o.value}${o.label && o.label !== o.value ? `(${o.label})` : ""}`).join(", ")}` : "칸의 형식에 맞지 않는 값입니다." };
        }
        const spec = leafColumns(optsRef.current.columns).find((c) => c.key === column);
        return {
          ok: true,
          before: a.getCellValue({ rowNode: node, colKey: col }),
          after: read.value,
          columnLabel: spec ? columnCaption(spec, optsRef.current.mdm) || column : column,
        };
      },
      setCell(rowKey, column, value) {
        const a = api();
        if (!a || !optsRef.current.acceptValues() || optsRef.current.loading) return false;
        const node = nodeOf(a, rowKey);
        const col = columnOf(a, column);
        if (!node || !col || !col.isCellEditable(node)) return false;
        try {
          return node.setDataValue(col, value) !== false;
        } catch {
          return false;
        }
      },
      getCell(rowKey, column) {
        const a = api();
        const node = a?.getRowNode(rowKey);
        const col = a && columnOf(a, column);
        return a && node && col ? a.getCellValue({ rowNode: node, colKey: col }) : undefined;
      },
      // 행을 눌러 여는 목록이 아니면 없다 — 더블클릭 앞의 누르기(session.doubleClickRow)도 이것으로 가른다.
      get openRow() {
        if (!optsRef.current.openRow) return undefined;
        return (rowKey: string): ScreenArrangeResult => {
          const { openRow } = optsRef.current;
          const a = api();
          if (!a || !openRow) return fail("행을 눌러 여는 목록이 아닙니다.");
          const node = nodeOf(a, rowKey);
          if (!node) return fail("없는 행이거나 지금 보이지 않는 행입니다.");
          a.ensureIndexVisible(node.rowIndex as number);
          openRow(node.data as Record<string, unknown>);
          return { ok: true };
        };
      },
      get doubleClickRow() {
        if (!optsRef.current.doubleClickRow) return undefined;
        return (rowKey: string): ScreenArrangeResult => {
          const run = optsRef.current.doubleClickRow;
          const a = api();
          if (!a || !run) return fail("행을 더블클릭해 일하는 목록이 아닙니다.");
          if (optsRef.current.loading) return fail("조회 중인 목록입니다.");
          const node = nodeOf(a, rowKey);
          if (!node) return fail("없는 행이거나 지금 보이지 않는 행입니다.");
          a.ensureIndexVisible(node.rowIndex as number);
          // 사람이 더블클릭할 때와 같이 행 데이터를 그대로 넘긴다(row-cursor 의 onRowDoubleClicked 와 같음).
          run(node.data as Record<string, unknown>);
          return { ok: true };
        };
      },
      get moveRows() {
        if (!optsRef.current.onRowOrderChange) return undefined;
        return (keys: readonly string[], place: ScreenRowPlace): ScreenArrangeResult => {
          const a = api();
          const onChange = optsRef.current.onRowOrderChange;
          if (!a || !onChange) return fail("행 순서를 바꿀 수 없는 목록입니다.");
          // 걸러 보는 중이면 보이는 행 키만 넘어가 숨은 행이 엉킨다 — 사람 끌기도 걸러 보는 동안은 막혀 있다.
          let total = 0;
          a.forEachNode((n) => {
            if (n.data && !n.rowPinned) total += 1;
          });
          if (a.isAnyFilterPresent() || a.getDisplayedRowCount() < total) return fail("걸러 보기를 풀고 순서를 바꾸세요.");
          // 지금 보이는 순서(rows() 와 같은 필터·정렬 뒤 순서). 키는 행 이름(node.id), 화면에는 onRowOrderChange 가 쓰는 키로 돌려준다.
          const ids: string[] = [];
          a.forEachNodeAfterFilterAndSort((n) => {
            if (n.data && n.id != null && !n.rowPinned) ids.push(n.id);
          });
          const cbKeys = new Map<string, string | number>();
          const shownKeys = displayedRowKeys(a, optsRef.current.rowKey);
          for (let i = 0; i < ids.length && i < shownKeys.length; i += 1) cbKeys.set(ids[i], shownKeys[i]);
          const r = placeRows(ids, keys, place);
          if (!r.ok) return r;
          if (r.order.every((k, i) => k === ids[i])) return { ok: true };
          onChange(r.order.map((k) => cbKeys.get(k) ?? k));
          return { ok: true };
        };
      },
      get checkedHidden() {
        if (!optsRef.current.selectable) return undefined;
        return () => (api()?.getSelectedNodes() ?? []).filter((n) => !(n.displayed && n.rowIndex != null)).length;
      },
      get checkRows() {
        if (!optsRef.current.selectable) return undefined;
        return (keys: readonly string[], on: boolean, only?: boolean): ScreenArrangeResult => {
          const a = api();
          if (!a) return fail("목록이 닫혔습니다.");
          if (only && !on) return fail("only 는 체크할 때만 씁니다.");
          const nodes: IRowNode[] = [];
          for (const k of keys) {
            const node = nodeOf(a, k);
            if (!node) return fail(`없는 행이거나 지금 보이지 않는 행입니다: ${k}.`);
            if (on && node.selectable === false) return fail(`체크할 수 없는 행입니다: ${k}.`);
            nodes.push(node);
          }
          if (on && nodes.length > 1 && !optsRef.current.multiSelect) return fail("한 행만 체크할 수 있는 목록입니다.");
          // 체크 칸을 누른 것과 같이 ag-grid 선택을 바꾼다 — selectionChanged → 그리드의 onRowSelect 가 그대로 돈다.
          if (only) {
            const keep = new Set(nodes);
            const others = a.getSelectedNodes().filter((n) => !keep.has(n));
            if (others.length > 0) a.setNodesSelected({ nodes: others, newValue: false, source: "api" });
          }
          a.setNodesSelected({ nodes, newValue: on, source: "api" });
          return { ok: true };
        };
      },
      setSort(sort) {
        const a = api();
        if (!a) return fail("목록이 닫혔습니다.");
        const order = new Map<string, { dir: "asc" | "desc"; index: number }>();
        for (const [index, s] of sort.entries()) {
          const col = columnOf(a, s.column);
          if (!col) return fail(`없는 열이거나 숨긴 열입니다: ${s.column}.`);
          if (!col.isSortable()) return fail(`정렬할 수 없는 열입니다: ${s.column}.`);
          order.set(col.getColId(), { dir: s.dir, index });
        }
        applyState(a, a.getColumnState().map(({ colId }) => ({ colId, sort: order.get(colId)?.dir ?? null, sortIndex: order.get(colId)?.index ?? null })));
        return { ok: true };
      },
      moveColumns(keys, place) {
        const a = api();
        if (!a) return fail("목록이 닫혔습니다.");
        const moving: Column[] = [];
        for (const k of keys) {
          const col = columnOf(a, k);
          if (!col) return fail(`없는 열이거나 숨긴 열입니다: ${k}.`);
          const def = col.getColDef();
          if (def.suppressMovable || def.lockPosition) return fail(`옮길 수 없는 열입니다: ${k}.`);
          moving.push(col);
        }
        // 고정한 열은 고정한 묶음 안에서만 자리가 바뀐다.
        const pinned = moving[0].getPinned() ?? null;
        if (moving.some((c) => (c.getPinned() ?? null) !== pinned)) return fail("왼쪽·오른쪽에 고정한 열과 고정하지 않은 열은 함께 옮길 수 없습니다.");
        const ids = a.getAllGridColumns();
        const rest = ids.filter((c) => !moving.includes(c));
        // 화면이 자리를 잠근 열(번호·선택 칸 등)은 넘지 않는다.
        const fixed = (c: Column) => !c.getColDef().field || !!c.getColDef().lockPosition || (c.getPinned() ?? null) !== pinned;
        let index: number;
        if (place === "first") {
          index = rest.findIndex((c) => !fixed(c));
          if (index < 0) index = rest.length;
        } else if (place === "last") {
          index = rest.reduce((last, c, i) => (fixed(c) ? last : i + 1), rest.length);
        } else {
          const name = "before" in place ? place.before : place.after;
          const base = columnOf(a, name);
          if (!base) return fail(`없는 열이거나 숨긴 열입니다: ${name}.`);
          if ((base.getPinned() ?? null) !== pinned) return fail(`고정 여부가 다른 열 옆에는 놓을 수 없습니다: ${name}.`);
          index = rest.indexOf(base) + ("after" in place ? 1 : 0);
        }
        const before = ids.map((c) => ({ colId: c.getColId() }));
        const want = [...rest.slice(0, index), ...moving, ...rest.slice(index)].map((c) => c.getColId());
        // 열 묶음을 가르는 자리는 ag-grid 가 받지 않는다 — 저장하기 전에 확인한다.
        a.applyColumnState({ state: want.map((colId) => ({ colId })), applyOrder: true });
        if (a.getAllGridColumns().some((c, i) => c.getColId() !== want[i])) {
          a.applyColumnState({ state: before, applyOrder: true });
          return fail("묶인 열을 가르거나 잠긴 자리라서 옮길 수 없습니다.");
        }
        optsRef.current.applyColumns(want.map((colId) => ({ colId })));
        return { ok: true };
      },
    };
    return screenOpsStore.registerGrid(key, owner, handle);
  }, [key, owner, gridRef, containerRef]);

  return recordEdit;
}
