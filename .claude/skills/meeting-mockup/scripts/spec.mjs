// 화면 정의 검사와 변경분(ops) 적용 — references/spec-format.md §1·§2. 파일·네트워크를 만지지 않는다.
import { DEVICE_OPS, deviceOps, diffDevices, repairDevice, setFront, validateDevices } from "./device.mjs";

const KEY_RE = /^[a-z][A-Za-z0-9]*$/;
const BUTTON_ID_RE = /^[a-z][A-Za-z0-9_]*$/;
const TONES = ["info", "success", "warning", "danger", "muted"];
const KINDS = ["text", "number", "date", "badge", "progress"];
const FILTER_TYPES = ["text", "select", "date", "dateRange"];
const FIELD_TYPES = ["text", "number", "select", "date", "textarea"];
const STANDARD_BUTTONS = ["조회", "신규", "저장", "삭제", "엑셀"];
const ROW_LIMIT = { master: 12, detail: 36 };
const UPDATABLE = ["header", "width", "kind", "tones", "editable"];

export const isObj = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
const has = (o, k) => Object.hasOwn(o, k);
const isText = (v) => typeof v === "string" && v.trim() !== "";
const isCell = (v) => v === null || ["string", "number", "boolean"].includes(typeof v);
const clone = (v) => structuredClone(v);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const list = (v) => (Array.isArray(v) ? v : []);
const names = (values) => (values.length ? values.join(", ") : "(없음)");

/* ---------- 검사 ---------- */

