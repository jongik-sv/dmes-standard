// 소스에서 화면 목록·서비스·테이블을 찾는다 — 글자 찾기라서 빠지는 것이 있을 수 있다(설계 §4.3).
// 모든 경로는 저장소 기준 `/` 경로이고 정렬해서 돌려준다(운영체제와 무관하게 같은 결과).
import fs from 'node:fs';
import path from 'node:path';
import { byCode } from './tree.mjs';

const FE = 'src/frontend';
const SKIP_DIRS = new Set(['node_modules', 'build', 'dist', 'archive', 'test', 'out', 'target', 'bin']);

/** 어느 화면이나 부르는 서비스 — 자기 화면이 아니면 싣지 않는다. */
const COMMON_SERVICES = new Set(['helpDoc']);

const uniq = (xs) => [...new Set(xs)].sort(byCode);
const isTest = (f) => /\.(?:test|spec|fixture)\.[cm]?tsx?$|\/(?:tests?|__tests__|__mocks__)\//.test(f);
/** 주석을 지운다. 글자 값은 남긴다. */
export function stripComments(s) {
  return s.replace(/("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`)|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (m, keep) => keep ?? (m.startsWith('/*') ? ' ' : ''));
}

export function createScanner(root) {
  const abs = (rel) => path.join(root, rel);
  const isFile = (rel) => fs.existsSync(abs(rel)) && fs.statSync(abs(rel)).isFile();
  const isDir = (rel) => fs.existsSync(abs(rel)) && fs.statSync(abs(rel)).isDirectory();
  const cache = new Map();
  const read = (rel) => {
    if (!cache.has(rel)) cache.set(rel, fs.readFileSync(abs(rel), 'utf8').replace(/\r\n/g, '\n'));
    return cache.get(rel);
  };
  function walk(rel, test, out = []) {
    if (!isDir(rel)) return out;
    for (const e of fs.readdirSync(abs(rel), { withFileTypes: true })) {
      if (e.name.startsWith('.') || (e.isDirectory() && SKIP_DIRS.has(e.name))) continue;
      const r = `${rel}/${e.name}`;
      if (e.isDirectory()) walk(r, test, out);
      else if (test(r)) out.push(r);
    }
    return out;
  }

  // ── 화면 목록 ── generate-page-registry.mjs 와 같은 규칙(깊이 1~2 의 page.tsx, `_` 폴더 제외, page-components 우선)
  function buildRegistry() {
    const reg = new Map(); // key → page.tsx 경로
    const collect = (dir) => {
      const keys = [];
      for (const d of isDir(dir) ? fs.readdirSync(abs(dir), { withFileTypes: true }) : []) {
        if (!d.isDirectory() || d.name.startsWith('_')) continue;
        if (isFile(`${dir}/${d.name}/page.tsx`)) keys.push(d.name);
        for (const s of fs.readdirSync(abs(`${dir}/${d.name}`), { withFileTypes: true })) {
          if (s.isDirectory() && !s.name.startsWith('_') && isFile(`${dir}/${d.name}/${s.name}/page.tsx`)) keys.push(`${d.name}/${s.name}`);
        }
      }
      for (const k of keys) if (!reg.has(k)) reg.set(k, `${dir}/${k}/page.tsx`);
    };
    collect(`${FE}/m-mcm/page-components`);
    const gen = `${FE}/m-mcm/scripts/generate-page-registry.mjs`;
    if (isFile(gen)) {
      for (const m of stripComments(read(gen)).matchAll(/path\.resolve\(\s*ROOT\s*,\s*"\.\."\s*,\s*"([\w-]+)"\s*,\s*"([\w-]+)"\s*\)/g)) collect(`${FE}/${m[1]}/${m[2]}`);
    }
    const conf = `${FE}/m-mcm/app/portal/module-config.ts`;
    if (isFile(conf)) {
      for (const m of stripComments(read(conf)).matchAll(/"([\w-]+\/[\w-]+)":\s*\(\)\s*=>[\s\S]*?import\("@dk-oasis\/([\w-]+)\/([\w/-]+)"\)/g)) {
        if (!reg.has(m[1])) reg.set(m[1], resolveModule(`${FE}/${m[2]}/${m[3]}`));
      }
    }
    return reg;
  }
  function resolveModule(p) {
    for (const c of [p, `${p}.ts`, `${p}.tsx`, `${p}/index.ts`, `${p}/index.tsx`, `${p}/page.tsx`]) if (/\.tsx?$/.test(c) && isFile(c)) return c;
    return null;
  }
  const registry = buildRegistry();
  /** 화면마다의 자리(page.tsx 면 그 폴더, 파일 하나로 된 화면이면 그 파일). */
  const screenHomes = [...new Set([...registry.values()].filter(Boolean).map((e) => (e.endsWith('/page.tsx') ? path.posix.dirname(e) : e)))];
  /** 다른 화면의 소스이거나 만들어진 등록부(lib/generated)면 따라가지 않는다 — 그 화면의 서비스는 그 화면 것이다. */
  const notFollowed = (file, home) =>
    /\/lib\/generated\//.test(file) || screenHomes.some((h) => h !== home && !home.startsWith(`${h}/`) && (file === h || file.startsWith(`${h}/`)));

  // ── BPMN ──
  let services = null; // id → {path, module, beans[], actions[]}
  function bpmnServices() {
    if (services) return services;
    services = new Map();
    for (const f of walk('src/backend', (r) => /\/src\/main\/resources\/services\/.*\.bpmn$/.test(r)).sort(byCode)) {
      const t = read(f);
      const id = /<bpmn:process\s[^>]*?\bid="([^"]+)"/.exec(t)?.[1];
      if (!id) continue;
      const actions = [...t.matchAll(/<bpmn:sequenceFlow\s([^>]*?)\/?>/g)]
        .filter((m) => /\bsourceRef="actionGateway"/.test(m[1]))
        .map((m) => /\bname="([^"]*)"/.exec(m[1])?.[1].trim() ?? '');
      services.set(id, {
        path: f,
        module: f.split('/')[2].split('-')[0],
        beans: uniq([...t.matchAll(/camunda:class="([^"#]+)/g)].map((m) => m[1])),
        actions: uniq(actions.filter(Boolean)),
      });
    }
    return services;
  }

  // ── 화면 소스 ──
  /** `const 이름 = "글"` 모음. */
  function constsOf(text) {
    const m = new Map();
    for (const x of text.matchAll(/\bconst\s+([A-Za-z_$][\w$]*)\s*(?::\s*[^=;\n]+)?=\s*(?:"([^"\\\n]*)"|'([^'\\\n]*)'|`([^`\\\n]*)`)/g)) m.set(x[1], x[2] ?? x[3] ?? x[4]);
    return m;
  }
  function expand(text, consts, depth = 0) {
    const out = text.replace(/\$\{([A-Za-z_$][\w$]*)\}/g, (all, n) => (consts.has(n) ? consts.get(n) : all));
    return out !== text && depth < 4 ? expand(out, consts, depth + 1) : out;
  }
  /** 호출의 앞쪽 인자들을 맨 바깥 쉼표로 나눈다(앞 3개). */
  function argsAt(text, i) {
    const out = [];
    let depth = 0;
    let cur = '';
    for (let j = i; j < text.length && j < i + 400; j += 1) {
      const c = text[j];
      if (c === '"' || c === "'" || c === '`') {
        const end = text.indexOf(c, j + 1);
        if (end < 0) break;
        cur += text.slice(j, end + 1);
        j = end;
        continue;
      }
      if ('([{'.includes(c)) depth += 1;
      if (')]}'.includes(c)) {
        depth -= 1;
        if (depth < 0) {
          out.push(cur.trim());
          return out;
        }
      }
      if (c === ',' && depth === 0) {
        out.push(cur.trim());
        cur = '';
        if (out.length === 3) return out;
        continue;
      }
      cur += c;
    }
    return out;
  }
  /** 글에서 OASIS 호출을 모은다. hits: Map(`모듈/서비스` → Set(동작)) */
  function scanCalls(text, consts, hits) {
    const svc = bpmnServices();
    const local = new Set();
    const add = (module, id, action) => {
      const key = `${module}/${id}`;
      if (!hits.has(key)) hits.set(key, new Set());
      local.add(id);
      if (action) hits.get(key).add(action);
    };
    const urls = (t) => [...expand(t, consts).matchAll(/\/api\/([a-z]+)\/oasis\/([A-Za-z]\w*)(?:\/([A-Za-z]\w*)(?![\w$]))?/g)];
    for (const m of urls(text)) add(m[1], m[2], m[3]);
    const lit = (a) => /^(["'`])([^"'`$\n]*)\1$/.exec(a ?? '')?.[2] ?? (/^[A-Za-z_$][\w$]*$/.test(a ?? '') ? consts.get(a) : undefined);
    const calls = [];
    for (const m of text.matchAll(/\b([A-Za-z_$][\w$]*)\s*(?:<(?:[^<>()]|<[^<>()]*>)*>)?\(/g)) {
      if (!/oasis|action|call|request|post|invoke/i.test(m[1])) continue;
      calls.push({ name: m[1], args: argsAt(text, m.index + m[0].length).map(lit) });
    }
    for (const { args: a } of calls) {
      for (const i of [0, 1]) {
        if (a[i] === undefined || !svc.has(a[i])) continue;
        const act = a[i + 1];
        add(svc.get(a[i]).module, a[i], act !== undefined && svc.get(a[i]).actions.includes(act) ? act : undefined);
        break;
      }
    }
    // 동작 이름만 넘기는 도우미(callAction("search") 등) — 도우미가 부르는 서비스(모르면 이 글에 나온 서비스) 가운데
    // 그 동작을 가진 것이 하나일 때만 잇는다.
    const helpers = new Map();
    const servicesOf = (name) => {
      if (!helpers.has(name)) helpers.set(name, new RegExp(`^(?:export\\s+)?(?:async\\s+)?(?:function|const)\\s+${name.replaceAll('$', '\\$')}\\b`, 'm').test(text) ? new Set(urls(closure(text, [name])).map((m) => m[2])) : new Set());
      return helpers.get(name).size ? helpers.get(name) : local;
    };
    for (const { name, args: a } of calls) {
      if (a[0] === undefined || svc.has(a[0])) continue;
      const owners = [...servicesOf(name)].filter((id) => svc.get(id)?.actions.includes(a[0]));
      if (owners.length === 1) add(svc.get(owners[0]).module, owners[0], a[0]);
    }
  }
  /** import 문 → [{spec, names(null = 파일 전체)}] */
  function importsOf(text) {
    const out = [];
    for (const m of text.matchAll(/\b(?:import|export)\s+(type\s+)?([^;"'`]*?)\s*from\s*["']([^"']+)["']/g)) {
      if (m[1]) continue;
      const braces = /\{([^}]*)\}/.exec(m[2]);
      const rest = m[2].replace(/\{[^}]*\}/, '').replace(/,/g, ' ').trim();
      const names = braces ? braces[1].split(',').map((x) => x.trim()).filter((x) => x && !x.startsWith('type ')).map((x) => x.split(/\s+as\s+/)) : [];
      if (rest) out.push({ spec: m[3], names: null, local: rest.split(/\s+/).pop() });
      else if (names.length) out.push({ spec: m[3], names: names.map((n) => n[0]), locals: names.map((n) => n[1] ?? n[0]) });
    }
    // 동적 import("…") 는 따라가지 않는다 — 화면 등록부처럼 모든 화면을 늦게 읽는 곳이라 남의 서비스까지 딸려 온다.
    return out;
  }
  function resolveImport(from, spec) {
    let p = null;
    if (spec.startsWith('.')) p = path.posix.normalize(`${path.posix.dirname(from)}/${spec}`);
    else if (spec.startsWith('@/')) {
      const pkg = from.split('/').slice(0, 3).join('/');
      p = `${pkg}/${pkg.endsWith('/m-mcm') ? '' : 'src/'}${spec.slice(2)}`;
    } else {
      const m = /^@dk-oasis\/(m-[\w-]+)\/(.+)$/.exec(spec);
      if (m) p = `${FE}/${m[1]}/${m[2]}`;
    }
    const r = p && resolveModule(p);
    return r && !isTest(r) ? r : null;
  }
  /** 파일에서 이름들이 쓰는 최상위 선언만 남긴다(같은 파일 안에서 서로 부르는 것 포함). names=null 이면 전체. */
  function closure(text, names) {
    if (names === null) return text;
    const chunks = new Map();
    const marks = [...text.matchAll(/^(?:export\s+)?(?:default\s+)?(?:async\s+)?(?:function\*?|const|let|class|type|interface|enum)\s+([A-Za-z_$][\w$]*)/gm)];
    marks.forEach((m, i) => chunks.set(m[1], text.slice(m.index, i + 1 < marks.length ? marks[i + 1].index : text.length)));
    if (names.some((n) => !chunks.has(n))) return text; // 다시 내보내기 등 — 파일 전체를 본다
    const need = new Set();
    const queue = [...names];
    while (queue.length) {
      const n = queue.pop();
      if (need.has(n)) continue;
      need.add(n);
      for (const w of new Set(chunks.get(n).match(/[A-Za-z_$][\w$]*/g))) if (chunks.has(w) && !need.has(w)) queue.push(w);
    }
    return [...chunks].filter(([n]) => need.has(n)).map(([, t]) => t).join('\n');
  }
  /** 화면 폴더의 소스(시험 제외). 파일 하나로 된 화면이면 그 파일만. */
  function pageFiles(entry) {
    if (!entry.endsWith('/page.tsx')) return [entry];
    return walk(path.posix.dirname(entry), (r) => /\.tsx?$/.test(r) && !r.endsWith('.d.ts') && !isTest(r)).sort(byCode);
  }
  /** 화면 하나(한 번만 훑는다) → {folder, entry, shared:[밖의 소스], calls:[{module, service, actions, direct(화면 폴더가 바로 부름)}]} */
  const pages = new Map();
  function scanPage(key) {
    if (!pages.has(key)) pages.set(key, registry.get(key) ? scanEntry(key, registry.get(key)) : null);
    return pages.get(key);
  }
  function scanEntry(key, entry) {
    const own = pageFiles(entry);
    const home = entry.endsWith('/page.tsx') ? path.posix.dirname(entry) : entry;
    const inside = new Set(own);
    const folderConsts = new Map();
    const clash = new Set();
    const texts = new Map(own.map((f) => [f, stripComments(read(f))]));
    for (const t of texts.values()) {
      for (const [n, v] of constsOf(t)) {
        if (folderConsts.has(n) && folderConsts.get(n) !== v) clash.add(n);
        folderConsts.set(n, v);
      }
    }
    for (const n of clash) folderConsts.delete(n);
    const hits = new Map();
    const countOf = (h) => [...h].reduce((n, [k, v]) => n + (COMMON_SERVICES.has(k.split('/')[1]) ? 0 : 1 + v.size), 0);
    const outside = new Map(); // 파일 → Set(이름) | null(전체)
    const todo = [];
    const follow = (from, whole, used) => {
      for (const im of importsOf(whole)) {
        const to = resolveImport(from, im.spec);
        if (!to || inside.has(to) || notFollowed(to, home)) continue;
        // 일부만 본 파일은 그 부분이 쓰는 이름만 따라간다.
        const names = im.names === null ? null : im.names.filter((_, i) => used === null || new RegExp(`(?<![\\w$])${im.locals[i].replaceAll('$', '\\$')}(?![\\w$])`).test(used));
        if (names !== null && names.length === 0) continue;
        if (names === null && im.local && used !== null && !new RegExp(`\\b${im.local}\\b`).test(used)) continue;
        const had = outside.get(to);
        if (had === null) continue;
        const merged = names === null ? null : new Set([...(had ?? []), ...names]);
        if (had && merged && merged.size === had.size) continue;
        outside.set(to, merged);
        todo.push(to);
      }
    };
    for (const [f, t] of texts) {
      scanCalls(t, new Map([...folderConsts, ...constsOf(t)]), hits);
      follow(f, t, null);
    }
    const direct = new Set(hits.keys()); // 화면 폴더의 소스가 바로 부르는 서비스
    const shared = new Set();
    while (todo.length) {
      const f = todo.pop();
      const whole = stripComments(read(f));
      const names = outside.get(f);
      const part = closure(whole, names === null ? null : [...names]);
      const before = countOf(hits);
      scanCalls(part, constsOf(whole), hits);
      if (countOf(hits) !== before) shared.add(f);
      follow(f, whole, names === null ? null : part);
    }
    const leaf = key.split('/').pop();
    for (const k of hits.keys()) if (COMMON_SERVICES.has(k.split('/')[1]) && k.split('/')[1] !== leaf) hits.delete(k);
    const calls = [...hits].map(([k, acts]) => ({ module: k.split('/')[0], service: k.split('/')[1], actions: uniq(acts), direct: direct.has(k) }));
    calls.sort((a, b) => byCode(`${a.module}/${a.service}`, `${b.module}/${b.service}`));
    return { folder: path.posix.dirname(entry), entry, files: own, shared: [...shared].sort(byCode), calls };
  }

  // ── Java ──
  let java = null;
  function javaIndex() {
    if (java) return java;
    const files = walk('src/backend', (r) => /\/src\/main\/java\/.*\.java$/.test(r)).sort(byCode);
    const byClass = new Map(); // 전체 이름 → 경로
    const bySimple = new Map(); // 짧은 이름 → [경로]
    const beans = new Map(); // 빈 이름 → 경로
    for (const f of files) {
      const fqcn = f.replace(/^.*\/src\/main\/java\//, '').replace(/\.java$/, '').replaceAll('/', '.');
      const simple = fqcn.split('.').pop();
      byClass.set(fqcn, f);
      if (!bySimple.has(simple)) bySimple.set(simple, []);
      bySimple.get(simple).push(f);
      const t = read(f);
      for (const m of t.matchAll(/^@(?:Service|Component|Repository)\(\s*(?:value\s*=\s*)?"([^"]+)"/gm)) if (!beans.has(m[1])) beans.set(m[1], f);
    }
    for (const f of files) {
      if (!/@Bean\b/.test(read(f))) continue;
      for (const m of stripComments(read(f)).matchAll(/@Bean(?:\(\s*(?:name\s*=\s*|value\s*=\s*)?\{?\s*"([^"]+)"[^)]*\))?[\s\S]{0,400}?\b([A-Z]\w*)(?:<[^>]*>)?\s+([a-z]\w*)\s*\(/g)) {
        const target = bySimple.get(m[2]);
        for (const n of [m[1], m[3]]) if (n && !beans.has(n) && target?.length === 1) beans.set(n, target[0]);
      }
    }
    for (const [simple, fs1] of bySimple) {
      const n = simple[0].toLowerCase() + simple.slice(1);
      if (!beans.has(n) && fs1.length === 1) beans.set(n, fs1[0]);
    }
    java = { files, byClass, beans };
    return java;
  }
  /** 빈 이름(또는 클래스 전체 이름) → Java 파일. 못 찾으면 null. */
  const beanFile = (name) => javaIndex().beans.get(name) ?? javaIndex().byClass.get(name) ?? null;
  /** 서비스의 업무 패키지(service 폴더면 그 위)와 거기서 쓰는 repository·entity 의 TB_ 이름. */
  function tablesOf(serviceFiles) {
    const { files, byClass } = javaIndex();
    const seen = new Set();
    for (const f of serviceFiles) {
      let dir = path.posix.dirname(f);
      const up = path.posix.dirname(dir);
      // 모듈 바로 아래 service 폴더면 위로 가지 않는다(모듈 전체가 되기 때문).
      if (path.posix.basename(dir) === 'service' && !/\/dmes\/[a-z]+$/.test(up)) dir = up;
      for (const x of files) if (x.startsWith(`${dir}/`)) seen.add(x);
    }
    const todo = [...seen];
    while (todo.length) {
      for (const m of read(todo.pop()).matchAll(/^import\s+(com\.dongkuk\.[\w.]+\.(?:repository|entity)\.\w+);/gm)) {
        const f = byClass.get(m[1]);
        if (f && !seen.has(f)) {
          seen.add(f);
          todo.push(f);
        }
      }
    }
    const names = [];
    for (const f of seen) for (const m of stripComments(read(f)).matchAll(/(?<![A-Z0-9_])TB_[A-Z0-9]+(?:_[A-Z0-9]+)+(?![A-Z0-9_])/g)) names.push(m[0]);
    return uniq(names);
  }

  function allowedActions(objectId) {
    const f = 'scripts/perm/obj-perm.generated.json';
    return isFile(f) ? (JSON.parse(read(f))[objectId] ?? null) : null;
  }
  /** 단추·칸 이름이 화면 소스나 shared 에 있는지 보는 함수. 화면 목록에 없으면 null. shared 는 한 번만 읽는다. */
  let sharedText = null;
  const inShared = new Map();
  function labelFinder(key) {
    const page = scanPage(key);
    if (!page) return null;
    sharedText ??= walk(`${FE}/shared/src`, (r) => /\.tsx?$/.test(r) && !isTest(r)).map(read).join('\n');
    const raw = [...page.files, ...page.shared].map(read).join('\n');
    // JSX 의 `{상수}` 는 값으로 풀어 한 번 더 싣는다(`{PLACEHOLDER} 용어 등록` → `*** 용어 등록`).
    const consts = constsOf(raw);
    const own = `${raw}\n${raw.replace(/\{([A-Za-z_$][\w$]*)\}/g, (all, n) => (consts.has(n) ? consts.get(n) : all))}`;
    return (name) => {
      if (own.includes(name)) return true;
      if (!inShared.has(name)) inShared.set(name, sharedText.includes(name));
      return inShared.get(name);
    };
  }

  return { registry, scanPage, bpmnServices, beanFile, tablesOf, allowedActions, labelFinder };
}
