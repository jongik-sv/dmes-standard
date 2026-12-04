/**
 * 도움말 문서 사이의 링크와 절 주소를 다루는 순수 함수(설계 2026-12-04-help-docs §8.1, 절 주소 규칙은 scripts/help·서버 HelpDoc 과 같다).
 * 문서 보기(shared MarkdownView)는 http/https 가 아닌 링크를 글자로만 그리므로, 상대 링크를 같은 출처의 표시 주소(`…/#help=<ref>`)로 바꿔 넣고
 * 누름을 가로채 모달 안에서 연다(HelpLinkArea).
 */
import type { HelpAudience, HelpDocument } from "./help-doc";

export interface HelpLinkTarget {
  /** 절·쪽을 뺀 문서 주소(예: `ruleEdit`, `commWidgetMng/it-link`, `widget:rule-calc`). */
  ref: string;
  slug: string | null;
  audience: HelpAudience;
}

const NAME = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;
/** 사람이 여는 문서 이름만(ai.gen 은 AI 용이라 뺀다). */
const DOC = /^(?:user|it)(?:-[A-Za-z0-9][A-Za-z0-9_-]*)?$|^it\.gen$/;
const MARK = "#help=";

const audienceOf = (doc: string): HelpAudience => (doc === "it" || doc.startsWith("it-") || doc === "it.gen" ? "it" : "user");
const joinRef = (base: string, doc: string): string => (doc === "user" ? base : `${base}/${doc}`);

function decode(s: string): string | null {
  try {
    return decodeURIComponent(s).normalize("NFC");
  } catch {
    return null;
  }
}

/** ref 를 문서 주소와 절 주소로 나눈다(`~쪽` 은 뺀다). `X/user` 와 `X` 는 같은 문서라 `X` 로 맞춘다. */
export function splitHelpRef(ref: string): { ref: string; slug: string | null } {
  const at = ref.indexOf("#");
  const doc = (at < 0 ? ref : ref.slice(0, at)).trim().replace(/~\d+$/, "").replace(/\/user$/, "");
  const slug = at < 0 ? "" : ref.slice(at + 1).replace(/~\d+$/, "").trim();
  return { ref: doc, slug: slug || null };
}

/** 문서 주소가 가리키는 독자. 문서 이름이 없으면 사용자 문서다. */
export function audienceOfRef(ref: string): HelpAudience {
  const tail = splitHelpRef(ref).ref.split("/").pop() ?? "";
  return DOC.test(tail) ? audienceOf(tail) : "user";
}

/** 문서가 놓인 폴더 조각. 화면 주소에는 모듈이 없어 `*` 로 둔다(같은 모듈의 `../X/user.md` 는 모듈을 몰라도 풀린다). */
function folderOf(ref: string): string[] | null {
  const path = splitHelpRef(ref).ref;
  const kind = /^(widget|flow):([^/]+)/.exec(path);
  if (kind) return NAME.test(kind[2]) ? [kind[1], kind[2]] : null;
  // pageId(mdm:dme/ruleEdit)로 온 주소는 모듈이 있다.
  const page = /^([a-z]+):[^/]+\/([^/]+)/.exec(path);
  const obj = page ? page[2] : path.split("/")[0];
  return NAME.test(obj) ? ["screen", page ? page[1] : "*", obj] : null;
}

/** help/ 아래 경로 조각 → 문서 주소. 도움말 문서가 아니면 null. */
function refOfPath(parts: readonly string[]): { ref: string; audience: HelpAudience } | null {
  const file = parts[parts.length - 1] ?? "";
  if (!file.endsWith(".md")) return null;
  const doc = file.slice(0, -3);
  if (!DOC.test(doc)) return null;
  const [kind, a, b] = parts;
  let base: string | null = null;
  if (kind === "screen" && parts.length === 4 && (a === "*" || NAME.test(a)) && NAME.test(b)) base = b;
  if ((kind === "widget" || kind === "flow") && parts.length === 3 && NAME.test(a)) base = `${kind}:${a}`;
  return base ? { ref: joinRef(base, doc), audience: audienceOf(doc) } : null;
}

