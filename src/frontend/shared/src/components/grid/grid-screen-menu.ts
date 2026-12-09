import type { Column, ColumnState, GridApi } from "ag-grid-community";
import type { ScreenArrangeResult, ScreenGridMenu, ScreenGridMenuRunResult } from "../../screen-ops/types";
import type { GridPanelGridControls } from "./grid-panel-context";

const FILTER_WAIT_MS = 1_500;
const STEP_MS = 25;
const WIDTH_MIN = 30;
const WIDTH_MAX = 1_000;
const TEXT_OPS = ["contains", "notContains", "equals", "notEqual", "startsWith", "endsWith", "blank", "notBlank"];
const NUMBER_OPS = ["equals", "notEqual", "lessThan", "lessThanOrEqual", "greaterThan", "greaterThanOrEqual", "inRange", "blank", "notBlank"];

const fail = (reason: string): ScreenArrangeResult => ({ ok: false, reason });
const OK: ScreenArrangeResult = { ok: true };
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const keysOf = (v: unknown): string[] | null => {
  const list: unknown = typeof v === "string" ? [v] : v;
  return Array.isArray(list) && list.length > 0 && list.every((k) => typeof k === "string") ? (list as string[]) : null;
};

export interface GridScreenMenuDeps {
  api: () => GridApi | null;
  controls: () => GridPanelGridControls;
  /** 숨길 수 없는 열의 colId. */
  locked: () => ReadonlySet<string>;
  /** 쪽으로 나눠 받는 목록인가(GridPanel `serverPaged`). */
  paged: () => boolean;
  /** 사람이 바꾼 것처럼 적용한다(개인 설정 저장 포함). */
  applyState: (api: GridApi, state: ColumnState[]) => void;
}

