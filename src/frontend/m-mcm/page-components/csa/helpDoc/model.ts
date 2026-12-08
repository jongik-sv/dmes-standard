/**
 * helpDoc 화면의 순수 함수 — 목록 줄 만들기, 메뉴 이름 덮어쓰기, 묶기, 절 찾기, 늦은 응답 버리기.
 */
import type { HelpAudience, HelpDocument, HelpFindItem, HelpIndexItem } from "@/lib/help/help-doc";
import { splitHelpRef } from "@/lib/help/help-links";
import { menuItemPageId } from "@/lib/portal-menu-store";
import type { PortalShellMenuItem } from "@dk-oasis/shared/portal-shell-core";

export const ALL_GROUP = "전체";
/** 업무 묶음 순서. 여기 없는 모듈은 「물류」 뒤에 서버 순서대로 온다. */
const GROUP_HEAD = ["공통관리", "마루 MDM", "물류"];
const GROUP_TAIL = ["위젯", "업무 흐름"];

/** 지금 고른 문서. n 은 같은 절을 다시 눌러도 움직이게 하는 번호다. */
export interface HelpSelection {
  /** 절(`#`)을 포함할 수 있는 주소. */
  ref: string;
  audience: HelpAudience;
  n: number;
  /** 「사용자/IT 담당자」를 바꿔 따라온 선택 — 그쪽 문서가 없어도 오류로 보이지 않게 한다. */
  follow?: boolean;
}

/** 왼쪽 목록 한 줄. */
export interface HelpRow {
  key: string;
  base: string;
  /** 절을 뺀 문서 주소(선택 표시용). */
  docRef: string;
  /** 눌렀을 때 여는 주소 — 찾은 절이 있으면 그 절이다. */
  openRef: string;
  name: string;
  desc: string;
  group: string;
  hitTitle: string | null;
  /** 화면 하나를 대표하는 줄 — 선택 표시를 화면 단위로 맞춘다. 문서별 줄(IT 찾기 결과)은 false. */
  whole: boolean;
}

export interface HelpRowSection {
  key: string;
  /** 비면 제목 줄 없이 줄만 보인다(찾기 결과·맨 위 고정 줄). */
  title: string;
  rows: HelpRow[];
  /** 화면 읽기용 이름 — 제목이 없을 때 쓴다. */
  label?: string;
}

/** 묶음 폴더보다 위에 고정해 보이는 문서 — 담당자 목록. */
export const PINNED_BASES: readonly string[] = ["flow:contacts"];
export const PINNED_SECTION = "pinned";

/* ── 주소 ── */

/** 절(`#…`)을 뺀 문서 주소. */
export const docRefOf = (ref: string): string => splitHelpRef(ref).ref;

/** 절 주소. 없으면 null. */
export const slugOf = (ref: string): string | null => splitHelpRef(ref).slug;

/** 화면·위젯·업무 흐름을 가리키는 앞부분. */
export const baseOf = (ref: string): string => docRefOf(ref).split("/", 1)[0];

/* ── 이름 ── */

/** pageId → 메뉴 이름. 메뉴를 받기 전이면 빈 표. */
export function menuNamesOf(items: readonly PortalShellMenuItem[] | null): Map<string, string> {
  const out = new Map<string, string>();
  const walk = (nodes: readonly PortalShellMenuItem[]) => {
    for (const n of nodes) {
      const id = menuItemPageId(n);
      const name = (n.displayText || n.name || "").trim();
      if (id && name && !out.has(id)) out.set(id, name);
      if (n.items?.length) walk(n.items);
    }
  };
  walk(items ?? []);
  return out;
}

/** 화면·위젯·업무 흐름 하나의 정보(목록에서 모음). */
export interface HelpSubject {
  name: string;
  desc: string;
  keywords: string[];
  pageId: string | null;
  group: string;
}

/**
 * base → 이름·설명. 이름은 메뉴 이름, 사용자 목록의 이름, OBJECT_ID 순으로 정한다.
 * IT 목록의 이름은 문서 이름이라 화면 이름으로 쓰지 않는다.
 */
export function subjectsOf(
  userItems: readonly HelpIndexItem[],
  itItems: readonly HelpIndexItem[],
  menuNames: ReadonlyMap<string, string>,
): Map<string, HelpSubject> {
  const out = new Map<string, HelpSubject>();
  const add = (x: HelpIndexItem, name: string, desc: string, keywords: string[]) => {
    const base = baseOf(x.ref);
    if (out.has(base)) return;
    out.set(base, { name: (x.pageId && menuNames.get(x.pageId)) || name, desc, keywords, pageId: x.pageId, group: x.group });
  };
  for (const x of userItems) add(x, x.name, x.desc, x.keywords ?? []);
  for (const x of itItems) add(x, x.objectId || baseOf(x.ref), "", []);
  return out;
}

/* ── 목록 ── */

const isGenRef = (ref: string): boolean => /\.gen$/.test(docRefOf(ref));

/**
 * 목록 줄 — 화면마다 한 줄. 화면의 문서가 여럿이면(IT 의 it.md·it.gen.md 등) 연 뒤 탭으로 고른다.
 * 대표 문서는 사람이 쓴 문서가 먼저다. 이름은 화면 이름, 설명은 대표 문서의 설명이다.
 */
export function indexRows(items: readonly HelpIndexItem[], _audience: HelpAudience, subjects: ReadonlyMap<string, HelpSubject>): HelpRow[] {
  const lead = new Map<string, HelpIndexItem>();
  for (const x of items) {
    const base = baseOf(x.ref);
    const cur = lead.get(base);
    if (!cur || (isGenRef(cur.ref) && !isGenRef(x.ref))) lead.set(base, x);
  }
  return [...lead.entries()].map(([base, x]) => {
    const name = subjects.get(base)?.name || x.name;
    return { key: base, base, docRef: docRefOf(x.ref), openRef: x.ref, name: name || base, desc: x.desc, group: x.group, hitTitle: null, whole: true };
  });
}

