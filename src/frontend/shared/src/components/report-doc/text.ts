/** 글자 다루기 — XML 이스케이프, 폭 어림, 줄 나누기, 시트·파일 이름. */

/** XML 1.0 이 못 담는 글자(제어 문자, 짝 없는 서로게이트, U+FFFE·U+FFFF). */
// eslint-disable-next-line no-control-regex
const XML_INVALID = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g;

/** 글자로 바꾸고 XML 이 못 담는 글자를 뺀다. 줄바꿈은 `\n` 하나로 맞춘다. */
export function cleanText(value: unknown): string {
  if (value === null || value === undefined) return "";
  const text = typeof value === "object" ? JSON.stringify(value) ?? "" : String(value);
  return text.replace(/\r\n?/g, "\n").replace(XML_INVALID, "");
}

/** 한 줄 글 — 줄바꿈·탭을 빈칸으로 바꾼다. */
export function oneLine(value: unknown): string {
  return cleanText(value).replace(/\s+/g, " ").trim();
}

const ENTITY: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" };

export function escapeXml(value: unknown): string {
  return cleanText(value).replace(/[&<>"']/g, (c) => ENTITY[c]);
}

/** 글자 한 개의 폭(글자 크기 1 기준). 한글·한자는 1, 맑은 고딕보다 조금 넉넉하게 잡는다. */
function charEm(ch: string): number {
  const code = ch.codePointAt(0) ?? 0;
  if (code >= 0x1100) return 1;
  if (/[MW%@mw]/.test(ch)) return 0.9;
  if (/[A-Z0-9#&]/.test(ch)) return 0.62;
  if (/[\s.,:;'"|()[\]{}!/\\-]/.test(ch)) return 0.38;
  return 0.56;
}

/** 글 폭(글자 크기 1 기준). */
export function textEm(text: string): number {
  let em = 0;
  for (const ch of text) em += charEm(ch);
  return em;
}

/** 글을 폭(em)에 맞춰 줄로 나눈다. 낱말 사이에서 끊고, 한 낱말이 폭보다 길면 글자에서 끊는다. */
export function wrapText(text: string, maxEm: number): string[] {
  const limit = Math.max(1, maxEm);
  const lines: string[] = [];
  for (const paragraph of text.split("\n")) {
    let line = "";
    let em = 0;
    for (const word of paragraph.split(/(?<=\s)/)) {
      const wordEm = textEm(word.trimEnd());
      if (line && em + wordEm > limit) {
        lines.push(line.trimEnd());
        line = "";
        em = 0;
      }
      if (wordEm <= limit) {
        line += word;
        em += textEm(word);
        continue;
      }
      for (const ch of word) {
        const w = charEm(ch);
        if (line && em + w > limit) {
          lines.push(line);
          line = "";
          em = 0;
        }
        line += ch;
        em += w;
      }
    }
    lines.push(line.trimEnd());
  }
  return lines;
}

/** 한 줄 폭을 넘으면 끝을 「…」로 줄인다. */
export function ellipsize(text: string, maxEm: number): string {
  if (textEm(text) <= maxEm) return text;
  let out = "";
  let em = 1;
  for (const ch of text) {
    em += charEm(ch);
    if (em > maxEm) break;
    out += ch;
  }
  return `${out.trimEnd()}…`;
}

const SHEET_NAME_MAX = 31;

/** UTF-16 길이로 자른다. 서로게이트 짝 가운데서는 자르지 않는다. */
function cutUnits(text: string, max: number): string {
  const cut = text.slice(0, max);
  return /[\ud800-\udbff]$/.test(cut) ? cut.slice(0, -1) : cut;
}

/**
 * 엑셀 시트 이름을 만든다: 31자 이하, `[ ] : * ? / \` 제외, 앞뒤 작은따옴표 제외, 대소문자를 무시하고 겹치지 않게.
 * `reserved` 는 이미 쓴 이름이다. History 는 엑셀이 쓰는 이름이라 피한다.
 */
export function sheetNames(titles: readonly string[], reserved: readonly string[] = []): string[] {
  const used = new Set(["history", ...reserved.map((n) => n.toLowerCase())]);
  const trim = (s: string) => s.replace(/^['\s]+|['\s]+$/g, "");
  return titles.map((title) => {
    const base = trim(cutUnits(trim(oneLine(title).replace(/[[\]:*?/\\]/g, " ").replace(/\s+/g, " ")), SHEET_NAME_MAX)) || "자료";
    let name = base;
    for (let n = 2; used.has(name.toLowerCase()); n += 1) {
      const tail = ` (${n})`;
      name = `${cutUnits(base, SHEET_NAME_MAX - tail.length).trimEnd()}${tail}`;
    }
    used.add(name.toLowerCase());
    return name;
  });
}

/** 수식 안의 시트 이름. 작은따옴표는 두 번 쓴다(XML 이스케이프는 따로 한다). */
export function quoteSheet(name: string): string {
  return `'${name.replace(/'/g, "''")}'`;
}

/** 「제목_기준시각.확장자」. 파일 이름에 못 쓰는 글자는 뺀다. */
export function reportFileName(title: string, asOf: string, ext: string): string {
  // eslint-disable-next-line no-control-regex
  const safe = (s: string) => oneLine(oneLine(s).replace(/[\\/:*?"<>|\u0000-\u001f\u007f]/g, "")).replace(/^\.+|\.+$/g, "");
  const base = cutUnits(safe(title), 100).trim() || "보고서";
  const stamp = cutUnits(safe(asOf), 40).trim();
  return `${stamp ? `${base}_${stamp}` : base}.${ext}`;
}
