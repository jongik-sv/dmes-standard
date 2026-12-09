// 화면 소스에서 단추를 찾아 AI 가 누르는 방식을 붙인다 — 글자 찾기라서 빠지는 것이 있을 수 있다.
// 분류 순서는 src/frontend/shared/src/screen-ops/button-kind.ts 와 같다(닫기 금지 → 보기·내려받기 바로 → …):
//   aiPress 표시 → (본문 단추는 bodyDirect 이름만 바로, 나머지 확인) → 새로 쓰기 단추(isNewButtonLabel) → action "search" → 바로 누르는 이름 → 확인.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { stripComments } from './code-scan.mjs';

const WORDS_REL = 'src/frontend/shared/src/screen-ops/button-words.json';
const HERE = path.dirname(fileURLToPath(import.meta.url));

/** button-words.json 을 읽는다. 저장소에 없으면 이 스크립트가 든 저장소의 것을 쓴다. */
export function loadButtonWords(root) {
  for (const base of [root, path.resolve(HERE, '..', '..', '..')]) {
    const f = path.join(base, WORDS_REL);
    if (fs.existsSync(f)) return JSON.parse(fs.readFileSync(f, 'utf8'));
  }
  return { direct: [], directActions: [], newWords: [], bodyDirect: [] };
}

/** button-kind.ts 의 isNewButtonLabel 과 같은 규칙. */
function isNewButtonLabel(label, siblings, words) {
  const t = label.replace(/\s+/g, ' ').replace(/^\+ ?/, '').trim();
  if (t === '등록') return siblings.some((s) => s.trim() === '저장');
  if ((words.newWords ?? []).includes(t)) return true;
  return !/버전/.test(t) && /^(신규|새 .+|.*추가|.+ (등록|추가))$/.test(t);
}

/**
 * 단추 종류 — button-kind.ts 의 buttonKind 와 같은 규칙(같은 표를 fixtures/button-kind.json 으로 두 쪽에서 시험한다).
 * 본문 단추(source body)는 bodyDirect 이름만 바로 누르고 나머지는 확인. 화면이 준 aiPress 가 먼저다.
 */
export function kindOf(label, { action, aiPress, siblings = [], source = 'header' } = {}, words = {}) {
  if (aiPress) return aiPress;
  const name = label.replace(/\s+/g, ' ').replace(/^\+ ?/, '').trim();
  // 창·목록 닫기·숨기기(「서비스 목록 닫기 (29건)」) — 도우미가 누르지 않는다(button-kind.ts isCloseViewLabel).
  const bare = name.replace(/\s*\([^)]*\)$/, '');
  const sp = bare.lastIndexOf(' ');
  if (sp > 0 && (words.neverEndings ?? []).includes(bare.slice(sp + 1))) return 'never';
  // 보기·내려받기만 하는 단추(「서비스 목록 보기 (15건)」「다운로드」) — 바로 누른다(button-kind.ts isViewOnlyLabel).
  if ((words.directEndings ?? []).includes(bare.slice(sp + 1))) return 'direct';
  if (source === 'body') return (words.bodyDirect ?? []).includes(name) ? 'direct' : 'confirm';
  if (isNewButtonLabel(label, siblings, words)) return 'direct';
  if (action && (words.directActions ?? []).includes(action)) return 'direct';
  return (words.direct ?? []).includes(name) ? 'direct' : 'confirm';
}

/** `const 이름 = "글"` 모음. 파일마다 값이 다른 이름은 뺀다. */
function constsOf(texts) {
  const m = new Map();
  const clash = new Set();
  for (const t of texts) {
    for (const x of t.matchAll(/\bconst\s+([A-Za-z_$][\w$]*)\s*(?::\s*[^=;\n]+)?=\s*(?:"([^"\\\n]*)"|'([^'\\\n]*)')/g)) {
      const v = x[2] ?? x[3];
      if (m.has(x[1]) && m.get(x[1]) !== v) clash.add(x[1]);
      m.set(x[1], v);
    }
  }
  for (const n of clash) m.delete(n);
  return m;
}

/** index 를 감싼 가장 안쪽 {…} 의 글. 못 찾으면 그 줄. */
function objectAround(text, index) {
  let depth = 0;
  let start = -1;
  for (let i = index; i >= 0 && index - i < 600; i -= 1) {
    if (text[i] === '}') depth += 1;
    else if (text[i] === '{') {
      if (depth === 0) {
        start = i;
        break;
      }
      depth -= 1;
    }
  }
  if (start < 0) return '';
  depth = 0;
  for (let i = start; i < text.length && i - start < 1200; i += 1) {
    if (text[i] === '{') depth += 1;
    else if (text[i] === '}' && (depth -= 1) === 0) return text.slice(start, i + 1);
  }
  return '';
}

/** button-kind.ts 의 isSymbolOnly 와 같다 — 글자·숫자 없이 기호뿐인 이름. */
export const isSymbolOnly = (label) => label.trim() !== '' && !/[\p{L}\p{N}]/u.test(label);

