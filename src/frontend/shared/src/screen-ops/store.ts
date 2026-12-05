import { createControlSet, type ScreenControlHandle, type ScreenControlSet } from "./auto-form";
import type { ScreenAction, ScreenActionHandle, ScreenEntry, ScreenGridHandle, ScreenSearchHandle, ScreenTreeHandle } from "./types";

/**
 * 탭마다 화면이 올린 조회 조건 영역과 그리드를 보관한다. 구독이 없다 — 부를 때 읽기만 하므로 등록이 렌더를 일으키지 않는다.
 * 키는 탭 id(없으면 pageId). tsup entry 가 나뉘어도 하나가 되게 globalThis 에 둔다.
 */
export interface ScreenOpsStore {
  registerSearch(key: string, owner: string, handle: ScreenSearchHandle): () => void;
  registerGrid(key: string, owner: string, handle: ScreenGridHandle): () => void;
  /** 공통 입력 부품. 자리마다 입력 폼 하나로 묶인다. */
  registerControl(key: string, owner: string, handle: ScreenControlHandle): () => void;
  /** 입력 부품의 값이 바뀐 채 그려졌다. */
  noteControlChange(key: string, owner: string): void;
  /** 화면 머리·목록 머리의 [신규]·[추가] 단추. */
  registerAction(key: string, owner: string, handle: ScreenActionHandle): () => void;
  /** 화면이 일부만 조회했음을 알린다. 같은 탭에서 하나라도 켜져 있으면 일부 조회다. */
  setLimited(key: string, owner: string, on: boolean): void;
  /** 공통 트리. */
  registerTree(key: string, owner: string, handle: ScreenTreeHandle): () => void;
  get(key: string): ScreenEntry | null;
}

interface Slot {
  searches: Map<string, ScreenSearchHandle>;
  grids: Map<string, ScreenGridHandle>;
  limited: Set<string>;
  controls: ScreenControlSet;
  actions: Map<string, ScreenActionHandle>;
  trees: Map<string, ScreenTreeHandle>;
}

function byPlace(a: ScreenAction, b: ScreenAction): number {
  const x = a.el();
  const y = b.el();
  // 요소를 못 찾은 단추는 늘 뒤로 보낸다.
  if (x === y) return 0;
  if (!x) return 1;
  if (!y) return -1;
  return x.compareDocumentPosition(y) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;
}

export function createScreenOpsStore(): ScreenOpsStore {
  const slots = new Map<string, Slot>();
  const slotOf = (key: string): Slot => {
    let s = slots.get(key);
    if (!s) slots.set(key, (s = { searches: new Map(), grids: new Map(), limited: new Set(), controls: createControlSet(), actions: new Map(), trees: new Map() }));
    return s;
  };
  const prune = (key: string) => {
    const s = slots.get(key);
    if (s && s.searches.size === 0 && s.grids.size === 0 && s.limited.size === 0 && s.controls.size() === 0 && s.actions.size === 0 && s.trees.size === 0) slots.delete(key);
  };
  const add = <T>(key: string, pick: (s: Slot) => Map<string, T>, owner: string, handle: T) => {
    if (!key) return () => {};
    pick(slotOf(key)).set(owner, handle);
    return () => {
      const s = slots.get(key);
      if (!s || pick(s).get(owner) !== handle) return;
      pick(s).delete(owner);
      prune(key);
    };
  };
  return {
    registerSearch: (key, owner, handle) => add(key, (s) => s.searches, owner, handle),
    registerGrid: (key, owner, handle) => add(key, (s) => s.grids, owner, handle),
    registerControl(key, owner, handle) {
      if (!key) return () => {};
      const s = slotOf(key);
      const off = s.controls.add(owner, handle);
      return () => {
        off();
        if (slots.get(key) === s) prune(key);
      };
    },
    noteControlChange: (key, owner) => slots.get(key)?.controls.noteChange(owner),
    registerAction: (key, owner, handle) => add(key, (s) => s.actions, owner, handle),
    setLimited(key, owner, on) {
      if (!key) return;
      if (on) slotOf(key).limited.add(owner);
      else {
        slots.get(key)?.limited.delete(owner);
        prune(key);
      }
    },
    registerTree: (key, owner, handle) => add(key, (s) => s.trees, owner, handle),
    get(key) {
      const s = slots.get(key);
      if (!s) return null;
      const grids = new Map<string, ScreenGridHandle>();
      // 화면이 폼을 직접 올렸으면 그것을 쓴다. 고칠 칸이 없는 폼(확인 카드에 싣는 읽기 전용 줄)은 자동 폼을 밀어내지 않는다.
      const own = [...s.grids.values()].filter((g) => g.form && g.columns().some((c) => c.editable));
      const ownPage = own.some((g) => !g.form?.dialog());
      const ownDialog = own.some((g) => g.form?.dialog() && g.form.recordKey() !== null);
      const auto = s.controls.forms().filter((g) => (g.form?.dialog() ? !ownDialog : !ownPage));
      for (const g of [...s.grids.values(), ...auto]) {
        const base = g.gridId || "main";
        // 대화 상자 폼 — 여는 쪽과 열린 쪽이 같은 이름으로 올라오면 열린 쪽을 쓴다.
        const same = g.form && !auto.includes(g) ? grids.get(base) : undefined;
        if (g.form && same?.form) {
          if (same.form.recordKey() === null && (g.form.recordKey() !== null || !same.form.canNew())) grids.set(base, g);
          continue;
        }
        let id = base;
        for (let n = 2; grids.has(id); n++) id = `${base}#${n}`;
        grids.set(id, g);
      }
      // 단추는 화면에 놓인 순서로 준다(등록 순서는 안쪽 부품이 먼저라 화면 순서와 다르다).
      const actions = [...s.actions.values()].flatMap((a) => a.list()).sort(byPlace);
      const trees = new Map<string, ScreenTreeHandle>();
      for (const t of s.trees.values()) {
        if (t.visible?.() === false) continue;
        const base = t.treeId || "main";
        let id = base;
        for (let n = 2; trees.has(id); n++) id = `${base}#${n}`;
        trees.set(id, t);
      }
      if (s.searches.size === 0 && grids.size === 0 && actions.length === 0 && s.limited.size === 0 && trees.size === 0) return null;
      return { searches: [...s.searches.values()], grids, actions, limited: s.limited.size > 0, trees };
    },
  };
}

const GLOBAL_KEY = "__dkOasisScreenOpsStore__";

interface GlobalCache {
  [GLOBAL_KEY]?: ScreenOpsStore;
}

const cache = globalThis as unknown as GlobalCache;

export const screenOpsStore: ScreenOpsStore = cache[GLOBAL_KEY] ?? (cache[GLOBAL_KEY] = createScreenOpsStore());
