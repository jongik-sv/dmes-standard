import { normalizeDevices, type Device, type DeviceId } from "./device";

/** 화면 정의(spec-format.md §1)의 타입과 방어적 정리. 빠진 필드·모르는 값이 있어도 그릴 수 있는 모양으로 바꾼다. */

export type Tone = "info" | "success" | "warning" | "danger" | "muted";
export type Kind = "text" | "number" | "date" | "badge" | "progress";
export type Cell = string | number | boolean | null;
export type Row = Record<string, Cell>;
export type Option = { value: string; label: string };

export type Column = {
  key: string;
  header: string;
  width?: number;
  kind: Kind;
  pinned: boolean;
  editable: boolean;
  tones: Record<string, Tone>;
  children?: Column[];
};
export type Button = { id: string; label: string; primary: boolean };
export type Filter = {
  key: string;
  field: string;
  label: string;
  type: "text" | "select" | "date" | "dateRange";
  options: Option[];
  value: string;
  valueTo: string;
};
export type Grid = {
  id: string;
  title: string;
  rowKey: string;
  parentKey?: string;
  buttons: Button[];
  columns: Column[];
  rowTone: { field: string; equals: string; tone: Tone } | null;
  rows: Row[];
};
export type Field = {
  key: string;
  label: string;
  type: "text" | "number" | "select" | "date" | "textarea";
  required: boolean;
  options: Option[];
};
export type Spec = {
  screenId: string;
  title: string;
  breadcrumb: string;
  buttons: Button[];
  filters: Filter[];
  grids: Grid[];
  form: { title: string; fields: Field[] } | null;
  popup: { title: string; openButton: string; fields: Field[] } | null;
  devices: Device[];
  /** 창에서 앞에 보일 것. 없거나 모르면 null. */
  front: "pc" | DeviceId | null;
};

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const objects = (v: unknown): Obj[] => (Array.isArray(v) ? v.filter(isObj) : []);
const text = (v: unknown, fallback = ""): string =>
  typeof v === "string" ? v : typeof v === "number" || typeof v === "boolean" ? String(v) : fallback;
const oneOf = <T extends string>(v: unknown, list: readonly T[], fallback: T): T =>
  list.includes(v as T) ? (v as T) : fallback;

const TONES = ["info", "success", "warning", "danger", "muted"] as const;
const KINDS = ["text", "number", "date", "badge", "progress"] as const;

const options = (v: unknown): Option[] =>
  (Array.isArray(v) ? v : []).flatMap((o) =>
    typeof o === "string"
      ? [{ value: o, label: o }]
      : isObj(o)
        ? [{ value: text(o.value), label: text(o.label, text(o.value)) }]
        : [],
  );

const buttons = (v: unknown): Button[] =>
  objects(v).map((b, i) => ({
    id: text(b.id, `btn_${i}`),
    label: text(b.label, "버튼"),
    primary: b.primary === true,
  }));

const columns = (v: unknown, depth = 0): Column[] =>
  objects(v).map((c, i) => {
    const key = text(c.key, `col${depth}_${i}`);
    const tones: Record<string, Tone> = {};
    if (isObj(c.tones)) {
      for (const [value, tone] of Object.entries(c.tones)) tones[value] = oneOf(tone, TONES, "muted");
    }
    const width = Number(c.width);
    return {
      key,
      header: text(c.header, key),
      width: width > 0 ? width : undefined,
      kind: oneOf(c.kind, KINDS, "text"),
      pinned: c.pinned === true,
      editable: c.editable === true,
      tones,
      children: depth === 0 && Array.isArray(c.children) ? columns(c.children, 1) : undefined,
    };
  });

