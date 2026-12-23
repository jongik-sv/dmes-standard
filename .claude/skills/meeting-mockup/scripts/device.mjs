// 휴대폰 앱·현장 터치 화면(devices) 검사·흔한 실수 고치기·ops·비교 — references/spec-format.md 「devices」.

export const DEVICE_IDS = ["phone", "kiosk"];
export const DEVICE_NAMES = { phone: "휴대폰", kiosk: "터치" };
export const DEVICE_OPS = {
  setDevice: ["device"],
  updateDevice: ["id", "set"],
  setPage: ["device", "page", "after"],
  removePage: ["device", "id"],
  removeDevice: ["id"],
};
const PAGE_KINDS = ["page", "sheet", "done"];
const ICONS = "truck package scale qrcode camera map calendar clock user phone list search bell check alert home settings tool droplet factory clipboard barcode edit plus arrow".split(" ");
const TONES = ["info", "success", "warning", "danger", "muted"];
const INPUTS = ["Tiles", "KeyPad", "TextField", "DateTimeInput", "ChoicePicker", "CheckBox"];
/** 부품 → 꼭 있어야 하는 속성 */
const COMPONENTS = {
  Column: ["children"], Row: ["children"], List: ["children"], Card: ["child"], Text: ["text"], Divider: [],
  ListItem: ["title"], Summary: ["items"], Stat: ["label", "value"], Steps: ["items"], Banner: ["text"],
  Tiles: ["value", "options"], KeyPad: ["value"], TextField: ["label", "value"], DateTimeInput: ["label", "value"],
  ChoicePicker: ["label", "value", "options"], CheckBox: ["label", "value"], Photo: ["label", "kind"], Button: ["label", "action"],
};
const LIMIT = 20000;

const isObj = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
const isText = (v) => typeof v === "string" && v.trim() !== "";
const list = (v) => (Array.isArray(v) ? v : []);
const names = (values) => (values.length ? values.join(", ") : "(없음)");
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const childIds = (c) => (Array.isArray(c.children) ? c.children : isObj(c.children) ? [c.children.componentId] : c.child === undefined ? [] : [c.child]);

/** root 에서 닿는 id 들. 값은 목록 틀 안이면 그 목록의 path, 아니면 null */
function scopes(components, roots) {
  const byId = new Map(components.filter(isObj).map((c) => [c.id, c]));
  const found = new Map();
  const walk = (id, scope) => {
    const c = byId.get(id);
    if (!c || found.has(id)) return;
    found.set(id, scope);
    const inner = c.component === "List" && isObj(c.children) ? c.children.path : scope;
    childIds(c).forEach((child) => walk(child, inner));
  };
  roots.forEach((id) => walk(id, null));
  return found;
}

/** 객체·배열 안의 모든 값에 fn */
function visit(value, fn) {
  fn(value);
  if (Array.isArray(value)) value.forEach((v) => visit(v, fn));
  else if (isObj(value)) Object.values(value).forEach((v) => visit(v, fn));
}

const actionsOf = (page) => list(page?.components).map((c) => c?.action?.event).filter(isObj);

/* ---------- 흔한 실수 고치기 ---------- */

/** AI 가 자주 틀리는 모양을 고친다. 내용을 지어내지 않고 형식만 맞춘다. */
export function repairDevice(device) {
  if (!isObj(device)) return device;
  if (!isObj(device.data)) device.data = {};
  if (device.sample !== undefined) repairSample(device);
  if (device.id === "kiosk") delete device.tabs;
  if (Array.isArray(device.tabs) && device.tabs.length < 2) delete device.tabs;
  list(device.tabs).forEach((t) => isObj(t) && !ICONS.includes(t.icon) && delete t.icon);
  const pages = list(device.pages).filter(isObj);
  if (!pages.some((p) => p.id === device.start) && pages[0]) device.start = pages[0].id;
  for (const page of pages) repairPage(device, page);
  sampleFromFirstRow(device, pages);
  return device;
}

const at = (value, path) => String(path).split("/").filter(Boolean).reduce((v, k) => v?.[k], value);
const empty = (v) => v === undefined || v === "" || (Array.isArray(v) && !v.length);