/** 완성된 화면 정의의 오류 목록(한국어). 비어 있으면 정상. */
export function validateSpec(spec) {
  const errors = [];
  const err = (where, message) => errors.push(`${where}: ${message}`);
  if (!isObj(spec)) return ["spec: 객체여야 합니다"];

  for (const k of ["screenId", "title", "breadcrumb"]) {
    if (!isText(spec[k])) err(k, "빈 문자열이 아닌 글자여야 합니다");
  }

  const buttonIds = new Set();
  const checkButtons = (buttons, where) => {
    if (!Array.isArray(buttons)) return err(where, "배열이어야 합니다");
    buttons.forEach((b, i) => {
      if (!isObj(b)) return err(`${where}[${i}]`, "객체여야 합니다");
      if (typeof b.id !== "string" || !BUTTON_ID_RE.test(b.id)) err(`${where}[${i}].id`, `영문 소문자로 시작하는 영문·숫자·_ 여야 합니다(예: btn_save)`);
      else if (buttonIds.has(b.id)) err(`${where}[${i}].id`, `버튼 id '${b.id}' 가 겹칩니다(화면 전체에서 하나여야 함)`);
      else buttonIds.add(b.id);
      if (!isText(b.label)) err(`${where}[${i}].label`, "버튼 이름이 필요합니다");
      if (has(b, "primary") && typeof b.primary !== "boolean") err(`${where}[${i}].primary`, "true/false 여야 합니다");
    });
  };
  checkButtons(spec.buttons, "buttons");

  const checkKey = (key, where) => {
    if (typeof key === "string" && KEY_RE.test(key)) return true;
    err(where, `key ${JSON.stringify(key) ?? "없음"} 는 camelCase 영문·숫자(^[a-z][A-Za-z0-9]*$)여야 합니다`);
    return false;
  };
  const checkOptions = (options, where) => {
    if (!Array.isArray(options) || !options.length) return err(where, 'select 는 options 가 필요합니다([{"value":"","label":"전체"}])');
    options.forEach((o, i) => {
      if (typeof o === "string") return;
      if (!isObj(o) || typeof o.value !== "string" || !isText(o.label)) err(`${where}[${i}]`, '{"value":글자,"label":글자} 여야 합니다');
    });
  };

  const filterKeys = new Set();
  if (!Array.isArray(spec.filters)) err("filters", "배열이어야 합니다");
  list(spec.filters).forEach((f, i) => {
    const where = `filters[${i}]`;
    if (!isObj(f)) return err(where, "객체여야 합니다");
    const at = `filters.${f.key}`;
    if (!checkKey(f.key, `${where}.key`)) return;
    if (filterKeys.has(f.key)) err(at, "조회조건 key 가 겹칩니다");
    filterKeys.add(f.key);
    if (!isText(f.label)) err(`${at}.label`, "이름이 필요합니다");
    if (!FILTER_TYPES.includes(f.type)) err(`${at}.type`, `가능한 값: ${FILTER_TYPES.join(", ")}`);
    if (has(f, "field")) checkKey(f.field, `${at}.field`);
    if (f.type === "select") checkOptions(f.options, `${at}.options`);
    if (has(f, "value")) {
      if (f.type === "dateRange") {
        if (!Array.isArray(f.value) || f.value.length !== 2 || !f.value.every((v) => typeof v === "string")) {
          err(`${at}.value`, 'dateRange 의 value 는 ["YYYY-MM-DD","YYYY-MM-DD"] 여야 합니다');
        }
      } else if (typeof f.value !== "string") err(`${at}.value`, "글자여야 합니다");
    }
  });

  if (spec.devices !== undefined) validateDevices(spec.devices, err);
  const grids = list(spec.grids);
  // 휴대폰·터치 화면만 있는 시안은 PC 그리드가 없어도 된다
  const deviceOnly = list(spec.devices).length > 0 && Array.isArray(spec.grids) && !grids.length;
  if (deviceOnly) {
    for (const k of ["filters", "buttons"]) if (list(spec[k]).length) err(k, "PC 그리드가 없으면 빈 배열이어야 합니다");
    for (const k of ["form", "popup"]) if (spec[k]) err(k, "PC 그리드가 없으면 null 이어야 합니다");
  } else if (!Array.isArray(spec.grids) || grids.length < 1 || grids.length > 2) err("grids", "그리드는 1개 또는 2개여야 합니다");
  let masterKeys = null;
  grids.forEach((grid, gi) => {
    const id = gi === 0 ? "master" : "detail";
    const at = `grids.${id}`;
    if (!isObj(grid)) return err(at, "객체여야 합니다");
    if (grid.id !== id) err(`${at}.id`, `${gi + 1}번째 그리드의 id 는 "${id}" 여야 합니다`);
    if (!isText(grid.title)) err(`${at}.title`, "제목이 필요합니다");
    checkKey(grid.rowKey, `${at}.rowKey`);
    if (has(grid, "buttons")) checkButtons(grid.buttons, `${at}.buttons`);

    const columnKeys = new Set();
    const leaves = [];
    const checkColumn = (column, where, depth) => {
      if (!isObj(column)) return err(where, "열은 객체여야 합니다");
      if (!checkKey(column.key, `${where}.key`)) return;
      const colAt = `${at}.columns.${column.key}`;
      if (columnKeys.has(column.key)) err(colAt, "열 key 가 겹칩니다");
      columnKeys.add(column.key);
      if (!isText(column.header)) err(`${colAt}.header`, "열 제목(header)이 필요합니다");
      if (has(column, "children")) {
        if (depth > 0) return err(`${colAt}.children`, "열 묶음은 1단만 됩니다");
        if (!Array.isArray(column.children) || !column.children.length) return err(`${colAt}.children`, "열이 1개 이상 있어야 합니다");
        column.children.forEach((c, i) => checkColumn(c, `${colAt}.children[${i}]`, 1));
        return;
      }
      leaves.push(column);
      if (!KINDS.includes(column.kind)) err(`${colAt}.kind`, `가능한 값: ${KINDS.join(", ")}`);
      if (typeof column.width !== "number" || !(column.width > 0)) err(`${colAt}.width`, "0 보다 큰 숫자여야 합니다");
      for (const flag of ["pinned", "editable"]) {
        if (has(column, flag) && typeof column[flag] !== "boolean") err(`${colAt}.${flag}`, "true/false 여야 합니다");
      }
      if (has(column, "tones")) {
        if (!isObj(column.tones)) err(`${colAt}.tones`, '{"값":"tone"} 객체여야 합니다');
        else for (const [value, tone] of Object.entries(column.tones)) {
          if (!TONES.includes(tone)) err(`${colAt}.tones.${value}`, `가능한 tone: ${TONES.join(", ")}`);
        }
      }
    };
    if (!Array.isArray(grid.columns) || !grid.columns.length) err(`${at}.columns`, "열이 1개 이상 있어야 합니다");
    list(grid.columns).forEach((c, i) => checkColumn(c, `${at}.columns[${i}]`, 0));

    if (!Array.isArray(grid.rows)) err(`${at}.rows`, "배열이어야 합니다");
    const rows = list(grid.rows);
    if (rows.length > ROW_LIMIT[id]) err(`${at}.rows`, `${id} 행은 ${ROW_LIMIT[id]}개까지입니다(지금 ${rows.length}개)`);
    const rowIds = new Set();
    const fields = new Set();
    rows.forEach((row, i) => {
      const rowAt = `${at}.rows[${i}]`;
      if (!isObj(row)) return err(rowAt, "객체여야 합니다");
      for (const [k, v] of Object.entries(row)) {
        fields.add(k);
        if (!isCell(v)) err(`${rowAt}.${k}`, "셀 값은 글자·숫자·true/false·null 이어야 합니다");
      }
      const rowId = row[grid.rowKey];
      if (rowId === undefined || rowId === null || String(rowId) === "") err(rowAt, `rowKey '${grid.rowKey}' 값이 없습니다`);
      else if (rowIds.has(String(rowId))) err(rowAt, `rowKey 값 '${rowId}' 가 겹칩니다`);
      else rowIds.add(String(rowId));
      for (const column of leaves) {
        const v = row[column.key];
        if (v === undefined || v === null || v === "") continue;
        if (column.kind === "progress" && !/^\d+\/\d+$/.test(String(v))) {
          err(`${rowAt}.${column.key}`, `progress 열의 값은 "3/10" 같은 글자여야 합니다(지금 ${JSON.stringify(v)})`);
        }
        if (column.kind === "number" && typeof v !== "number") {
          err(`${rowAt}.${column.key}`, `number 열의 값은 따옴표 없는 숫자여야 합니다(지금 ${JSON.stringify(v)})`);
        }
      }
    });

    if (gi === 0) masterKeys = rowIds;
    else if (checkKey(grid.parentKey, `${at}.parentKey`)) {
      rows.forEach((row, i) => {
        const parent = row?.[grid.parentKey];
        if (parent === undefined || !masterKeys?.has(String(parent))) {
          err(`${at}.rows[${i}].${grid.parentKey}`, `master 에 없는 값 ${JSON.stringify(parent) ?? "(없음)"} 입니다. 가능한 값: ${names([...(masterKeys ?? [])])}`);
        }
      });
    }

    const tone = grid.rowTone;
    if (tone !== null && tone !== undefined) {
      if (!isObj(tone)) err(`${at}.rowTone`, "객체 또는 null 이어야 합니다");
      else {
        if (!TONES.includes(tone.tone)) err(`${at}.rowTone.tone`, `가능한 값: ${TONES.join(", ")}`);
        if (typeof tone.equals !== "string") err(`${at}.rowTone.equals`, "글자여야 합니다");
        if (!fields.has(tone.field)) err(`${at}.rowTone.field`, `'${tone.field}' 값이 있는 행이 없습니다. 가능한 필드: ${names([...fields])} (setCells 로 먼저 채우세요)`);
      }
    }
  });

  const checkFields = (fields, where) => {
    if (!Array.isArray(fields) || !fields.length) return err(where, "항목이 1개 이상 있어야 합니다");
    const keys = new Set();
    fields.forEach((f, i) => {
      if (!isObj(f)) return err(`${where}[${i}]`, "객체여야 합니다");
      if (!checkKey(f.key, `${where}[${i}].key`)) return;
      const at = `${where}.${f.key}`;
      if (keys.has(f.key)) err(at, "항목 key 가 겹칩니다");
      keys.add(f.key);
      if (!isText(f.label)) err(`${at}.label`, "이름이 필요합니다");
      if (!FIELD_TYPES.includes(f.type)) err(`${at}.type`, `가능한 값: ${FIELD_TYPES.join(", ")}`);
      if (has(f, "required") && typeof f.required !== "boolean") err(`${at}.required`, "true/false 여야 합니다");
      if (f.type === "select") checkOptions(f.options, `${at}.options`);
    });
  };
  for (const name of ["form", "popup"]) {
    const value = spec[name];
    if (value === null || value === undefined) continue;
    if (!isObj(value)) {
      err(name, "객체 또는 null 이어야 합니다");
      continue;
    }
    if (!isText(value.title)) err(`${name}.title`, "제목이 필요합니다");
    checkFields(value.fields, `${name}.fields`);
  }
  if (spec.form && grids.length > 1) err("form", "상세 폼(form)은 그리드가 1개일 때만 됩니다");
  if (isObj(spec.popup) && !buttonIds.has(spec.popup.openButton)) {
    err("popup.openButton", `'${spec.popup.openButton}' 버튼이 없습니다. 가능한 버튼 id: ${names([...buttonIds])}`);
  }
  return errors;
}

