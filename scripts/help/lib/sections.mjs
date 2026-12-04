// 도움말 절·주소 규칙 — 서버(Java)와 같은 규칙이다. 공통 시험 자료: scripts/help/fixtures/sections.json
//
// - 길이·글자 수는 UTF-16 단위(String.length)다.
// - 본문이 아닌 것: 머리 정보(--- … ---), ``` · ~~~ 칸 안의 #, `#` 제목(문서 이름).

/** 절 하나의 글자 수 상한. */
export const SECTION_LIMIT = 2000;
export const OVERVIEW = '개요';

/** CRLF → LF. */
export function normalizeEol(text) {
  return text.replace(/\r\n/g, '\n');
}

/** 머리 정보와 본문을 나눈다. 머리 정보가 없으면 front 는 null. bodyLine = 본문이 시작하는 줄(0부터). */
export function splitFrontMatter(text) {
  const lines = normalizeEol(text).split('\n');
  if (!/^---[ \t]*$/.test(lines[0])) return { front: null, body: lines.join('\n'), bodyLine: 0 };
  for (let i = 1; i < lines.length; i += 1) {
    if (/^---[ \t]*$/.test(lines[i])) {
      return { front: lines.slice(1, i).join('\n'), body: lines.slice(i + 1).join('\n'), bodyLine: i + 1 };
    }
  }
  return { front: null, body: lines.join('\n'), bodyLine: 0, unclosed: true };
}

/** 줄마다 코드 칸 안(칸 여닫는 줄 포함)인지. 닫는 줄은 같은 글자로 여는 줄만큼 길고 뒤에 글이 없어야 한다. */
export function fenceMask(lines) {
  const mask = [];
  let open = null;
  for (const line of lines) {
    if (open) {
      mask.push(true);
      const m = /^[ \t]*(`{3,}|~{3,})[ \t]*$/.exec(line);
      if (m && m[1][0] === open[0] && m[1].length >= open.length) open = null;
      continue;
    }
    const m = /^[ \t]*(?:(`{3,})[^`]*|(~{3,}).*)$/.exec(line);
    if (m) open = m[1] ?? m[2];
    mask.push(Boolean(m));
  }
  return mask;
}

const HEADING_RE = /^(#{1,4})[ \t]+(.+?)[ \t]*#*[ \t]*$/;

/** 절 주소. 빈 값이면 `절`. 중복 번호는 붙이지 않는다. */
export function slugOf(title) {
  const s = title
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s\-_]/gu, '')
    .trim()
    .replace(/\s+/gu, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return s || '절';
}

/** 문서의 제목 줄들. [{line, level, title}] (line 은 body 기준 0부터) */
export function headingsOf(body) {
  const lines = normalizeEol(body).split('\n');
  const mask = fenceMask(lines);
  const out = [];
  lines.forEach((line, i) => {
    if (mask[i]) return;
    const m = HEADING_RE.exec(line);
    if (m) out.push({ line: i, level: m[1].length, title: m[2] });
  });
  return out;
}

/** 문서를 절로 나눈다. 머리 정보가 있으면 뺀다. [{title, slug, level, ownLength, line, text}] */
export function parseSections(markdown) {
  const { body } = splitFrontMatter(markdown);
  const lines = body.split('\n');
  const heads = headingsOf(body);
  const used = new Set();
  const counts = new Map();
  const unique = (base) => {
    let n = (counts.get(base) ?? 0) + 1;
    let slug = n === 1 ? base : `${base}-${n}`;
    while (used.has(slug)) {
      n += 1;
      slug = `${base}-${n}`;
    }
    counts.set(base, n);
    used.add(slug);
    return slug;
  };
  const out = [];
  const firstIdx = heads.findIndex((h) => h.level >= 2);
  const introEnd = firstIdx < 0 ? lines.length : heads[firstIdx].line;
  const h1Lines = new Set(heads.filter((h) => h.level === 1).map((h) => h.line));
  const intro = lines.filter((_, i) => i < introEnd && !h1Lines.has(i)).join('\n').trim();
  if (intro) {
    out.push({ title: OVERVIEW, slug: unique(OVERVIEW), level: 2, ownLength: intro.length, line: 0, text: intro });
  }
  heads.forEach((h, i) => {
    if (h.level < 2) return;
    const ownEnd = i + 1 < heads.length ? heads[i + 1].line : lines.length;
    const next = heads.slice(i + 1).find((x) => x.level <= h.level);
    const own = lines.slice(h.line, ownEnd).join('\n').trimEnd();
    out.push({
      title: h.title,
      slug: unique(slugOf(h.title)),
      level: h.level,
      ownLength: own.length,
      line: h.line,
      text: lines.slice(h.line, next ? next.line : lines.length).join('\n').trimEnd(),
    });
  });
  return out;
}
