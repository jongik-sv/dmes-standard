// 자동 검사(설계 §9.1) — fail 은 종료 코드 1, warn 은 알림만.
import path from 'node:path';
import { plainTitle } from './render.mjs';
import { SECTION_LIMIT, fenceMask, headingsOf, splitFrontMatter } from './sections.mjs';
import { contactProblems } from './contacts.mjs';
import { findSecrets } from './secrets.mjs';
import { pageIdOf, userDoc } from './tree.mjs';

export const DESC_LIMIT = 60;
const NAME_RE = /^[A-Za-z0-9][A-Za-z0-9_.-]*$/;
const KNOWN = new Set(['화면', '화면들', '이름', '설명', '찾는 말', '다음 화면', '아닌 때', '낱말', '시험 질문', '담당자']);
const isText = (v) => typeof v === 'string' && v.trim() !== '';
const isMap = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isTextList = (v) => Array.isArray(v) && v.every(isText);

/** 글에서 코드 칸과 백틱 글을 지운다(줄 수는 그대로). */
function proseLines(body) {
  const lines = body.split('\n');
  const mask = fenceMask(lines);
  return lines.map((l, i) => (mask[i] ? '' : l.replace(/(`+)(?:(?!\1).)*?\1/g, '')));
}

// 접는 칸 — 뷰어(shared details-blocks.ts)와 같은 줄 모양만 받는다.
const DETAILS_OPEN = /^[ \t]{0,3}<details(?:[ \t]+open)?[ \t]*>[ \t]*(?:<summary>.*?<\/summary>[ \t]*)?$/i;
const DETAILS_CLOSE = /^[ \t]{0,3}<\/details>[ \t]*$/i;
const DETAILS_LIKE = /^[ \t]{0,3}<\/?details\b/i;

/** 접는 칸 검사 — 짝, 줄 모양, 칸 안 #~#### 제목(서버·생성기가 제목으로 절을 나누므로 칸이 절 사이에서 끊긴다). [{line, msg}] (line 은 body 기준 0부터) */
export function detailsProblems(body) {
  const lines = body.split('\n');
  const mask = fenceMask(lines);
  const out = [];
  const stack = [];
  const inside = lines.map(() => false);
  lines.forEach((l, i) => {
    if (mask[i]) return;
    if (DETAILS_OPEN.test(l)) stack.push(i);
    else if (DETAILS_CLOSE.test(l)) {
      if (!stack.length) out.push({ line: i, msg: '여는 <details> 가 없는 </details> 입니다' });
      else for (let j = stack.pop(); j <= i; j++) inside[j] = true;
    } else if (DETAILS_LIKE.test(l)) out.push({ line: i, msg: '<details> 줄 모양이 틀렸습니다(태그만 홀로 한 줄, 속성은 open 만)' });
  });
  for (const i of stack) out.push({ line: i, msg: '닫는 </details> 가 없습니다' });
  for (const h of headingsOf(body)) if (inside[h.line]) out.push({ line: h.line, msg: `접는 칸 안에 제목 「${h.title}」이 있습니다(칸 안에서는 # 제목 대신 굵은 글을 씁니다)` });
  return out.sort((a, b) => a.line - b.line);
}

function linksOf(body) {
  const out = [];
  proseLines(body).forEach((l, i) => {
    for (const m of l.matchAll(/\]\(\s*(?:<([^>]*)>|([^\s()]*(?:\([^\s()]*\)[^\s()]*)*))(?:\s+["'][^)]*["'])?\s*\)/g)) out.push({ line: i, target: m[1] ?? m[2] });
    const r = /^ {0,3}\[[^\]]+\]:\s*<?([^\s>]+)>?/.exec(l);
    if (r) out.push({ line: i, target: r[1] });
  });
  return out;
}

/** 폴더·문서 검사. ctx = {tree, bases, scan, legacy, readHelp(rel)} → {fails:[글], warns:[글]} */
export function runChecks(ctx) {
  const { tree, bases, scan, legacy } = ctx;
  const fails = [];
  const warns = [];
  const fail = (p, msg) => fails.push(`${p}: ${msg}`);
  const warn = (p, msg) => warns.push(`${p}: ${msg}`);

  for (const p of tree.strays) fail(p, '자리나 이름이 틀린 파일입니다(screen/{모듈}/{OBJECT_ID}, widget/{유형}, flow/{이름} 아래 user*.md·it*.md 만 둡니다)');

  const seenBase = new Map();
  const seenPage = new Map();
  for (const f of tree.folders.values()) {
    const prev = seenBase.get(f.base);
    if (prev) fail(f.dir, `같은 이름의 폴더가 있습니다(${prev})`);
    seenBase.set(f.base, f.dir);
    if (!NAME_RE.test(f.name)) fail(f.dir, '폴더 이름은 영문·숫자·_·- 만 씁니다');
    const u = userDoc(f);
    if (!u && f.user.length) fail(f.dir, 'user.md 가 없습니다(user-*.md 만 있음)');
    else if (!u) warn(f.dir, 'user.md 가 없어 사용자 목록과 카드가 없습니다');
    for (const d of [...f.user, ...f.it]) checkDoc(f, d);
    const pid = pageIdOf(f);
    if (pid) {
      if (seenPage.has(pid)) fail(u.path, `화면 ${pid} 가 ${seenPage.get(pid)} 에도 있습니다`);
      seenPage.set(pid, f.dir);
    }
  }

  function checkDoc(f, d) {
    if (d.bom) fail(d.path, '파일 앞에 BOM 이 있습니다(UTF-8, BOM 없음)');
    const before = fails.length;
    for (const e of d.frontErrors) fail(d.path, e);
    const fm = d.front;
    const isUser = d.file === 'user.md';
    if (!d.hasFront && !d.frontErrors.length) fail(d.path, '머리 정보(--- … ---)가 없습니다');
    else if (fails.length === before) {
      for (const k of ['이름', '설명']) if (!isText(fm[k])) fail(d.path, `머리 정보 「${k}」 칸이 없습니다`);
      if (isText(fm['설명']) && fm['설명'].length > DESC_LIMIT) fail(d.path, `설명이 ${fm['설명'].length}자입니다(${DESC_LIMIT}자 이하)`);
      for (const k of Object.keys(fm)) if (!KNOWN.has(k)) warn(d.path, `머리 정보에 모르는 키 「${k}」`);
      if (isUser) checkUserFront(f, d, fm);
      checkCommonFront(f, d, fm);
    }

    const { body, bodyLine } = splitFrontMatter(d.text);
    const h1 = headingsOf(body).filter((h) => h.level === 1);
    if (h1.length > 1) warn(d.path, `# 제목이 ${h1.length}개입니다(문서 이름 하나만 씁니다)`);
    for (const s of d.sections) {
      if (s.ownLength <= SECTION_LIMIT) continue;
      const msg = `절 「${plainTitle(s.title)}」(#${s.slug})이 ${s.ownLength}자입니다(${SECTION_LIMIT}자 이하)`;
      if ((legacy[d.path] ?? []).includes(s.slug)) warn(d.path, `${msg} — 예외 목록에 있음`);
      else fail(d.path, msg);
    }
    for (const p of detailsProblems(body)) fail(`${d.path}:${p.line + bodyLine + 1}`, p.msg);
    for (const l of linksOf(body)) checkLink(d, l.target, l.line + bodyLine + 1);
  }

  function checkUserFront(f, d, fm) {
    if (f.type === 'screen') {
      const pid = fm['화면'];
      const m = isText(pid) ? /^([a-z]+):([\w/-]+)$/.exec(pid) : null;
      if (!isText(pid)) fail(d.path, '머리 정보 「화면」 칸이 없습니다');
      else if (!m) fail(d.path, `화면 「${pid}」의 모양이 틀렸습니다(모듈:경로)`);
      else {
        if (!scan.registry.has(m[2])) fail(d.path, `화면 ${pid} 가 화면 목록에 없습니다`);
        if (m[1] !== f.module) fail(d.path, `화면 ${pid} 의 모듈이 폴더(${f.module})와 다릅니다`);
        if (m[2].split('/').pop() !== f.name) fail(d.path, `화면 ${pid} 의 끝 이름이 폴더(${f.name})와 다릅니다`);
      }
    } else if (fm['화면'] !== undefined) fail(d.path, '위젯·업무 흐름에는 「화면」을 쓰지 않습니다');
    if (f.type === 'flow') {
      if (!isTextList(fm['화면들']) || !fm['화면들'].length) fail(d.path, '머리 정보 「화면들」 칸이 없습니다([화면, 화면])');
      else for (const id of fm['화면들']) if (!bases.has(id)) fail(d.path, `화면들의 「${id}」 도움말 폴더가 없습니다`);
    }
    if (!isTextList(fm['찾는 말']) || !fm['찾는 말'].length) warn(d.path, '「찾는 말」이 없습니다');
  }

  function checkCommonFront(f, d, fm) {
    if (fm['찾는 말'] !== undefined && !isTextList(fm['찾는 말'])) fail(d.path, '「찾는 말」은 [말, 말] 모양입니다');
    if (fm['다음 화면'] !== undefined) {
      if (!isTextList(fm['다음 화면'])) fail(d.path, '「다음 화면」은 [화면, 화면] 모양입니다');
      else for (const id of fm['다음 화면']) if (!bases.has(id)) fail(d.path, `다음 화면 「${id}」 도움말 폴더가 없습니다`);
    }
    if (fm['아닌 때'] !== undefined) {
      const v = fm['아닌 때'];
      if (!Array.isArray(v) || !v.every((x) => isMap(x) && isText(x['일']) && isText(x['화면']))) fail(d.path, '「아닌 때」는 - {일: "…", 화면: …} 모양입니다');
      else for (const x of v) if (!bases.has(x['화면'])) fail(d.path, `아닌 때의 화면 「${x['화면']}」 도움말 폴더가 없습니다`);
    }
    for (const p of contactProblems(fm['담당자'])) fail(d.path, p);
    if (fm['담당자'] !== undefined && d.file !== 'user.md') warn(d.path, '「담당자」는 user.md 에만 씁니다(다른 문서의 값은 쓰지 않습니다)');
    if (fm['낱말'] !== undefined && !(isMap(fm['낱말']) && Object.values(fm['낱말']).every(isText))) fail(d.path, '「낱말」은 {낱말: "뜻"} 모양입니다');
    if (fm['시험 질문'] !== undefined) {
      const v = fm['시험 질문'];
      if (!Array.isArray(v) || !v.every((x) => isMap(x) && isText(x['질문']) && isText(x['절']))) fail(d.path, '「시험 질문」은 - {질문: "…", 절: "…"} 모양입니다');
      else {
        const sections = (f.user.includes(d) ? f.user : f.it).flatMap((x) => x.sections);
        const titles = new Set(sections.flatMap((s) => [s.title, plainTitle(s.title)]));
        for (const x of v) if (!titles.has(x['절'].trim())) fail(d.path, `시험 질문 「${x['질문']}」의 절 「${x['절']}」이 이 폴더의 문서에 없습니다`);
      }
    }
  }

  function checkLink(d, target, line) {
    const at = `${d.path}:${line}`;
    if (target === '' || /^(?:https?|mailto|tel):/i.test(target)) {
      if (target === '') fail(at, '빈 링크입니다');
      return;
    }
    let dec;
    try {
      dec = decodeURIComponent(target);
    } catch {
      fail(at, `링크 ${target} 를 읽을 수 없습니다`);
      return;
    }
    const [file, hash] = [dec.replace(/[#?].*$/s, ''), /#(.*)$/s.exec(dec)?.[1]];
    const rel = file === '' ? d.path : path.posix.normalize(`${path.posix.dirname(d.path)}/${file}`);
    if (/^[/\\]|^[a-z][a-z0-9+.-]*:/i.test(file) || rel.startsWith('../')) {
      fail(at, `링크 ${target} 는 help/ 밖입니다`);
      return;
    }
    if (!ctx.known.has(rel)) {
      fail(at, `링크 ${target} 의 파일이 없습니다`);
      return;
    }
    if (hash && !ctx.slugsOf(rel).has(hash.normalize('NFC'))) fail(at, `링크 ${target} 의 절이 없습니다`);
    if (/\/user[^/]*$/.test(d.path) && /\/it[-.][^/]*$/.test(rel)) warn(at, `사용자 문서가 IT 문서(${rel})를 링크합니다. IT 권한이 없으면 열리지 않습니다`);
  }

  // 공개 저장소에 올리면 안 되는 글 — 생성 파일 포함 모든 md
  for (const [rel, text] of ctx.allText) for (const s of findSecrets(text)) fail(`${rel}:${s.line}`, `${s.what}를 쓸 수 없습니다`);

  // 예외 목록의 낡은 줄
  for (const [p, slugs] of Object.entries(legacy)) {
    const doc = [...tree.folders.values()].flatMap((f) => [...f.user, ...f.it]).find((d) => d.path === p);
    for (const s of slugs) {
      const sec = doc?.sections.find((x) => x.slug === s);
      if (!sec || sec.ownLength <= SECTION_LIMIT) warn('legacy-long.json', `${p}#${s} 는 예외가 필요 없습니다`);
    }
  }
  return { fails, warns };
}

/** 「…」·[…] 이름이 화면 소스에 없으면 알림. 문서마다 한 줄. */
export function labelWarnings(tree, scan) {
  const names = new Set();
  for (const f of tree.folders.values()) for (const d of [...f.user, ...f.it]) for (const v of [d.front['이름'], ...d.sections.map((s) => plainTitle(s.title)), ...(Array.isArray(d.front['찾는 말']) ? d.front['찾는 말'] : [])]) if (isText(v)) names.add(v);
  const out = [];
  for (const f of tree.folders.values()) {
    const pid = f.type === 'screen' ? pageIdOf(f) : null;
    if (!pid) continue;
    const has = scan.labelFinder(pid.slice(pid.indexOf(':') + 1));
    if (has === null) continue;
    for (const d of f.user) {
      const missing = new Set();
      for (const l of proseLines(splitFrontMatter(d.text).body)) {
        for (const m of l.matchAll(/「([^「」\n]{1,20})」|\[([^[\]\n]{2,20})\](?![(:[])/g)) {
          const n = (m[1] ?? m[2]).trim();
          if (n && !/^[\s\dxX…·.-]*$/.test(n) && !names.has(n) && !has(n)) missing.add(n);
        }
      }
      if (missing.size) out.push(`${d.path}: 화면 소스에서 찾지 못한 이름 ${missing.size}개 — ${[...missing].map((x) => `「${x}」`).join(' ')}`);
    }
  }
  return out;
}