/* ---------- ops 적용 ---------- */

const OP_FIELDS = {
  newScreen: ["spec"],
  addColumn: ["grid", "after", "column", "values", "default"],
  updateColumn: ["grid", "key", "set"],
  moveColumn: ["grid", "key", "after"],
  removeColumn: ["grid", "key"],
  addFilter: ["after", "filter"],
  removeFilter: ["key"],
  addButton: ["target", "button"],
  removeButton: ["target", "id"],
  setRowTone: ["grid", "field", "equals", "tone"],
  clearRowTone: ["grid"],
  setCells: ["grid", "key", "values", "default"],
  setTitle: ["title", "breadcrumb"],
  setForm: ["form"],
  setPopup: ["popup"],
  addGrid: ["grid"],
  ...DEVICE_OPS,
};

class OpError extends Error {}
const fail = (message) => {
  throw new OpError(message);
};

function findGrid(spec, id) {
  const grids = list(spec.grids).filter(isObj);
  const grid = grids.find((g) => g.id === id);
  if (!grid) fail(`grid '${id}' 가 없습니다. 가능한 grid: ${names(grids.map((g) => g.id))}`);
  if (!Array.isArray(grid.columns)) grid.columns = [];
  if (!Array.isArray(grid.rows)) grid.rows = [];
  return grid;
}

