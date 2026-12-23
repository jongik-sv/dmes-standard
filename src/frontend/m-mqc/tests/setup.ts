// happy-dom 에 없는 브라우저 API 를 Mantine 이 요구한다(shared·m-mdm tests/setup.ts 와 같은 폴리필).
if (typeof window !== "undefined") {
  window.matchMedia ??= (query: string) =>
    ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }) as MediaQueryList;
  if (!("ResizeObserver" in window)) {
    class RO {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
    (window as unknown as { ResizeObserver: typeof RO }).ResizeObserver = RO;
  }
}

// Node 25+ 는 전역 localStorage 를 undefined 로 둔다. 화면 틀이 읽으므로 메모리 저장소를 넣는다.
for (const name of ["localStorage", "sessionStorage"] as const) {
  if ((globalThis as Record<string, unknown>)[name]) continue;
  const map = new Map<string, string>();
  Object.defineProperty(globalThis, name, {
    configurable: true,
    writable: true,
    value: {
      get length() {
        return map.size;
      },
      clear: () => map.clear(),
      getItem: (k: string) => map.get(k) ?? null,
      key: (i: number) => [...map.keys()][i] ?? null,
      removeItem: (k: string) => void map.delete(k),
      setItem: (k: string, v: string) => void map.set(k, String(v)),
    } satisfies Storage,
  });
}

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
