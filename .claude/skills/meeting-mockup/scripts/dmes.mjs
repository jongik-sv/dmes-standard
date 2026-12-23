// 이 PC 에 떠 있는 DMES 화면을 전용 크롬 창에서 열어 구조(이름)만 읽는다.
// 결과는 AI 로 전송되므로 표의 행 값·입력칸 값은 페이지 밖으로 꺼내지 않는다. 누르는 것은 메뉴 항목·「메뉴」 탭뿐이다.
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const frontend = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..", "src/frontend");
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1"]);
const OFFLINE = "DMES 에 연결하지 못했습니다. DMES 가 떠 있는지 확인해 주세요.";
const STUCK = "DMES 창이 응답하지 않습니다. 확인 창이 떠 있으면 닫고 다시 말해 주세요.";
const LOGIN = "DMES 창에서 직접 로그인한 뒤 다시 말해 주세요.";

export const baseUrl = (env = process.env) => env.DMES_MOCKUP_DMES_URL || "http://localhost:5100";

function localUrl(value) {
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    parsed = null;
  }
  if (!parsed || !/^https?:$/.test(parsed.protocol) || !LOCAL_HOSTS.has(parsed.hostname)) {
    throw new Error("DMES 주소는 localhost·127.0.0.1 만 쓸 수 있습니다.");
  }
  return parsed;
}

const squash = (text) => text.toLowerCase().replace(/화면|[\s·ㆍ・•‧∙()（）]/g, "");

// leaves: [폴더, …, 화면 이름][]. 원문 일치 → 정규화 일치 → 부분 일치 순서로, 앞 단계에서 나오면 멈춘다.
export function matchMenu(leaves, query) {
  const parts = query.split(">").map((p) => p.trim());
  if (parts.length > 1) {
    const full = leaves.filter((l) => squash(l.join(">")) === squash(parts.join(">")));
    if (full.length) return full;
  }
  const want = squash(query);
  if (!want) return [];
  for (const test of [(n) => n === query.trim(), (n) => squash(n) === want, (n) => squash(n).includes(want)]) {
    const found = leaves.filter((l) => test(l.at(-1)));
    if (found.length) return found;
  }
  return [];
}

let session = null; // { context, page, target, key }
let settings = null; // 마지막 openDmes 인자. 사용자가 창을 닫으면 이것으로 다시 연다.
let queue = Promise.resolve();
const serial = (job) => {
  const run = queue.then(job);
  queue = run.catch(() => {});
  return run;
};

/** 시험용. */
export const _page = () => session?.page;

async function launch(profileDir, headless) {
  const { chromium } = createRequire(path.join(frontend, "package.json"))("@playwright/test");
  const options = { headless, viewport: headless ? { width: 1440, height: 900 } : null };
  // 설치된 Chrome 먼저, 없으면 내장 chromium
  return chromium
    .launchPersistentContext(profileDir, { ...options, channel: "chrome" })
    .catch(() => chromium.launchPersistentContext(profileDir, options));
}

async function ensure() {
  const { url, profileDir, headless } = settings;
  const target = localUrl(url);
  const key = `${profileDir}\n${headless}`;
  if (session && session.key !== key) await shut();
  if (!session) {
    const context = await launch(profileDir, headless);
    const made = { context, key, page: null };
    context.on("close", () => {
      if (session === made) session = null;
    });
    // 듣는 곳이 없으면 Playwright 가 확인 창을 저절로 닫는다. 사용자가 직접 답하게 둔다.
    const keepDialogs = (page) => page.on("dialog", () => {});
    context.pages().forEach(keepDialogs);
    context.on("page", keepDialogs);
    session = made;
  }
  const open = session.context.pages();
  // 이미 그 주소의 화면이 열려 있으면 다시 열지 않는다(사용자가 보던 상태 유지).
  let page = open.find((p) => p.url().startsWith(`${target.origin}/`));
  if (!page) {
    page = open[0] ?? (await session.context.newPage());
    await page.goto(target.href, { waitUntil: "domcontentloaded", timeout: 15000 }).catch(() => {});
  }
  session.page = page;
  return page;
}