/** 모든 열 key(묶음과 그 안의 열) */
function allKeys(columns) {
  return list(columns).flatMap((c) => [c?.key, ...list(c?.children).map((x) => x?.key)]);
}

/** key 열이 들어 있는 배열과 위치 */
function findColumn(grid, key) {
  for (let i = 0; i < grid.columns.length; i++) {
    const column = grid.columns[i];
    if (column?.key === key) return { siblings: grid.columns, index: i, parent: null };
    const index = list(column?.children).findIndex((c) => c?.key === key);
    if (index >= 0) return { siblings: column.children, index, parent: column };
  }
  return fail(`grid '${grid.id}' 에 열 '${key}' 가 없습니다. 가능한 열 key: ${names(allKeys(grid.columns))}`);
}

function insertColumn(grid, after, column) {
  if (after === null) return grid.columns.unshift(column);
  const at = findColumn(grid, after);
  if (at.parent && column.children) fail(`묶음 열은 다른 묶음 안(after '${after}')에 넣을 수 없습니다`);
  at.siblings.splice(at.index + 1, 0, column);
}

function detachColumn(grid, key) {
  const at = findColumn(grid, key);
  const [column] = at.siblings.splice(at.index, 1);
  return { column, parent: at.parent };
}

const dropEmptyGroups = (grid) => {
  grid.columns = grid.columns.filter((c) => !(Array.isArray(c?.children) && !c.children.length));
};

/** values 의 키는 rowKey 값이어야 한다. 모르는 값이 있으면 오류 목록에 담는다. */
function checkValues(grid, values) {
  if (values === undefined) return {};
  if (!isObj(values)) fail("values 는 { rowKey 값: 셀 값 } 객체여야 합니다");
  const ids = grid.rows.map((r) => String(r[grid.rowKey]));
  const unknown = Object.keys(values).filter((id) => !ids.includes(id));
  if (unknown.length) fail(`values 에 없는 행이 있습니다: ${unknown.join(", ")}. 가능한 rowKey 값: ${names(ids)}`);
  const bad = Object.entries(values).filter(([, v]) => !isCell(v));
  if (bad.length) fail(`셀 값은 글자·숫자·true/false·null 이어야 합니다: ${bad.map(([k]) => k).join(", ")}`);
  return values;
}

/** 열 key 로 행을 채운다. keepOthers 가 아니면 빠진 행은 default, 없으면 오류. */
function fillCells(grid, key, op, { keepOthers }) {
  const values = checkValues(grid, op.values);
  const hasDefault = has(op, "default");
  if (hasDefault && !isCell(op.default)) fail("default 는 글자·숫자·true/false·null 이어야 합니다");
  const missing = [];
  for (const row of grid.rows) {
    const id = String(row[grid.rowKey]);
    if (has(values, id)) row[key] = values[id];
    else if (hasDefault) row[key] = op.default;
    else if (!keepOthers) missing.push(id);
  }
  if (missing.length) fail(`'${key}' 값이 빠진 행이 있습니다: ${missing.join(", ")}. values 에 넣거나 default 를 주세요`);
}

