import type { ScreenEntry, ScreenGridHandle, ScreenSearchHandle } from "./types";

/**
 * 탭마다 화면이 올린 조회 조건 영역과 그리드를 보관한다. 구독이 없다 — 부를 때 읽기만 하므로 등록이 렌더를 일으키지 않는다.
 * 키는 탭 id(없으면 pageId). tsup entry 가 나뉘어도 하나가 되게 globalThis 에 둔다.
 */
export interface ScreenOpsStore {
  registerSearch(key: string, owner: string, handle: ScreenSearchHandle): () => void;
  registerGrid(key: string, owner: string, handle: ScreenGridHandle): () => void;
  /** 화면이 일부만 조회했음을 알린다. 같은 탭에서 하나라도 켜져 있으면 일부 조회다. */
  setLimited(key: string, owner: string, on: boolean): void;
  get(key: string): ScreenEntry | null;
}

interface Slot {
  searches: Map<string, ScreenSearchHandle>;
  grids: Map<string, ScreenGridHandle>;
  limited: Set<string>;
}

export function createScreenOpsStore(): ScreenOpsStore {
  const slots = new Map<string, Slot>();
  const slotOf = (key: string): Slot => {
    let s = slots.get(key);
    if (!s) slots.set(key, (s = { searches: new Map(), grids: new Map(), limited: new Set() }));
    return s;
  };
  const prune = (key: string) => {
    const s = slots.get(key);
    if (s && s.searches.size === 0 && s.grids.size === 0 && s.limited.size === 0) slots.delete(key);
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
    setLimited(key, owner, on) {
      if (!key) return;
      if (on) slotOf(key).limited.add(owner);
      else {
        slots.get(key)?.limited.delete(owner);
        prune(key);
      }
    },
    get(key) {
      const s = slots.get(key);
      if (!s) return null;
      const grids = new Map<string, ScreenGridHandle>();
      for (const g of s.grids.values()) {
        const base = g.gridId || "main";
        // 대화 상자 폼 — 여는 쪽과 열린 쪽이 같은 이름으로 올라오면 열린 쪽을 쓴다.
        const same = g.form ? grids.get(base) : undefined;
        if (g.form && same?.form) {
          if (same.form.recordKey() === null && (g.form.recordKey() !== null || !same.form.canNew())) grids.set(base, g);
          continue;
        }
        let id = base;
        for (let n = 2; grids.has(id); n++) id = `${base}#${n}`;
        grids.set(id, g);
      }
      return { searches: [...s.searches.values()], grids, limited: s.limited.size > 0 };
    },
  };
}

const GLOBAL_KEY = "__dkOasisScreenOpsStore__";

interface GlobalCache {
  [GLOBAL_KEY]?: ScreenOpsStore;
}

const cache = globalThis as unknown as GlobalCache;

export const screenOpsStore: ScreenOpsStore = cache[GLOBAL_KEY] ?? (cache[GLOBAL_KEY] = createScreenOpsStore());
