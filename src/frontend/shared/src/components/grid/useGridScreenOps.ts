"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useRef, type RefObject } from "react";
import type { AgGridReact } from "ag-grid-react";
import type { CellValueChangedEvent, Column, GridApi, IRowNode } from "ag-grid-community";
import { useTabPage } from "../../portal-shell/tab-page-context";
import { screenOpsKey } from "../../screen-ops/hooks";
import { sameCellValue } from "../../screen-ops/session";
import { screenOpsStore } from "../../screen-ops/store";
import type { ScreenColumn, ScreenGridHandle } from "../../screen-ops/types";
import { GRID_TEMP_ID_FIELD } from "./GridPanel";
import { columnCaption, type useGridMdm } from "./grid-mdm";
import { readCellText, selectOptionsOf } from "./grid-cell-text";
import type { GridColumn } from "./grid-types";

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
  /** 밖에서 값을 넣을 수 있는가(prop `acceptScreenApply`). */
  acceptValues: boolean;
  mdm: ReturnType<typeof useGridMdm>;
}

/** 숨기지 않은 잎 열. */
function leafColumns(columns: GridColumn[], out: GridColumn[] = []): GridColumn[] {
  for (const c of columns) {
    if (c.children && c.children.length > 0) leafColumns(c.children, out);
    else if (!c.hide) out.push(c);
  }
  return out;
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
 * AgDataGrid 를 화면 조작 등록소(screen-ops)에 올린다. 포털 탭 밖과 대화 상자 안은 올리지 않는다. 상태·구독이 없어 렌더를 일으키지 않는다.
 * 행은 지금 보이는 것(그리드 필터 적용, 고정 행 제외)만 낸다. 값 넣기는 `acceptValues` 이고 보이는 행·보이는 열·편집 가능한 칸일 때만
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
    if (!key || containerRef.current?.closest('[role="dialog"]')) return undefined;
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
    const handle: ScreenGridHandle = {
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
        return leafColumns(columns).map((c) => {
          const info = mdm?.infoByKey.get(c.key)?.column;
          const meaning = info?.description;
          return {
            key: c.key,
            label: columnCaption(c, mdm) || c.key,
            type: c.type,
            editable: typeof c.editable === "function" ? true : !!c.editable,
            options: optionsOf(c),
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
          // 아직 키가 없는 새 행 등 — 값을 넣을 때 쓸 행 이름을 따로 준다.
          if (node.id != null && (src[GRID_TEMP_ID_FIELD] || String(src[rowKey] ?? "") !== node.id)) out.__key = node.id;
          const edited = editedFields(node);
          if (edited.length > 0) out.__edited = edited;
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
      editedCount() {
        const a = api();
        if (!a) return 0;
        let n = 0;
        for (const id of originalsRef.current.keys()) {
          const node = a.getRowNode(id);
          if (node?.data) n += editedFields(node).length;
        }
        return n;
      },
      acceptsValues: () => optsRef.current.acceptValues,
      checkCell(rowKey, column, value) {
        const a = api();
        if (!a) return { ok: false, reason: "목록이 닫혔습니다." };
        if (!optsRef.current.acceptValues) return { ok: false, reason: "이 목록에는 값을 넣을 수 없습니다." };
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
        if (!a || !optsRef.current.acceptValues || optsRef.current.loading) return false;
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
    };
    return screenOpsStore.registerGrid(key, owner, handle);
  }, [key, owner, gridRef, containerRef]);

  return recordEdit;
}