function checkDefinition(filter) {
  if (!isObj(filter)) fail("filter 객체가 필요합니다");
}

const APPLY = {
  ...deviceOps(fail),
  addColumn(spec, op) {
    const grid = findGrid(spec, op.grid);
    if (!isObj(op.column)) fail("column 객체가 필요합니다");
    const { key } = op.column;
    if (typeof key !== "string" || !KEY_RE.test(key)) fail(`column.key ${JSON.stringify(key) ?? "없음"} 는 camelCase 영문·숫자여야 합니다`);
    if (has(op.column, "children")) fail("addColumn 은 묶음 열(children)을 추가할 수 없습니다. 열을 하나씩 추가하세요");
    if (allKeys(grid.columns).includes(key)) fail(`열 '${key}' 가 이미 있습니다. updateColumn 또는 setCells 를 쓰세요`);
    if (!has(op, "after")) fail(`after 가 필요합니다(맨 앞이면 null). 가능한 열 key: ${names(allKeys(grid.columns))}`);
    insertColumn(grid, op.after, clone(op.column));
    fillCells(grid, key, op, { keepOthers: false }); // 값 오류가 나도 열은 남겨 뒤 op 의 헛오류를 막는다
  },
  updateColumn(spec, op) {
    const grid = findGrid(spec, op.grid);
    const at = findColumn(grid, op.key);
    if (!isObj(op.set) || !Object.keys(op.set).length) fail(`set 객체가 필요합니다. 가능한 속성: ${UPDATABLE.join(", ")}`);
    const unknown = Object.keys(op.set).filter((k) => !UPDATABLE.includes(k));
    if (unknown.length) fail(`set 에 바꿀 수 없는 속성: ${unknown.join(", ")}. 가능한 속성: ${UPDATABLE.join(", ")}`);
    Object.assign(at.siblings[at.index], clone(op.set));
  },
  moveColumn(spec, op) {
    const grid = findGrid(spec, op.grid);
    findColumn(grid, op.key);
    if (!has(op, "after")) fail("after 가 필요합니다(맨 앞이면 null)");
    if (op.after === op.key) fail("after 가 자기 자신입니다");
    if (op.after !== null) {
      const target = findColumn(grid, op.after);
      const moving = findColumn(grid, op.key);
      const column = moving.siblings[moving.index];
      if (column.children && (target.parent === column || target.parent)) fail(`묶음 열은 다른 묶음 안(after '${op.after}')으로 옮길 수 없습니다`);
    }
    const { column } = detachColumn(grid, op.key);
    insertColumn(grid, op.after, column);
    dropEmptyGroups(grid);
  },
  removeColumn(spec, op) {
    const grid = findGrid(spec, op.grid);
    const at = findColumn(grid, op.key);
    const column = at.siblings[at.index];
    if ([column.key, ...list(column.children).map((c) => c.key)].includes(grid.rowKey)) fail(`rowKey 열 '${grid.rowKey}' 는 지울 수 없습니다`);
    detachColumn(grid, op.key); // 행의 값은 남긴다(조회조건·행 강조가 계속 쓴다)
    dropEmptyGroups(grid);
  },
  addFilter(spec, op) {
    checkDefinition(op.filter);
    if (!Array.isArray(spec.filters)) spec.filters = [];
    const keys = spec.filters.map((f) => f?.key);
    if (keys.includes(op.filter.key)) fail(`조회조건 '${op.filter.key}' 가 이미 있습니다`);
    let index = spec.filters.length;
    if (op.after === null) index = 0;
    else if (op.after !== undefined) {
      const found = keys.indexOf(op.after);
      if (found < 0) fail(`after '${op.after}' 조회조건이 없습니다. 가능한 key: ${names(keys)}`);
      index = found + 1;
    }
    spec.filters.splice(index, 0, clone(op.filter));
  },
  removeFilter(spec, op) {
    const keys = list(spec.filters).map((f) => f?.key);
    const index = keys.indexOf(op.key);
    if (index < 0) fail(`조회조건 '${op.key}' 가 없습니다. 가능한 key: ${names(keys)}`);
    spec.filters.splice(index, 1);
  },
  addButton(spec, op) {
    if (!isObj(op.button)) fail("button 객체가 필요합니다");
    let buttons;
    if (op.target === "page") buttons = spec.buttons ??= [];
    else if (op.target === "master" || op.target === "detail") buttons = findGrid(spec, op.target).buttons ??= [];
    else fail("target 은 page, master, detail 중 하나입니다");
    if (buttonIds(spec).includes(op.button.id)) fail(`버튼 id '${op.button.id}' 가 이미 있습니다. 있는 id: ${names(buttonIds(spec))}`);
    buttons.push(clone(op.button));
  },
  removeButton(spec, op) {
    const places = [["page", spec.buttons], ...list(spec.grids).map((g) => [g?.id, g?.buttons])];
    for (const [target, buttons] of places) {
      if (op.target !== undefined && op.target !== target) continue;
      const index = list(buttons).findIndex((b) => b?.id === op.id);
      if (index >= 0) return void buttons.splice(index, 1);
    }
    fail(`버튼 '${op.id}' 가 없습니다. 가능한 id: ${names(buttonIds(spec))}`);
  },
  setRowTone(spec, op) {
    const grid = findGrid(spec, op.grid);
    grid.rowTone = { field: op.field, equals: op.equals, tone: op.tone };
  },
  clearRowTone(spec, op) {
    findGrid(spec, op.grid).rowTone = null;
  },
  setCells(spec, op) {
    const grid = findGrid(spec, op.grid);
    const { key } = op;
    if (typeof key !== "string" || !KEY_RE.test(key)) fail(`key ${JSON.stringify(key) ?? "없음"} 는 camelCase 영문·숫자여야 합니다`);
    if (key === grid.rowKey || key === grid.parentKey) fail(`'${key}' 는 행을 잇는 key 라 바꿀 수 없습니다`);
    if (op.values === undefined && !has(op, "default")) fail("values 또는 default 가 필요합니다");
    const existing = grid.rows.some((row) => has(row, key));
    fillCells(grid, key, op, { keepOthers: existing });
  },
  setTitle(spec, op) {
    if (op.title === undefined && op.breadcrumb === undefined) fail("title 또는 breadcrumb 가 필요합니다");
    if (op.title !== undefined) spec.title = op.title;
    if (op.breadcrumb !== undefined) spec.breadcrumb = op.breadcrumb;
  },
  setForm(spec, op) {
    if (!has(op, "form")) fail("form 이 필요합니다(제거하려면 null)");
    spec.form = clone(op.form);
  },
  setPopup(spec, op) {
    if (!has(op, "popup")) fail("popup 이 필요합니다(제거하려면 null)");
    spec.popup = clone(op.popup);
  },
  addGrid(spec, op) {
    if (!isObj(op.grid)) fail("grid 에 detail 전체 정의가 필요합니다");
    if (list(spec.grids).length !== 1) fail("addGrid 는 그리드가 1개일 때만 됩니다");
    if (op.grid.id !== "detail") fail('addGrid 의 grid.id 는 "detail" 이어야 합니다');
    spec.grids.push(clone(op.grid));
  },
};

