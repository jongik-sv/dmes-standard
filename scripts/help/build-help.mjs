#!/usr/bin/env node
// 도움말 생성기와 검사 (설계 docs/superpowers/specs/2026-12-04-help-docs-design.md §4·§9.1)
//
//   node scripts/help/build-help.mjs           # 생성 파일을 쓰고 검사한다
//   node scripts/help/build-help.mjs --check   # 쓰지 않는다. 검사 실패나 어긋난 생성 파일이 있으면 종료 코드 1
//   node scripts/help/build-help.mjs --check --changed origin/dev   # 기준 이후 화면 소스가 바뀌었는데 도움말이 그대로면 경고
//   옵션: --root <저장소> · --help-dir <폴더> · --legacy <json> · --quiet(경고를 찍지 않음)
//         --changed <git ref>(경고만, 종료 코드는 그대로. 도움말 없는 화면 목록도 찍는다)
//
// 만드는 것: help/index.md, help/index-it.md, 폴더마다 ai.gen.md, 화면 폴더마다 it.gen.md
// 담당자: 화면 user.md 「담당자」 → help/contacts.md 모듈 → 「기본」 순서로 찾아 카드에 싣는다(lib/contacts.mjs)
// 쓰는 쪽: 사람은 user*.md·it*.md 만 고친다. 모든 파일은 LF 로 쓰고, 내용이 같으면 다시 쓰지 않는다.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buttonsOf, loadButtonWords, placesOf } from './lib/button-scan.mjs';
import { changedReport, gitChanged, missingSummary } from './lib/changed.mjs';
import { labelWarnings, runChecks } from './lib/checks.mjs';
import { createScanner } from './lib/code-scan.mjs';
import { CONTACTS_FILE, CONTACTS_FLOW_DIR, contactListLines, contactRows, contactTable, contactsOf, readContactBook, spliceContactTable } from './lib/contacts.mjs';
import { renderItGen } from './lib/it-gen.mjs';
import { CARD_LIMIT, CONTACT_LIMIT, renderCard, renderIndex, renderIndexIt } from './lib/render.mjs';
import { normalizeEol, parseSections } from './lib/sections.mjs';
import { GEN_RE, MODULE_NAMES, ROOT_GEN, baseIndex, byCode, nameOf, pageIdOf, readTree, userDoc } from './lib/tree.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));

/**
 * 도움말을 읽어 생성 파일을 만들고 검사한다. → {fails, warns, written, removed, missing}
 * changed: 바뀐 파일 목록(root 기준). 주면 소스만 바뀐 화면을 경고에 더한다. missing: 모듈 → {total, names}
 */
