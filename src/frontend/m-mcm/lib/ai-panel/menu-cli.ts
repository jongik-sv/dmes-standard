import { menuItemPageId } from "@/lib/portal-menu-store";
import type { PortalShellMenuItem } from "@dk-oasis/shared/portal-shell-core";
import { HELP_USAGE, menuDescriptions, runHelpCommand, type HelpCliDeps } from "./help-cli";
import { RESULT_MAX, type ToolOutcome } from "./types";

export interface MenuCliDeps {
  /** 내 메뉴 트리(서버가 권한으로 거른 것). */
  items: readonly PortalShellMenuItem[];
  /** 내가 열 수 있는 화면. */
  allowed: ReadonlySet<string>;
  /** 도움말(help 명령, 목록의 한 줄 설명). */
  help: HelpCliDeps;
  /** 화면을 열고 화면 설명(JSON)을 준다. 못 열면 던진다. */
  open: (pageId: string) => Promise<string | null>;
}

interface Leaf {
  pageId: string;
  name: string;
  folder: string;
}

const USAGE = `쓸 수 있는 명령: menu list [폴더] | menu find <말> | menu open <pageId> | ${HELP_USAGE}`;
const norm = (s: string) => s.replace(/\s+/g, "").toLowerCase();
/** 메뉴 이름은 한 줄 글자로만 낸다. */
const line = (s: string) => s.replace(/\s+/g, " ").trim();

export function menuLeaves(items: readonly PortalShellMenuItem[], allowed: ReadonlySet<string>): Leaf[] {
  const out: Leaf[] = [];
  const seen = new Set<string>();
  const walk = (nodes: readonly PortalShellMenuItem[], path: string[]) => {
    for (const n of nodes) {
      const id = menuItemPageId(n);
      if (id && allowed.has(id) && !seen.has(id)) {
        seen.add(id);
        out.push({ pageId: id, name: line(n.displayText || n.name), folder: path.join(" > ") });
      }
      if (n.items?.length) walk(n.items, [...path, line(n.displayText || n.name)]);
    }
  };
  walk(items, []);
  return out;
}

const leafLine = (x: Leaf) => `${x.pageId}\t${x.folder ? `${x.folder} > ` : ""}${x.name}`;

function show(list: readonly Leaf[]): string {
  if (list.length === 0) return "(없음)";
  const lines: string[] = [];
  let size = 0;
  for (const x of list) {
    const l = leafLine(x);
    // 다 싣지 못하면 건수를 밝힌다 — AI 가 전부 봤다고 여기지 않게 한다.
    if (size + l.length > RESULT_MAX - 100) {
      lines.push(`(${list.length}개 중 ${lines.length}개만 보임. menu list 폴더 또는 menu find 로 좁히세요)`);
      break;
    }
    size += l.length + 1;
    lines.push(l);
  }
  return lines.join("\n");
}

/** 줄 끝에 한 줄 설명을 붙인 목록. 상한을 넘거나 설명이 없으면 설명 없이 낸다. */
async function showWithDesc(list: readonly Leaf[], help: HelpCliDeps): Promise<string> {
  const plain = show(list);
  if (list.length === 0) return plain;
  const desc = await menuDescriptions(help);
  const full = list.map((x) => [leafLine(x), desc.get(x.pageId)].filter(Boolean).join("\t")).join("\n");
  return desc.size > 0 && full.length <= RESULT_MAX ? full : plain;
}

const ok = (content: string, screen?: string | null): ToolOutcome => ({ content, error: false, screen });
const fail = (content: string): ToolOutcome => ({ content, error: true });

/** 메뉴·도움말 명령 한 줄을 실행한다. 정해진 여섯 가지만 안다. */
export async function runMenuCommand(command: string, deps: MenuCliDeps): Promise<ToolOutcome> {
  const m = /^\s*(?:menu\s+(list|find|open)|help\s+(find|card|read))\b\s*([\s\S]*)$/.exec(command);
  if (!m) return fail(USAGE);
  const arg = m[3].trim().replace(/^["'<]+|["'>]+$/g, "").trim();
  if (m[2]) return arg ? runHelpCommand(m[2] as "find" | "card" | "read", arg, deps.help) : fail(USAGE);
  const leaves = menuLeaves(deps.items, deps.allowed);
  if (m[1] === "list") return ok(await showWithDesc(arg ? leaves.filter((x) => norm(x.folder).includes(norm(arg))) : leaves, deps.help));
  if (!arg) return fail(USAGE);
  if (m[1] === "find") return ok(show(leaves.filter((x) => norm(`${x.folder}${x.name}${x.pageId}`).includes(norm(arg)))));
  // 모듈을 빼고 적어도(lsi/xxx, xxx) 한 화면으로 정해지면 받는다.
  const near = leaves.filter((x) => x.pageId === arg || x.pageId.endsWith(`:${arg}`) || x.pageId.endsWith(`/${arg}`));
  const target = leaves.find((x) => x.pageId === arg) ?? (near.length === 1 ? near[0] : undefined);
  if (!target) return fail(`없거나 볼 수 없는 화면입니다: ${arg.slice(0, 100)}. menu find 로 pageId 를 찾으세요.`);
  try {
    const screen = await deps.open(target.pageId);
    return { ...ok(`열었습니다: ${target.name}${screen ? "" : " (조회 조건이나 목록이 없는 화면입니다)"}`, screen), done: `열기 ${target.name}` };
  } catch (e) {
    return fail(e instanceof Error ? e.message : "화면을 열지 못했습니다.");
  }
}
