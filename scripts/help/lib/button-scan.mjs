// 화면 소스에서 단추를 찾아 AI 가 누르는 방식을 붙인다 — 글자 찾기라서 빠지는 것이 있을 수 있다.
// 분류 순서는 src/frontend/shared/src/screen-ops/button-kind.ts 와 같다:
//   aiPress 표시 → 새로 쓰기 단추(isNewButtonLabel) → action "search" → 바로 누르는 이름 → 확인.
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
  return { direct: [], directActions: [] };
}

/** useScreenActions.ts 의 isNewButtonLabel 과 같은 규칙. */
function isNewButtonLabel(label, siblings) {
  const t = label.replace(/\s+/g, ' ').replace(/^\+ ?/, '').trim();
  if (t === '등록') return siblings.some((s) => s.trim() === '저장');
  return !/버전/.test(t) && /^(신규|새 .+|.*추가|.+ (등록|추가))$/.test(t);
}

function kindOf(label, { action, aiPress }, siblings, words) {
  if (aiPress) return aiPress;
  if (isNewButtonLabel(label, siblings)) return 'direct';
  if (action && words.directActions.includes(action)) return 'direct';
  const name = label.replace(/\s+/g, ' ').replace(/^\+ ?/, '').trim();
  return words.direct.includes(name) ? 'direct' : 'confirm';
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

const pressOf = (s) => /\baiPress\s*[=:]\s*\{?\s*["'](direct|confirm|never)["']/.exec(s)?.[1];

/**
 * 화면 소스(files)에서 단추를 찾는다. → [{label, kind: "direct"|"confirm"}] — 중복 없이 소스 순서. AI 가 못 누르는(never) 단추는 뺀다.
 *  - `{… label: "X" … onClick …}` 단추 배열의 항목(옵션 목록의 `value:` 가 든 것은 뺀다)
 *  - `<Button …>X</Button>` 글자만(또는 `{상수}` 와 글자만) 든 것
 */
export function buttonsOf(files, read, words = { direct: [], directActions: [] }) {
  const texts = files.map((f) => stripComments(read(f)));
  const consts = constsOf(texts);
  const found = [];
  for (const text of texts) {
    const here = [];
    for (const m of text.matchAll(/\blabel:\s*"([^"\\\n]+)"/g)) {
      const obj = objectAround(text, m.index);
      if (!/\bonClick\b/.test(obj) || /\bvalue:/.test(obj)) continue;
      here.push({ at: m.index, label: m[1], action: /\baction:\s*"([^"]+)"/.exec(obj)?.[1], aiPress: pressOf(obj) });
    }
    for (const m of text.matchAll(/<Button\b((?:=>|[^>])*)>([^<]*)<\/Button>/g)) {
      let ok = true;
      const label = m[2]
        .replace(/\{\s*([A-Za-z_$][\w$]*)\s*\}/g, (_, n) => (consts.has(n) ? consts.get(n) : ((ok = false), '')))
        .replace(/\s+/g, ' ')
        .trim();
      if (!ok || !label || /[{}]/.test(label)) continue;
      here.push({ at: m.index, label, action: /\baction=["']([^"']+)["']/.exec(m[1])?.[1], aiPress: pressOf(m[1]) });
    }
    found.push(...here.sort((a, b) => a.at - b.at));
  }
  const labels = found.map((b) => b.label);
  const out = [];
  const seen = new Set();
  for (const b of found) {
    if (seen.has(b.label)) continue;
    seen.add(b.label);
    const kind = kindOf(b.label, b, labels, words);
    if (kind !== 'never') out.push({ label: b.label, kind });
  }
  return out;
}