function buttonIds(spec) {
  return [...list(spec.buttons), ...list(spec.grids).flatMap((g) => list(g?.buttons))].map((b) => b?.id);
}

/** 표준 버튼(조회·신규·저장·삭제·엑셀)을 앞에, 업무 버튼은 원래 순서대로 뒤에. */
function sortButtons(spec) {
  if (!Array.isArray(spec.buttons)) return;
  const rank = (b) => {
    const i = STANDARD_BUTTONS.findIndex((label) => String(b?.label ?? "").startsWith(label));
    return i < 0 ? STANDARD_BUTTONS.length : i;
  };
  spec.buttons.sort((a, b) => rank(a) - rank(b));
}

/**
 * ops 를 순서대로 적용한다. 오류가 나도 끝까지 돌아 모두 모은다.
 * @param base 부모 화면(새 화면이면 null)
 * @param steps [{ op, path }]  path 는 "requests[0].ops[1]"
 * @param isNew 새 화면의 첫 build (첫 op 가 newScreen 이어야 함)
 * @param replace 자료(그림·글) 경로에서만: 첫 op 의 newScreen 으로 PC 화면을 통째로 바꾼다(기기 화면은 버린다)
 * @returns { spec, errors, touched }  touched: "cells:grid.key"(setCells), "order:…"(자리를 옮기거나 새로 넣은 열·조건·버튼)
 */
