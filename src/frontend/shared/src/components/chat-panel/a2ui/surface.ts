/**
 * AI 가 보낸 A2UI 1.0 작은 화면(surface)을 읽고 검사한다 — 「DMES 채팅 카탈로그」 부품만 받는다.
 * 그리기는 A2uiSurfaceView 가 한다. 이 파일은 React 없이 돈다(브라우저 반복·시험 스크립트에서도 쓴다).
 *
 * 받는 메시지: createSurface(하나) · updateComponents · updateDataModel. 그 밖의 메시지와 함수 실행 단추(functionCall)는 받지 않는다.
 * 값 연결: {"@path":"/a/b"}(JSON Pointer). 목록 틀(template) 안에서는 "/" 로 시작하지 않는 경로가 그 행 기준이다.
 */

export const A2UI_VERSION = "1.0";
export const A2UI_CATALOG_ID = "dmes-chat/v1";

/**
 * 받는 부품. Table 은 DMES 가 더한 읽기 전용 표다.
 * PickList·FormCard·ResultTable 은 DMES 큰 부품이다 — 모델은 값만 채우고 배치·단추·검사·합계는 화면이 맡는다(작은 모델이 조립하다 틀리지 않게).
 */
export const A2UI_COMPONENTS = ["Text", "Row", "Column", "Card", "Divider", "List", "Button", "TextField", "DateTimeInput", "ChoicePicker", "CheckBox", "Table", "PickList", "FormCard", "ResultTable"] as const;
/** 큰 부품 — 자기 상태와 단추를 갖는다. */
export const A2UI_COMPOSITES = new Set<string>(["PickList", "FormCard"]);
export const FORM_FIELD_TYPES = ["text", "longText", "number", "date", "time", "checkbox", "select"] as const;
export type A2uiComponentName = (typeof A2UI_COMPONENTS)[number];

/** 검사 함수(@checks)와 글 함수. */
export const A2UI_FUNCTIONS = ["required", "numeric", "length", "formatNumber"] as const;

const LIMITS = { components: 80, jsonChars: 24_000, tableRows: 100, tableColumns: 12, options: 50, text: 2_000, errors: 8, depth: 12, pickOptions: 30, formFields: 20 };
/** 할 일이 아닌 단추 글 — 「적용」 으로 바꾼다. */
const VAGUE_LABEL = /알려\s*주|선택\s*후|눌러\s*주|골라\s*주/;
/** 큰 부품의 상태는 데이터 모델의 이 아래에 둔다. */
export const compositePath = (c: { id: string; component: string }, key?: string) =>
  `/__${c.component === "PickList" ? "pick" : "form"}/${c.id}${key === undefined ? "" : `/${key}`}`;
const ID = /^[A-Za-z0-9_-]{1,64}$/;
const INPUTS = new Set<string>(["TextField", "DateTimeInput", "ChoicePicker", "CheckBox"]);
/** 값 연결을 글로 쓴 흔적 — 「$/x」 「${x}」 「{{x}}」. 사용자에게 그대로 보이므로 막는다. */
const LITERAL_BINDING = /\$\{[^}]*\}|\$\/[A-Za-z_]|\{\{[^}]*\}\}/;

export type A2uiJson = null | boolean | number | string | A2uiJson[] | { [k: string]: A2uiJson };

export interface A2uiComponent {
  id: string;
  component: A2uiComponentName;
  [prop: string]: unknown;
}

export interface A2uiSurface {
  surfaceId: string;
  /** id → 부품. root 가 있다. */
  components: Record<string, A2uiComponent>;
  dataModel: Record<string, A2uiJson>;
}

export type A2uiParseResult = { ok: true; surface: A2uiSurface } | { ok: false; errors: string[] };

