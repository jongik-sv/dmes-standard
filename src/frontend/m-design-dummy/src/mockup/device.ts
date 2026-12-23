/** 휴대폰 앱·현장 터치 화면(spec-format §1 devices)의 타입과 방어적 정리, 값 풀기. */

export type DeviceId = "phone" | "kiosk";
export type PageKind = "page" | "sheet" | "done";
export type Json = unknown;
export type Obj = Record<string, unknown>;
export type Component = Obj & { id: string; component: string };
export type Page = {
  id: string;
  title: string;
  kind: PageKind;
  components: Record<string, Component>;
  footer: string[];
};
export type Device = {
  id: DeviceId;
  title: string;
  start: string;
  data: Obj;
  tabs: { page: string; label: string; icon: string }[];
  pages: Page[];
  /** 캡처와 진행자의 건너뛰기에만 쓰는 예시 값: {"/경로": 값}. */
  sample: Obj;
};

export const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const list = (v: unknown): Obj[] => (Array.isArray(v) ? v.filter(isObj) : []);
export const str = (v: unknown): string =>
  typeof v === "string" ? v : typeof v === "number" || typeof v === "boolean" ? String(v) : "";

function page(raw: Obj, index: number): Page {
  const components: Record<string, Component> = {};
  for (const c of list(raw.components).slice(0, 80)) {
    const id = str(c.id);
    if (id) components[id] = { ...c, id, component: str(c.component) };
  }
  return {
    id: str(raw.id) || `page${index}`,
    title: str(raw.title),
    kind: raw.kind === "sheet" || raw.kind === "done" ? raw.kind : "page",
    components,
    footer: Array.isArray(raw.footer) ? raw.footer.map(str).filter(Boolean).slice(0, 2) : [],
  };
}

/** 종류를 모르거나 페이지가 없는 기기는 버린다. 종류마다 하나만 둔다. */
export function normalizeDevices(raw: unknown): Device[] {
  const devices: Device[] = [];
  for (const d of list(raw)) {
    const id = d.id;
    if ((id !== "phone" && id !== "kiosk") || devices.some((x) => x.id === id)) continue;
    const pages = list(d.pages).slice(0, 12).map(page);
    if (!pages.length) continue;
    const has = (p: string) => pages.some((x) => x.id === p);
    devices.push({
      id,
      title: str(d.title),
      start: has(str(d.start)) ? str(d.start) : pages[0].id,
      data: isObj(d.data) ? d.data : {},
      sample: isObj(d.sample) ? Object.fromEntries(Object.entries(d.sample).filter(([k]) => k.startsWith("/"))) : {},
      tabs:
        id === "phone"
          ? list(d.tabs)
              .map((t) => ({ page: str(t.page), label: str(t.label), icon: str(t.icon) }))
              .filter((t) => has(t.page))
              .slice(0, 4)
          : [],
      pages,
    });
  }
  return devices;
}

/* ── 값 연결: {"@path":"/a/b"}. "/" 로 시작하지 않으면 목록 행(base) 기준 ── */

export const bindingPath = (v: unknown, base: string): string | null => {
  if (!isObj(v) || typeof v["@path"] !== "string") return null;
  const path = v["@path"];
  return path.startsWith("/") ? path : `${base}/${path}`;
};

const tokens = (path: string) => path.split("/").filter(Boolean);

export function getAtPath(model: unknown, path: string): unknown {
  return tokens(path).reduce<unknown>(
    (cur, key) => (typeof cur === "object" && cur !== null && Object.hasOwn(cur, key) ? (cur as Obj)[key] : undefined),
    model,
  );
}

export function setAtPath(model: unknown, path: string, value: unknown): Obj {
  const [key, ...rest] = tokens(path);
  if (key === undefined || key === "__proto__") return model as Obj;
  const copy = (Array.isArray(model) ? [...model] : { ...(isObj(model) ? model : {}) }) as Obj;
  copy[key] = rest.length ? setAtPath(copy[key], rest.join("/"), value) : value;
  return copy;
}

/** sample 을 덮는다. keep 이 참인 경로는 건드리지 않는다. */
export function withSample(data: Obj, sample: Obj, keep?: (current: unknown, path: string) => boolean): Obj {
  return Object.entries(sample).reduce(
    (acc, [path, value]) => (keep?.(getAtPath(acc, path), path) ? acc : setAtPath(acc, path, value)),
    data,
  );
}

export const resolve = (v: unknown, data: unknown, base: string): unknown => {
  const path = bindingPath(v, base);
  return path === null ? v : getAtPath(data, path);
};
export const resolveText = (v: unknown, data: unknown, base: string): string => str(resolve(v, data, base));