export function applySteps(base, steps, isNew, replace = false) {
  const errors = [];
  let spec = base ? clone(base) : null;
  if (isNew && steps.length && steps[0].op?.op !== "newScreen") {
    return { spec, errors: [`${steps[0].path}: 새 화면(base "new")의 첫 op 는 newScreen 이어야 합니다`], touched: new Set() };
  }
  const touched = new Set();
  const addedFilters = new Map();
  let firstSeen = new Map();
  // 뒤에 붙는 "가능한 …" 목록은 뒤 op 에 따라 바뀌므로 그 앞부분으로 같은 오류를 알아본다.
  const identity = (message) => message.split(" 가능한 ")[0];
  const note = (path) => {
    firstSeen = new Map(validateSpec(spec).map((m) => [identity(m), firstSeen.get(identity(m)) ?? path]));
  };
  if (spec) note("base");

  steps.forEach(({ op, path }, index) => {
    const report = (message) => errors.push(`${path}: ${message}`);
    if (!isObj(op) || !has(OP_FIELDS, op.op)) {
      return report(`알 수 없는 op ${JSON.stringify(op?.op) ?? "(없음)"}. 가능한 op: ${Object.keys(OP_FIELDS).join(", ")}`);
    }
    const unknown = Object.keys(op).filter((k) => k !== "op" && !OP_FIELDS[op.op].includes(k));
    if (unknown.length) report(`${op.op} 에 없는 필드: ${unknown.join(", ")}. 가능한 필드: ${OP_FIELDS[op.op].join(", ")}`);
    if (op.op === "newScreen") {
      // 휴대폰·터치만 있는 시안에는 PC 화면을 나중에 더할 수 있다(devices 는 그대로).
      const addsPc = !isNew && list(spec?.devices).length > 0 && !list(spec.grids).length;
      const swaps = replace === true && !isNew && index === 0 && list(spec?.grids).length > 0;
      if (!addsPc && !swaps && (!isNew || index !== 0)) return report('newScreen 은 첫 버전(base "new")에서 맨 앞에 한 번, 또는 PC 그리드가 없는 시안에 PC 화면을 더할 때만 씁니다');
      if (!isObj(op.spec)) return report("spec 객체가 필요합니다");
      const devices = addsPc ? spec.devices : null;
      spec = clone(op.spec);
      delete spec.front;
      if (devices) spec.devices = devices;
      list(spec.devices).forEach(repairDevice);
      return note(path);
    }
    if (!spec) return report("적용할 화면이 없습니다");
    try {
      APPLY[op.op](spec, op);
      if (op.op === "moveColumn") {
        const at = findColumn(findGrid(spec, op.grid), op.key);
        const column = at.siblings[at.index];
        for (const leaf of column.children ?? [column]) touched.add(`order:${op.grid}.${leaf.key}`);
      }
      if (op.op === "addColumn") touched.add(`order:${op.grid}.${op.column.key}`);
      if (op.op === "addButton") touched.add(`order:button.${op.button.id}`);
      if (op.op === "setCells") touched.add(`cells:${op.grid}.${op.key}`);
      if (op.op === "addFilter") {
        addedFilters.set(op.filter.key, path);
        touched.add(`order:filter.${op.filter.key}`);
      }
    } catch (e) {
      if (!(e instanceof OpError) && !(e instanceof TypeError)) throw e;
      report(e instanceof OpError ? e.message : `op 의 모양이 잘못됐습니다(${e.message})`);
    }
    note(path);
  });

  if (spec) {
    sortButtons(spec);
    setFront(spec, steps);
    // 중간에만 어긋난 것(뒤 op 가 고친 것)은 빼고, 끝까지 남은 오류를 처음 생긴 op 에 붙인다.
    for (const message of validateSpec(spec)) errors.push(`${firstSeen.get(identity(message)) ?? "결과"}: ${message}`);
    const master = list(spec.grids)[0];
    for (const [key, path] of addedFilters) {
      const filter = list(spec.filters).find((f) => f?.key === key);
      if (!filter) continue;
      const field = filter.field ?? filter.key;
      const missing = list(master?.rows).filter((row) => !isObj(row) || !has(row, field));
      if (missing.length) {
        const fields = [...new Set(list(master?.rows).flatMap((row) => Object.keys(row ?? {})))];
        errors.push(`${path}: 조회조건 '${key}' 가 거를 값 '${field}' 가 master 행에 없습니다. setCells 로 채우거나 field 를 바꾸세요. 있는 필드: ${names(fields)}`);
      }
    }
  }
  return { spec, errors, touched };
}