export function buildHelp({ check = false, changed = null, root = path.resolve(HERE, '..', '..'), helpDir = path.join(root, 'help'), legacyFile = path.join(root, 'scripts', 'help', 'legacy-long.json') } = {}) {
  if (!fs.existsSync(helpDir)) return { fails: [`${helpDir}: 도움말 폴더가 없습니다`], warns: [], written: [], removed: [] };
  if (!fs.existsSync(legacyFile) && !check && fs.existsSync(path.dirname(legacyFile))) fs.writeFileSync(legacyFile, '{}\n');
  const legacy = fs.existsSync(legacyFile) ? JSON.parse(fs.readFileSync(legacyFile, 'utf8')) : {};
  let tree = readTree(helpDir);
  const contacts = readContactBook(helpDir);
  // 담당자 목록 문서(user.md)의 표 자리를 채운다 — 카드 지문이 user.md 를 보므로 카드보다 먼저 한다.
  const tableFails = [];
  const listUser = path.join(helpDir, CONTACTS_FLOW_DIR, 'user.md');
  if (fs.existsSync(listUser)) {
    const cur = normalizeEol(fs.readFileSync(listUser, 'utf8'));
    const next = spliceContactTable(cur, contactTable(contactRows(tree.folders, contacts.book, MODULE_NAMES, nameOf)));
    if (next === null) tableFails.push(`${CONTACTS_FLOW_DIR}/user.md: 담당자 표 자리(<!-- 담당자 표 … --> … <!-- /담당자 표 -->)가 없습니다`);
    else if (next !== cur) {
      if (check) tableFails.push(`${CONTACTS_FLOW_DIR}/user.md: 담당자 표가 contacts.md·화면 담당자와 다릅니다. node scripts/help/build-help.mjs 를 돌립니다`);
      else {
        fs.writeFileSync(listUser, next);
        tree = readTree(helpDir);
      }
    }
  }
  const bases = baseIndex(tree.folders);
  const scan = createScanner(root);
  const words = loadButtonWords(root);
  const readSrc = (rel) => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');

  // 1) 있어야 할 생성 파일
  const want = new Map();
  const broken = new Set(); // 머리 정보를 못 읽은 폴더 — 그 폴더의 생성 파일은 그대로 둔다
  const itGen = new Set();
  const early = [];
  const cardWarns = [];
  for (const f of tree.folders.values()) {
    const u = userDoc(f);
    if (!u) continue;
    if (f.user.some((d) => d.frontErrors.length || !d.hasFront)) {
      broken.add(f.dir);
      if (f.type === 'screen' && fs.existsSync(path.join(helpDir, f.dir, 'it.gen.md'))) itGen.add(f.dir);
      continue;
    }
    const pid = f.type === 'screen' ? pageIdOf(f) : null;
    const page = pid && scan.scanPage(pid.slice(pid.indexOf(':') + 1));
    const pageFiles = page ? [page.entry, ...page.files.filter((x) => x !== page.entry)] : [];
    // 담당자 목록 문서는 자기 담당자 줄 대신 모든 담당자를 싣는다.
    const list = f.dir === CONTACTS_FLOW_DIR ? contactListLines(tree.folders, contacts.book, MODULE_NAMES, nameOf) : [];
    const card = renderCard(f, bases, page ? buttonsOf(pageFiles, readSrc, words) : [], page ? placesOf(pageFiles, readSrc) : [], list.length ? [] : contactsOf(f, contacts.book), contacts.doc, list);
    want.set(`${f.dir}/ai.gen.md`, card.text);
    if (card.length > CARD_LIMIT) early.push(`${f.dir}/ai.gen.md: 카드가 ${card.length}자입니다(${CARD_LIMIT}자 이하). 낱말·아닌 때나 ## 제목을 줄입니다`);
    if (card.contactLength > CONTACT_LIMIT) early.push(`${f.dir}/ai.gen.md: 담당자 줄이 ${card.contactLength}자입니다(${CONTACT_LIMIT}자 이하). 담당자 수나 칸을 줄입니다`);
    if (card.dropped.length) cardWarns.push(`${f.dir}/ai.gen.md: ${CARD_LIMIT}자에 맞추려고 카드에서 ${card.dropped.join(', ')}을 뺐습니다`);
    if (f.type === 'screen') {
      const t = renderItGen(f, scan);
      if (t !== null) {
        want.set(`${f.dir}/it.gen.md`, t);
        itGen.add(f.dir);
      }
    }
  }
  want.set('index.md', renderIndex(tree.folders));
  want.set('index-it.md', renderIndexIt(tree.folders, itGen));

  // 2) 디스크와 견주기. CRLF 로 받은 사본은 같은 것으로 본다
  const have = tree.files.filter((r) => GEN_RE.test(r) || ROOT_GEN.includes(r));
  const diffs = [];
  const codeDiffs = [];
  const written = [];
  const removed = [];
  const read = (r) => fs.readFileSync(path.join(helpDir, r), 'utf8');
  for (const [rel, text] of [...want].sort((a, b) => byCode(a[0], b[0]))) {
    const cur = fs.existsSync(path.join(helpDir, rel)) ? read(rel) : null;
    if (cur !== null && normalizeEol(cur) === text) continue;
    // it.gen.md 는 코드가 원천이라 화면을 고친 사람의 빌드를 막지 않고 알리기만 한다(§9.1). 나머지 생성 파일은 실패다.
    if (check) (cur !== null && rel.endsWith('/it.gen.md') ? codeDiffs : diffs).push(`${rel}: ${cur === null ? '생성 파일이 없습니다' : '생성 파일이 원문과 다릅니다'}. node scripts/help/build-help.mjs 를 돌립니다`);
    else {
      fs.writeFileSync(path.join(helpDir, rel), text);
      written.push(rel);
    }
  }
  for (const rel of have) {
    if (want.has(rel) || broken.has(path.posix.dirname(rel))) continue;
    if (check) diffs.push(`${rel}: 원문이 없는 생성 파일입니다. node scripts/help/build-help.mjs 를 돌립니다`);
    else {
      fs.rmSync(path.join(helpDir, rel));
      removed.push(rel);
    }
  }

  // 3) 검사
  const known = new Set([...tree.files.filter((r) => !have.includes(r)), ...want.keys()]);
  const docs = new Map([...tree.folders.values()].flatMap((f) => [...f.user, ...f.it]).map((d) => [d.path, d]));
  const slugCache = new Map();
  const slugsOf = (rel) => {
    if (!slugCache.has(rel)) {
      const secs = docs.get(rel)?.sections ?? (rel.endsWith('.md') ? parseSections(want.get(rel) ?? read(rel)) : []);
      slugCache.set(rel, new Set(secs.map((s) => s.slug)));
    }
    return slugCache.get(rel);
  };
  const allText = new Map(tree.files.filter((r) => r.endsWith('.md') && fs.existsSync(path.join(helpDir, r))).map((r) => [r, read(r)]));
  const { fails, warns } = runChecks({ tree, bases, scan, legacy, known, slugsOf, allText });
  for (const p of contacts.problems) fails.push(`${CONTACTS_FILE}: ${p}`);
  const report = changedReport({ scan, bases, helpRel: path.relative(root, helpDir).split(path.sep).join('/'), changed });
  return { fails: [...fails, ...tableFails, ...early, ...diffs].sort(byCode), warns: [...warns, ...codeDiffs, ...cardWarns, ...labelWarnings(tree, scan), ...report.warns].sort(byCode), written, removed, missing: report.missing };
}