/** 문서(fromRef) 안의 링크 주소를 도움말 주소로 푼다. 바깥 주소·도움말이 아닌 파일·help/ 밖이면 null(아무 일도 하지 않는다). */
export function resolveHelpLink(href: string, fromRef: string): HelpLinkTarget | null {
  const raw = href.trim();
  if (!raw || raw.startsWith("/") || /^[a-z][a-z0-9+.-]*:/i.test(raw)) return null;
  const at = raw.indexOf("#");
  const path = decode(at < 0 ? raw : raw.slice(0, at));
  const slug = at < 0 ? "" : decode(raw.slice(at + 1));
  if (path === null || slug === null || /[\\\u0000-\u001f]/.test(path)) return null;
  if (!path) {
    const own = splitHelpRef(fromRef).ref;
    return slug ? { ref: own, slug, audience: audienceOfRef(own) } : null;
  }
  const parts = folderOf(fromRef);
  if (!parts) return null;
  for (const seg of path.split("/")) {
    if (seg === "" || seg === ".") continue;
    if (seg !== "..") parts.push(seg);
    else if (parts.pop() === undefined) return null;
  }
  const hit = refOfPath(parts);
  return hit ? { ...hit, slug: slug || null } : null;
}

/** 문서 주소 → 본문에 넣는 표시 주소. */
export function helpHref(target: Pick<HelpLinkTarget, "ref" | "slug">, origin: string): string {
  const ref = target.slug ? `${target.ref}#${target.slug}` : target.ref;
  return `${origin}/${MARK}${encodeURIComponent(ref).replace(/[()]/g, (c) => (c === "(" ? "%28" : "%29"))}`;
}

/** 표시 주소 → 문서 주소. 표시 주소가 아니면 null(바깥 링크는 하던 대로 연다). */
export function parseHelpHref(href: string, origin: string): HelpLinkTarget | null {
  const head = `${origin}/${MARK}`;
  if (!href.startsWith(head)) return null;
  const ref = decode(href.slice(head.length));
  if (!ref) return null;
  const s = splitHelpRef(ref);
  return s.ref ? { ...s, audience: audienceOfRef(s.ref) } : null;
}

const FENCE = /^[ \t]{0,3}(```|~~~)/;

/** 코드 칸과 백틱 구간을 뺀 글의 상대 링크를 표시 주소로 바꾼다. 풀 수 없는 링크는 그대로 둔다(글자로만 보인다). */
export function rewriteHelpLinks(markdown: string, fromRef: string, origin: string): string {
  let fence: string | null = null;
  return markdown
    .split("\n")
    .map((line) => {
      const f = FENCE.exec(line);
      if (f) {
        if (fence === null) fence = f[1];
        else if (f[1] === fence) fence = null;
        return line;
      }
      if (fence !== null) return line;
      return line.replace(/(`+)[^`]+?\1(?!`)|(!?)\[([^\]]*)\]\(([^()\s]+)\)/g, (all: string, tick: string | undefined, image: string, text: string, href: string) => {
        if (tick || image) return all;
        const target = resolveHelpLink(href, fromRef);
        return target ? `[${text}](${helpHref(target, origin)})` : all;
      });
    })
    .join("\n");
}

/** 제목 글자 비교용 — 서식 기호·문장 부호 차이를 없앤다(서버 제목과 그려진 제목을 견준다). */
export const headingKey = (title: string): string =>
  title.replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").normalize("NFC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/**
 * 절 주소 → 그려진 제목의 자리. 절 주소는 서버의 절 목록(sections)만 믿고, 화면에서 다시 만들지 않는다.
 * 같은 제목은 뒤에서 몇 번째인지로 찾는다 — 제목 앞 글이 만드는 「개요」 절은 문서에 제목이 없어 앞에서 세면 밀린다.
 */
export function headingOf(sections: HelpDocument["sections"], slug: string): { level: number; key: string; fromEnd: number } | null {
  const want = slug.replace(/~\d+$/, "").normalize("NFC");
  const at = sections.findIndex((s) => splitHelpRef(s.ref).slug === want);
  if (at < 0) return null;
  const { title, level } = sections[at];
  const key = headingKey(title);
  return { level, key, fromEnd: sections.slice(at + 1).filter((s) => s.level === level && headingKey(s.title) === key).length };
}

/** 문서 보기에 넣을 글 — 생성 파일의 첫 주석과 맨 앞 제목(#) 줄을 뺀다. 제목 뒤 머리글은 남는다(문서 보기의 skipTitle 은 머리글까지 뺀다). */
export const withoutTitle = (markdown: string): string =>
  markdown.replace(/^\uFEFF?\s*<!--[\s\S]*?-->[ \t]*\n?/, "").replace(/^\s*#[ \t]+[^\n]*(?:\n|$)/, "");