/* ---------- 바뀐 곳 ---------- */

function leafColumns(grid) {
  return list(grid?.columns).flatMap((c) =>
    c.children ? c.children.map((x) => ({ column: x, group: `${c.key}:${c.header}` })) : [{ column: c, group: "" }],
  );
}

/** 다른 항목 하나와라도 앞뒤 순서가 부모와 달라졌는가. */
function reordered(before, after, key) {
  const side = (keys, other) => Math.sign(keys.indexOf(key) - keys.indexOf(other));
  return before.includes(key) && after.some((other) => other !== key && before.includes(other) && side(before, other) !== side(after, other));
}

/** 부모 버전과 비교해 { changed, removed }. 부모가 없으면 둘 다 빈 배열. */
export function diffSpecs(parent, next, touched = new Set()) {
  const changed = [];
  const removed = [];
  if (!parent || !next) return { changed, removed };
  // PC 화면을 처음 더한 것은 전부가 새것이라 낱낱이 표시하지 않는다.
  if (!parent.grids.length && next.grids.length) return diffDevices(parent.devices, next.devices);

  for (const grid of next.grids) {
    const old = parent.grids.find((g) => g.id === grid.id);
    const before = leafColumns(old);
    const after = leafColumns(grid);
    const beforeKeys = before.map((x) => x.column.key);
    const afterKeys = after.map((x) => x.column.key);
    for (const { column, group } of after) {
      const prior = before.find((x) => x.column.key === column.key);
      const name = `${grid.id}.${column.key}`;
      const values = (rows) => list(rows).map((row) => row[column.key] ?? null);
      if (!prior || (touched.has(`order:${name}`) && reordered(beforeKeys, afterKeys, column.key)) || prior.group !== group || !same(prior.column, column)
        || (touched.has(`cells:${name}`) && !same(values(old.rows), values(grid.rows)))) changed.push(name);
    }
    for (const key of beforeKeys) if (!afterKeys.includes(key)) removed.push(`${grid.id}.${key}`);
  }

  const keyed = (prefix, before, after) => {
    const oldKeys = before.map((x) => x.id);
    const newKeys = after.map((x) => x.id);
    for (const item of after) {
      const prior = before.find((x) => x.id === item.id);
      const moved = touched.has(`order:${prefix}.${item.id}`) && reordered(oldKeys, newKeys, item.id);
      if (!prior || moved || !same(prior.value, item.value)) changed.push(`${prefix}.${item.id}`);
    }
    for (const id of oldKeys) if (!newKeys.includes(id)) removed.push(`${prefix}.${id}`);
  };
  keyed("filter", parent.filters.map((f) => ({ id: f.key, value: f })), next.filters.map((f) => ({ id: f.key, value: f })));
  const buttons = (spec) =>
    [...spec.buttons, ...spec.grids.flatMap((g) => g.buttons ?? [])].map((b) => ({ id: b.id, value: b }));
  keyed("button", buttons(parent), buttons(next));

  for (const grid of next.grids) {
    const old = parent.grids.find((g) => g.id === grid.id);
    if (grid.rowTone && !same(old?.rowTone ?? null, grid.rowTone)) changed.push(`rowTone.${grid.id}`);
    else if (!grid.rowTone && old?.rowTone) removed.push(`rowTone.${grid.id}`);
  }
  for (const name of ["form", "popup"]) {
    if (next[name] && !same(parent[name] ?? null, next[name])) changed.push(name);
    else if (!next[name] && parent[name]) removed.push(name);
  }
  if (parent.title !== next.title || parent.breadcrumb !== next.breadcrumb) changed.push("title");
  const devices = diffDevices(parent.devices, next.devices);
  return { changed: [...changed, ...devices.changed], removed: [...removed, ...devices.removed] };
}
