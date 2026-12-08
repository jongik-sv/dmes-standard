import { HELP_NOT_FOUND, type HelpAudience, type HelpCard, type HelpFindItem, type HelpIndexItem, type HelpSection } from "@/lib/help/help-doc";
import { SCREEN_MARKER, type ToolOutcome } from "./types";

/** 실제로 읽은 도움말 — 답 끝의 근거 표시를 여는 데 쓴다. title 이 null 이면 문서(카드)다. */
export interface HelpSource {
  ref: string;
  name: string;
  title: string | null;
  audience: HelpAudience;
}

export interface HelpCliDeps {
  /** 내 helpDoc 권한. 확인 전이거나 권한이 없으면 서버를 부르지 않는다. */
  access: { ready: boolean; read: boolean; readIt: boolean };
  index: (audience: HelpAudience) => Promise<HelpIndexItem[]>;
  find: (q: string, audience: HelpAudience) => Promise<HelpFindItem[]>;
  card: (ref: string, audience: HelpAudience) => Promise<HelpCard | null>;
  section: (ref: string, audience: HelpAudience) => Promise<HelpSection | null>;
  /** 도움말 글을 AI 에 돌려줄 때마다. */
  onRead?: (source: HelpSource) => void;
}

export const HELP_USAGE = "help find <말> | help card <화면> | help read <화면>#<절>";

/** 결과 글자 수(설계 2026-12-04-help-docs §7). */
const FIND_MAX = 1_000;
const CARD_MAX = 1_000;
const READ_MAX = 2_000;
const FIND_ITEMS = 5;
/** 후보 5개 가운데 IT 문서 몫 — 사용자 문서가 자리를 다 차지하지 않게 한다. */
const FIND_IT_ITEMS = 2;
/** 메뉴 설명을 기다리는 시간 — 늦으면 설명 없이 목록을 낸다. */
const INDEX_WAIT_MS = 5_000;

/** 카드의 「담당자:」 줄 — 1,000자 밖에 따로 둔다(build-help CONTACT_LIMIT). 「이 화면 담당자 전화번호」 질문에 이 줄로 답한다. */
const CONTACT_LINE = /^담당자: [^\n]{1,200}$/m;
const cardMax = (text: string) => CARD_MAX + (CONTACT_LINE.exec(text)?.[0].length ?? -1) + 1;