async function shut() {
  const current = session;
  session = null;
  await current?.context.close().catch(() => {});
}

const defaults = () => ({ url: baseUrl(), profileDir: path.join(os.homedir(), ".cache", "dmes-mockup", "chrome"), headless: false, timeout: 45000 });

export function openDmes(options = {}) {
  return serial(async () => {
    const next = { ...defaults(), ...options };
    localUrl(next.url);
    settings = next;
    try {
      await ensure();
    } catch {
      // Playwright 오류문(실행 인자·경로)은 내보내지 않는다.
      throw new Error("DMES 창을 열지 못했습니다. 같은 프로필의 크롬이 이미 떠 있으면 닫아 주세요.");
    }
  });
}

// 멈춘 읽기를 기다리지 않는다. 창을 닫으면 그 읽기는 오류로 끝난다.
export async function closeDmes() {
  await Promise.race([queue, new Promise((done) => setTimeout(done, 500).unref())]);
  await shut();
}

// ── 페이지 안에서 도는 함수들 ────────────────────────────────────────

const shellState = () => {
  if (document.querySelector(".portal-shell, .portal-shell__tab-page")) return "ok";
  if (/\/(login|signin)\b|\/api\/auth\//.test(location.pathname) || document.querySelector('input[type="password"]')) return "login";
  return null;
};

// 「메뉴」 탭으로 바꾸고 접힌 폴더를 모두 편 뒤 화면(leaf) 경로를 모은다. 접힌 폴더의 자식은 DOM 에 없다.
const collectMenu = async () => {
  const pause = () => new Promise((done) => setTimeout(done, 30));
  const tab = document.querySelector('.sidebar .tab-container input[value="menu"]');
  if (tab && !tab.checked) {
    tab.click();
    await pause();
  }
  const tree = () => document.querySelector(".sidebar .tree-scroll-area");
  if (!tree()) return [];
  const tried = new WeakSet();
  for (let i = 0; i < 500; i++) {
    const closed = [...tree().querySelectorAll("li > .tree-item--folder")].find((f) => !tried.has(f) && !f.parentElement.querySelector(":scope > ul"));
    if (!closed) break;
    tried.add(closed);
    closed.click();
    await pause();
  }
  const name = (li) => li.querySelector(":scope > .tree-item .item-name")?.textContent.trim() ?? "";
  return [...tree().querySelectorAll("li > .tree-item--page")].map((item) => {
    const trail = [];
    for (let li = item.parentElement; li; li = li.parentElement.closest("li")) trail.unshift(name(li));
    return trail;
  });
};

const clickLeaf = (trail) => {
  const name = (li) => li.querySelector(":scope > .tree-item .item-name")?.textContent.trim() ?? "";
  for (const item of document.querySelectorAll(".sidebar .tree-scroll-area li > .tree-item--page")) {
    const found = [];
    for (let li = item.parentElement; li; li = li.parentElement.closest("li")) found.unshift(name(li));
    if (JSON.stringify(found) === JSON.stringify(trail)) return item.click(), true;
  }
  return false;
};

const activeTitle = () => {
  const tab = document.querySelector(".tabs-bar .tab-item.active");
  const text = (tab?.querySelector(".tab-title, .home-tab-label") ?? tab)?.textContent.trim() ?? "";
  return text.replace(/ \(\d+\)$/, "");
};

// 화면 크기만 센다(내용은 내보내지 않는다). 불러오는 중이면 -1.
const pageSize = () => {
  const page = document.querySelector('.portal-shell__tab-page[data-active="true"]');
  if (!page || page.querySelector(".portal-shell__loading, .ag-overlay-loading-wrapper")) return -1;
  return page.getElementsByTagName("*").length;
};

// 이름(머리글·라벨·단추·제목)만 골라 돌려준다. 컨테이너 글·표 본문·입력값은 돌려주지 않는다.
const extract = async () => {
  const root = document.querySelector('.portal-shell__tab-page[data-active="true"]');
  if (!root) return null;
  if (root.querySelector(".portal-shell__error")) return { failed: true };
  const notes = [];
  const shown = (el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden";
  const all = (selector, scope = root) => [...scope.querySelectorAll(selector)].filter(shown);
  const text = (el) => {
    if (!el) return "";
    const copy = el.cloneNode(true);
    copy.querySelectorAll("input, textarea, select, option, svg, style, [role=tooltip], .form-sr-only").forEach((n) => n.remove());
    return copy.textContent.replace(/\s+/g, " ").trim();
  };

  // 제목에는 고른 레코드 이름이 붙을 수 있다. 화면에 있는 값(3자 이상)과 같은 부분은 「…」 로 가린다. 값 자체는 이 함수 밖으로 나가지 않는다.
  const values = [...root.querySelectorAll(".ag-cell, td, tbody th, input, textarea")]
    .map((el) => (el.value ?? el.textContent).trim())
    .filter((v) => v.length >= 3)
    .sort((a, b) => b.length - a.length);
  const masked = (found) => {
    const hidden = values.reduce((out, v) => out.replaceAll(v, "…"), found);
    if (hidden !== found) notes.push("제목에서 업무 데이터로 보이는 부분은 「…」 로 가렸습니다.");
    return hidden;
  };
  // 레코드 이름은 DOM 에 없는 행의 것일 수도 있다(행 가상화). 구분 기호 뒤와 숫자가 든 낱말은 버린다.
  const title = (el) =>
    masked(
      text(el)
        .replace(/「[^」]*」(을\(를\)|을|를|의)?/g, "")
        .split(/[:：—]| [·\-|/(（[]/)[0]
        .split(" ")
        .filter((word) => !/\d/.test(word))
        .join(" ")
        .trim(),
    );
  const button = (el) => text(el).replace(/\s*[(（]\s*[\d,]+\s*건?\s*[)）]/g, "").replace(/\s*\*$/, "").trim();
  const buttonsOf = (selector, scope) => [...new Set(all(selector, scope).map(button).filter(Boolean))];

  // 선택 항목은 거래처 목록 같은 업무 데이터일 수 있다. 어느 화면에나 있는 말로만 된 것만 싣는다.
  const PLAIN = /^(|-|전체|선택|선택하세요|예|아니오|사용|미사용|Y|N)$/;
  const control = (scope, label) => {
    const has = (selector) => scope.querySelector(selector);
    if (has(".form-radio-group, input[type=radio]")) {
      const options = [...scope.querySelectorAll(".form-radio-group label")].map(text).filter(Boolean);
      return { kind: "radio", ...(options.length && { options }) };
    }
    if (has(".form-multiselect")) return { kind: "multiselect" };
    if (has(".form-combobox, [role=combobox]:not(select)")) return { kind: "combo" };
    if (has(".form-datepicker, input[type=date]")) return { kind: "date" };
    const select = has("select");
    if (select) {
      const options = [...select.options].map((o) => o.textContent.trim());
      if (options.every((o) => PLAIN.test(o))) return { kind: "select", options: options.filter(Boolean) };
      notes.push(`선택 상자 '${label}' 의 항목은 업무 데이터일 수 있어 뺐습니다.`);
      return { kind: "select" };
    }
    if (has("textarea")) return { kind: "textarea" };
    if (has("input[type=checkbox]")) return { kind: "checkbox" };
    if (has("input[type=number]")) return { kind: "number" };
    return { kind: "text" };
  };

  // 기간의 시작·끝 칸은 하나로 합친다. 날짜가 아닌 범위는 두 칸 그대로 두고 이름만 알아보게 한다.
  const filters = [];
  let before = null; // 바로 앞 칸
  for (const field of all(".search-field")) {
    const label = text(field.querySelector(".search-field__label"));
    const made = { label, ...control(field, label) };
    if (made.kind === "date" && field.querySelectorAll(".form-datepicker, input[type=date]").length > 1) made.kind = "dateRange";
    const prev = filters.at(-1);
    const pair = field.closest(".search-field-pair");
    const beside = before && (before.nextElementSibling === field || (pair && before.closest(".search-field-pair") === pair));
    before = field;
    if (beside && prev) {
      const from = prev.label.match(/^(.*?)\s*[(（]From[)）]$/i)?.[1];
      const to = from !== undefined && label.match(/^(.*?)\s*[(（]To[)）]$/i)?.[1] === from;
      const tail = label === "" || label === "~" || label === `${prev.label} ~`;
      if ((tail || to) && prev.kind === "date" && made.kind === "date") {
        Object.assign(prev, { label: to ? from : prev.label, kind: "dateRange" });
        continue;
      }
      if (tail && label !== "") {
        made.label = `${prev.label} 끝`;
        prev.label = `${prev.label} 시작`;
      }
    }
    filters.push(made);
  }

  // AG Grid 는 가로로 벗어난 열을 DOM 에서 뺀다. 끝까지 스크롤하며 머리글만 모으고 제자리로 돌린다.
  const agColumns = async (grid) => {
    const scroller = grid.querySelector(".ag-body-horizontal-scroll-viewport") ?? grid.querySelector(".ag-center-cols-viewport");
    const leaves = new Map();
    const groups = new Map();
    const collect = () => {
      for (const cell of grid.querySelectorAll(".ag-header-cell:not(.ag-floating-filter), .ag-header-group-cell")) {
        const at = Number(cell.getAttribute("aria-colindex"));
        const isGroup = cell.classList.contains("ag-header-group-cell");
        const header = text(cell.querySelector(isGroup ? ".ag-header-group-text" : ".ag-header-cell-text") ?? cell);
        if (!at || !header) continue;
        if (!isGroup) {
          leaves.set(at, header);
          continue;
        }
        const end = at + Number(cell.getAttribute("aria-colspan") || 1) - 1;
        const level = Number(cell.closest("[aria-rowindex]")?.getAttribute("aria-rowindex") || 0);
        // 가상화 중에는 묶음이 보이는 열만큼만 잡힌다. 겹치거나 이어지는 같은 이름은 하나로 합친다.
        const same = [...groups.values()].find((g) => g.header === header && g.level === level && at <= g.end + 1 && end >= g.from - 1);
        if (same) {
          same.from = Math.min(same.from, at);
          same.end = Math.max(same.end, end);
        } else groups.set(`${level}:${at}:${header}`, { header, level, from: at, end });
      }
    };
    const settle = () => new Promise((done) => {
      // 뒤에 가려진 창에서는 requestAnimationFrame 이 멈추므로 시간으로도 끝낸다.
      setTimeout(done, 300);
      requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done, 30)));
    });
    const start = scroller?.scrollLeft ?? 0;
    collect();
    if (scroller && scroller.scrollWidth > scroller.clientWidth + 1) {
      const step = Math.max(40, Math.floor(scroller.clientWidth / 2));
      let complete = false;
      for (let i = 0, x = 0; i < 200 && !complete; i++, x += step) {
        scroller.scrollLeft = x;
        await settle();
        collect();
        complete = x >= scroller.scrollWidth - scroller.clientWidth;
      }
      if (!complete) notes.push("열이 너무 많아 일부 열은 읽지 못했습니다.");
      scroller.scrollLeft = start;
      await settle();
    }
    const top = [];
    const nodes = [...groups.values()].sort((a, b) => a.from - b.from || a.level - b.level || b.end - a.end);
    const ordered = [...nodes, ...[...leaves].map(([at, header]) => ({ header, from: at, end: at, leaf: true }))];
    ordered.sort((a, b) => a.from - b.from || (a.leaf ? 1 : 0) - (b.leaf ? 1 : 0) || b.end - a.end);
    const stack = [];
    for (const node of ordered) {
      while (stack.length && node.from > stack.at(-1).end) stack.pop();
      const out = { header: node.header };
      const parent = stack.at(-1);
      if (parent) (parent.out.children ??= []).push(out);
      else top.push(out);
      if (!node.leaf) stack.push({ end: node.end, out });
    }
    return top;
  };

  // 자체 표: thead 만 읽는다. colspan·rowspan 으로 묶음 머리글을 만든다.
  const tableColumns = (table) => {
    const top = [];
    const taken = [];
    const owners = [];
    [...(table.tHead?.rows ?? [])].forEach((row, r) => {
      let c = 0;
      for (const cell of row.cells) {
        while (taken[r]?.[c]) c++;
        const node = { header: text(cell) };
        const parent = r > 0 ? owners[r - 1]?.[c] : null;
        if (node.header) {
          if (parent && parent !== node) (parent.children ??= []).push(node);
          else top.push(node);
        }
        for (let y = r; y < r + cell.rowSpan; y++) {
          for (let x = c; x < c + cell.colSpan; x++) {
            (taken[y] ??= [])[x] = true;
            (owners[y] ??= [])[x] = node.header ? node : parent;
          }
        }
        c += cell.colSpan;
      }
    });
    return top;
  };

  const grids = [];
  const formCells = [];
  for (const el of all(".cm-data-grid, table")) {
    const isAg = el.classList.contains("cm-data-grid");
    if (!isAg && el.closest(".cm-data-grid, .mantine-Popover-dropdown, [class*=DatePicker]")) continue;
    if (el.classList.contains("cm-matrix-table")) {
      notes.push("교차표는 열 머리글이 업무 데이터라 읽지 않았습니다.");
      continue;
    }
    if (!isAg && !el.tHead) {
      // 표 모양 상세 폼: 입력 부품이 든 칸 바로 앞의 th 만 이름으로 읽는다.
      const found = [...el.querySelectorAll("th + td")].filter((td) => td.closest("table") === el && td.querySelector("input, select, textarea"));
      formCells.push(...found);
      if (!found.length) notes.push("머리글 줄(thead)이 없는 표는 건너뛰었습니다.");
      continue;
    }
    const columns = isAg ? await agColumns(el) : tableColumns(el);
    if (!columns.length) {
      notes.push("표 하나는 머리글을 읽지 못했습니다.");
      continue;
    }
    const panel = el.closest(".grid-panel, .cm-grid-with-header");
    const header = panel?.querySelector(":scope > .grid-panel-header");
    grids.push({
      title: title(header?.querySelector(".grid-panel-title-text")),
      columns,
      buttons: header ? buttonsOf(".grid-panel-buttons button", header) : [],
    });
  }

  const field = (labelEl, scope) => {
    const copy = labelEl?.cloneNode(true);
    const required = !!copy?.querySelector(".form-required");
    copy?.querySelector(".form-required")?.remove();
    const label = text(copy);
    return label && { label, ...control(scope, label), ...(required && { required }) };
  };
  const fields = [
    ...all(".form-group")
      .filter((g) => !g.closest(".search-area"))
      .map((g) => field(g.querySelector(".form-group-label"), g.querySelector(".form-group-field") ?? g)),
    ...formCells.map((td) => field(td.previousElementSibling, td)),
  ].filter(Boolean);

  // 탭 이름은 연 레코드 이름일 수 있어 개수만 알린다.
  const inner = all("[role=tab]").length;
  if (inner) notes.push(`화면 안 탭 ${inner}개 중 지금 보이는 내용만 읽었습니다.`);
  if (document.querySelector(".mantine-Modal-content")) notes.push("열려 있는 팝업 창은 읽지 않았습니다.");

  // 화면 제목·경로는 가려야 했다면 비운다. 호출부가 메뉴 이름(늘 안전하다)으로 채운다.
  const menuSafe = (value) => (value.includes("…") ? "" : value);

  return {
    title: menuSafe(title(all(".page-layout__title")[0])),
    path: menuSafe(masked(text(all(".page-layout__footer-breadcrumb")[0]))),
    filters,
    grids,
    buttons: buttonsOf(".page-layout__header-buttons button"),
    ...(fields.length && { form: { fields } }),
    notes,
  };
};

// ── 읽기 ─────────────────────────────────────────────────────────

async function waitShell(page) {
  const handle = await page.waitForFunction(shellState, null, { timeout: 8000 }).catch(() => null);
  return handle ? handle.jsonValue() : null;
}

// 크기가 0.6초 동안 그대로면 다 그려진 것으로 본다.
async function waitPainted(page) {
  let last = -1;
  let same = 0;
  for (let i = 0; i < 50 && same < 3; i++) {
    await page.waitForTimeout(200);
    const size = await page.evaluate(pageSize);
    same = size >= 0 && size === last ? same + 1 : 0;
    last = size;
  }
  return same >= 3;
}

async function openByName(page, name) {
  await page.waitForSelector(".sidebar .tree-scroll-area", { state: "attached", timeout: 8000 }).catch(() => {});
  const leaves = await page.evaluate(collectMenu);
  const found = matchMenu(leaves, name);
  if (!found.length) return { state: "notfound", message: `'${name}' 화면을 메뉴에서 찾지 못했습니다.` };
  if (found.length > 1) {
    const matches = found.map((l) => l.join(" > "));
    return { state: "ambiguous", matches, message: `'${name}' 에 맞는 화면이 ${matches.length}개입니다. 어느 것인지 말해 주세요.` };
  }
  const trail = found[0];
  const failed = { state: "notfound", message: `'${trail.at(-1)}' 화면을 열지 못했습니다.` };
  if (!(await page.evaluate(clickLeaf, trail))) return failed;
  const opened = await page
    .waitForFunction(([read, want]) => new Function(`return (${read})()`)() === want, [String(activeTitle), trail.at(-1)], { timeout: 8000 })
    .then(() => true, () => false);
  return opened ? { trail } : failed;
}

async function read(name) {
  const page = await ensure();
  const shell = await waitShell(page);
  if (!LOCAL_HOSTS.has(new URL(page.url()).hostname)) return { state: "offline", message: OFFLINE };
  if (shell === "login") return { state: "login", message: LOGIN };
  if (!shell) return { state: "offline", message: OFFLINE };

  let trail = null;
  if (name?.trim()) {
    const opened = await openByName(page, name.trim());
    if (!opened.trail) return opened;
    trail = opened.trail;
  }
  const painted = await waitPainted(page);
  const screen = await page.evaluate(extract);
  if (!screen || screen.failed) return { state: "notfound", message: "화면 내용을 불러오지 못했습니다." };
  screen.title ||= await page.evaluate(activeTitle);
  screen.path ||= trail?.join(" > ") ?? "";
  if (!painted) screen.notes.push("화면을 아직 불러오는 중이라 일부가 빠졌을 수 있습니다.");
  screen.notes = [...new Set(screen.notes)];
  return { state: "ok", screen, message: `'${screen.title}' 화면을 읽었습니다.` };
}

export function readScreen({ name } = {}) {
  return serial(async () => {
    settings ??= defaults();
    let timer;
    const late = new Promise((done) => (timer = setTimeout(done, settings.timeout, { state: "offline", message: STUCK })));
    try {
      return await Promise.race([read(name), late]);
    } catch {
      // Playwright 오류문에는 화면 조각이 들어갈 수 있어 그대로 내보내지 않는다.
      return { state: "offline", message: "DMES 창에서 화면을 읽지 못했습니다. 다시 말해 주세요." };
    } finally {
      clearTimeout(timer);
    }
  });
}