/**
 * useScreenActions 의 actionName 과 같은 규칙 — 기호뿐인 글이면 aria-label(ariaLabel) → title 글자를 이름으로 쓴다.
 * 그래도 없으면 "" 이고 그 단추는 목록에서 뺀다. 글자 속성(`="…"`)만 읽는다.
 */
function nameOf(label, attrs = '') {
  if (!isSymbolOnly(label)) return label;
  for (const re of [/\b(?:ariaLabel|aria-label)=["']([^"'\n]+)["']/, /\btitle=["']([^"'\n]+)["']/]) {
    const t = re.exec(attrs)?.[1]?.replace(/\s+/g, ' ').trim();
    if (t && !isSymbolOnly(t)) return t;
  }
  return '';
}

const pressOf = (s) => /\baiPress\s*[=:]\s*\{?\s*["'](direct|confirm|never)["']/.exec(s)?.[1];

/**
 * 화면 소스(files)에서 단추를 찾는다. → [{label, kind: "direct"|"confirm"}] — 중복 없이 소스 순서. AI 가 못 누르는(never) 단추는 뺀다.
 *  - `{… label: "X" … onClick …}` 단추 배열의 항목(옵션 목록의 `value:` 가 든 것은 뺀다)
 *  - `<Button …>X</Button>` 글자만(또는 `{상수}` 와 글자만) 든 것
 * 글이 기호뿐(◀·▶)이면 aria-label·title 을 이름으로 쓰고, 그것도 없으면 뺀다(화면의 AI 목록과 같다).
 */
export function buttonsOf(files, read, words = { direct: [], directActions: [], bodyDirect: [] }) {
  const texts = files.map((f) => stripComments(read(f)));
  const consts = constsOf(texts);
  const found = [];
  for (const text of texts) {
    const here = [];
    for (const m of text.matchAll(/\blabel:\s*"([^"\\\n]+)"/g)) {
      const obj = objectAround(text, m.index);
      if (!/\bonClick\b/.test(obj) || /\bvalue:/.test(obj)) continue;
      // 머리 단추(PageButton·GridButton)에는 aria-label·title 을 줄 칸이 없다. 화면도 기호뿐인 머리 단추는 이름 없이 빼므로 객체의 다른 칸은 읽지 않는다.
      const label = nameOf(m[1]);
      if (!label) continue;
      here.push({ at: m.index, source: 'header', label, action: /\baction:\s*"([^"]+)"/.exec(obj)?.[1], aiPress: pressOf(obj) });
    }
    for (const m of text.matchAll(/<Button\b((?:=>|[^>])*)>([^<]*)<\/Button>/g)) {
      let ok = true;
      const text = m[2]
        .replace(/\{\s*([A-Za-z_$][\w$]*)\s*\}/g, (_, n) => (consts.has(n) ? consts.get(n) : ((ok = false), '')))
        .replace(/\s+/g, ' ')
        .trim();
      if (!ok || !text || /[{}]/.test(text)) continue;
      const label = nameOf(text, m[1]);
      if (!label) continue;
      here.push({ at: m.index, source: 'body', label, action: /\baction=["']([^"']+)["']/.exec(m[1])?.[1], aiPress: pressOf(m[1]) });
    }
    found.push(...here.sort((a, b) => a.at - b.at));
  }
  const labels = found.map((b) => b.label);
  const out = [];
  const seen = new Set();
  for (const b of found) {
    if (seen.has(b.label)) continue;
    seen.add(b.label);
    const kind = kindOf(b.label, { ...b, siblings: labels }, words);
    if (kind !== 'never') out.push({ label: b.label, kind });
  }
  return out;
}

/** `<GridPanel|ContentPanel|Modal … title="글" …>` 의 title 글자 모음 — 소스 순서, 중복 없이. `title={…}` 식은 뺀다. */
export function placesOf(files, read) {
  const out = [];
  for (const f of files) {
    const text = stripComments(read(f));
    for (const m of text.matchAll(/<(?:GridPanel|ContentPanel|Modal)(?=\s)/g)) {
      // 속성 글: 괄호 밖 첫 `>` 까지(`{…}` 안의 `>`·문자열은 건너뛴다).
      let depth = 0;
      let quote = '';
      let end = m.index + m[0].length;
      for (; end < text.length; end += 1) {
        const c = text[end];
        if (quote) {
          if (c === '\\') end += 1;
          else if (c === quote) quote = '';
        } else if (depth > 0 && (c === '"' || c === "'" || c === '`')) quote = c;
        else if (c === '{') depth += 1;
        else if (c === '}') depth -= 1;
        else if (c === '>' && depth === 0) break;
      }
      const attrs = text.slice(m.index + m[0].length, end);
      // 속성 맨 바깥(깊이 0)의 title="…" 만 — 안쪽 {…} 의 글은 센 적 없다
      let flat = '';
      depth = 0;
      for (const c of attrs) {
        if (c === '{') depth += 1;
        if (depth === 0) flat += c;
        if (c === '}') depth -= 1;
      }
      const t = /(?:^|\s)title="([^"\n]+)"/.exec(flat)?.[1]?.replace(/\s+/g, ' ').trim();
      if (t && !out.includes(t)) out.push(t);
    }
  }
  return out;
}
