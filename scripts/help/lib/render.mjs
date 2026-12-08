// 생성 파일의 글 — index.md, index-it.md, ai.gen.md
import { contactLine } from './contacts.mjs';
import { groupsOf, nameOf, pageIdOf, srcSha256, userDoc } from './tree.mjs';

export const CARD_LIMIT = 1000;
/** 카드의 담당자 줄 — CARD_LIMIT 밖에 따로 둔다(서버·채팅창은 CARD_LIMIT + CONTACT_LIMIT 까지 받는다). */
export const CONTACT_LIMIT = 200;

export function header(sha) {
  return `<!-- AUTO-GENERATED scripts/help/build-help.mjs — 직접 고치지 않는다.${sha ? ` src-sha256=${sha}` : ''} -->`;
}

const str = (v) => (typeof v === 'string' ? v : '');
const list = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []);

/** 화면에 보일 절 제목 — 링크 주소와 백틱·굵게 표시를 뺀다. */
export function plainTitle(title) {
  return title.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/`|\*\*/g, '').trim();
}

function indexItem(name, link, front) {
  const out = [`- [${name}](${link})`];
  if (str(front['설명'])) out.push(`  ${str(front['설명'])}`);
  const words = list(front['찾는 말']);
  if (words.length) out.push(`  찾는 말: ${words.join(', ')}`);
  return out;
}

export function renderIndex(folders) {
  const docs = [...folders.values()].flatMap((f) => f.user);
  const out = [header(srcSha256(docs)), '# 사용자 도움말 목록'];
  for (const g of groupsOf(folders)) {
    const items = g.folders.filter(userDoc).flatMap((f) => indexItem(nameOf(f), userDoc(f).path, userDoc(f).front));
    if (items.length) out.push('', `## ${g.title}`, '', ...items);
  }
  return out.join('\n') + '\n';
}

/** itGen: it.gen.md 가 있는 폴더(dir) 모음 */
export function renderIndexIt(folders, itGen) {
  const docs = [...folders.values()].flatMap((f) => f.it);
  const out = [header(srcSha256(docs)), '# IT 담당자 도움말 목록'];
  for (const g of groupsOf(folders)) {
    const items = g.folders.flatMap((f) => [
      ...f.it.flatMap((d) => indexItem(str(d.front['이름']) || `${nameOf(f)} ${d.file}`, d.path, d.front)),
      ...(itGen.has(f.dir) ? [`- [${nameOf(f)} — 소스·서비스·권한](${f.dir}/it.gen.md)`] : []),
    ]);
    if (items.length) out.push('', `## ${g.title}`, '', ...items);
  }
  return out.join('\n') + '\n';
}

/** 카드의 「절:」 목록에 싣지 않는 절 제목 — 사람에게 보이는 예다. 아래 단계 제목도 함께 뺀다(AI 는 자기 쓰는 법을 이미 안다). */
export const CARD_SKIP_TITLES = new Set(['AI 도우미에게 시키기']);

/** 카드에 실을 절 — CARD_SKIP_TITLES 의 절과 그 아래 단계 절을 뺀다. */
export function cardSections(sections) {
  const out = [];
  let skipLevel = 0;
  for (const s of sections) {
    if (skipLevel && s.level > skipLevel) continue;
    skipLevel = CARD_SKIP_TITLES.has(plainTitle(s.title)) ? s.level : 0;
    if (!skipLevel) out.push(s);
  }
  return out;
}

/** `## 작업 순서…` 절 아래 `###` 제목들 — 여러 단계 일의 이름. */
function flowTitles(doc) {
  const out = [];
  let inFlow = false;
  for (const s of doc.sections) {
    if (s.level === 2) inFlow = plainTitle(s.title).startsWith('작업 순서');
    else if (inFlow && s.level === 3) out.push(plainTitle(s.title));
  }
  return out;
}

/**
 * AI용 카드. 1,000자를 넘으면 #### → ### 제목을 빼고, 그래도 넘으면 user-*.md 를 문서 한 줄로 줄이고,
 * 끝으로 낱말(뒤에서부터)과 다음 화면을 뺀다. 그다음 단추 줄(buttons)을, 그다음 목록·입력 줄(places)을 뒤에서부터 뺀다. 뺀 것은 원문과 검색(머리 정보)에 남아 있고, dropped 로 알린다.
 * ### 제목이 빠지면 「작업 순서」 절 아래 제목을 「작업 순서:」 줄로 남긴다(여러 단계 일은 이 절을 먼저 읽는다). 이 줄은 맨 끝에 뺀다.
 * 길이에는 첫 줄(생성 표시)을 넣지 않는다.
 * contacts: 이 폴더의 담당자(lib/contacts.mjs contactsOf). 「하는 일」 다음 줄에 싣고 빼지 않는다. 이 줄은 length 에 넣지 않는다(CONTACT_LIMIT 따로). contactsDoc: help/contacts.md 원문 — 있으면 지문에 넣는다(help-docs.gradle 과 같은 규칙).
 */