/** 그리드 설정 메뉴·오른쪽 클릭 메뉴의 명령 — 사람이 메뉴를 누른 것과 같은 길로만 한다. 화면 조작 등록소가 쓴다. */
export function createGridScreenMenu({ api, controls, locked, paged, applyState }: GridScreenMenuDeps): ScreenGridMenu {
  const find = (a: GridApi, key: string): Column | null => (a.getColumns() ?? []).find((c) => c.getColDef().field === key) ?? null;

  /** 열 이름들을 열로 바꾸고 하나씩 상태를 만든다. 하나라도 없거나 안 되면 아무것도 바꾸지 않는다. */
  const change = (a: GridApi, value: unknown, make: (c: Column) => Partial<ColumnState> | string): ScreenArrangeResult => {
    const keys = keysOf(value);
    if (!keys) return fail("열의 key 를 글자나 배열로 적으세요.");
    const next = new Map<string, Partial<ColumnState>>();
    for (const k of keys) {
      const c = find(a, k);
      if (!c) return fail(`없는 열입니다: ${k}.`);
      const s = make(c);
      if (typeof s === "string") return fail(s);
      next.set(c.getColId(), s);
    }
    applyState(a, a.getColumnState().map(({ colId }) => ({ colId, ...next.get(colId) })));
    return OK;
  };

  const runs: Record<string, { can: (c: GridPanelGridControls) => boolean; run: (a: GridApi, c: GridPanelGridControls, arg: unknown) => ScreenGridMenuRunResult | Promise<ScreenGridMenuRunResult> }> = {
    excel: {
      can: (c) => !!c.exportExcel,
      // 인자가 있으면 엑셀 작업 지시서(피벗·필터·수식, utils/excel-work) — 틀리면 파일을 만들지 않고 까닭을 돌려준다.
      async run(_a, c, arg) {
        if (c.canExportExcel && !c.canExportExcel()) return fail("내보낼 행이 없습니다. 먼저 조회하세요.");
        if (arg === undefined || arg === null) {
          c.exportExcel?.();
          return OK;
        }
        if (!isRecord(arg)) return fail("엑셀 작업 지시서는 {formulas, filters, sort, totalRow, pivots} 모양의 객체로 적으세요.");
        const r = await c.exportExcel?.(arg);
        if (!r) return OK;
        return r.ok ? { ok: true, work: r.summary } : fail(r.reason);
      },
    },
    hideColumns: {
      can: () => true,
      run(a, _c, arg) {
        const keys = keysOf(arg) ?? [];
        const left = (a.getColumns() ?? []).filter((c) => c.isVisible() && c.getColDef().field && !keys.includes(String(c.getColDef().field)));
        if (left.length === 0) return fail("모든 열을 숨길 수는 없습니다.");
        return change(a, arg, (c) => (locked().has(c.getColId()) ? `숨길 수 없는 열입니다: ${c.getColDef().field}.` : { hide: true }));
      },
    },
    showColumns: {
      can: () => true,
      run: (a, _c, arg) => change(a, arg, (c) => (c.getColDef().hide && !c.isVisible() ? `화면이 숨겨 둔 내부 열입니다: ${c.getColDef().field}.` : { hide: false })),
    },
    pinLeft: { can: () => true, run: (a, _c, arg) => change(a, arg, (c) => (c.getColDef().lockPinned ? `고정을 바꿀 수 없는 열입니다: ${c.getColDef().field}.` : { pinned: "left" })) },
    pinRight: { can: () => true, run: (a, _c, arg) => change(a, arg, (c) => (c.getColDef().lockPinned ? `고정을 바꿀 수 없는 열입니다: ${c.getColDef().field}.` : { pinned: "right" })) },
    unpin: { can: () => true, run: (a, _c, arg) => change(a, arg, (c) => (c.getColDef().lockPinned ? `고정을 바꿀 수 없는 열입니다: ${c.getColDef().field}.` : { pinned: null })) },
    columnWidth: {
      can: () => true,
      run(a, _c, arg) {
        const width = isRecord(arg) ? Number(arg.width) : NaN;
        if (!isRecord(arg) || !(width >= WIDTH_MIN && width <= WIDTH_MAX)) return fail(`{column: 열, width: 픽셀(${WIDTH_MIN}~${WIDTH_MAX})} 로 적으세요.`);
        return change(a, arg.column, (c) => (c.getColDef().resizable === false ? `너비를 바꿀 수 없는 열입니다: ${c.getColDef().field}.` : { width }));
      },
    },
    fitColumns: {
      can: () => true,
      run(a, _c, arg) {
        const keys = arg === undefined || arg === null || (Array.isArray(arg) && arg.length === 0) ? null : keysOf(arg);
        const cols = (keys ?? a.getAllDisplayedColumns().flatMap((c) => c.getColDef().field ?? [])).map((k) => find(a, k));
        if (cols.some((c) => !c)) return fail("없는 열이 있습니다.");
        a.autoSizeColumns(cols.map((c) => (c as Column).getColId()), false);
        return OK;
      },
    },
    quickFilter: {
      can: (c) => !!c.setQuickFilter && (c.getQuickFilterVisible?.() ?? true),
      run(_a, c, arg) {
        c.setQuickFilter?.(arg === undefined || arg === null ? "" : String(arg));
        return OK;
      },
    },
    columnFilter: {
      can: (c) => !!c.setFilterRowOpen,
      async run(a, c, arg) {
        if (!isRecord(arg) || typeof arg.column !== "string") return fail("{column: 열, op: 비교, value: 값} 으로 적으세요.");
        const col = find(a, arg.column);
        if (!col || !col.isVisible()) return fail(`없는 열이거나 숨긴 열입니다: ${arg.column}.`);
        if (!c.getFilterRowOpen?.()) c.setFilterRowOpen?.(true);
        // 칸별 필터를 처음 켜면 열 정의가 다시 만들어진다.
        for (let t = 0; t < FILTER_WAIT_MS && !(find(a, arg.column)?.isFilterAllowed() && c.getFilterRowOpen?.()); t += STEP_MS) await new Promise((r) => setTimeout(r, STEP_MS));
        const now = find(a, arg.column);
        if (a.isDestroyed() || !now?.isFilterAllowed()) return fail(`필터를 쓸 수 없는 열입니다: ${arg.column}.`);
        const number = now.getColDef().filter === "agNumberColumnFilter";
        const ops = number ? NUMBER_OPS : TEXT_OPS;
        const op = arg.op === undefined ? (number ? "equals" : "contains") : String(arg.op);
        if (!ops.includes(op)) return fail(`쓸 수 있는 비교: ${ops.join(", ")}.`);
        const num = (v: unknown) => (v === null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
        let model: Record<string, unknown> = { filterType: number ? "number" : "text", type: op };
        if (op === "inRange") {
          const [from, to] = Array.isArray(arg.value) ? arg.value.map(num) : [null, null];
          if (from === null || to === null) return fail("inRange 의 value 는 [시작, 끝] 숫자입니다.");
          model = { ...model, filter: from, filterTo: to };
        } else if (op !== "blank" && op !== "notBlank") {
          const v = number ? num(arg.value) : arg.value === undefined || arg.value === null ? "" : String(arg.value);
          if (v === null || v === "") return fail(number ? "value 를 숫자로 적으세요." : "value 를 적으세요.");
          model = { ...model, filter: v };
        }
        await a.setColumnFilterModel(now, model);
        if (!a.isDestroyed()) a.onFilterChanged();
        return OK;
      },
    },
    clearFilters: {
      can: (c) => !!c.setQuickFilter,
      run(a, c) {
        c.setQuickFilter?.("");
        if (Object.keys(a.getFilterModel()).length > 0) a.setFilterModel(null);
        return OK;
      },
    },
    filterRow: {
      can: (c) => !!c.setFilterRowOpen,
      run(_a, c, arg) {
        if (typeof arg !== "boolean") return fail("true(보이기) 나 false(숨기기) 를 주세요.");
        c.setFilterRowOpen?.(arg);
        return OK;
      },
    },
    autoSave: {
      can: (c) => !!c.setAutoSave,
      run(_a, c, arg) {
        if (typeof arg !== "boolean") return fail("true(켜기) 나 false(끄기) 를 주세요.");
        c.setAutoSave?.(arg);
        return OK;
      },
    },
    rangeMode: {
      can: (c) => !!c.setRangeMode,
      run(_a, c, arg) {
        if (typeof arg !== "boolean") return fail("true(켜기) 나 false(끄기) 를 주세요.");
        c.setRangeMode?.(arg);
        return OK;
      },
    },
    openSettings: {
      can: (c) => !!c.openSettings,
      run(_a, c) {
        c.openSettings?.();
        return OK;
      },
    },
    reset: {
      can: (c) => !!c.requestReset || !!c.resetColumns,
      run(_a, c) {
        (c.requestReset ?? c.resetColumns)?.();
        return OK;
      },
    },
  };

  return {
    items: () => Object.keys(runs).filter((k) => runs[k].can(controls())),
    run(command, arg) {
      const a = api();
      if (!a) return fail("목록이 닫혔습니다.");
      const c = controls();
      const r = Object.hasOwn(runs, command) ? runs[command] : undefined;
      if (!r || !r.can(c)) return fail(`이 목록에서 쓸 수 없는 명령입니다: ${command}. 쓸 수 있는 명령: ${Object.keys(runs).filter((k) => runs[k].can(c)).join(", ")}.`);
      return r.run(a, c, arg);
    },
    filters: () => (controls().getFilterChips?.() ?? []).map((x) => `${x.label} ${x.value}`.trim()),
    state() {
      const c = controls();
      return {
        filterRow: c.getFilterRowOpen?.(),
        autoSave: c.getAutoSave?.(),
        rangeMode: c.getRangeMode?.(),
        ...(paged() ? { thisPageOnly: true } : {}),
      };
    },
  };
}