/** 줄을 눌러야 채워지는 값(상세 목록 등)은 첫 줄을 누른 것으로 sample 에 넣는다 — 캡처가 비지 않게. */
function sampleFromFirstRow(device, pages) {
  for (const page of pages) {
    const byId = new Map(list(page.components).filter(isObj).map((c) => [c.id, c]));
    // 누르면 채우는 목록 자리는 배열이어야 한다
    for (const c of byId.values()) {
      const path = c.component === "List" ? c.children?.path : null;
      if (typeof path === "string" && path.split("/").length === 2 && empty(device.data[path.slice(1)])) device.data[path.slice(1)] = [];
    }
    for (const [id, scope] of scopes([...byId.values()], ["root", ...list(page.footer)])) {
      const set = byId.get(id).action?.event?.context?.set;
      const row = scope && at(device.data, scope)?.[0];
      if (!isObj(set) || !row) continue;
      for (const [key, raw] of Object.entries(set)) {
        const value = isObj(raw) && typeof raw["@path"] === "string" ? at(raw["@path"].startsWith("/") ? device.data : row, raw["@path"]) : raw;
        if (!empty(value) && empty(at(device.data, key)) && device.sample?.[key] === undefined) device.sample = { ...device.sample, [key]: value };
      }
    }
  }
}