/** 단추를 눌렀을 때 AI 에 돌려줄 것. */
export interface A2uiAction {
  surfaceId: string;
  name: string;
  context: Record<string, A2uiJson>;
  /** 사용자에게 보일 한 줄(단추의 userMessage, 없으면 단추 글). */
  userMessage: string;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isBinding = (v: unknown): v is { "@path": string } => isRecord(v) && typeof v["@path"] === "string" && Object.keys(v).length === 1;
const isCall = (v: unknown): v is { "@call": string; args?: Record<string, unknown> } => isRecord(v) && typeof v["@call"] === "string";

// ── JSON Pointer ─────────────────────────────────────────────

function tokens(pointer: string): string[] {
  if (pointer === "" || pointer === "/") return [];
  return pointer
    .replace(/^\//, "")
    .split("/")
    .map((t) => t.replace(/~1/g, "/").replace(/~0/g, "~"));
}

/** 경로의 값. 없으면 undefined. */
export function getAtPath(model: unknown, pointer: string): unknown {
  let cur: unknown = model;
  for (const t of tokens(pointer)) {
    if (Array.isArray(cur)) cur = /^\d+$/.test(t) ? cur[Number(t)] : undefined;
    else if (isRecord(cur)) cur = Object.prototype.hasOwnProperty.call(cur, t) ? cur[t] : undefined;
    else return undefined;
  }
  return cur;
}

/** 경로에 값을 넣은 새 모델. 중간 칸이 없으면 객체로 만든다. */
export function setAtPath<T>(model: T, pointer: string, value: unknown): T {
  const ts = tokens(pointer);
  if (ts.length === 0) return value as T;
  const put = (cur: unknown, i: number): unknown => {
    const t = ts[i];
    const last = i === ts.length - 1;
    if (Array.isArray(cur) && /^\d+$/.test(t)) {
      const next = [...cur];
      next[Number(t)] = last ? value : put(cur[Number(t)], i + 1);
      return next;
    }
    const base = isRecord(cur) ? cur : {};
    return { ...base, [t]: last ? value : put(base[t], i + 1) };
  };
  return put(model, 0) as T;
}

/** 경로를 절대 경로로 — 목록 틀 안이면 행 경로 기준. */
export function absolutePath(path: string, scope: string): string {
  if (path.startsWith("/")) return path;
  const rel = path.replace(/^\.\//, "");
  return rel === "" || rel === "." ? scope || "/" : `${scope.replace(/\/$/, "")}/${rel}`;
}

// ── 값 풀기 ─────────────────────────────────────────────────

/** 글·값 칸 하나를 푼다 — 그대로 값 · {"@path"} · {"@call"}. */
export function resolveValue(v: unknown, model: unknown, scope = ""): unknown {
  if (isBinding(v)) return getAtPath(model, absolutePath(v["@path"], scope));
  if (isCall(v)) return callFunction(v["@call"], isRecord(v.args) ? v.args : {}, model, scope);
  return v;
}

/** 보일 글. 값이 없으면 빈 글. 숫자는 그대로 글로. */
export function resolveText(v: unknown, model: unknown, scope = ""): string {
  const r = resolveValue(v, model, scope);
  if (r == null) return "";
  if (typeof r === "string") return r;
  if (typeof r === "number" || typeof r === "boolean") return String(r);
  return JSON.stringify(r);
}

export interface CheckResult {
  valid: boolean;
  message: string;
}

const isEmpty = (v: unknown) => v == null || v === "" || (Array.isArray(v) && v.length === 0);

function callFunction(name: string, args: Record<string, unknown>, model: unknown, scope: string): unknown {
  const arg = (k: string) => resolveValue(args[k], model, scope);
  switch (name) {
    case "required":
      return { valid: !isEmpty(arg("value")), message: "꼭 넣어야 합니다" } satisfies CheckResult;
    case "numeric": {
      const raw = arg("value");
      const n = typeof raw === "number" ? raw : typeof raw === "string" && raw.trim() !== "" ? Number(raw) : NaN;
      const min = typeof args.min === "number" ? args.min : -Infinity;
      const max = typeof args.max === "number" ? args.max : Infinity;
      if (isEmpty(raw)) return { valid: true, message: "" };
      const valid = Number.isFinite(n) && n >= min && n <= max;
      return { valid, message: Number.isFinite(n) ? rangeMessage(min, max) : "숫자만 넣습니다" } satisfies CheckResult;
    }
    case "length": {
      const s = resolveText(args.value, model, scope);
      const min = typeof args.min === "number" ? args.min : 0;
      const max = typeof args.max === "number" ? args.max : Infinity;
      return { valid: s.length === 0 || (s.length >= min && s.length <= max), message: `${min > 0 ? `${min}자 이상 ` : ""}${Number.isFinite(max) ? `${max}자 이하` : ""}`.trim() } satisfies CheckResult;
    }
    case "formatNumber": {
      const raw = arg("value");
      const n = typeof raw === "number" ? raw : Number(raw);
      if (raw == null || raw === "" || !Number.isFinite(n)) return raw == null ? "" : String(raw);
      const d = arg("decimals");
      const decimals = typeof d === "number" && d >= 0 && d <= 6 ? Math.floor(d) : undefined;
      return n.toLocaleString("ko-KR", decimals === undefined ? undefined : { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
    }
    default:
      return undefined;
  }
}

function rangeMessage(min: number, max: number): string {
  if (Number.isFinite(min) && Number.isFinite(max)) return `${min}~${max} 사이 숫자`;
  if (Number.isFinite(min)) return `${min} 이상 숫자`;
  if (Number.isFinite(max)) return `${max} 이하 숫자`;
  return "숫자만 넣습니다";
}

/** 부품의 @checks 를 돌려 처음 틀린 것의 글을 준다. 모두 맞으면 null. */
export function firstFailedCheck(component: A2uiComponent, model: unknown, scope = ""): string | null {
  const checks = Array.isArray(component["@checks"]) ? component["@checks"] : [];
  for (const c of checks) {
    if (!isRecord(c)) continue;
    const r = resolveValue(c.condition, model, scope);
    const valid = isRecord(r) ? r.valid !== false : r !== false && r != null;
    if (!valid) return typeof c.message === "string" && c.message ? c.message : isRecord(r) && typeof r.message === "string" && r.message ? r.message : "값을 확인해 주세요";
  }
  return null;
}

/** 단추의 action 을 푼다 — 돌려줄 값(context)은 지금 데이터 모델로. */
export function resolveAction(surface: A2uiSurface, button: A2uiComponent, model: unknown, scope = "", label = ""): A2uiAction | null {
  const action = isRecord(button.action) ? button.action : null;
  const event = action && isRecord(action.event) ? action.event : null;
  if (!event || typeof event.name !== "string") return null;
  const context: Record<string, A2uiJson> = {};
  for (const [k, v] of Object.entries(isRecord(event.context) ? event.context : {})) {
    const r = resolveValue(v, model, scope);
    context[k] = (r === undefined ? null : r) as A2uiJson;
  }
  const message = event.userMessage !== undefined ? resolveText(event.userMessage, model, scope) : "";
  return { surfaceId: surface.surfaceId, name: event.name, context, userMessage: message || label || event.name };
}

// ── 읽기·검사 ────────────────────────────────────────────────

/**
 * 괄호 짝만 맞춘다 — 글 안의 괄호는 건드리지 않는다. 짝이 안 맞는 닫는 괄호를 만나면 빠진 닫는 괄호를 먼저 넣고,
 * 열린 적 없는 닫는 괄호는 버리고, 끝에 남은 것은 닫는다. 그 밖의 문법 오류는 고치지 않는다.
 */
export function balanceBrackets(text: string): string {
  const stack: string[] = [];
  let out = "";
  let inString = false;
  let escaped = false;
  for (const ch of text) {
    if (inString) {
      out += ch;
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === "{") stack.push("}");
    else if (ch === "[") stack.push("]");
    else if (ch === "}" || ch === "]") {
      if (!stack.includes(ch)) continue;
      while (stack.length > 0 && stack[stack.length - 1] !== ch) out += stack.pop();
      stack.pop();
    }
    out += ch;
  }
  if (inString) out += '"';
  while (stack.length > 0) out += stack.pop();
  return out;
}

/** 도구 인자(배열·{messages}·메시지 하나·JSON 글)를 메시지 배열로. */
function toMessages(input: unknown): unknown[] | string {
  let v = input;
  if (typeof v === "string") {
    const text = v.trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
    if (text.length > LIMITS.jsonChars) return `화면 JSON 이 너무 깁니다(${LIMITS.jsonChars}자까지). 부품과 행을 줄이세요.`;
    try {
      v = JSON.parse(text);
    } catch (e) {
      // 사내 모델은 닫는 괄호 하나를 자주 빠뜨린다(]}] ← ]}}]). 괄호 짝만 맞춰 한 번 더 읽는다.
      const fixed = balanceBrackets(text);
      try {
        v = JSON.parse(fixed);
      } catch {
        return `JSON 을 읽을 수 없습니다: ${e instanceof Error ? e.message : "형식 오류"}. 따옴표·쉼표·괄호를 확인하세요.`;
      }
    }
  } else if (JSON.stringify(v ?? null).length > LIMITS.jsonChars) return `화면 JSON 이 너무 깁니다(${LIMITS.jsonChars}자까지). 부품과 행을 줄이세요.`;
  if (isRecord(v) && Array.isArray(v.messages)) return v.messages;
  if (Array.isArray(v)) return v;
  if (isRecord(v)) return [v];
  return "ui 는 A2UI 메시지 배열이어야 합니다.";
}

/** AI 가 보낸 화면을 읽고 검사한다. 틀리면 AI 가 고칠 수 있는 글로 오류를 준다(최대 8개). */
export function parseA2uiSurface(input: unknown): A2uiParseResult {
  const messages = toMessages(input);
  if (typeof messages === "string") return { ok: false, errors: [messages] };
  const errors: string[] = [];
  const err = (m: string) => {
    if (!errors.includes(m)) errors.push(m);
  };

  let surfaceId: string | null = null;
  let dataModel: Record<string, A2uiJson> = {};
  const list: unknown[] = [];
  messages.forEach((m, i) => {
    if (!isRecord(m)) return err(`메시지 ${i + 1}: 객체가 아닙니다.`);
    if (m.version !== undefined && m.version !== A2UI_VERSION) err(`메시지 ${i + 1}: version 은 "${A2UI_VERSION}" 입니다.`);
    if (isRecord(m.createSurface)) {
      const c = m.createSurface;
      if (surfaceId !== null) return err("createSurface 는 하나만 씁니다.");
      surfaceId = typeof c.surfaceId === "string" && c.surfaceId.trim() ? c.surfaceId : "s";
      if (isRecord(c.dataModel)) dataModel = c.dataModel as Record<string, A2uiJson>;
      if (Array.isArray(c.components)) list.push(...c.components);
    } else if (isRecord(m.updateComponents)) {
      if (surfaceId === null) return err("updateComponents 앞에 createSurface 가 있어야 합니다.");
      if (Array.isArray(m.updateComponents.components)) list.push(...m.updateComponents.components);
      else err("updateComponents.components 는 배열입니다.");
    } else if (isRecord(m.updateDataModel)) {
      if (surfaceId === null) return err("updateDataModel 앞에 createSurface 가 있어야 합니다.");
      const u = m.updateDataModel;
      const path = typeof u.path === "string" ? u.path : "/";
      const next = setAtPath(dataModel as unknown, path, u.value);
      if (isRecord(next)) dataModel = next as Record<string, A2uiJson>;
      else err("updateDataModel 의 path 가 / 이면 value 는 객체입니다.");
    } else {
      const kind = Object.keys(m).find((k) => k !== "version") ?? "(빈 메시지)";
      err(`메시지 ${i + 1}: ${kind} 는 쓰지 않습니다. createSurface·updateComponents·updateDataModel 만 씁니다.`);
    }
  });
  if (surfaceId === null) return { ok: false, errors: [...errors, "createSurface 메시지가 없습니다."].slice(0, LIMITS.errors) };

  const components: Record<string, A2uiComponent> = {};
  if (list.length === 0) err("components 가 비었습니다. id 가 root 인 부품부터 넣으세요.");
  if (list.length > LIMITS.components) err(`부품은 ${LIMITS.components}개까지입니다.`);
  for (const c of list) {
    if (!isRecord(c)) {
      err("components 의 항목은 객체입니다.");
      continue;
    }
    const id = c.id;
    if (typeof id !== "string" || !ID.test(id)) {
      err(`부품 id ${JSON.stringify(id)} 가 올바르지 않습니다(영문·숫자·_·- 64자까지).`);
      continue;
    }
    if (typeof c.component !== "string" || !(A2UI_COMPONENTS as readonly string[]).includes(c.component)) {
      err(`${id}: component ${JSON.stringify(c.component)} 는 없습니다. 쓸 수 있는 부품: ${A2UI_COMPONENTS.join(", ")}.`);
      continue;
    }
    // 같은 id 를 다시 보내면 뒤의 것이 이긴다(updateComponents).
    components[id] = c as A2uiComponent;
  }
  if (!components.root && list.length > 0) err('id 가 "root" 인 부품이 없습니다.');

  const surface: A2uiSurface = { surfaceId, components, dataModel };
  if (errors.length === 0) checkTree(surface, err);
  return errors.length > 0 ? { ok: false, errors: errors.slice(0, LIMITS.errors) } : { ok: true, surface: normalizeSurface(surface) };
}

/** root 에서 내려가며 부품마다 검사한다. 목록 틀 안은 첫 행 기준으로 경로를 본다. */
function checkTree(s: A2uiSurface, err: (m: string) => void): void {
  const visiting = new Set<string>();
  const walk = (id: string, scope: string, depth: number) => {
    const c = s.components[id];
    if (!c) return;
    if (visiting.has(id)) return err(`${id}: 부품이 자기 자신을 품습니다(순환).`);
    if (depth > LIMITS.depth) return err(`부품을 ${LIMITS.depth}단까지만 겹칩니다.`);
    visiting.add(id);
    checkComponent(s, c, scope, err);
    for (const ref of childRefs(c)) {
      if (typeof ref.id !== "string" || !s.components[ref.id]) {
        err(`${id}: 자식 ${JSON.stringify(ref.id)} 부품이 없습니다. components 에 그 id 로 넣으세요.`);
        continue;
      }
      if (ref.listPath !== undefined) {
        const abs = absolutePath(ref.listPath, scope);
        const rows = getAtPath(s.dataModel, abs);
        if (!Array.isArray(rows)) {
          err(`${id}: children.path ${JSON.stringify(ref.listPath)} 에 배열이 없습니다. dataModel 에 그 경로로 배열을 넣으세요.`);
          continue;
        }
        if (rows.length > 0) walk(ref.id, `${abs.replace(/\/$/, "")}/0`, depth + 1);
      } else walk(ref.id, scope, depth + 1);
    }
    visiting.delete(id);
  };
  walk("root", "", 0);
}

interface ChildRef {
  id: unknown;
  /** 목록 틀이면 데이터 경로. */
  listPath?: string;
}

/** 부품의 자식 — child · children(배열) · children(틀 {componentId, path}). */
export function childRefs(c: A2uiComponent): ChildRef[] {
  if (c.component === "Card" || c.component === "Button") return c.child === undefined ? [] : [{ id: c.child }];
  const ch = c.children;
  if (Array.isArray(ch)) return ch.map((id) => ({ id }));
  if (isRecord(ch) && typeof ch.path === "string") return [{ id: ch.componentId, listPath: ch.path }];
  return [];
}

function checkComponent(s: A2uiSurface, c: A2uiComponent, scope: string, err: (m: string) => void): void {
  const at = c.id;
  const need = (prop: string) => {
    if (c[prop] === undefined || c[prop] === null) err(`${at}(${c.component}): ${prop} 이 필요합니다.`);
  };
  const shown = (prop: string) => checkShown(s, c[prop], scope, `${at}.${prop}`, err);
  const bound = (prop: string) => {
    const v = c[prop];
    if (!isBinding(v)) return err(`${at}(${c.component}): value 는 {"@path":"/경로"} 로 데이터 모델에 연결합니다. 사용자가 넣은 값이 거기에 들어갑니다.`);
    if (/^\/?$/.test(v["@path"])) err(`${at}: value 의 경로가 비었습니다.`);
  };
  switch (c.component) {
    case "Text":
      need("text");
      shown("text");
      break;
    case "Row":
    case "Column":
    case "List":
      if (!Array.isArray(c.children) && !(isRecord(c.children) && typeof c.children.path === "string" && typeof c.children.componentId === "string"))
        err(`${at}(${c.component}): children 은 id 배열이거나 {"componentId":"틀 id","path":"/배열 경로"} 입니다.`);
      break;
    case "Card":
      if (typeof c.child !== "string") err(`${at}(Card): child 에 부품 id 하나를 씁니다. 여럿이면 Column 으로 묶으세요.`);
      break;
    case "Divider":
      break;
    case "Button": {
      if (typeof c.child !== "string") err(`${at}(Button): child 에 단추 글 Text 부품 id 를 씁니다.`);
      const a = c.action;
      if (!isRecord(a)) err(`${at}(Button): action 이 필요합니다. {"event":{"name":"이름","context":{...}}}`);
      else if (!isRecord(a.event)) err(`${at}(Button): action 은 event 만 씁니다(functionCall·openUrl 안 됨). 단추는 값을 너에게 돌려줄 뿐이다.`);
      else {
        if (typeof a.event.name !== "string" || !/^[A-Za-z0-9_.-]{1,64}$/.test(a.event.name)) err(`${at}(Button): action.event.name 은 영문 이름입니다.`);
        for (const [k, v] of Object.entries(isRecord(a.event.context) ? a.event.context : {})) checkContextValue(s, v, scope, `${at}.context.${k}`, err);
        if (a.event.userMessage !== undefined) checkShown(s, a.event.userMessage, scope, `${at}.userMessage`, err);
      }
      break;
    }
    case "TextField":
      need("label");
      shown("label");
      bound("value");
      if (c.placeholder !== undefined) shown("placeholder");
      break;
    case "DateTimeInput":
      bound("value");
      if (c.label !== undefined) shown("label");
      if (c.enableDate !== true && c.enableTime !== true) err(`${at}(DateTimeInput): enableDate 나 enableTime 중 하나는 true 입니다.`);
      break;
    case "CheckBox":
      need("label");
      shown("label");
      bound("value");
      break;
    case "ChoicePicker": {
      if (c.label !== undefined) shown("label");
      bound("value");
      const opts = c.options;
      if (!Array.isArray(opts) || opts.length === 0) err(`${at}(ChoicePicker): options 에 [{"label":"보일 글","value":"값"}] 을 하나 이상 넣습니다.`);
      else if (opts.length > LIMITS.options) err(`${at}(ChoicePicker): options 는 ${LIMITS.options}개까지입니다.`);
      else
        opts.forEach((o, i) => {
          if (!isRecord(o) || typeof o.value !== "string" || o.label === undefined) err(`${at}.options[${i}]: label 과 글자 value 가 필요합니다.`);
          else checkShown(s, o.label, scope, `${at}.options[${i}].label`, err);
        });
      if (isBinding(c.value)) {
        const cur = getAtPath(s.dataModel, absolutePath(c.value["@path"], scope));
        if (cur !== undefined && !Array.isArray(cur)) err(`${at}(ChoicePicker): value 가 가리키는 데이터는 글자 배열입니다(예: []).`);
      }
      break;
    }
    case "Table":
      checkTable(s, c, scope, err);
      break;
    case "ResultTable":
      checkTable(s, c, scope, err);
      if (Array.isArray(c.columns))
        c.columns.forEach((col, i) => {
          if (isRecord(col) && col.unit !== undefined && typeof col.unit !== "string") err(`${at}.columns[${i}].unit 은 글자입니다(예: "kg").`);
        });
      break;
    case "PickList": {
      const opts = c.options;
      if (!Array.isArray(opts) || opts.length === 0) err(`${at}(PickList): options 에 [{"value":"키","title":"보일 이름","sub":"부가 정보"}] 를 하나 이상 넣습니다.`);
      else if (opts.length > LIMITS.pickOptions) err(`${at}(PickList): options 는 ${LIMITS.pickOptions}개까지입니다.`);
      else {
        const seen = new Set<string>();
        opts.forEach((o, i) => {
          if (!isRecord(o) || typeof o.value !== "string" || typeof o.title !== "string") return err(`${at}.options[${i}]: 글자 value 와 title 이 필요합니다.`);
          if (seen.has(o.value)) err(`${at}.options[${i}]: value ${JSON.stringify(o.value)} 가 겹칩니다.`);
          seen.add(o.value);
          checkShown(s, o.title, scope, `${at}.options[${i}].title`, err);
          if (o.sub !== undefined) checkShown(s, o.sub, scope, `${at}.options[${i}].sub`, err);
        });
      }
      checkCompositeAction(s, c, scope, err);
      break;
    }
    case "FormCard": {
      const fields = c.fields;
      if (!Array.isArray(fields) || fields.length === 0) err(`${at}(FormCard): fields 에 [{"key":"영문 키","label":"이름","type":"text","required":true}] 를 하나 이상 넣습니다.`);
      else if (fields.length > LIMITS.formFields) err(`${at}(FormCard): fields 는 ${LIMITS.formFields}개까지입니다.`);
      else {
        const seen = new Set<string>();
        fields.forEach((f, i) => {
          if (!isRecord(f) || typeof f.key !== "string" || !/^[A-Za-z0-9_]{1,40}$/.test(f.key) || typeof f.label !== "string") return err(`${at}.fields[${i}]: 영문 key 와 label 이 필요합니다.`);
          if (seen.has(f.key)) err(`${at}.fields[${i}]: key ${f.key} 가 겹칩니다.`);
          seen.add(f.key);
          checkShown(s, f.label, scope, `${at}.fields[${i}].label`, err);
          const type = f.type ?? "text";
          if (!(FORM_FIELD_TYPES as readonly unknown[]).includes(type)) err(`${at}.fields[${i}].type 은 ${FORM_FIELD_TYPES.join("·")} 중 하나입니다.`);
          if (type === "select" && (!Array.isArray(f.options) || f.options.length === 0)) err(`${at}.fields[${i}]: select 는 options 가 필요합니다.`);
        });
      }
      checkCompositeAction(s, c, scope, err);
      break;
    }
  }
  if (c["@checks"] !== undefined) {
    if (!Array.isArray(c["@checks"])) err(`${at}: @checks 는 배열입니다.`);
    else
      for (const k of c["@checks"]) {
        const cond = isRecord(k) ? k.condition : undefined;
        if (!isCall(cond) && !isBinding(cond)) err(`${at}: @checks 의 condition 은 {"@call":"required","args":{"value":{"@path":"/경로"}}} 모양입니다.`);
        else if (isCall(cond)) checkCall(cond, `${at}.@checks`, err);
      }
  }
}

/** 큰 부품의 action 은 빠지거나(→ surfaceId) 이름 글·{name} 으로 와도 받는다 — 작은 모델이 자주 빠뜨린다. */
function compositeAction(s: { surfaceId: string }, a: unknown): unknown {
  if (a === undefined) return { event: { name: s.surfaceId } };
  if (typeof a === "string") return { event: { name: a } };
  if (isRecord(a) && !isRecord(a.event) && typeof a.name === "string") return { event: { name: a.name, context: a.context } };
  return a;
}

function checkCompositeAction(s: A2uiSurface, c: A2uiComponent, scope: string, err: (m: string) => void): void {
  const a = compositeAction(s, c.action);
  if (!isRecord(a) || !isRecord(a.event) || typeof a.event.name !== "string" || !/^[A-Za-z0-9_.-]{1,64}$/.test(a.event.name))
    return err(`${c.id}(${c.component}): action 은 {"event":{"name":"영문 이름"}} 입니다. 고른 값·넣은 값은 화면이 context 에 담는다.`);
  for (const [k, v] of Object.entries(isRecord(a.event.context) ? a.event.context : {})) checkContextValue(s, v, scope, `${c.id}.context.${k}`, err);
  if (c.actionLabel !== undefined && typeof c.actionLabel !== "string") err(`${c.id}: actionLabel 은 단추 글(글자)입니다.`);
}

function checkTable(s: A2uiSurface, c: A2uiComponent, scope: string, err: (m: string) => void): void {
  const at = c.id;
  const cols = c.columns;
  if (!Array.isArray(cols) || cols.length === 0) return err(`${at}(Table): columns 에 [{"key":"칸 이름","label":"머리글"}] 을 넣습니다.`);
  if (cols.length > LIMITS.tableColumns) err(`${at}(Table): 열은 ${LIMITS.tableColumns}개까지입니다.`);
  cols.forEach((col, i) => {
    if (!isRecord(col) || typeof col.key !== "string" || typeof col.label !== "string") err(`${at}.columns[${i}]: key 와 label(글자)이 필요합니다.`);
    else if (col.align !== undefined && col.align !== "start" && col.align !== "end" && col.align !== "center") err(`${at}.columns[${i}].align 은 start·center·end 입니다.`);
  });
  const rows = resolveValue(c.rows, s.dataModel, scope);
  if (!Array.isArray(rows)) return err(`${at}(Table): rows 는 행 객체 배열이거나 {"@path":"/배열 경로"} 입니다.`);
  if (rows.length > LIMITS.tableRows) err(`${at}(Table): 행은 ${LIMITS.tableRows}개까지입니다. 요약하거나 화면에서 열도록 안내하세요.`);
  rows.forEach((r, i) => {
    if (!isRecord(r)) return err(`${at}: rows[${i}] 은 객체입니다.`);
    for (const v of Object.values(r)) if (typeof v === "string" && LITERAL_BINDING.test(v)) err(`${at}: rows[${i}] 에 ${JSON.stringify(v)} 글자가 그대로 보입니다. 표 칸에는 실제 값을 씁니다.`);
  });
  if (c.footer !== undefined && !isRecord(c.footer)) err(`${at}(Table): footer 는 {열 key: 값} 객체입니다(합계 줄).`);
}

/** 보이는 글 칸 — 그대로 글이면 바인딩 흔적을 막고, @path 면 데이터가 있어야 한다. */
function checkShown(s: A2uiSurface, v: unknown, scope: string, at: string, err: (m: string) => void): void {
  if (typeof v === "string") {
    if (v.length > LIMITS.text) err(`${at}: 글은 ${LIMITS.text}자까지입니다.`);
    if (LITERAL_BINDING.test(v)) err(`${at}: ${JSON.stringify(v.slice(0, 40))} 처럼 경로를 글 안에 쓰면 사용자에게 그대로 보입니다. 실제 값을 쓰거나 칸 전체를 {"@path":"/경로"} 로 연결하세요.`);
    return;
  }
  if (typeof v === "number" || typeof v === "boolean") return;
  if (isBinding(v)) {
    if (getAtPath(s.dataModel, absolutePath(v["@path"], scope)) === undefined) err(`${at}: 데이터 모델에 ${v["@path"]} 가 없습니다. dataModel 에 값을 넣거나 실제 글을 쓰세요.`);
    return;
  }
  if (isCall(v)) return checkCall(v, at, err);
  err(`${at}: 글, {"@path":"/경로"}, {"@call":"formatNumber",...} 중 하나로 씁니다.`);
}

function checkContextValue(s: A2uiSurface, v: unknown, scope: string, at: string, err: (m: string) => void): void {
  if (isBinding(v)) {
    const abs = absolutePath(v["@path"], scope);
    // 입력 칸이 만들 경로일 수 있다 — 입력 부품이 연결한 경로이거나 데이터에 있으면 된다.
    const boundByInput = Object.values(s.components).some((c) => INPUTS.has(c.component) && isBinding(c.value) && absolutePath(c.value["@path"], scope) === abs);
    if (!boundByInput && getAtPath(s.dataModel, abs) === undefined) err(`${at}: ${v["@path"]} 는 데이터 모델에도 입력 칸에도 없습니다.`);
  } else if (typeof v === "string" && LITERAL_BINDING.test(v)) err(`${at}: 경로를 글로 썼습니다. {"@path":"/경로"} 로 씁니다.`);
  else if (isCall(v)) err(`${at}: context 에는 값이나 {"@path"} 만 씁니다.`);
}

function checkCall(v: { "@call": string; args?: unknown }, at: string, err: (m: string) => void): void {
  if (!(A2UI_FUNCTIONS as readonly string[]).includes(v["@call"])) err(`${at}: 함수 ${v["@call"]} 는 없습니다. 쓸 수 있는 것: ${A2UI_FUNCTIONS.join(", ")}.`);
  else if (!isRecord(v.args) || v.args.value === undefined) err(`${at}: ${v["@call"]} 에 args.value 가 필요합니다.`);
}

/** 기록용 한 줄 요약 — 지난 질문에 화면 JSON 전체를 다시 보내지 않는다. */
export function summarizeSurface(s: A2uiSurface): string {
  const all = Object.values(s.components);
  const count = (name: string) => all.filter((c) => c.component === name).length;
  const buttons = all
    .filter((c) => c.component === "Button")
    .map((c) => {
      const a = isRecord(c.action) && isRecord(c.action.event) ? c.action.event.name : "?";
      return String(a);
    });
  const inputs = all.reduce((n, c) => n + (INPUTS.has(c.component) || c.component === "PickList" ? 1 : c.component === "FormCard" && Array.isArray(c.fields) ? c.fields.length : 0), 0);
  for (const c of all) if (A2UI_COMPOSITES.has(c.component) && isRecord(c.action) && isRecord(c.action.event)) buttons.push(String(c.action.event.name));
  const tables = count("Table") + count("ResultTable");
  const parts = [`입력 칸 ${inputs}개`, tables ? `표 ${tables}개` : "", buttons.length ? `단추 ${buttons.join("·")}` : ""].filter(Boolean);
  return `작은 화면 ${s.surfaceId}(${parts.join(", ")})`;
}

/** root 에서 보이는 부품을 차례로 돈다 — 목록 틀은 지금 데이터의 행마다 한 번씩. */
export function visitSurface(s: A2uiSurface, model: unknown, fn: (c: A2uiComponent, scope: string) => void): void {
  const seen = new Set<string>();
  const walk = (id: string, scope: string, depth: number) => {
    const c = s.components[id];
    const key = `${id}@${scope}`;
    if (!c || seen.has(key) || depth > LIMITS.depth) return;
    seen.add(key);
    fn(c, scope);
    for (const ref of childRefs(c)) {
      if (typeof ref.id !== "string") continue;
      if (ref.listPath === undefined) walk(ref.id, scope, depth + 1);
      else {
        const abs = absolutePath(ref.listPath, scope);
        const rows = getAtPath(model, abs);
        if (Array.isArray(rows)) rows.forEach((_, i) => walk(ref.id as string, `${abs.replace(/\/$/, "")}/${i}`, depth + 1));
      }
    }
  };
  walk("root", "", 0);
}

/** 입력 부품인가. */
export const isA2uiInput = (c: A2uiComponent) => INPUTS.has(c.component);

/**
 * 받은 화면의 뻔한 실수를 그 자리에서 고친다(다시 묻지 않는다).
 * - 할 일이 아닌 단추 글(「선택 후 알려 주세요」)은 「적용」.
 * - label 끝의 「*」 는 지우고 필수 검사를 붙인다.
 * - 큰 부품의 처음 값을 데이터 모델에 둔다.
 */
export function normalizeSurface(s: A2uiSurface): A2uiSurface {
  const out: Record<string, A2uiComponent> = { ...s.components };
  let model: Record<string, A2uiJson> = s.dataModel;
  for (const id of Object.keys(out)) {
    let c = out[id];
    if (c.component === "Button" && typeof c.child === "string") {
      const t = out[c.child];
      if (t?.component === "Text" && typeof t.text === "string" && VAGUE_LABEL.test(t.text)) out[c.child] = { ...t, text: "적용" };
    }
    if (A2UI_COMPOSITES.has(c.component)) {
      const action = compositeAction(s, c.action);
      if (action !== c.action) c = { ...c, action: action as A2uiJson };
      if (typeof c.actionLabel === "string" && VAGUE_LABEL.test(c.actionLabel)) c = { ...c, actionLabel: "적용" };
    }
    if (INPUTS.has(c.component) && typeof c.label === "string" && /\s*\*$/.test(c.label)) {
      const has = Array.isArray(c["@checks"]) && c["@checks"].some((k) => isRecord(k) && isRecord(k.condition) && k.condition["@call"] === "required");
      c = { ...c, label: c.label.replace(/\s*\*$/, "") };
      if (!has && isBinding(c.value)) c["@checks"] = [...(Array.isArray(c["@checks"]) ? c["@checks"] : []), { condition: { "@call": "required", args: { value: c.value } }, message: "꼭 넣어야 합니다" }];
    }
    if (c.component === "FormCard" && Array.isArray(c.fields)) {
      for (const f of c.fields as Record<string, unknown>[]) {
        const init = f.value !== undefined ? f.value : f.type === "checkbox" ? false : "";
        model = setAtPath(model, compositePath(c, String(f.key)), init) as Record<string, A2uiJson>;
      }
    }
    if (c.component === "PickList") {
      const v = c.value;
      model = setAtPath(model, compositePath(c), Array.isArray(v) ? v.filter((x) => typeof x === "string") : typeof v === "string" ? [v] : []) as Record<string, A2uiJson>;
    }
    out[id] = c;
  }
  return { ...s, components: out, dataModel: model };
}

/** 큰 부품과 입력 칸의 지금 오류 — 칸 key("" 은 부품 전체) → 글. 없으면 빈 객체. */
export function componentErrors(c: A2uiComponent, model: unknown, scope = ""): Record<string, string> {
  if (c.component === "PickList") {
    const picked = getAtPath(model, compositePath(c));
    return Array.isArray(picked) && picked.length > 0 ? {} : { "": "하나를 고르세요" };
  }
  if (c.component === "FormCard") {
    const out: Record<string, string> = {};
    for (const f of (Array.isArray(c.fields) ? c.fields : []) as Record<string, unknown>[]) {
      const v = getAtPath(model, compositePath(c, String(f.key)));
      if (f.required === true && (isEmpty(v) || v === false)) out[String(f.key)] = "꼭 넣어야 합니다";
      else if (f.type === "number" && !isEmpty(v) && !Number.isFinite(Number(v))) out[String(f.key)] = "숫자만 넣습니다";
    }
    return out;
  }
  if (INPUTS.has(c.component)) {
    const m = firstFailedCheck(c, model, scope);
    return m ? { "": m } : {};
  }
  return {};
}

/** 큰 부품의 단추 — 고른 값·넣은 값을 context 에 담는다. */
export function resolveCompositeAction(s: A2uiSurface, c: A2uiComponent, model: unknown, scope = ""): A2uiAction | null {
  const base = resolveAction(s, c, model, scope, typeof c.actionLabel === "string" && c.actionLabel ? c.actionLabel : c.component === "PickList" ? "이것으로" : "적용");
  if (!base) return null;
  if (c.component === "PickList") {
    const picked = (getAtPath(model, compositePath(c)) as A2uiJson[] | undefined) ?? [];
    return { ...base, context: { ...base.context, value: c.multiple === true ? picked : (picked[0] ?? null) } };
  }
  const values: Record<string, A2uiJson> = {};
  for (const f of (Array.isArray(c.fields) ? c.fields : []) as Record<string, unknown>[]) {
    const v = getAtPath(model, compositePath(c, String(f.key))) as A2uiJson | undefined;
    values[String(f.key)] = f.type === "number" && typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v)) ? Number(v) : (v ?? null);
  }
  return { ...base, context: { ...base.context, ...values } };
}

/** 「예: siwon.kim」 꼴 안내 글의 예시 값. 아니면 null. FormCard 빈 칸에 「넣기」 단추를 보일 때 쓴다. */
export function placeholderExample(placeholder: unknown): string | null {
  if (typeof placeholder !== "string") return null;
  const m = /^\s*(?:예시?|e\.?g\.?|ex)\s*[:：)]\s*(.+?)\s*$/i.exec(placeholder);
  return m && m[1] ? m[1] : null;
}