function main(argv) {
  const opt = { check: false };
  let quiet = false;
  let base = null;
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--check') opt.check = true;
    else if (a === '--quiet') quiet = true;
    else if (a === '--changed' && argv[i + 1]) base = argv[(i += 1)];
    else if (['--root', '--help-dir', '--legacy'].includes(a) && argv[i + 1]) {
      i += 1;
      opt[{ '--root': 'root', '--help-dir': 'helpDir', '--legacy': 'legacyFile' }[a]] = path.resolve(argv[i]);
    } else {
      console.error(`build-help: 모르는 옵션 ${a}`);
      return 2;
    }
  }
  if (base !== null) {
    try {
      opt.changed = gitChanged(opt.root ?? path.resolve(HERE, '..', '..'), base);
    } catch (e) {
      console.error(`build-help: ${e.message}`);
      return 2;
    }
  }
  const r = buildHelp(opt);
  if (!quiet) for (const w of r.warns) console.warn(`경고 ${w}`);
  for (const f of r.fails) console.error(`실패 ${f}`);
  if (r.missing) {
    console.log(missingSummary(r.missing));
    if (base !== null) for (const [m, v] of r.missing) if (v.names.length) console.log(`  ${m}: ${v.names.join(', ')}`);
  }
  console.log(`[build-help] ${opt.check ? '검사' : `쓴 파일 ${r.written.length}, 지운 파일 ${r.removed.length}`} — 실패 ${r.fails.length}, 경고 ${r.warns.length}`);
  return r.fails.length ? 1 : 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