function rows(v: unknown, rowKey: string): Row[] {
  const seen = new Set<string>();
  return objects(v).map((source, i) => {
    const row: Row = {};
    for (const [k, value] of Object.entries(source)) {
      row[k] = typeof value === "object" && value !== null ? JSON.stringify(value) : (value as Cell);
    }
    // 그리드는 행마다 다른 키가 있어야 한다.
    let id = text(row[rowKey]);
    if (!id || seen.has(id)) {
      id = `${id}#${i + 1}`;
      row[rowKey] = id;
    }
    seen.add(id);
    return row;
  });
}

const grid = (g: Obj, index: number): Grid => {
  const id = index === 0 ? "master" : "detail";
  const rowKey = text(g.rowKey, "id");
  const tone = isObj(g.rowTone) ? g.rowTone : null;
  return {
    id: text(g.id, id),
    title: text(g.title, "목록"),
    rowKey,
    parentKey: text(g.parentKey) || undefined,
    buttons: buttons(g.buttons),
    columns: columns(g.columns),
    rowTone: tone
      ? { field: text(tone.field), equals: text(tone.equals), tone: oneOf(tone.tone, TONES, "warning") }
      : null,
    rows: rows(g.rows, rowKey),
  };
};

const fields = (v: unknown): Field[] =>
  objects(v).map((f, i) => ({
    key: text(f.key, `field${i}`),
    label: text(f.label, text(f.key, "항목")),
    type: oneOf(f.type, ["text", "number", "select", "date", "textarea"] as const, "text"),
    required: f.required === true,
    options: options(f.options),
  }));

/** 객체가 아니면 null — 창은 직전 화면을 유지한다. */
export function normalizeSpec(raw: unknown): Spec | null {
  if (!isObj(raw)) return null;
  const filters: Filter[] = objects(raw.filters).map((f, i) => {
    const key = text(f.key, `filter${i}`);
    const type = oneOf(f.type, ["text", "select", "date", "dateRange"] as const, "text");
    const range = Array.isArray(f.value) ? f.value : [];
    return {
      key,
      field: text(f.field, key),
      label: text(f.label, key),
      type,
      options: options(f.options),
      value: type === "dateRange" ? text(range[0]) : text(f.value),
      valueTo: type === "dateRange" ? text(range[1]) : "",
    };
  });
  return {
    devices: normalizeDevices(raw.devices),
    front: raw.front === "pc" || raw.front === "phone" || raw.front === "kiosk" ? raw.front : null,
    screenId: text(raw.screenId, "NEW"),
    title: text(raw.title, "화면 시안"),
    breadcrumb: text(raw.breadcrumb),
    buttons: buttons(raw.buttons),
    filters,
    grids: objects(raw.grids).slice(0, 2).map(grid),
    form: isObj(raw.form) ? { title: text(raw.form.title, "상세"), fields: fields(raw.form.fields) } : null,
    popup: isObj(raw.popup)
      ? {
          title: text(raw.popup.title, "등록"),
          openButton: text(raw.popup.openButton, "btn_new"),
          fields: fields(raw.popup.fields),
        }
      : null,
  };
}

export type Request = { id: string; title: string; status: string; source: string; note: string };
export type ViewState = {
  version: number;
  spec: Spec;
  changed: string[];
  requests: Request[];
  publishedVersion: number | null;
  /** shot.json 에만 있다. */
  createdAt: string;
  instruction: string;
};

export function normalizeState(raw: unknown): ViewState | null {
  if (!isObj(raw)) return null;
  const spec = normalizeSpec(raw.spec);
  if (!spec) return null;
  return {
    version: Number(raw.version) || 0,
    spec,
    changed: Array.isArray(raw.changed) ? raw.changed.map((c) => text(c)) : [],
    requests: objects(raw.requests).map((r, i) => ({
      id: text(r.id, `R${i + 1}`),
      title: text(r.title),
      status: text(r.status),
      source: text(r.source, "ok"),
      note: text(r.note),
    })),
    createdAt: text(raw.createdAt),
    instruction: text(raw.instruction),
    publishedVersion: typeof raw.publishedVersion === "number" ? raw.publishedVersion : null,
  };
}
