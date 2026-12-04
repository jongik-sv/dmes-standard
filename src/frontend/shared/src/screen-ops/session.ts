import type {
  ScreenArrangeResult,
  ScreenCellChange,
  ScreenColumnPlace,
  ScreenRowPlace,
  ScreenDescription,
  ScreenEntry,
  ScreenField,
  ScreenFormOps,
  ScreenGridHandle,
  ScreenSearchHandle,
  ScreenSort,
  ScreenTreeHandle,
  ScreenTreeNode,
} from "./types";
import { isRealDate } from "./values";

/** 한 번에 체크하는 행 수와 돌려주는 체크 행 수 상한. */
const CHECK_ROWS_MAX = 50;
/** `rows()` 로 넘기는 행 수 상한. */
export const SCREEN_ROWS_MAX = 50_000;
/** moveRows 가 돌려주는 행 키 수. */
const MOVE_ROWS_ORDER_MAX = 50;
/** 한 번에 넣는 칸 수 상한. */
export const SCREEN_FILL_MAX = 500;
/** 조건 값이 화면에 반영되기를 기다리는 시간. */
const COMMIT_WAIT_MS = 500;
/** 대화 상자가 열리기를 기다리는 시간. */
const DIALOG_WAIT_MS = 3_000;
/** 조회했는데 아무 변화가 없다고 보는 시간. */
const NO_CHANGE_MS = 1_500;
/** 조회를 기다리는 한도. */
const SEARCH_WAIT_MS = 15_000;
/** 화면 설명에 싣는 트리 노드 수 상한. */
const TREE_NODES_MAX = 200;
/** 변화가 잦아들기를 기다리는 시간. */
const QUIET_MS = 150;
const STEP_MS = 25;

export type ScreenSearchState = "완료" | "변화 없음" | "시간 초과";

export interface ScreenSearchResult {
  state: ScreenSearchState;
  grids: { gridId: string; count: number }[];
  limited: boolean;
}

export interface ScreenCommitResult {
  applied: ScreenCellChange[];
  skipped: { gridId: string; rowKey: string; column: string; reason: string }[];
}

export interface ScreenArrangement {
  columns: string[];
  sort: ScreenSort[];
}

export interface ScreenGridMenuResult {
  gridId: string;
  shown: string[];
  hidden: string[];
  filters: string[];
  rowCount: number;
  /** 첫 조회 상한에 걸려 일부만 받은 화면. */
  limited?: boolean;
  filterRow?: boolean;
  autoSave?: boolean;
  rangeMode?: boolean;
  thisPageOnly?: boolean;
}

export interface ScreenSession {
  describe(): ScreenDescription | null;
  /** 대상 화면에서 저장 전에 고친 칸 수. */
  editedCount(): number;
  setCond(values: unknown): Promise<Record<string, string>>;
  search(): Promise<ScreenSearchResult>;
  /** 조회 중이면 끝난 뒤의 행을 준다. */
  rows(gridId?: unknown): Promise<{ rows: Record<string, unknown>[]; hidden: number; limited: boolean }>;
  /** 목록을 정렬한다(빈 배열 = 정렬 없음). 지금 열 순서와 정렬을 돌려준다. */
  sort(gridId: unknown, sort: unknown): Promise<ScreenArrangement>;
  /** 열을 옮긴다. 지금 열 순서와 정렬을 돌려준다. */
  moveColumns(gridId: unknown, columns: unknown, place: unknown): Promise<ScreenArrangement>;
  /** 행 순서를 바꾼다(저장 안 됨). 바뀐 뒤 보이는 행 키 순서(최대 50)를 돌려준다. */
  moveRows(gridId: unknown, rowKeys: unknown, place: unknown): Promise<{ order: string[] }>;
  /** 새로 쓰기를 시작한다 — 폼 이름이나 [신규]·[추가] 단추 이름. 값을 넣을 때 쓸 행 키를 준다. */
  newForm(name?: unknown): Promise<{ key: string | null; forms: { gridId: string; key: string | null }[]; grids: { gridId: string; count: number }[] }>;
  /** 목록의 행을 눌러 연다(상세가 있는 화면). 바뀐 목록 건수와 폼의 행 키를 준다. */
  openRow(gridId: unknown, rowKey: unknown): Promise<{ grids: { gridId: string; count: number }[]; forms: { gridId: string; key: string | null }[] }>;
  /** 목록의 행을 체크·체크 해제한다(저장 안 됨). `only` 면 나머지 체크를 푼다. 지금 체크한 행 키(최대 50)와 걸러져 숨은 체크 수를 준다. */
  checkRows(gridId: unknown, rowKeys: unknown, on: unknown, only?: unknown): Promise<{ checked: string[]; hiddenChecked: number; limited?: true }>;
  /**
   * 목록의 행을 트리 노드(폴더)로 끌어 놓은 것과 같다. 저장하지 않는다. `treeId` 를 비우면 첫 트리.
   * `rowCount` 는 화면이 알려 준 실제로 옮긴 행 수다. 화면이 알려 주지 않으면 넘긴 행 수.
   */
  dropRows(gridId: unknown, rowKeys: unknown, nodeId: unknown, treeId?: unknown): Promise<{ rowCount: number }>;
  /** 입력 폼에 고친 것이 남아 있을 수 있는가(저장한 뒤에도 참일 수 있다). */
  touched(): boolean;
  /** 트리의 모든 노드(접힌 노드 아래도 포함). */
  tree(treeId: unknown): ScreenTreeNode[];
  /** 트리 노드를 누른다. 바뀐 목록 건수와 폼의 행 키를 준다(openRow 와 같다). */
  selectNode(treeId: unknown, id: unknown): Promise<{ grids: { gridId: string; count: number }[]; forms: { gridId: string; key: string | null }[] }>;
  /** 트리 노드를 펼치거나 접는다. 바뀐 펼친 노드 목록을 준다. */
  expandNode(treeId: unknown, id: unknown, open: unknown): { expanded: string[] };
  /** 그리드 설정 메뉴의 일. 바뀐 상태를 준다. */
  gridMenu(gridId: unknown, command: unknown, arg?: unknown): Promise<ScreenGridMenuResult>;
  /** 조회 영역 설정 메뉴를 누른다. 창이나 확인 창은 사람이 답한다. */
  searchMenu(command: unknown): Promise<{ opened: boolean }>;
  /** 값 넣기를 예약한다. `commit` 때 넣는다. */
  fillCell(gridId: unknown, rowKey: unknown, column: unknown, value: unknown): { reserved: number };
  pending(): number;
  commit(): ScreenCommitResult;
  discard(): void;
  /** 되돌린다. `left` 는 되돌리지 못한 것(그 뒤 사람이 고쳤거나 화면에 없음). */
  undo(changes: readonly ScreenCellChange[]): { undone: number; left: ScreenCellChange[] };
}