/** 화면을 옮길 때: fill 이 가리키는 data 배열을 PC 표의 값으로 채운다(AI 가 값을 다시 쓰지 않는다). */
export function fillFromGrids(device, spec, fill) {
  const [master, detail] = list(spec.grids);
  const rowsOf = (grid, rows) => {
    const columns = list(grid.columns).flatMap((c) => c.children ?? [c]);
    return rows.map((row) => {
      const out = { [grid.rowKey]: row[grid.rowKey] };
      for (const c of columns) out[c.key] = c.kind === "number" && typeof row[c.key] === "number" ? row[c.key].toLocaleString("en-US") : (row[c.key] ?? "");
      return out;
    });
  };
  const detailsOf = (parent) => rowsOf(detail, detail.rows.filter((r) => String(r[detail.parentKey]) === String(parent?.[master.rowKey])));
  for (const { path, grid } of list(fill).filter(isObj)) {
    const name = String(path ?? "").replace(/^\//, "");
    if (!name || name.includes("/")) continue;
    if (grid === "master" && master) {
      const rows = rowsOf(master, master.rows);
      if (detail) rows.forEach((row, i) => (row.details = detailsOf(master.rows[i])));
      device.data = { ...device.data, [name]: rows };
    } else if (grid === "detail" && detail) device.data = { ...device.data, [name]: detailsOf(master.rows[0]) };
  }
}

/** sample 의 key 는 "/경로" */
function repairSample(device) {
  if (!isObj(device.sample)) return delete device.sample;
  device.sample = Object.fromEntries(Object.entries(device.sample).map(([k, v]) => [k.startsWith("/") ? k : `/${k}`, v]));
}

function repairPage(device, page) {
  page.kind ??= "page";
  if (!Array.isArray(page.footer)) page.footer = typeof page.footer === "string" ? [page.footer] : [];
  if (!Array.isArray(page.components)) return;
  // children·footer 에 객체를 바로 넣은 것은 평평한 목록으로 옮긴다
  let serial = 0;
  const lift = (item) => {
    if (!isObj(item) || !item.component) return item;
    item.id ??= `n${++serial}_${page.id}`;
    page.components.push(item);
    return item.id;
  };
  for (let i = 0; i < page.components.length; i++) {
    const c = page.components[i];
    if (!isObj(c)) continue;
    if (Array.isArray(c.children)) c.children = c.children.map(lift);
    if (isObj(c.child)) c.child = lift(c.child);
    if (c.action && !c.action.event && c.action.name) c.action = { event: c.action };
    if (c.icon !== undefined && !ICONS.includes(c.icon)) delete c.icon;
    if (c.tone !== undefined && typeof c.tone === "string" && !TONES.includes(c.tone)) delete c.tone;
  }
  page.footer = page.footer.map(lift);
  if (!page.components.some((c) => c?.id === "root")) {
    const used = new Set(page.components.flatMap((c) => (isObj(c) ? childIds(c) : [])));
    page.components.unshift({ id: "root", component: "Column", children: page.components.filter((c) => isObj(c) && !used.has(c.id) && !page.footer.includes(c.id)).map((c) => c.id) });
  }
  for (const c of page.components) if (Array.isArray(c?.children)) c.children = c.children.filter((id) => !page.footer.includes(id));

  // @path: 목록 밖에서는 "/" 로 시작, 입력 칸이 쓰는 이름은 data 에 있어야 한다
  const inside = scopes(page.components, ["root", ...page.footer]);
  const declare = (path) => {
    const name = String(path).split("/")[1];
    if (name && !Object.hasOwn(device.data, name)) device.data[name] = "";
  };
  for (const c of page.components) {
    if (!isObj(c)) continue;
    const scoped = Boolean(inside.get(c.id));
    visit(c, (v) => {
      if (!isObj(v)) return;
      if (typeof v["@path"] === "string" && !scoped && !v["@path"].startsWith("/")) v["@path"] = `/${v["@path"]}`;
      if (isObj(v.set)) {
        v.set = Object.fromEntries(Object.entries(v.set).map(([k, x]) => [k.startsWith("/") ? k : `/${k}`, x]));
        Object.keys(v.set).forEach(declare);
      }
    });
    if (INPUTS.includes(c.component) && typeof c.value?.["@path"] === "string" && !scoped) declare(c.value["@path"]);
  }
  // 완료 화면에는 처음으로 가는 버튼
  if (page.kind === "done" && device.start && !actionsOf(page).some((a) => a.name === "go" && a.context?.page === device.start)) {
    const id = `home_${page.id}`;
    page.components.push({ id, component: "Button", label: "처음으로", variant: "primary", action: { event: { name: "go", context: { page: device.start } } } });
    page.footer = [...page.footer.slice(0, 1), id];
  }
}

/* ---------- 검사 ---------- */

export function validateDevices(devices, err) {
  if (!Array.isArray(devices) || devices.length > 2) return err("devices", "1~2개의 배열이어야 합니다");
  const seen = new Set();
  devices.forEach((device, di) => {
    if (!isObj(device)) return err(`devices[${di}]`, "객체여야 합니다");
    const at = `devices.${device.id}`;
    if (!DEVICE_IDS.includes(device.id)) return err(`devices[${di}].id`, `가능한 값: ${DEVICE_IDS.join(", ")}`);
    if (seen.has(device.id)) err(at, "같은 id 의 화면이 두 번 있습니다");
    seen.add(device.id);
    validateDevice(device, at, err);
  });
}

function validateDevice(device, at, err) {
  if (!isText(device.title)) err(`${at}.title`, "제목이 필요합니다");
  if (!isObj(device.data)) err(`${at}.data`, "객체여야 합니다");
  const data = isObj(device.data) ? device.data : {};
  for (const key of Object.keys(isObj(device.sample) ? device.sample : {})) {
    if (!Object.hasOwn(data, key.split("/")[1])) err(`${at}.sample`, `'${key}' 가 data 에 없습니다. 가능한 이름: ${names(Object.keys(data))}`);
  }
  if (JSON.stringify(device).length > LIMIT) err(at, `JSON 이 ${LIMIT}자를 넘습니다. 페이지·부품·행을 줄이세요`);
  if (!Array.isArray(device.pages) || device.pages.length < 2 || device.pages.length > 6) err(`${at}.pages`, `페이지는 2~6개여야 합니다(지금 ${list(device.pages).length}개)`);
  const pages = list(device.pages).filter(isObj);
  const ids = pages.map((p) => p.id);
  const target = (page, where) => {
    if (!ids.includes(page)) err(where, `'${page}' 페이지가 없습니다. 가능한 page: ${names(ids)}`);
  };
  target(device.start, `${at}.start`);
  if (device.tabs !== undefined) {
    if (device.id !== "phone") err(`${at}.tabs`, "tabs 는 phone 만 씁니다");
    else if (!Array.isArray(device.tabs) || device.tabs.length < 2 || device.tabs.length > 4) err(`${at}.tabs`, "2~4개여야 합니다");
    list(device.tabs).forEach((t, i) => {
      if (!isText(t?.label)) err(`${at}.tabs[${i}].label`, "이름이 필요합니다");
      target(t?.page, `${at}.tabs[${i}].page`);
    });
  }
  visit(device, (v) => {
    if (typeof v === "string" && /\$\{|\{\{/.test(v)) err(at, `글에 \${} 나 {{}} 를 쓰지 않습니다. 값은 {"@path":"/이름"} 으로 넣습니다: ${v.slice(0, 40)}`);
  });

  const pageSeen = new Set();
  pages.forEach((page) => {
    const pat = `${at}.pages.${page.id}`;
    if (!isText(page.id)) err(`${pat}.id`, "페이지 id 가 필요합니다");
    if (pageSeen.has(page.id)) err(pat, "페이지 id 가 겹칩니다");
    pageSeen.add(page.id);
    if (!isText(page.title)) err(`${pat}.title`, "제목이 필요합니다");
    if (!PAGE_KINDS.includes(page.kind)) err(`${pat}.kind`, `가능한 값: ${PAGE_KINDS.join(", ")}`);
    if (!Array.isArray(page.components) || !page.components.length) return err(`${pat}.components`, "부품 목록이 필요합니다");
    if (page.components.length > 40) err(`${pat}.components`, `부품은 40개까지입니다(지금 ${page.components.length}개)`);
    const byId = new Map();
    for (const c of page.components) {
      if (!isObj(c) || !isText(c.id)) err(`${pat}.components`, "부품마다 id 가 필요합니다");
      else if (byId.has(c.id)) err(`${pat}.${c.id}`, "같은 페이지에서 id 가 겹칩니다");
      else byId.set(c.id, c);
    }
    if (!byId.has("root")) err(`${pat}.components`, 'id 가 "root" 인 부품이 필요합니다');
    const footer = list(page.footer);
    if (footer.length > 2) err(`${pat}.footer`, "Button id 는 2개까지입니다");
    for (const id of footer) if (byId.get(id)?.component !== "Button") err(`${pat}.footer`, `'${id}' 는 이 페이지의 Button 이 아닙니다`);

    const inside = scopes([...byId.values()], ["root", ...footer]);
    for (const c of byId.values()) {
      const cat = `${pat}.${c.id}`;
      if (!Object.hasOwn(COMPONENTS, c.component)) {
        err(`${cat}.component`, `'${c.component}' 부품은 없습니다. 가능한 부품: ${Object.keys(COMPONENTS).join(", ")}`);
        continue;
      }
      for (const key of COMPONENTS[c.component]) if (c[key] === undefined || c[key] === "") err(`${cat}.${key}`, `${c.component} 에 필요합니다`);
      if (c.component === "List" && !(isObj(c.children) && isText(c.children.componentId) && isText(c.children.path))) {
        err(`${cat}.children`, '{"componentId":"틀 id","path":"/이름"} 이어야 합니다');
      } else {
        for (const child of childIds(c)) if (!byId.has(child)) err(`${cat}`, `가리키는 id '${child}' 가 이 페이지에 없습니다`);
      }
      if (["Summary", "Steps"].includes(c.component) && c.items !== undefined && !Array.isArray(c.items)) err(`${cat}.items`, "배열이어야 합니다");
      if (["Tiles", "ChoicePicker"].includes(c.component) && c.options !== undefined && !Array.isArray(c.options)) err(`${cat}.options`, '[{"value","label"}] 배열이어야 합니다');

      const scope = inside.get(c.id);
      const rows = scope ? scope.split("/").slice(1).reduce((v, k) => v?.[k], data) : null;
      if (c.component === "List" && isText(c.children?.path) && !Array.isArray(c.children.path.split("/").slice(1).reduce((v, k) => v?.[k], data))) {
        err(`${cat}.children.path`, `data 의 '${c.children.path}' 가 배열이 아닙니다`);
      }
      visit(c, (v) => {
        const path = isObj(v) ? v["@path"] : undefined;
        if (path === undefined) return;
        if (typeof path !== "string") return err(cat, "@path 는 글자여야 합니다");
        if (path.startsWith("/")) {
          if (!Object.hasOwn(data, path.split("/")[1])) err(cat, `@path '${path}' 가 data 에 없습니다. 가능한 이름: ${names(Object.keys(data))}`);
        } else if (Array.isArray(rows) && rows.length && !rows.some((r) => isObj(r) && Object.hasOwn(r, path.split("/")[0]))) {
          err(cat, `@path '${path}' 가 목록 '${scope}' 의 행에 없습니다. 가능한 이름: ${names(Object.keys(rows[0] ?? {}))}`);
        }
      });
      const event = c.action?.event;
      if (c.action !== undefined) {
        if (!["go", "back", "toast"].includes(event?.name)) err(`${cat}.action`, '{"event":{"name":"go|back|toast","context":{…}}} 이어야 합니다');
        if (event?.name === "go") target(event.context?.page, `${cat}.action.context.page`);
        if (event?.name === "toast" && !isText(event.context?.text)) err(`${cat}.action.context.text`, "알림 글이 필요합니다");
        for (const key of Object.keys(event?.context?.set ?? {})) {
          if (!Object.hasOwn(data, key.split("/")[1])) err(`${cat}.action.context.set`, `'${key}' 가 data 에 없습니다. 가능한 이름: ${names(Object.keys(data))}`);
        }
      }
    }
  });

  // 시작·탭에서 갈 수 있는지
  const reached = new Set();
  const queue = [device.start, ...list(device.tabs).map((t) => t?.page)];
  while (queue.length) {
    const id = queue.pop();
    if (reached.has(id) || !ids.includes(id)) continue;
    reached.add(id);
    for (const a of actionsOf(pages.find((p) => p.id === id))) if (a.name === "go") queue.push(a.context?.page);
  }
  for (const id of ids) if (!reached.has(id)) err(`${at}.pages.${id}`, "어느 버튼·탭으로도 갈 수 없는 페이지입니다. go 로 잇거나 빼세요");
}

/* ---------- ops ---------- */

export function deviceOps(fail) {
  const clone = (v) => structuredClone(v);
  const find = (spec, id) =>
    list(spec.devices).find((d) => d.id === id) ?? fail(`'${id}' 화면이 없습니다(setDevice 로 먼저 만드세요). 가능한 화면: ${names(list(spec.devices).map((d) => d.id))}`);
  return {
    setDevice(spec, op) {
      if (!isObj(op.device) || !DEVICE_IDS.includes(op.device.id)) fail(`device 전체 정의가 필요합니다(id: ${DEVICE_IDS.join(", ")})`);
      const device = repairDevice(clone(op.device));
      spec.devices ??= [];
      const at = spec.devices.findIndex((d) => d.id === device.id);
      if (at < 0) spec.devices.push(device);
      else spec.devices[at] = device;
    },
    updateDevice(spec, op) {
      const device = find(spec, op.id);
      const keys = ["title", "start", "tabs", "data", "sample"];
      if (!isObj(op.set) || !Object.keys(op.set).length || Object.keys(op.set).some((k) => !keys.includes(k))) fail(`set 에 바꿀 속성을 씁니다. 가능한 속성: ${keys.join(", ")}`);
      const { data, sample, ...rest } = clone(op.set);
      Object.assign(device, rest);
      if (data) device.data = { ...device.data, ...data };
      if (sample) device.sample = { ...device.sample, ...sample };
      repairDevice(device);
    },
    setPage(spec, op) {
      const device = find(spec, op.device);
      if (!isObj(op.page) || !isText(op.page.id)) fail("page 전체 정의(id 포함)가 필요합니다");
      const pages = (device.pages ??= []);
      const page = clone(op.page);
      const at = pages.findIndex((p) => p.id === page.id);
      if (at >= 0) pages[at] = page;
      else {
        const after = pages.findIndex((p) => p.id === op.after);
        pages.splice(after < 0 ? pages.length : after + 1, 0, page);
      }
      repairPage(device, page);
      sampleFromFirstRow(device, pages);
    },
    removePage(spec, op) {
      const device = find(spec, op.device);
      const at = list(device.pages).findIndex((p) => p.id === op.id);
      if (at < 0) fail(`'${op.id}' 페이지가 없습니다. 가능한 page: ${names(list(device.pages).map((p) => p.id))}`);
      device.pages.splice(at, 1);
      if (device.tabs) device.tabs = device.tabs.filter((t) => t.page !== op.id);
      repairDevice(device);
    },
    removeDevice(spec, op) {
      find(spec, op.id);
      spec.devices = spec.devices.filter((d) => d.id !== op.id);
    },
  };
}

/** 창에서 앞에 보일 화면. 이번에 기기를 건드렸으면 그 기기, PC 만 건드렸으면 pc. */
export function setFront(spec, steps) {
  const ids = list(spec.devices).map((d) => d.id);
  if (!ids.length) {
    delete spec.devices;
    delete spec.front;
    return;
  }
  const hasPc = list(spec.grids).length > 0;
  let front = null;
  let pc = false;
  for (const { op } of steps) {
    if (!isObj(op)) continue;
    if (op.op === "setDevice") front = op.device?.id;
    else if (op.op === "setPage" || op.op === "removePage") front = op.device;
    else if (op.op === "updateDevice") front = op.id;
    else if (op.op === "newScreen" && !list(op.spec?.grids).length) front = list(op.spec?.devices)[0]?.id ?? front;
    else if (op.op !== "removeDevice") pc = true;
  }
  const next = front ?? (pc ? "pc" : spec.front);
  spec.front = ids.includes(next) || (next === "pc" && hasPc) ? next : hasPc ? "pc" : ids[0];
}

export function diffDevices(parent, next) {
  const changed = [];
  const removed = [];
  for (const device of list(next)) {
    const old = list(parent).find((d) => d.id === device.id);
    if (!old) {
      changed.push(`device.${device.id}`);
      continue;
    }
    if (["title", "start", "tabs", "data"].some((k) => !same(old[k] ?? null, device[k] ?? null))) changed.push(`device.${device.id}`);
    for (const page of list(device.pages)) {
      if (!same(list(old.pages).find((p) => p.id === page.id), page)) changed.push(`page.${device.id}.${page.id}`);
    }
    for (const page of list(old.pages)) if (!list(device.pages).some((p) => p.id === page.id)) removed.push(`page.${device.id}.${page.id}`);
  }
  for (const old of list(parent)) if (!list(next).some((d) => d.id === old.id)) removed.push(`device.${old.id}`);
  return { changed, removed };
}

/* ---------- 화면 낱말(마이크 힌트) ---------- */

const LABELLED = ["TextField", "DateTimeInput", "ChoicePicker", "KeyPad", "Photo", "CheckBox", "Stat", "Button"];

function deviceTerms(device) {
  return list(device.pages).flatMap((page) => {
    const byId = new Map(list(page.components).map((c) => [c.id, c]));
    const order = [...scopes([...byId.values()], ["root", ...list(page.footer)]).keys()];
    return [
      page.title,
      ...order.flatMap((id) => {
        const c = byId.get(id);
        if (c.component === "Summary") return list(c.items).map((i) => i?.label);
        return LABELLED.includes(c.component) ? [c.label] : [];
      }),
    ];
  });
}

/** 지금 화면에 보이는 열·칸·버튼·페이지 이름. 표의 값은 넣지 않는다. 2~40자, 겹침 없이 30개까지, 화면 순서. */
export function screenTerms(spec) {
  if (!spec) return [];
  const labels = (items) => list(items).map((i) => i?.label);
  const buttons = [...labels(spec.buttons), ...list(spec.grids).flatMap((g) => labels(g.buttons))];
  const pc = [
    ...labels(spec.filters),
    ...buttons,
    ...list(spec.grids).flatMap((g) => list(g.columns).flatMap((c) => [c.header, ...list(c.children).map((x) => x.header)])),
    ...labels(spec.form?.fields),
    ...labels(spec.popup?.fields),
  ];
  const devices = list(spec.devices);
  const front = devices.find((d) => d.id === spec.front);
  const all = front
    ? [...deviceTerms(front), ...pc, ...devices.filter((d) => d !== front).flatMap(deviceTerms)]
    : [...pc, ...devices.flatMap(deviceTerms)];
  const words = (items) => [...new Set(items.filter((t) => typeof t === "string").map((t) => t.trim()).filter((t) => [...t].length >= 2 && [...t].length <= 40))];
  const shown = words(all);
  if (shown.length <= 30) return shown;
  // 넘치면 PC 버튼 이름부터 뺀다(열·칸 이름이 받아쓰기에 더 쓸모 있다). 순서는 화면 그대로.
  const spare = new Set(words(buttons));
  const kept = new Set([...shown.filter((w) => !spare.has(w)), ...shown.filter((w) => spare.has(w))].slice(0, 30));
  return shown.filter((w) => kept.has(w));
}
