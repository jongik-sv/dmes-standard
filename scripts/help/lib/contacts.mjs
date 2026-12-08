// 담당자 — 화면 user.md 의 「담당자」 → help/contacts.md 의 모듈 → 「기본」 순서로 찾는다.
// 서버(HelpLibrary.contactsOf)와 같은 순서다. 카드(ai.gen.md)에 「담당자:」 줄로 싣는다.
import fs from 'node:fs';
import path from 'node:path';
import { parseFrontMatter } from './front-matter.mjs';
import { normalizeEol, splitFrontMatter } from './sections.mjs';
import { userDoc } from './tree.mjs';

export const CONTACTS_FILE = 'contacts.md';
export const CONTACT_KEY = '담당자';
/** 전체 기본 담당자 키(contacts.md). 나머지 키는 모듈 폴더 이름(mcm·mdm·mls …)이다. */
export const DEFAULT_KEY = '기본';
const FIELDS = new Set(['이름', '부서', '전화', '메일']);
/** 전화: 숫자·-·빈칸·+·괄호, 「내선」. 숫자가 하나는 있어야 한다(예: 1001, 내선 1001, 02-1234-5678). */
const PHONE_RE = /^(?=.*\d)[\d\s()+-]*(?:내선[\d\s()+-]*)?$/;
const MAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const isText = (v) => typeof v === 'string' && v.trim() !== '';
const isMap = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** 담당자 목록 값의 문제 → [글]. 없음(undefined)·빈 목록은 문제가 아니다(위 단계를 쓴다). */
export function contactProblems(value, label = CONTACT_KEY) {
  if (value === undefined) return [];
  if (!Array.isArray(value)) return [`「${label}」은 - {이름: …, 부서: …, 전화: "1001", 메일: …} 목록입니다`];
  const out = [];
  value.forEach((c, i) => {
    const at = `「${label}」 ${i + 1}째 줄`;
    if (!isMap(c)) {
      out.push(`${at}: {이름: …, 전화: "1001"} 모양입니다`);
      return;
    }
    for (const k of Object.keys(c)) if (!FIELDS.has(k)) out.push(`${at}: 모르는 칸 「${k}」(이름·부서·전화·메일만 씁니다)`);
    for (const k of Object.keys(c)) if (FIELDS.has(k) && !isText(c[k])) out.push(`${at}: 「${k}」은 글이어야 합니다`);
    if (!isText(c['이름'])) out.push(`${at}: 「이름」이 없습니다`);
    if (!isText(c['전화'])) out.push(`${at}: 「전화」가 없습니다`);
    else if (!PHONE_RE.test(c['전화'].trim())) out.push(`${at}: 전화 「${c['전화']}」 모양이 틀렸습니다(숫자·-·빈칸·+·괄호·내선만)`);
    if (isText(c['메일']) && !MAIL_RE.test(c['메일'].trim())) out.push(`${at}: 메일 「${c['메일']}」 모양이 틀렸습니다`);
  });
  return out;
}

const clean = (list) =>
  (Array.isArray(list) ? list : [])
    .filter((c) => isMap(c) && isText(c['이름']) && isText(c['전화']))
    .map((c) => Object.fromEntries([...FIELDS].filter((k) => isText(c[k])).map((k) => [k, c[k].trim()])));

/**
 * help/contacts.md 읽기 → {doc, book: Map(키 → [담당자]), problems:[글]}. 파일이 없으면 doc=null, 빈 book.
 * doc 은 srcSha256 에 넣을 {path, text}.
 */
export function readContactBook(helpDir) {
  const file = path.join(helpDir, CONTACTS_FILE);
  if (!fs.existsSync(file)) return { doc: null, book: new Map(), problems: [] };
  const text = normalizeEol(fs.readFileSync(file, 'utf8'));
  const { front, unclosed } = splitFrontMatter(text);
  const problems = [];
  if (front === null) problems.push('머리 정보(--- … ---)가 없습니다');
  if (unclosed) problems.push('머리 정보가 --- 로 닫히지 않았습니다');
  const parsed = front === null ? { data: {}, errors: [] } : parseFrontMatter(front);
  problems.push(...parsed.errors);
  const book = new Map();
  for (const [k, v] of Object.entries(parsed.data)) {
    if (k !== DEFAULT_KEY && !/^[a-z][a-z0-9]*$/.test(k)) problems.push(`키 「${k}」는 「${DEFAULT_KEY}」나 모듈 이름(mcm·mdm·mls …)이어야 합니다`);
    problems.push(...contactProblems(v, k));
    book.set(k, clean(v));
  }
  return { doc: { path: CONTACTS_FILE, text }, book, problems };
}

/** 폴더의 담당자 — 화면 user.md → 모듈 → 기본. 위젯·업무 흐름은 user.md → 기본. 없으면 []. */
export function contactsOf(folder, book) {
  const own = clean(userDoc(folder)?.front[CONTACT_KEY]);
  if (own.length) return own;
  const mod = folder.type === 'screen' ? clean(book.get(folder.module)) : [];
  if (mod.length) return mod;
  return clean(book.get(DEFAULT_KEY));
}