export interface ScreenSessionDeps {
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  /** 화면을 만지면 안 되는 이유(대화 상자가 열려 있음 등). 없으면 null. `dialogs` 는 열려 있어도 되는 대화 상자 수. */
  blocked?: (dialogs: number) => string | null;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isThenable = (v: unknown): v is PromiseLike<unknown> => isRecord(v) && typeof v.then === "function";

/** 뿌리와 펼친 노드의 자식 — 화면에 보이는 노드. 부모가 먼저 나온다. */
function shownNodes(nodes: readonly ScreenTreeNode[]): ScreenTreeNode[] {
  const open = new Set<string>();
  const out: ScreenTreeNode[] = [];
  for (const n of nodes) {
    if (n.parentId !== null && !open.has(n.parentId)) continue;
    out.push(n);
    if (n.expanded) open.add(n.id);
  }
  return out;
}

/** 칸 값 비교 — 화면이 초안을 글자로 들고 있어도(1 과 "1", null 과 "") 같은 값으로 본다. */
export function sameCellValue(a: unknown, b: unknown): boolean {
  return a === b || String(a ?? "") === String(b ?? "");
}

function optionHint(f: ScreenField): string {
  const list = (f.options ?? []).slice(0, 30).map((o) => `${JSON.stringify(o.value)}(${o.label})`);
  return list.join(", ");
}

/**
 * 화면 하나를 조작한다. `getEntry` 가 지금 등록된 것을 준다(화면이 닫히면 null).
 * 던지는 오류 문구는 AI 가 읽고 고칠 수 있게 쓸 수 있는 값을 함께 알린다.
 */
export function createScreenSession(getEntry: () => ScreenEntry | null, deps: ScreenSessionDeps = {}): ScreenSession {
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const now = deps.now ?? (() => Date.now());
  let reserved: { gridId: string; grid: ScreenGridHandle; rowKey: string; column: string; value: unknown }[] = [];

  const entry = (): ScreenEntry => {
    const e = getEntry();
    if (!e) throw new Error("대상 화면이 닫혔거나 조회 조건·목록이 없는 화면입니다.");
    return e;
  };

  const guard = () => {
    const why = deps.blocked?.(0);
    if (why) throw new Error(why);
  };

  /** 값을 넣을 때 열려 있어도 되는 대화 상자 수. */
  const layersOf = (g: ScreenGridHandle | undefined): number => g?.form?.layers?.() ?? (g?.form?.dialog() ? 1 : 0);

  /** 막고 있는 대화 상자가 있는가 — 안에 입력 폼이 있는 맨 위 대화 상자는 막는 것으로 보지 않는다. */
  const asking = (): string | null => {
    const layers = Math.max(0, ...[...(getEntry()?.grids.values() ?? [])].filter((g) => g.form && g.form.recordKey() !== null).map(layersOf));
    return deps.blocked?.(layers) ?? null;
  };

  const places = () => {
    const grids = [...(getEntry()?.grids.entries() ?? [])];
    return {
      grids: grids.filter(([, g]) => !g.form).map(([gridId, g]) => ({ gridId, count: g.rowCount() })),
      forms: grids.flatMap(([gridId, g]) => (g.form ? [{ gridId, key: g.form.recordKey() }] : [])),
    };
  };

  /** 화면 상태의 요약 — 바뀌었는지 볼 때 쓴다. */
  const stateOf = (skip?: string) =>
    [...(getEntry()?.grids.entries() ?? [])].filter(([k]) => k !== skip).map(([k, x]) => `${k}:${x.version()}:${x.form?.recordKey() ?? ""}:${x.form?.dialog() ? x.title() : ""}`).join("|");

  /** 화면이 바뀌고 잦아들기를 기다린다. 확인 창이 뜨면 던진다. */
  const settle = async (before: string, skip?: string): Promise<boolean> => {
    const startedAt = now();
    let last = before;
    let quietSince = startedAt;
    for (;;) {
      await sleep(STEP_MS);
      const s = stateOf(skip);
      const t = now();
      if (s !== last || anyLoading()) quietSince = t;
      last = s;
      // 입력 대화 상자가 막 열리는 중일 수 있어 조금 기다렸다 본다.
      if (asking() && t - quietSince >= QUIET_MS * 2) throw new Error("화면에 확인 창이나 도우미가 채울 수 없는 대화 상자가 떴습니다. 사용자에게 그 창에서 직접 하도록 안내하세요.");
      if (s !== before && t - quietSince >= QUIET_MS * 2) return true;
      if (s === before && t - quietSince >= NO_CHANGE_MS) return false;
      if (t - startedAt >= SEARCH_WAIT_MS) return s !== before;
    }
  };

  /** 입력 폼을 뺀 목록. */
  const listsOf = (grids: ScreenEntry["grids"]) => [...grids.entries()].filter(([, g]) => !g.form);

  const gridOf = (id: unknown): [string, ScreenGridHandle] => {
    const { grids } = entry();
    if (grids.size === 0) throw new Error("이 화면에는 지금 목록이 없습니다.");
    if (id === undefined || id === null || id === "") {
      const lists = listsOf(grids);
      if (lists.length === 1) return lists[0];
      throw new Error(`목록이 여러 개입니다. gridId 를 적으세요: ${[...grids.keys()].join(", ")}`);
    }
    const g = grids.get(String(id));
    if (!g) throw new Error(`없는 gridId 입니다: ${String(id)}. 쓸 수 있는 값: ${[...grids.keys()].join(", ")}`);
    return [String(id), g];
  };

  /** 놓을 수 있는 트리가 있을 때만 `dropTo` 를 싣는다. */
  const dropToOf = (g: ScreenGridHandle): { dropTo?: string[] } => {
    const list = g.dropRows ? (g.dropTo?.() ?? []) : [];
    return list.length > 0 ? { dropTo: list } : {};
  };

  /** 정렬·열 이동 — 화면을 만질 수 있는지 보고, 안 되는 까닭과 쓸 수 있는 열을 알린다. */
  const arrange = async (gridId: unknown, run: (g: ScreenGridHandle) => ScreenArrangeResult | undefined): Promise<ScreenArrangement> => {
    guard();
    if (!(await waitIdle(SEARCH_WAIT_MS))) throw new Error("조회가 끝나지 않아 목록을 바꿀 수 없습니다.");
    guard();
    const [, g] = gridOf(gridId);
    const r = run(g) ?? { ok: false, reason: "이 목록은 정렬과 열 순서를 바꿀 수 없습니다." };
    const columns = g.columns();
    if (!r.ok) throw new Error(`${r.reason} 지금 열: ${columns.map((c) => `${c.key}(${c.label})`).join(", ")}`);
    return { columns: columns.map((c) => c.key), sort: columns.flatMap((c) => (c.sort ? [{ column: c.key, dir: c.sort }] : [])) };
  };

  const treeOf = (id: unknown): [string, ScreenTreeHandle] => {
    const trees = entry().trees ?? new Map<string, ScreenTreeHandle>();
    if (trees.size === 0) throw new Error("이 화면에는 지금 트리가 없습니다.");
    if (id === undefined || id === null || id === "") {
      if (trees.size === 1) return [...trees.entries()][0];
      throw new Error(`트리가 여러 개입니다. treeId 를 적으세요: ${[...trees.keys()].join(", ")}`);
    }
    const t = trees.get(String(id));
    if (!t) throw new Error(`없는 treeId 입니다: ${String(id)}. 쓸 수 있는 값: ${[...trees.keys()].join(", ")}`);
    return [String(id), t];
  };

  const nodeOf = (t: ScreenTreeHandle, id: unknown): ScreenTreeNode => {
    if (typeof id !== "string" && typeof id !== "number") throw new Error("노드 id 를 글자로 적으세요.");
    const node = t.nodes().find((n) => n.id === String(id));
    if (!node) throw new Error(`트리에 없는 노드입니다: ${String(id)}. tree(treeId) 로 노드 id 를 확인하세요.`);
    return node;
  };

  /** 조건 키 → 그 칸을 가진 조회 영역. 앞 영역이 이긴다. */
  const fieldMap = (): Map<string, { area: ScreenSearchHandle; field: ScreenField }> => {
    const out = new Map<string, { area: ScreenSearchHandle; field: ScreenField }>();
    for (const area of entry().searches) {
      for (const field of area.fields()) if (!out.has(field.key)) out.set(field.key, { area, field });
    }
    return out;
  };

  const anyLoading = () => [...(getEntry()?.grids.values() ?? [])].some((g) => g.loading());

  /** 조회 중인 목록이 끝날 때까지 기다린다. 한도를 넘으면 false. */
  const waitIdle = async (limitMs: number): Promise<boolean> => {
    const until = now() + limitMs;
    while (anyLoading()) {
      if (now() >= until) return false;
      await sleep(STEP_MS);
    }
    return true;
  };

  const setOne = async (key: string, value: string) => {
    const found = fieldMap().get(key);
    if (!found) throw new Error(`없는 조건입니다: ${key}`);
    const { area, field } = found;
    const { options } = field;
    const choice = field.valueType === "select" || field.valueType === "radio";
    if (choice && value !== "" && !options?.length) {
      throw new Error(`조건 ${key}(${field.label})의 선택지를 아직 읽지 못했습니다. 잠시 뒤 다시 하거나 사용자에게 직접 고르라고 안내하세요.`);
    }
    if (options && options.length > 0 && !options.some((o) => o.value === value)) {
      throw new Error(`조건 ${key}(${field.label})에 없는 값입니다: ${JSON.stringify(value)}. 쓸 수 있는 값: ${optionHint(field)}`);
    }
    if (area.getValue(key) !== value) area.setValue(key, value);
    const until = now() + COMMIT_WAIT_MS;
    while (area.getValue(key) !== value && now() < until) await sleep(STEP_MS);
    // 값 하나로 화면이 조회를 시작했으면 끝난 뒤에 다음 칸을 넣는다.
    await sleep(STEP_MS);
    await waitIdle(SEARCH_WAIT_MS);
    const after = area.getValue(key);
    if (after !== value) {
      throw new Error(`조건 ${key}(${field.label})에 ${JSON.stringify(value)} 를 넣었지만 화면 값이 ${JSON.stringify(after ?? "")} 입니다.`);
    }
  };

  return {
    describe() {
      const e = getEntry();
      if (!e) return null;
      return {
        conditions: [...fieldMap().values()].map((x) => x.field),
        canSearch: e.searches.some((s) => s.canSearch()),
        grids: listsOf(e.grids).map(([gridId, g]) => ({
          gridId,
          title: g.title(),
          rowKey: g.rowKey,
          rowCount: g.rowCount(),
          columns: g.columns(),
          canFill: g.acceptsValues(),
          canReorder: !!g.moveRows,
          checkable: g.checkRows ? true : undefined,
          checkedHidden: g.checkedHidden?.() || undefined,
          menu: g.menu && { items: g.menu.items(), filters: g.menu.filters(), ...g.menu.state() },
          ...dropToOf(g),
        })),
        forms: [...e.grids.entries()].flatMap(([gridId, g]) => {
          if (!g.form) return [];
          const key = g.form.recordKey();
          const { fieldType } = g.form;
          return [
            {
              gridId,
              title: g.title(),
              key,
              canNew: g.form.canNew(),
              fields: g.columns().map((c) => ({ ...c, value: key === null ? "" : String(g.getCell(key, c.key) ?? ""), type: fieldType(c.key) })),
            },
          ];
        }),
        searchMenu: e.searches.map((s) => s.menu?.()?.items() ?? []).find((x) => x.length > 0) ?? [],
        newButtons: (e.actions ?? []).filter((a) => a.startsNew && !a.disabled).map((a) => a.label),
        buttons: (e.actions ?? []).flatMap((a) =>
          a.kind === "never" ? [] : [{ id: a.id, label: a.label, place: a.place, kind: a.kind, disabled: a.disabled, ...(a.row === undefined ? {} : { row: a.row }) }],
        ),
        limited: e.limited,
        trees: [...(e.trees ?? new Map<string, ScreenTreeHandle>()).entries()].map(([treeId, t]) => {
          const shown = shownNodes(t.nodes());
          return { treeId, title: t.title(), nodes: shown.slice(0, TREE_NODES_MAX), more: Math.max(0, shown.length - TREE_NODES_MAX) };
        }),
      };
    },

    editedCount() {
      let n = 0;
      for (const g of getEntry()?.grids.values() ?? []) n += g.editedCount();
      return n;
    },

    async setCond(values) {
      guard();
      if (!isRecord(values) || Object.keys(values).length === 0) throw new Error("setCond({키: 값}) 모양으로 부르세요.");
      const map = fieldMap();
      const wanted = new Map<string, string>();
      for (const [key, raw] of Object.entries(values)) {
        const f = map.get(key)?.field;
        if (!f) throw new Error(`없는 조건입니다: ${key}. 쓸 수 있는 조건: ${[...map.values()].map((x) => `${x.field.key}(${x.field.label})`).join(", ")}`);
        if (!f.settable) throw new Error(`조건 ${key}(${f.label})는 사용자가 직접 골라야 하는 칸입니다. 사용자에게 안내하세요.`);
        if (raw !== null && raw !== undefined && typeof raw !== "string" && typeof raw !== "number") {
          throw new Error(`조건 ${key} 의 값은 글자여야 합니다.`);
        }
        const value = raw === null || raw === undefined ? "" : String(raw);
        if (f.valueType === "date" && value !== "" && !isRealDate(value)) {
          throw new Error(`조건 ${key}(${f.label})는 있는 날짜를 YYYY-MM-DD 로 적으세요: ${JSON.stringify(value)}`);
        }
        wanted.set(key, value);
      }
      // 기준 칸을 먼저 넣는다(기준 칸이 바뀌면 의존 칸이 비워진다).
      const done = new Set<string>();
      const order: string[] = [];
      const visit = (key: string) => {
        if (done.has(key) || !wanted.has(key)) return;
        done.add(key);
        const base = map.get(key)?.field.dependsOn;
        if (base) visit(base);
        order.push(key);
      };
      for (const key of wanted.keys()) visit(key);
      for (const key of order) await setOne(key, wanted.get(key) as string);
      return Object.fromEntries([...fieldMap().values()].map((x) => [x.field.key, x.field.value]));
    },

    async search() {
      guard();
      const area = entry().searches.find((s) => s.canSearch());
      if (!area) throw new Error("이 화면에는 조회가 없습니다. 사용자가 직접 조회해야 합니다.");
      if (anyLoading()) throw new Error("이미 조회 중입니다. 잠시 뒤 다시 하세요.");
      const versions = () => [...(getEntry()?.grids.entries() ?? [])].map(([id, g]) => `${id}:${g.version()}`).join("|");
      const before = versions();
      const startedAt = now();
      const until = startedAt + SEARCH_WAIT_MS;
      let promised: "none" | "wait" | "done" = "none";
      let failure: unknown = null;
      const returned = area.search();
      if (isThenable(returned)) {
        promised = "wait";
        returned.then(
          () => {
            promised = "done";
          },
          (e: unknown) => {
            failure = e ?? new Error("조회 실패");
            promised = "done";
          },
        );
      }
      const result = (state: ScreenSearchState): ScreenSearchResult => {
        const e = entry();
        return { state, grids: listsOf(e.grids).map(([gridId, g]) => ({ gridId, count: g.rowCount() })), limited: e.limited };
      };
      let changed = false;
      let last = before;
      let quietSince = startedAt;
      for (;;) {
        await sleep(STEP_MS);
        entry();
        if (failure) throw failure instanceof Error ? failure : new Error(String(failure));
        const t = now();
        const v = versions();
        const busy = anyLoading() || (promised as string) === "wait";
        if (busy) {
          changed = true;
          quietSince = t;
        } else if (v !== last) {
          changed = true;
          quietSince = t;
        }
        last = v;
        if (!busy && changed && t - quietSince >= QUIET_MS) return result("완료");
        if (!changed && t - startedAt >= NO_CHANGE_MS) return result("변화 없음");
        if (t >= until) return result("시간 초과");
      }
    },

    async rows(gridId) {
      if (!(await waitIdle(SEARCH_WAIT_MS))) throw new Error("조회가 끝나지 않아 행을 읽을 수 없습니다.");
      const [, g] = gridOf(gridId);
      const n = g.rowCount();
      if (n > SCREEN_ROWS_MAX) throw new Error(`행이 ${n}건이라 다룰 수 없습니다(최대 ${SCREEN_ROWS_MAX}건). 조건을 좁혀 조회하세요.`);
      return { ...g.rows(), limited: entry().limited };
    },

    async sort(gridId, sort) {
      const list = isRecord(sort) ? [sort] : sort;
      if (!Array.isArray(list)) throw new Error('sort(gridId, [{column: 열, dir: "asc" 또는 "desc"}]) 모양으로 부르세요. 정렬을 없애려면 [] 를 주세요.');
      const wanted = list.map((s: unknown): ScreenSort => {
        const dir = isRecord(s) ? (s.dir ?? "asc") : null;
        if (!isRecord(s) || typeof s.column !== "string" || (dir !== "asc" && dir !== "desc")) throw new Error('정렬은 {column: 열, dir: "asc" 또는 "desc"} 로 적으세요.');
        return { column: s.column, dir };
      });
      if (new Set(wanted.map((s) => s.column)).size !== wanted.length) throw new Error("같은 열을 두 번 적었습니다.");
      return arrange(gridId, (g) => g.setSort?.(wanted));
    },

    async moveColumns(gridId, columns, place) {
      const list: unknown = typeof columns === "string" ? [columns] : columns;
      if (!Array.isArray(list) || list.length === 0 || !list.every((c): c is string => typeof c === "string")) throw new Error("옮길 열의 key 를 배열로 적으세요.");
      if (new Set(list).size !== list.length) throw new Error("같은 열을 두 번 적었습니다.");
      let to: ScreenColumnPlace;
      if (place === "first" || place === "last") to = place;
      else if (isRecord(place) && typeof place.before === "string") to = { before: place.before };
      else if (isRecord(place) && typeof place.after === "string") to = { after: place.after };
      else throw new Error('자리는 "first", "last", {before: 열}, {after: 열} 가운데 하나로 적으세요.');
      const base = typeof to === "object" ? ("before" in to ? to.before : to.after) : null;
      if (base !== null && list.includes(base)) throw new Error("옮기는 열을 기준으로 쓸 수 없습니다.");
      return arrange(gridId, (g) => g.moveColumns?.(list, to));
    },

    async moveRows(gridId, rowKeys, place) {
      const list: unknown = typeof rowKeys === "string" ? [rowKeys] : rowKeys;
      if (!Array.isArray(list) || list.length === 0 || !list.every((c): c is string => typeof c === "string")) throw new Error("옮길 행의 키를 글자 배열로 적으세요.");
      if (new Set(list).size !== list.length) throw new Error("같은 행을 두 번 적었습니다.");
      let to: ScreenRowPlace;
      if (place === "first" || place === "last") to = place;
      else if (isRecord(place) && typeof place.before === "string") to = { before: place.before };
      else if (isRecord(place) && typeof place.after === "string") to = { after: place.after };
      else throw new Error('자리는 "first", "last", {before: 행 키}, {after: 행 키} 가운데 하나로 적으세요.');
      guard();
      if (!(await waitIdle(SEARCH_WAIT_MS))) throw new Error("조회가 끝나지 않아 행 순서를 바꿀 수 없습니다.");
      guard();
      const [, g] = gridOf(gridId);
      const r = g.moveRows?.(list, to) ?? { ok: false, reason: "이 목록은 행 순서를 바꿀 수 없습니다." };
      if (!r.ok) throw new Error(r.reason);
      // 순서가 화면에 반영될 때까지 잠깐 기다린 뒤 읽는다.
      await sleep(QUIET_MS);
      return { order: g.rows().rows.slice(0, MOVE_ROWS_ORDER_MAX).map((row) => String(row.__key ?? row[g.rowKey] ?? "")) };
    },

    touched: () => [...(getEntry()?.grids.values() ?? [])].some((g) => g.form?.touched?.()),

    async gridMenu(gridId, command, arg) {
      guard();
      if (!(await waitIdle(SEARCH_WAIT_MS))) throw new Error("조회가 끝나지 않아 목록을 바꿀 수 없습니다.");
      guard();
      const [id, g] = gridOf(gridId);
      const r = g.menu ? await g.menu.run(String(command), arg) : ({ ok: false, reason: "설정 메뉴가 없는 목록입니다." } as const);
      if (!r.ok) throw new Error(r.reason);
      await sleep(QUIET_MS);
      const columns = g.columns();
      return {
        gridId: id,
        shown: columns.filter((c) => !c.hidden).map((c) => c.key),
        hidden: columns.filter((c) => c.hidden).map((c) => c.key),
        filters: g.menu?.filters() ?? [],
        rowCount: g.rowCount(),
        ...(entry().limited ? { limited: true } : {}),
        ...g.menu?.state(),
      };
    },

    async searchMenu(command) {
      guard();
      const menu = entry().searches.map((s) => s.menu?.()).find((m) => m);
      if (!menu) throw new Error("조회 영역 설정이 없는 화면입니다.");
      const r = menu.run(String(command));
      if (!r.ok) throw new Error(r.reason);
      await sleep(QUIET_MS);
      return { opened: true };
    },

    async newForm(gridId) {
      guard();
      const button = (entry().actions ?? []).filter((a) => a.startsNew && !a.disabled);
      if (reserved.length > 0) throw new Error("값을 예약한 뒤에는 새로 쓰기를 시작할 수 없습니다. newForm 을 먼저 부르세요.");
      const forms = [...entry().grids.entries()].filter(([, g]) => g.form);
      const starters = forms.filter(([, g]) => g.form?.canNew());
      const name = gridId === undefined || gridId === null ? "" : String(gridId);
      const pressed = name === "" ? (starters.length === 0 && button.length === 1 ? button[0] : undefined) : button.find((a) => a.label === name);
      if (pressed) {
        const before = stateOf();
        pressed.run();
        if (!(await settle(before))) throw new Error(`[${pressed.label}]를 눌렀지만 화면이 바뀌지 않았습니다. 화면에 안내가 떴는지 사용자에게 봐 달라고 하세요.`);
        const p = places();
        const open = p.forms.filter((f) => f.key !== null);
        return { key: open.length === 1 ? open[0].key : null, ...p };
      }
      const names = [...starters.map(([id]) => id), ...button.map((a) => a.label)];
      const found = name === "" ? (forms.length === 1 && starters.length === 1 ? forms[0] : undefined) : forms.find(([id]) => id === name);
      if (!found || !found[1].form?.canNew()) {
        throw new Error(names.length > 0 ? `누를 단추나 폼 이름을 적으세요: ${names.join(", ")}` : "지금은 새로 쓸 수 없습니다(누를 수 있는 [신규]·[추가] 단추가 없거나 권한이 없음).");
      }
      const [id, g] = found;
      const form = g.form as ScreenFormOps;
      const before = g.version();
      form.startNew();
      const until = now() + (form.dialog() ? DIALOG_WAIT_MS : COMMIT_WAIT_MS);
      const opened = (): string | null => {
        const cur = getEntry()?.grids.get(id);
        return cur?.form && (cur !== g || cur.version() !== before) ? cur.form.recordKey() : null;
      };
      const asked = () => deps.blocked?.(0) ?? null;
      while (opened() === null && now() < until) {
        await sleep(STEP_MS);
        if (!form.dialog() && asked()) break;
      }
      const key = opened();
      if (key === null || (!form.dialog() && asked())) {
        throw new Error(
          asked()
            ? "화면에 확인 창이 떴습니다(저장하지 않은 변경 등). 사용자에게 확인 창에 답한 뒤 다시 말해 달라고 안내하세요."
            : "새로 쓰기가 시작되지 않았습니다. 사용자에게 화면의 단추를 직접 누르라고 안내하세요.",
        );
      }
      return { key, ...places() };
    },

    async openRow(gridId, rowKey) {
      guard();
      if (reserved.length > 0) throw new Error("값을 예약한 뒤에는 행을 열 수 없습니다. 먼저 열고 값을 넣으세요.");
      if (!(await waitIdle(SEARCH_WAIT_MS))) throw new Error("조회가 끝나지 않아 행을 열 수 없습니다.");
      guard();
      const [id, g] = gridOf(gridId);
      const before = stateOf(id);
      const r = g.openRow?.(String(rowKey)) ?? { ok: false, reason: "행을 눌러 여는 목록이 아닙니다." };
      if (!r.ok) throw new Error(r.reason);
      await settle(before, id);
      return places();
    },

    async checkRows(gridId, rowKeys, on, only) {
      guard();
      const list: unknown = typeof rowKeys === "string" || typeof rowKeys === "number" ? [rowKeys] : rowKeys;
      if (!Array.isArray(list) || list.length === 0 || !list.every((k) => typeof k === "string" || typeof k === "number")) throw new Error("체크할 행 키를 배열로 적으세요.");
      if (list.length > CHECK_ROWS_MAX) throw new Error(`한 번에 ${CHECK_ROWS_MAX}행까지 체크할 수 있습니다.`);
      if (typeof on !== "boolean") throw new Error("checkRows(gridId, [행 키], true 또는 false) 모양으로 부르세요.");
      if (!(await waitIdle(SEARCH_WAIT_MS))) throw new Error("조회가 끝나지 않아 행을 체크할 수 없습니다.");
      guard();
      const [, g] = gridOf(gridId);
      const r = g.checkRows?.(list.map(String), on, only === true) ?? { ok: false, reason: "체크 칸이 없는 목록입니다." };
      if (!r.ok) throw new Error(r.reason);
      await sleep(STEP_MS);
      const checked = g
        .rows()
        .rows.filter((row) => row.__checked === true)
        .map((row) => String(row.__key ?? row[g.rowKey]));
      const hiddenChecked = g.checkedHidden?.() ?? 0;
      return { checked: checked.slice(0, CHECK_ROWS_MAX), hiddenChecked, ...(checked.length > CHECK_ROWS_MAX ? { limited: true as const } : {}) };
    },

    tree: (treeId) => treeOf(treeId)[1].nodes(),

    async selectNode(treeId, id) {
      guard();
      if (reserved.length > 0) throw new Error("값을 예약한 뒤에는 트리 노드를 고를 수 없습니다. 먼저 고르고 값을 넣으세요.");
      if (!(await waitIdle(SEARCH_WAIT_MS))) throw new Error("조회가 끝나지 않아 트리 노드를 고를 수 없습니다.");
      guard();
      const [, t] = treeOf(treeId);
      const node = nodeOf(t, id);
      if (!t.select) throw new Error("노드를 골라 여는 트리가 아닙니다.");
      const before = stateOf();
      t.select(node.id);
      await settle(before);
      return places();
    },

    expandNode(treeId, id, open) {
      guard();
      if (typeof open !== "boolean") throw new Error("expandNode(treeId, 노드 id, true 또는 false) 로 부르세요. true 는 펼침, false 는 접음입니다.");
      const [, t] = treeOf(treeId);
      const node = nodeOf(t, id);
      if (!node.hasChildren) throw new Error(`하위 노드가 없어 펼칠 수 없습니다: ${node.id}(${node.label})`);
      if (!t.expand) throw new Error("펼침을 바꿀 수 없는 트리입니다.");
      return { expanded: t.expand(node.id, open) };
    },

    async dropRows(gridId, rowKeys, nodeId, treeId) {
      const list: unknown = typeof rowKeys === "string" || typeof rowKeys === "number" ? [rowKeys] : rowKeys;
      if (!Array.isArray(list) || list.length === 0 || !list.every((k) => (typeof k === "string" && k !== "") || typeof k === "number")) {
        throw new Error("옮길 행 키 값을 배열로 적으세요.");
      }
      const keys = list.map(String);
      if (new Set(keys).size !== keys.length) throw new Error("같은 행을 두 번 적었습니다.");
      if ((typeof nodeId !== "string" || nodeId === "") && typeof nodeId !== "number") throw new Error("놓을 트리 노드 id 를 글자로 적으세요.");
      if (treeId !== undefined && treeId !== null && (typeof treeId !== "string" || treeId === "")) throw new Error("treeId 는 화면 설명 dropTo 의 이름(글자)으로 적으세요.");
      guard();
      if (reserved.length > 0) throw new Error("값을 예약한 뒤에는 행을 옮길 수 없습니다. 코드를 나누어 실행하세요.");
      if (!(await waitIdle(SEARCH_WAIT_MS))) throw new Error("조회가 끝나지 않아 행을 옮길 수 없습니다.");
      guard();
      const [, g] = gridOf(gridId);
      if (!g.dropRows) throw new Error("트리 폴더로 옮길 수 없는 목록입니다(화면 설명에 dropTo 가 있는 목록만 됩니다).");
      const r = await g.dropRows(keys, String(nodeId), typeof treeId === "string" ? treeId : undefined);
      if (!r.ok) throw new Error(r.reason);
      await sleep(QUIET_MS);
      return { rowCount: r.rowCount ?? keys.length };
    },

    fillCell(gridId, rowKey, column, value) {
      const [id, grid] = gridOf(gridId);
      if (!grid.acceptsValues()) throw new Error("이 목록에는 값을 넣을 수 없습니다.");
      if (reserved.length >= SCREEN_FILL_MAX) throw new Error(`한 번에 ${SCREEN_FILL_MAX}칸까지 넣을 수 있습니다.`);
      if (value !== null && !["string", "number", "boolean"].includes(typeof value)) throw new Error("칸에 넣을 값은 글자·숫자·참거짓·null 이어야 합니다.");
      const check = grid.checkCell(String(rowKey), String(column), value);
      if (!check.ok) throw new Error(`칸에 넣을 수 없습니다(${String(rowKey)}, ${String(column)}): ${check.reason}`);
      reserved.push({ gridId: id, grid, rowKey: String(rowKey), column: String(column), value });
      return { reserved: reserved.length };
    },

    pending: () => reserved.length,

    commit() {
      const out: ScreenCommitResult = { applied: [], skipped: [] };
      const items = reserved;
      reserved = [];
      for (const { gridId, grid, rowKey, column, value } of items) {
        const skip = (reason: string) => out.skipped.push({ gridId, rowKey, column, reason });
        const why = deps.blocked?.(layersOf(grid));
        if (why) {
          skip(why);
          continue;
        }
        if (getEntry()?.grids.get(gridId) !== grid) {
          skip("목록이 닫혔습니다.");
          continue;
        }
        const check = grid.checkCell(rowKey, column, value);
        if (!check.ok) {
          skip(check.reason);
          continue;
        }
        if (sameCellValue(check.before, check.after)) {
          skip("이미 같은 값입니다.");
          continue;
        }
        if (!grid.setCell(rowKey, column, check.after)) {
          skip("화면이 값을 받지 않았습니다.");
          continue;
        }
        out.applied.push({ gridId, rowKey, column, columnLabel: check.columnLabel, before: check.before, after: check.after });
      }
      return out;
    },

    discard() {
      reserved = [];
    },

    undo(changes) {
      let undone = 0;
      const left: ScreenCellChange[] = [];
      for (const c of [...changes].reverse()) {
        const grid = getEntry()?.grids.get(c.gridId);
        // 그 사이 사람이 다시 고친 칸은 둔다.
        const stop = !!deps.blocked?.(layersOf(grid));
        if (!stop && grid && sameCellValue(grid.getCell(c.rowKey, c.column), c.after) && grid.setCell(c.rowKey, c.column, c.before)) undone += 1;
        else left.unshift(c);
      }
      return { undone, left };
    },
  };
}
