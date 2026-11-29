/** @vitest-environment happy-dom */
/** 권한 자료 바뀜 알림 — 다른 화면의 저장을 받아 그 화면이 다시 보일 때 한 번 다시 읽는다. JSX 없이 createElement 로 쓴다. */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { TabPageContext } from "@dk-oasis/shared/portal-shell";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  PERM_CHANGE_EVENT,
  PERM_CHANGE_STORAGE_KEY,
  notifyPermChanged,
  usePermChangeRefresh,
  type PermChangeHandle,
  type PermChangeRefreshOptions,
  type PermChangeScreen,
} from "./perm-change-signal";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const activate = (tabId: string) => act(() => void window.dispatchEvent(new CustomEvent("portal-tab-activated", { detail: { tabId } })));
const focus = () => act(() => void window.dispatchEvent(new Event("focus")));
/** 다른 창이 저장소에 알림을 적었다(storage 이벤트는 다른 문서에서만 난다). */
const otherWindow = () =>
  act(() =>
    void window.dispatchEvent(
      new StorageEvent("storage", { key: PERM_CHANGE_STORAGE_KEY, newValue: JSON.stringify({ from: "commPermBench", source: "x", at: 1 }) }),
    ),
  );

/** 메모리 localStorage — 이 Node 는 --localstorage-file 없이 localStorage 를 주지 않아 happy-dom 값이 가려진다(menuSet.m23.test 와 같음). */
function memoryStorage(): Storage {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    clear: () => m.clear(),
    getItem: (k: string) => m.get(k) ?? null,
    key: (i: number) => [...m.keys()][i] ?? null,
    removeItem: (k: string) => void m.delete(k),
    setItem: (k: string, v: string) => void m.set(k, String(v)),
  };
}
beforeEach(() => {
  vi.stubGlobal("localStorage", memoryStorage());
});
afterEach(() => {
  vi.unstubAllGlobals();
});

interface Mounted {
  root: Root;
  handle: { current: PermChangeHandle | null };
}

function mount(
  screen: PermChangeScreen,
  tabId: string | undefined,
  refresh: () => boolean | void,
  opts?: PermChangeRefreshOptions,
): Mounted {
  const handle: { current: PermChangeHandle | null } = { current: null };
  const Probe = () => {
    handle.current = usePermChangeRefresh(screen, refresh, opts);
    return null;
  };
  const root = createRoot(document.createElement("div"));
  act(() =>
    root.render(createElement(TabPageContext.Provider, { value: { pageId: `mcm:csa/${screen}`, serviceId: "", tabId } }, createElement(Probe))),
  );
  return { root, handle };
}

describe("notifyPermChanged", () => {
  it("같은 문서에 이벤트를 보내고 저장소에 매번 다른 값을 적는다", () => {
    const got: unknown[] = [];
    const on = (e: Event) => got.push((e as CustomEvent).detail);
    window.addEventListener(PERM_CHANGE_EVENT, on);
    notifyPermChanged("commMenuMng");
    const first = window.localStorage.getItem(PERM_CHANGE_STORAGE_KEY);
    notifyPermChanged("commMenuMng");
    window.removeEventListener(PERM_CHANGE_EVENT, on);
    expect(got).toHaveLength(2);
    expect(got[0]).toMatchObject({ from: "commMenuMng", source: "commMenuMng" });
    expect(window.localStorage.getItem(PERM_CHANGE_STORAGE_KEY)).not.toBe(first);
  });
});

describe("usePermChangeRefresh", () => {
  const mounted: Mounted[] = [];
  const refresh = vi.fn<() => boolean | void>();
  const add = (...a: Parameters<typeof mount>) => {
    const m = mount(...a);
    mounted.push(m);
    return m;
  };
  beforeEach(() => {
    refresh.mockReset();
  });
  afterEach(() => {
    for (const m of mounted.splice(0)) act(() => m.root.unmount());
  });

  it("(a)(b)(c) 다른 탭이 저장하면 자기 탭으로 돌아올 때 한 번 다시 읽는다", () => {
    add("commRoleMng", "t-role", refresh);
    activate("t-bench");
    notifyPermChanged("commPermBench");
    expect(refresh).not.toHaveBeenCalled();
    activate("t-role");
    expect(refresh).toHaveBeenCalledTimes(1);
    // 한 번 읽으면 낡음이 풀린다
    activate("t-bench");
    activate("t-role");
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("알림이 없으면 돌아와도 다시 읽지 않는다(m25 캐시 유지)", () => {
    add("commRoleMng", "t-role", refresh);
    activate("t-other");
    activate("t-role");
    expect(refresh).not.toHaveBeenCalled();
  });

  it("다른 탭이 활성화될 때는 부르지 않는다(R10 — 자기 탭만)", () => {
    add("commRoleMng", "t-role", refresh);
    activate("t-a");
    notifyPermChanged("commMenuMng");
    activate("t-b");
    expect(refresh).not.toHaveBeenCalled();
  });

  it("자기 인스턴스가 낸 알림은 받지 않고, 같은 화면의 다른 탭은 받는다", () => {
    const other = vi.fn();
    const a = add("commRoleMng", "t-1", refresh);
    add("commRoleMng", "t-2", other);
    activate("t-1");
    act(() => a.handle.current?.notify());
    activate("t-2");
    activate("t-1");
    expect(refresh).not.toHaveBeenCalled();
    expect(other).toHaveBeenCalledTimes(1);
  });

  it("refresh 가 false 면 낡음을 두고 다음 복귀 때 다시 시도한다", () => {
    refresh.mockReturnValueOnce(false);
    add("commRoleMng", "t-role", refresh);
    activate("t-x");
    notifyPermChanged("commPermBench");
    activate("t-role");
    activate("t-x");
    activate("t-role");
    expect(refresh).toHaveBeenCalledTimes(2);
    activate("t-x");
    activate("t-role");
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it("markFresh 는 낡음을 지운다(스스로 조회함)", () => {
    const m = add("commRoleMng", "t-role", refresh);
    activate("t-x");
    notifyPermChanged("commPermBench");
    act(() => m.handle.current?.markFresh());
    activate("t-role");
    expect(refresh).not.toHaveBeenCalled();
  });

  it("다른 창(분리 창)의 저장은 이 창이 focus 될 때 다시 읽는다 — 탭이 뒤에 있으면 복귀 때", () => {
    add("commPermBench", undefined, refresh);
    otherWindow();
    expect(refresh).not.toHaveBeenCalled();
    focus();
    expect(refresh).toHaveBeenCalledTimes(1);
    focus();
    expect(refresh).toHaveBeenCalledTimes(1);

    const back = vi.fn();
    add("commRoleMng", "t-role", back);
    activate("t-other");
    otherWindow();
    focus();
    expect(back).not.toHaveBeenCalled();
    activate("t-role");
    expect(back).toHaveBeenCalledTimes(1);
  });

  it("refreshOnEveryReturn 이면 알림 없이도 돌아올 때마다 부르고 처음 활성은 건너뛴다(작업대)", () => {
    add("commPermBench", "t-bench", refresh, { refreshOnEveryReturn: true });
    activate("t-bench");
    expect(refresh).not.toHaveBeenCalled();
    activate("t-x");
    activate("t-bench");
    expect(refresh).toHaveBeenCalledTimes(1);
    activate("t-bench");
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});