/** 카드 줄. 담당자가 없으면 ''. 예: 「담당자: 홍길동(샘플) · 정보기술팀 · ☎ 1001 · sample@example.com」 */
export function contactLine(list) {
  if (!list.length) return '';
  return `담당자: ${who(list)}`;
}

const who = (list) => list.map((c) => [c['이름'], c['부서'], `☎ ${c['전화']}`, c['메일']].filter(Boolean).join(' · ')).join(' / ');

/** 담당자 목록 문서 폴더 — 카드(ai.gen.md)에 모든 담당자를 싣는다(contactListLines). */
export const CONTACTS_FLOW_DIR = 'flow/contacts';
/** 목록에 쓸 모듈 이름 — moduleNames(tree.mjs MODULE_NAMES)에 없는 모듈을 더한다. */
const LIST_MODULE_NAMES = { analog: '로그 분석' };
const KIND = { screen: '화면', widget: '위젯', flow: '업무 흐름' };

/**
 * 모든 담당자 줄 — 기본(모든 화면) → 모듈 전체 → 자기 담당자가 있는 화면·위젯·업무 흐름.
 * folders: readTree 의 폴더들, moduleNames: 모듈 → 이름(앞 모듈이 먼저), nameOf: 폴더 → 이름. 담당자가 하나도 없으면 [].
 */
export function contactListLines(folders, book, moduleNames, nameOf) {
  const rows = contactRows(folders, book, moduleNames, nameOf);
  const out = rows.map((r) => `- ${r.scope}: ${who(r.list)}${r.inherited ? ' (기본과 같음)' : ''}`);
  return out.length ? ['담당자 목록(찾는 순서: 화면 → 모듈 → 기본):', ...out] : [];
}

/** 목록 줄의 원본 — {scope, list, inherited}. contactListLines(카드)와 contactTable(문서 표)이 같이 쓴다. */
export function contactRows(folders, book, moduleNames, nameOf) {
  const names = { ...LIST_MODULE_NAMES, ...moduleNames };
  const all = [...folders.values()];
  const rows = [];
  const base = clean(book.get(DEFAULT_KEY));
  if (base.length) rows.push({ scope: '기본(모든 화면)', list: base, inherited: false });
  const modules = [...new Set(all.filter((f) => f.type === 'screen').map((f) => f.module))];
  const order = [...Object.keys(moduleNames).filter((m) => modules.includes(m)), ...modules.filter((m) => !(m in moduleNames)).sort()];
  for (const m of order) {
    const list = clean(book.get(m));
    const scope = `${names[m] ?? m}(${m}) 화면 전체`;
    if (list.length) rows.push({ scope, list, inherited: false });
    else if (base.length) rows.push({ scope, list: base, inherited: true });
  }
  for (const f of [...all].sort((a, b) => (a.dir < b.dir ? -1 : a.dir > b.dir ? 1 : 0))) {
    const own = clean(userDoc(f)?.front[CONTACT_KEY]);
    if (own.length) rows.push({ scope: `${nameOf(f)} ${KIND[f.type]}(${f.base})`, list: own, inherited: false });
  }
  return rows;
}

const cellOf = (v) => String(v ?? '').replace(/\|/g, '\\|');
/** 문서 표(markdown). 담당자가 없으면 「등록된 담당자가 없습니다.」 */
export function contactTable(rows) {
  if (!rows.length) return '등록된 담당자가 없습니다.';
  const lines = ['| 범위 | 이름 | 부서 | 전화 | 메일 |', '|---|---|---|---|---|'];
  for (const r of rows) for (const c of r.list) lines.push(`| ${cellOf(r.scope + (r.inherited ? ' (기본과 같음)' : ''))} | ${cellOf(c['이름'])} | ${cellOf(c['부서'])} | ${cellOf(c['전화'])} | ${cellOf(c['메일'])} |`);
  return lines.join('\n');
}

/** 담당자 목록 문서(user.md)의 표 절 — 이 제목의 절 본문을 build-help 가 통째로 채운다(뷰어가 HTML 주석을 글자로 보여 표시 줄을 쓰지 않는다). */
export const TABLE_HEADING = '## 전체 담당자';
const TABLE_NOTE = '- 이 표는 도움말을 만들 때 자동으로 채웁니다. 담당자를 바꾸려면 `help/contacts.md`(기본·모듈)나 화면 `user.md` 의 「담당자」를 고칩니다.';
/** text 의 표 절 본문을 table 로 바꾼 글. 절이 없으면 null. */
export function spliceContactTable(text, table) {
  const lines = text.split('\n');
  const at = lines.findIndex((l) => l.trim() === TABLE_HEADING);
  if (at < 0) return null;
  let end = lines.findIndex((l, i) => i > at && /^#{1,2} /.test(l));
  if (end < 0) end = lines.length;
  const tail = lines.slice(end);
  return [...lines.slice(0, at + 1), '', table, '', TABLE_NOTE, '', ...tail].join('\n').replace(/\n+$/, '\n');
}