/** 찾은 줄. 순서는 서버 점수 그대로다. 묶음은 목록에서 같은 화면을 찾아 정한다. */
export function findRows(items: readonly HelpFindItem[], audience: HelpAudience, subjects: ReadonlyMap<string, HelpSubject>): HelpRow[] {
  return items.map((x) => {
    const base = baseOf(x.ref);
    const s = subjects.get(base);
    const screen = s?.name || x.name || base;
    const name = audience === "user" || !x.name || x.name === screen ? screen : `${screen} · ${x.name}`;
    return { key: x.ref, base, docRef: docRefOf(x.ref), openRef: x.hit?.ref ?? x.ref, name, desc: x.desc, group: s?.group ?? "", hitTitle: x.hit?.title ?? null, whole: audience === "user" };
  });
}

const groupRank = (name: string): number => {
  const head = GROUP_HEAD.indexOf(name);
  if (head >= 0) return head;
  const tail = GROUP_TAIL.indexOf(name);
  return tail >= 0 ? 1000 + tail : 500;
};

/** 목록에 있는 묶음(순서대로). 「전체」가 맨 앞이다. */
export function groupNames(items: readonly HelpIndexItem[]): string[] {
  const seen = [...new Set(items.map((x) => x.group).filter(Boolean))];
  return [ALL_GROUP, ...seen.sort((a, b) => groupRank(a) - groupRank(b))];
}

export const filterByGroup = (rows: readonly HelpRow[], group: string): HelpRow[] =>
  group === ALL_GROUP ? [...rows] : rows.filter((r) => r.group === group);

function bucket(rows: readonly HelpRow[], keyOf: (r: HelpRow) => string, titleOf: (key: string) => string): HelpRowSection[] {
  const map = new Map<string, HelpRowSection>();
  for (const r of rows) {
    const key = keyOf(r);
    const s = map.get(key) ?? { key, title: titleOf(key), rows: [] };
    s.rows.push(r);
    map.set(key, s);
  }
  return [...map.values()];
}

/** 묶은 목록 — 업무별(업무 순서를 지킨다). 사용자·IT 같다. */
export function rowSections(rows: readonly HelpRow[], _audience: HelpAudience, _subjects: ReadonlyMap<string, HelpSubject>): HelpRowSection[] {
  const pinned = PINNED_BASES.flatMap((b) => rows.filter((r) => r.base === b));
  const rest = rows.filter((r) => !PINNED_BASES.includes(r.base));
  const sorted = rest.map((r, i) => ({ r, i })).sort((a, b) => groupRank(a.r.group) - groupRank(b.r.group) || a.i - b.i).map((x) => x.r);
  const top: HelpRowSection[] = pinned.length ? [{ key: PINNED_SECTION, title: "", label: "자주 찾는 도움말", rows: pinned }] : [];
  return [...top, ...bucket(sorted, (r) => r.group, (group) => group)];
}

/** 화면 줄은 화면으로, 문서별 줄(IT 찾기 결과)은 문서로 맞춘다. docRef 는 서버가 돌려준 정식 주소다. */
export const isRowSelected = (row: HelpRow, _audience: HelpAudience, docRef: string | null): boolean =>
  docRef !== null && (row.whole ? row.base === baseOf(docRef) : row.docRef === docRef);

/* ── 문서 ── */

/**
 * 문서 보기에 넣을 글 — 생성 파일의 첫 주석과 맨 앞 문서 제목(#) 줄을 뺀다(제목은 화면이 따로 보인다).
 * 문서 보기의 skipTitle 은 제목 뒤 머리글까지 함께 빼서 쓰지 않는다.
 */
export const viewText = (text: string): string =>
  text
    .replace(/^\uFEFF?\s*<!--[\s\S]*?-->[ \t]*\n?/, "")
    .replace(/^\s*#[ \t]+[^\n]*(?:\n|$)/, "");

/** 제목 글자 비교용 — 서식 기호 차이를 없앤다. */
export const titleKey = (title: string): string =>
  title.replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").normalize("NFC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/**
 * 절 주소 → 문서 안 제목의 자리. 같은 제목이 여럿이면 뒤에서 몇 번째인지로 찾는다.
 * (제목 앞 글이 만드는 「개요」 절은 문서에 제목이 없어, 앞에서 세면 하나씩 밀린다.)
 */
export function sectionTarget(sections: HelpDocument["sections"], slug: string | null): { key: string; level: number; fromEnd: number } | null {
  if (!slug) return null;
  const at = sections.findIndex((s) => slugOf(s.ref) === slug);
  if (at < 0) return null;
  const { title, level } = sections[at];
  const key = titleKey(title);
  const fromEnd = sections.slice(at + 1).filter((s) => s.level === level && titleKey(s.title) === key).length;
  return { key, level, fromEnd };
}

/* ── 늦은 응답 ── */

/** load 를 시작하고 그만두는 함수를 돌려준다. 그만둔 뒤 온 응답·실패는 버린다. */
export function startLoad<T>(load: (signal: AbortSignal) => Promise<T>, onDone: (data: T) => void, onFail: (message: string) => void): () => void {
  const run = new AbortController();
  load(run.signal).then(
    (data) => {
      if (!run.signal.aborted) onDone(data);
    },
    (e: unknown) => {
      if (!run.signal.aborted) onFail(e instanceof Error && e.message ? e.message : "도움말을 불러오지 못했습니다.");
    },
  );
  return () => run.abort();
}
