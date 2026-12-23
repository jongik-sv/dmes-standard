// help/ 폴더 읽기 — 문서를 폴더별로 모으고 머리 정보·절을 읽는다. 검사는 checks.mjs 가 한다.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { parseFrontMatter } from './front-matter.mjs';
import { normalizeEol, parseSections, splitFrontMatter } from './sections.mjs';

export const MODULE_NAMES = { mcm: '공통관리', mdm: '마루 MDM', mls: '물류', mqc: '품질' };
const MODULE_ORDER = ['mcm', 'mdm', 'mls', 'mqc'];
export const GEN_RE = /\.gen\.md$/;
export const ROOT_GEN = ['index.md', 'index-it.md'];
/** 폴더 밖의 원문 — 담당자 목록(lib/contacts.mjs). */
export const ROOT_SRC = ['contacts.md'];

/** 코드 단위 순서(운영체제·로캘과 무관). */
export const byCode = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/** 폴더 안 모든 파일의 상대 경로(`/`), 정렬. 점으로 시작하는 이름은 뺀다. */
export function listFiles(dir) {
  const out = [];
  const walk = (rel) => {
    for (const e of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) {
      if (e.name.startsWith('.')) continue;
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) walk(r);
      else out.push(r);
    }
  };
  if (fs.existsSync(dir)) walk('');
  return out.sort(byCode);
}

/** 원문 지문. 경로 순으로 `<경로>\n<LF 글>\n` 을 이어 붙인 SHA-256. */
export function srcSha256(docs) {
  const h = crypto.createHash('sha256');
  for (const d of [...docs].sort((a, b) => byCode(a.path, b.path))) h.update(`${d.path}\n${d.text}\n`, 'utf8');
  return h.digest('hex');
}

function folderOf(rel) {
  const p = rel.split('/');
  if (p[0] === 'screen' && p.length === 4) return { type: 'screen', dir: p.slice(0, 3).join('/'), module: p[1], name: p[2], base: p[2], file: p[3] };
  if (p[0] === 'widget' && p.length === 3) return { type: 'widget', dir: p.slice(0, 2).join('/'), module: null, name: p[1], base: `widget:${p[1]}`, file: p[2] };
  if (p[0] === 'flow' && p.length === 3) return { type: 'flow', dir: p.slice(0, 2).join('/'), module: null, name: p[1], base: `flow:${p[1]}`, file: p[2] };
  return null;
}

export function audienceOf(file) {
  if (/^user(?:-[a-z0-9-]+)?\.md$/.test(file)) return 'user';
  if (/^it(?:-[a-z0-9-]+)?\.md$/.test(file)) return 'it';
  return null;
}

/** 문서의 공식 주소. user.md 는 폴더 주소 그대로, 나머지는 `/문서`. */
export function refOf(base, file) {
  const doc = file.replace(/\.md$/, '');
  return doc === 'user' ? base : `${base}/${doc}`;
}

/**
 * help/ 전체를 읽는다.
 * folders: Map(dir → {type, dir, module, name, base, user:[doc], it:[doc]}), strays: 자리가 틀린 파일
 * doc: {path, file, text(LF), bom, front, frontErrors, hasFront, sections, ref}
 */
export function readTree(helpDir) {
  const files = listFiles(helpDir);
  const folders = new Map();
  const strays = [];
  for (const rel of files) {
    if (ROOT_GEN.includes(rel) || ROOT_SRC.includes(rel)) continue;
    const f = folderOf(rel);
    if (!f) {
      strays.push(rel);
      continue;
    }
    if (f.file === 'ai.gen.md' || f.file === 'it.gen.md') continue;
    const aud = audienceOf(f.file);
    if (!aud) {
      strays.push(rel);
      continue;
    }
    if (!folders.has(f.dir)) folders.set(f.dir, { type: f.type, dir: f.dir, module: f.module, name: f.name, base: f.base, user: [], it: [] });
    const raw = fs.readFileSync(path.join(helpDir, rel), 'utf8');
    const text = normalizeEol(raw);
    const { front, unclosed } = splitFrontMatter(text);
    const parsed = front === null ? { data: {}, errors: [] } : parseFrontMatter(front);
    folders.get(f.dir)[aud].push({
      path: rel,
      file: f.file,
      text,
      bom: raw.startsWith('﻿'),
      hasFront: front !== null,
      front: parsed.data,
      frontErrors: unclosed ? ['머리 정보가 --- 로 닫히지 않았습니다'] : parsed.errors,
      sections: parseSections(text),
      ref: refOf(f.base, f.file),
    });
  }
  // user.md → user-*.md 순서(it 도 같다)
  for (const f of folders.values()) {
    const first = (n) => (a, b) => (a.file === n ? -1 : b.file === n ? 1 : byCode(a.file, b.file));
    f.user.sort(first('user.md'));
    f.it.sort(first('it.md'));
  }
  return { files, folders, strays };
}

export const userDoc = (folder) => folder.user.find((d) => d.file === 'user.md') ?? null;
export const pageIdOf = (folder) => {
  const v = folder.type === 'screen' ? userDoc(folder)?.front['화면'] : null;
  return typeof v === 'string' ? v : null;
};
export const nameOf = (folder) => {
  const v = userDoc(folder)?.front['이름'];
  return typeof v === 'string' ? v : folder.name;
};

/** 주소(OBJECT_ID·widget:·flow:·pageId) → 폴더 */
export function baseIndex(folders) {
  const m = new Map();
  for (const f of folders.values()) {
    m.set(f.base, f);
    const pid = pageIdOf(f);
    if (pid) m.set(pid, f);
  }
  return m;
}

/** 목록의 묶음과 차례: 공통관리 → 마루 MDM → 물류 → 그 밖의 모듈 → 위젯 → 업무 흐름 */
export function groupsOf(folders) {
  const groups = new Map();
  for (const f of [...folders.values()].sort((a, b) => byCode(a.dir, b.dir))) {
    const key = f.type === 'screen' ? f.module : f.type;
    const title = f.type === 'widget' ? '위젯' : f.type === 'flow' ? '업무 흐름' : (MODULE_NAMES[f.module] ?? f.module);
    if (!groups.has(key)) groups.set(key, { key, title, type: f.type, folders: [] });
    groups.get(key).folders.push(f);
  }
  const rank = (g) => {
    if (g.type === 'flow') return '3';
    if (g.type === 'widget') return '2';
    const i = MODULE_ORDER.indexOf(g.key);
    return i >= 0 ? `0${i}` : `1${g.key}`;
  };
  return [...groups.values()].sort((a, b) => byCode(rank(a), rank(b)));
}