export function renderCard(folder, bases, buttons = [], places = [], contacts = [], contactsDoc = null, contactList = []) {
  const u = userDoc(folder);
  const fm = u.front;
  const named = (id) => {
    const f = bases.get(id);
    return f ? `${nameOf(f)}(${f.base})` : id;
  };
  const top = [`# ${nameOf(folder)} (${pageIdOf(folder) ?? folder.base})`, `하는 일: ${str(fm['설명'])}`];
  const who = contactLine(contacts);
  const screens = list(fm['화면들']);
  // 담당자 목록 문서(contactList 가 있는 카드)는 화면 순서 대신 목록을 싣는다 — 「화면들」은 폴더 규칙 때문에 둔 값이다.
  if (contactList.length) top.push(...contactList);
  else if (screens.length) top.push(`화면 순서: ${screens.map(named).join(' → ')}`);
  const nots = (Array.isArray(fm['아닌 때']) ? fm['아닌 때'] : []).filter((x) => x && typeof x === 'object');
  if (nots.length) top.push(`아닌 때: ${nots.map((x) => `${str(x['일'])} → ${named(str(x['화면']))}`).join(' / ')}`);
  const tailHead = [];
  const next = list(fm['다음 화면']);
  if (next.length) tailHead.push(`다음 화면: ${next.map(named).join(', ')}`);
  const buttonLineOf = (count) => {
    if (!buttons.length || count < 1) return '';
    const shown = buttons.slice(0, count).map((b) => (b.kind === 'confirm' ? `${b.label}(확인)` : b.label));
    return `단추: ${[...shown, ...(count < buttons.length ? [`외 ${buttons.length - count}개`] : [])].join(' · ')}`;
  };
  const placeLineOf = (count) => {
    if (!places.length || count < 1) return '';
    return `목록·입력: ${[...places.slice(0, count), ...(count < places.length ? [`외 ${places.length - count}개`] : [])].join(' · ')}`;
  };
  const flows = flowTitles(u);
  const flowLineOf = (maxLevel, count) => {
    if (maxLevel >= 3 || !flows.length || count < 1) return '';
    return `작업 순서: ${[...flows.slice(0, count), ...(count < flows.length ? [`외 ${flows.length - count}개`] : [])].join(' · ')}`;
  };
  const words = fm['낱말'] && typeof fm['낱말'] === 'object' && !Array.isArray(fm['낱말']) ? Object.entries(fm['낱말']) : [];

  const build = (maxLevel, subAsLine, wordCount = words.length, withNext = true, buttonCount = buttons.length, placeCount = places.length, flowCount = flows.length) => {
    const placeLine = placeLineOf(placeCount);
    const buttonLine = buttonLineOf(buttonCount);
    const flowLine = flowLineOf(maxLevel, flowCount);
    const shown = words.slice(0, wordCount).map(([k, v]) => `${k} = ${str(v)}`);
    const tail = [...(withNext ? tailHead : []), ...(shown.length ? [`낱말: ${shown.join(' / ')}`] : [])];
    const lines = folder.user.flatMap((d) =>
      d !== u && subAsLine
        ? [`- 문서 「${str(d.front['이름']) || d.file}」 → ${d.ref}`]
        : cardSections(d.sections).filter((s) => s.level <= maxLevel).map((s) => `- ${plainTitle(s.title)} → ${d.ref}#${s.slug}`),
    );
    return [...top, ...(placeLine ? [placeLine] : []), ...(buttonLine ? [buttonLine] : []), ...(flowLine ? [flowLine] : []), ...(lines.length ? ['절:', ...lines] : []), ...tail].join('\n');
  };
  let text = '';
  let level = 4;
  let sub = false;
  for ([level, sub] of [[4, false], [3, false], [2, false], [2, true]]) {
    text = build(level, sub);
    if (text.length <= CARD_LIMIT) break;
  }
  const dropped = [];
  let n = words.length;
  while (n > 0 && text.length > CARD_LIMIT) text = build(level, sub, (n -= 1));
  if (n < words.length) dropped.push(`낱말 ${words.length - n}개`);
  if (next.length && text.length > CARD_LIMIT) {
    n = 0;
    text = build(level, sub, 0, false);
    dropped.push('다음 화면');
  }
  // 그래도 넘으면 단추를 뒤에서부터 뺀다(화면 머리 단추가 앞에 온다). 맨 끝까지 넘치면 단추 줄을 통째로 뺀다.
  let b = buttons.length;
  const keepNext = !dropped.includes('다음 화면');
  while (b > 0 && text.length > CARD_LIMIT) text = build(level, sub, n, keepNext, (b -= 1));
  if (b < buttons.length) dropped.push(`단추 ${buttons.length - b}개`);
  // 목록·입력 줄은 단추보다 오래 남긴다(이름이 짧고 화면 고르기에 더 쓸모 있다). 뒤에서부터 빼고 「외 N개」로 알린다.
  let pl = places.length;
  while (pl > 0 && text.length > CARD_LIMIT) text = build(level, sub, n, keepNext, b, (pl -= 1));
  if (pl < places.length) dropped.push(`목록·입력 ${places.length - pl}개`);
  // 작업 순서 줄은 맨 끝에 뺀다.
  let fl = flows.length;
  while (fl > 0 && text.length > CARD_LIMIT) text = build(level, sub, n, keepNext, b, pl, (fl -= 1));
  if (fl < flows.length) dropped.push(`작업 순서 ${flows.length - fl}개`);
  const length = text.length;
  if (who) {
    const lines = text.split('\n');
    lines.splice(2, 0, who);
    text = lines.join('\n');
  }
  const src = contactsDoc ? [...folder.user, contactsDoc] : folder.user;
  return { text: `${header(srcSha256(src))}\n${text}\n`, length, contactLength: who.length, dropped };
}