const ok = (content: string): ToolOutcome => ({ content, error: false });
const fail = (content: string): ToolOutcome => ({ content, error: true });
/** 이름·설명은 한 줄 글자로만 낸다. */
const line = (s: string) => s.replace(/\s+/g, " ").trim();
const refText = (s: string) => s.replace(/["'<>]/g, "").trim();
/** 도움말 글 속의 화면 설명 표시를 바꾼다 — 뒤에 붙는 진짜 화면 설명과 섞이지 않게 한다. */
const body = (s: string) => s.replace(/\r\n?/g, "\n").split(SCREEN_MARKER).join("\n\n(화면 설명)\n").trim();

/** 볼 수 있는 독자 — 사용자 문서가 먼저다. */
function audiencesOf({ access }: HelpCliDeps): HelpAudience[] {
  if (!access.ready) return [];
  return [...(access.read ? (["user"] as const) : []), ...(access.readIt ? (["it"] as const) : [])];
}

/** 끝에 (잘림)과 다음 명령을 적는다. 결과 전체가 max 를 넘지 않는다. */
function withNext(text: string, max: number, next: string): string {
  const tail = `\n(잘림) 다음: ${next}`.slice(0, max);
  return `${text.slice(0, max - tail.length).trimEnd()}${tail}`;
}
const clip = (text: string, max: number, next: string) => (text.length <= max ? text : withNext(text, max, next));

/** 독자마다 불러 온 것(사용자 먼저). 얻은 것이 없고 하나라도 실패했으면 던진다. */
async function each<T>(list: readonly HelpAudience[], call: (a: HelpAudience) => Promise<T | null>): Promise<{ audience: HelpAudience; value: T }[]> {
  const got = await Promise.allSettled(list.map(call));
  const out: { audience: HelpAudience; value: T }[] = [];
  got.forEach((r, i) => {
    if (r.status === "fulfilled" && r.value !== null) out.push({ audience: list[i], value: r.value });
  });
  const bad = got.find((r): r is PromiseRejectedResult => r.status === "rejected");
  if (out.length === 0 && bad) throw bad.reason;
  return out;
}

/** 절 주소 — 제목을 그대로 적어도 주소 규칙(빈칸은 -, 기호 없음)으로 맞춘다. `~2` 같은 조각 번호는 둔다. */
function sectionRef(arg: string): string | null {
  const at = arg.indexOf("#");
  if (at < 1) return null;
  const base = refText(arg.slice(0, at));
  const [, title = "", part = ""] = /^([\s\S]*?)(~\d+)?$/.exec(refText(arg.slice(at + 1))) ?? [];
  const slug = title.normalize("NFC").toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, "").trim().replace(/\s+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");
  return base && slug ? `${base}#${slug}${part}` : null;
}

async function find(q: string, deps: HelpCliDeps, list: readonly HelpAudience[]): Promise<ToolOutcome> {
  const got = await each(list, async (a) => {
    const v = await deps.find(q, a);
    return v.length > 0 ? v : null;
  });
  const seen = new Set<string>();
  const of = (a: HelpAudience) =>
    got.filter((x) => x.audience === a).flatMap((x) => x.value).filter((x) => !seen.has(x.ref) && seen.add(x.ref));
  const user = of("user");
  const it = of("it");
  const forIt = Math.min(it.length, Math.max(FIND_IT_ITEMS, FIND_ITEMS - user.length));
  const lines = [...user.slice(0, FIND_ITEMS - forIt), ...it.slice(0, forIt)].map((x) =>
    [x.ref, x.pageId ?? "-", line(x.name), line(x.desc), ...(x.hit ? [`절 「${line(x.hit.title)}」 = help read ${x.hit.ref}`] : [])].join("\t"),
  );
  if (lines.length === 0) return ok(HELP_NOT_FOUND);
  const text = lines.join("\n");
  if (text.length <= FIND_MAX) return ok(text);
  // 줄을 쪼개지 않는다 — 반쪽 주소를 AI 가 쓰지 않게 한다.
  const next = "help find 더 좁은 말";
  const kept: string[] = [];
  for (const l of lines) {
    if (`${[...kept, l].join("\n")}\n(잘림) 다음: ${next}`.length > FIND_MAX) break;
    kept.push(l);
  }
  return ok(withNext(kept.length > 0 ? kept.join("\n") : text, FIND_MAX, next));
}

async function card(arg: string, deps: HelpCliDeps, list: readonly HelpAudience[]): Promise<ToolOutcome> {
  const ref = refText(arg.split("#")[0]);
  const got = ref ? await each(list, (a) => deps.card(ref, a)) : [];
  if (got.length === 0) return ok(HELP_NOT_FOUND);
  for (const { audience, value } of got) deps.onRead?.({ ref: value.ref, name: line(value.name), title: null, audience });
  const first = body(got[0].value.text);
  const it = got[1]?.value;
  const max = cardMax(first);
  if (!it) return ok(clip(first, max, `help find ${line(got[0].value.name)}`));
  // 두 카드가 함께 들어가지 않으면 IT 카드는 다음 명령으로 넘긴다.
  const both = `${first}\n\n[IT 담당자용]\n${body(it.text)}`;
  return ok(both.length <= max ? both : withNext(first, max, `help card ${it.ref}`));
}

async function read(arg: string, deps: HelpCliDeps, list: readonly HelpAudience[]): Promise<ToolOutcome> {
  const ref = sectionRef(arg);
  if (!ref) return fail("절 주소가 필요합니다. help find 나 help card 에 나온 주소로 help read <화면>#<절> 을 부르세요.");
  let failed: unknown;
  for (const audience of list) {
    let s: HelpSection | null = null;
    try {
      s = await deps.section(ref, audience);
    } catch (e) {
      failed = e;
    }
    if (!s) continue;
    const name = line(s.name);
    const title = line(s.title);
    // 창은 조각 번호를 모른다 — 절까지만 기억한다.
    deps.onRead?.({ ref: (s.ref.includes("#") ? s.ref : ref).replace(/~\d+$/, ""), name, title, audience });
    // 서버가 끝에 붙인 「이어서:」 줄은 다음 명령으로 바꾼다.
    const text = s.next ? body(s.text).replace(/\n?이어서:[^\n]*$/, "").trimEnd() : body(s.text);
    const next = `help card ${ref.split("#")[0]}`;
    // 머리 줄은 답에 적을 근거 표시다. 원문을 덜어 내지 않게 상한에서 뺀다.
    return ok(`[도움말: ${name} > ${title}]\n${s.next ? withNext(text, READ_MAX, `help read ${s.next}`) : clip(text, READ_MAX, next)}`);
  }
  if (failed !== undefined) throw failed;
  return ok(HELP_NOT_FOUND);
}

/** 도움말 명령 하나. 권한이 없으면 서버를 부르지 않고, 없는 문서와 같은 문구를 준다. */
export async function runHelpCommand(verb: "find" | "card" | "read", arg: string, deps: HelpCliDeps): Promise<ToolOutcome> {
  if (!deps.access.ready) return fail("도움말 권한을 아직 확인하지 못했습니다. 잠시 뒤 다시 부르세요.");
  const list = audiencesOf(deps);
  if (list.length === 0) return ok(HELP_NOT_FOUND);
  try {
    return await { find, card, read }[verb](arg, deps, list);
  } catch (e) {
    return fail(`도움말을 가져오지 못했습니다. ${e instanceof Error ? line(e.message).slice(0, 200) : ""}`.trim());
  }
}

/** 메뉴 목록에 붙일 pageId → 한 줄 설명. 못 받거나 늦으면 빈 목록(메뉴 목록을 막지 않는다). */
export async function menuDescriptions(deps: HelpCliDeps): Promise<ReadonlyMap<string, string>> {
  const out = new Map<string, string>();
  const audience = audiencesOf(deps)[0];
  if (!audience) return out;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const late = new Promise<HelpIndexItem[]>((r) => {
      timer = setTimeout(() => r([]), INDEX_WAIT_MS);
    });
    for (const x of await Promise.race([deps.index(audience), late])) {
      if (x.pageId && x.desc && !out.has(x.pageId)) out.set(x.pageId, line(x.desc));
    }
  } catch {
    // 설명 없이 낸다.
  } finally {
    clearTimeout(timer);
  }
  return out;
}

const cite = (s: string) => s.replace(/[\s*`]/g, "").toLowerCase().replace(/：/g, ":");

/**
 * 답 글의 근거 표시 `[도움말: 이름 > 절]` 가운데 실제로 읽은 것만 고른다(답에 나온 순서).
 * 주소는 읽을 때 서버가 준 것만 쓴다 — AI 가 지어낸 주소·이름은 열리지 않는다. 절 이름이 다르면 읽은 문서까지만 연다.
 */
export function citedSources(answer: string, sources: readonly HelpSource[]): HelpSource[] {
  // 이름이 같으면 사용자 문서가 먼저다.
  const read = [...sources].sort((a, b) => Number(a.audience === "it") - Number(b.audience === "it"));
  const text = cite(answer);
  const found: { at: number; source: HelpSource }[] = [];
  const add = (at: number, source: HelpSource) => {
    if (at >= 0 && !found.some((f) => f.at === at || (f.source.ref === source.ref && f.source.audience === source.audience))) found.push({ at, source });
  };
  for (const s of read) if (s.title !== null) add(text.indexOf(cite(`[도움말: ${s.name} > ${s.title}]`)), s);
  for (const s of read) {
    const head = cite(`[도움말: ${s.name}`);
    for (let at = text.indexOf(head); at >= 0; at = text.indexOf(head, at + 1)) {
      if (!/[>\],]/.test(text[at + head.length] ?? "")) continue;
      add(at, { ...s, ref: s.ref.split("#")[0], title: null });
    }
  }
  return found.sort((a, b) => a.at - b.at).map((f) => f.source);
}

const MARK = String.raw`\[도움말\s*[:：]((?:[^\[\]\n]|\[[^\[\]\n]*\])*)\]`;
/** 근거 표시만 있는 줄(글머리·쉼표·「근거:」 포함). */
const MARK_LINE = new RegExp(String.raw`^[ \t]*(?:[-*※][ \t]+)?(?:\*\*)?(?:근거(?:\*\*)?[ \t]*[:：][ \t]*)?(?:\*\*)?(?:${MARK}[ \t,·]*)+$`);
/** 줄 끝에 붙은 근거 표시. */
const MARK_TAIL = new RegExp(String.raw`(?:[ \t]+${MARK}[ \t,·]*)+$`);

function plainLine(line: string): string {
  return line
    .replace(MARK_TAIL, "")
    .replace(new RegExp(MARK, "g"), (_, name: string) => `「${name.trim()}」`)
    // 도움말 원문의 링크 주소는 화면에서 열리지 않는다. 이름만 남긴다.
    .replace(/(?<!!)\[([^[\]\n]+)\]\((?!https?:)[\w.:/#~-]+\)/g, "「$1」")
    .replace(/」\s?\([a-z]+:[a-z]+\/\w+\)/g, "」");
}

/** 화면에 보일 답 글. 근거는 답 아래 링크로 따로 보이므로 글에서는 뺀다. 코드 블록은 그대로 둔다. */
export function displayAnswer(text: string): string {
  let fenced = false;
  const out: string[] = [];
  for (const line of text.split("\n")) {
    if (/^[ \t]*```/.test(line)) fenced = !fenced;
    else if (!fenced && MARK_LINE.test(line)) continue;
    out.push(fenced ? line : plainLine(line));
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}
