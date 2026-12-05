import { describe, expect, it, vi } from "vitest";

vi.mock("@dk-oasis/shared/portal-shell", () => ({ canDoButton: () => false, useUserButtonRbac: () => ({ rows: [], isLoading: true, isSysadmin: false, userId: "" }) }));
vi.mock("@dk-oasis/shared/portal-shell-core", () => ({ composePageName: (p: string, n: string) => `${p}${n}` }));
import type { PortalShellMenuItem } from "@dk-oasis/shared/portal-shell-core";
import { HELP_NOT_FOUND, type HelpFindItem, type HelpIndexItem } from "@/lib/help/help-doc";
import { citedSources, displayAnswer, type HelpCliDeps, type HelpSource } from "./help-cli";
import { runMenuCommand, type MenuCliDeps } from "./menu-cli";
import { SCREEN_MARKER } from "./types";

const page = (moduleId: string, componentPath: string, displayText: string) =>
  ({ id: componentPath, name: displayText, displayText, type: "page", items: [], parentId: null, expended: null, path: "/", moduleId, pageName: componentPath, componentPath }) as unknown as PortalShellMenuItem;
const dir = (displayText: string, items: PortalShellMenuItem[]) =>
  ({ id: displayText, name: displayText, displayText, type: "dir", items, parentId: null, expended: null, path: "/", moduleId: null, pageName: null }) as unknown as PortalShellMenuItem;

const ITEMS = [
  dir("부재료 관리", [page("mls", "lsi/a", "소모실적 조회"), page("mls", "lsi/b", "재고 조회")]),
  dir("기준정보", [dir("데이터", [page("mdm", "dmd/c", "항목\n편집"), page("mdm", "dmd/secret", "권한 없는 화면")])]),
];
const USER = { ready: true, read: true, readIt: false };
const BOTH = { ready: true, read: true, readIt: true };
function helpDeps(over: Partial<HelpCliDeps> = {}): HelpCliDeps {
  return { access: USER, index: vi.fn(async () => []), find: vi.fn(async () => []), card: vi.fn(async () => null), section: vi.fn(async () => null), ...over };
}
function deps(over: Partial<MenuCliDeps> = {}): MenuCliDeps {
  return { items: ITEMS, allowed: new Set(["mls:lsi/a", "mls:lsi/b", "mdm:dmd/c"]), help: helpDeps({ access: { ready: true, read: false, readIt: false } }), open: vi.fn(async () => '{"pageId":"x"}'), ...over };
}
const run = (cmd: string, d = deps()) => runMenuCommand(cmd, d);

describe("menu_cli", () => {
  it("list 는 폴더와 이름을 내고 권한 없는 화면은 뺀다. 줄바꿈이 든 이름은 한 줄", async () => {
    const r = await run("menu list");
    expect(r).toEqual({ content: "mls:lsi/a\t부재료 관리 > 소모실적 조회\nmls:lsi/b\t부재료 관리 > 재고 조회\nmdm:dmd/c\t기준정보 > 데이터 > 항목 편집", error: false, screen: undefined });
    expect((await run("menu list 부재료")).content.split("\n")).toHaveLength(2);
    expect((await run("menu list 없는폴더")).content).toBe("(없음)");
  });

  it("find 는 빈칸을 무시하고 폴더 이름도 본다", async () => {
    expect((await run("menu find 소모 실적")).content).toContain("mls:lsi/a");
    expect((await run('menu find "기준정보"')).content).toContain("mdm:dmd/c");
    expect((await run("menu find 없음없음")).content).toBe("(없음)");
  });

  it("open 은 화면 설명을 함께 준다", async () => {
    const d = deps();
    expect(await run("menu open mls:lsi/a", d)).toEqual({ content: "열었습니다: 소모실적 조회", error: false, screen: '{"pageId":"x"}', done: "열기 소모실적 조회" });
    expect(d.open).toHaveBeenCalledWith("mls:lsi/a");
    expect((await run("menu open <mls:lsi/a>", d)).error).toBe(false);
  });

  it("없는 화면·권한 없는 화면·실패는 오류이고 열지 않는다", async () => {
    const d = deps();
    for (const id of ["zz:zz/zz", "mdm:dmd/secret", "소모실적 조회", "javascript:alert(1)"]) expect((await run(`menu open ${id}`, d)).error).toBe(true);
    expect(d.open).not.toHaveBeenCalled();
    expect(await run("menu open mls:lsi/a", deps({ open: async () => Promise.reject(new Error("10초")) }))).toEqual({ content: "10초", error: true });
  });

  it("모르는 명령은 쓰는 법을 알린다", async () => {
    for (const c of ["", "list", "menu", "menu delete x", "menu listx", "menu open", "menu find  ", "menu help mls:lsi/a", "help", "help list", "help find ", "help card", "help read <>", "helpfind x", "rm -rf /"]) {
      const r = await run(c);
      expect([c, r.error, r.content.startsWith("쓸 수 있는 명령")]).toEqual([c, true, true]);
    }
  });

  it("메뉴가 많으면 자르고 건수를 밝힌다", async () => {
    const many = Array.from({ length: 400 }, (_, i) => page("m", `g/p${i}`, `아주 긴 화면 이름 ${i}`));
    const r = await run("menu list", deps({ items: many, allowed: new Set(many.map((_, i) => `m:g/p${i}`)) }));
    expect(r.content.length).toBeLessThan(4_000);
    expect(r.content).toMatch(/\(400개 중 \d+개만 보임/);
  });
});

describe("menu list 의 한 줄 설명", () => {
  const index = (desc: string) => async () => ITEMS_INDEX.map((x) => ({ ...x, desc }));
  const ITEMS_INDEX: HelpIndexItem[] = ["mls:lsi/a", "mdm:dmd/secret"].map((pageId) => ({ ref: pageId, objectId: pageId, pageId, name: "n", desc: "", group: "g", type: "screen", keywords: [] }));

  it("설명이 있는 줄 끝에만 탭으로 붙인다. 사용자 문서 목록만 한 번 본다", async () => {
    const help = helpDeps({ access: BOTH, index: vi.fn(index("쓴 실적을\n봅니다")) });
    const r = await run("menu list", deps({ help }));
    expect(r.content.split("\n")).toEqual(["mls:lsi/a\t부재료 관리 > 소모실적 조회\t쓴 실적을 봅니다", "mls:lsi/b\t부재료 관리 > 재고 조회", "mdm:dmd/c\t기준정보 > 데이터 > 항목 편집"]);
    expect(help.index).toHaveBeenCalledTimes(1);
    expect(help.index).toHaveBeenCalledWith("user");
    expect((await run("menu find 소모", deps({ help }))).content).not.toContain("봅니다");
  });

  it("4,000자를 넘으면 설명을 뺀다", async () => {
    const r = await run("menu list", deps({ help: helpDeps({ index: index("가".repeat(4_000)) }) }));
    expect(r.content.split("\n")[0]).toBe("mls:lsi/a\t부재료 관리 > 소모실적 조회");
  });

  it("권한이 없거나 실패해도 목록을 낸다", async () => {
    const help = helpDeps({ access: { ...USER, read: false } });
    expect((await run("menu list", deps({ help }))).content).toContain("소모실적 조회");
    expect(help.index).not.toHaveBeenCalled();
    const bad = helpDeps({ index: () => Promise.reject(new Error("403")) });
    expect(await run("menu list", deps({ help: bad }))).toMatchObject({ error: false, content: expect.stringContaining("소모실적 조회") });
  });

  it("서버가 늦으면 기다리지 않는다", async () => {
    vi.useFakeTimers();
    try {
      const p = run("menu list", deps({ help: helpDeps({ index: () => new Promise(() => {}) }) }));
      await vi.advanceTimersByTimeAsync(5_000);
      expect((await p).content).toContain("소모실적 조회");
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("help 명령", () => {
  const item = (ref: string, over: Partial<HelpFindItem> = {}): HelpFindItem => ({ ref, pageId: `m:g/${ref}`, name: `이름 ${ref}`, desc: "설명", hit: null, ...over });
  const help = (cmd: string, over: Partial<HelpCliDeps> = {}) => {
    const d = helpDeps(over);
    return run(cmd, deps({ help: d })).then((r) => ({ ...r, d }));
  };

  it("권한이 없으면 부르지 않고 없는 문서와 같은 문구, 확인 전이면 오류", async () => {
    for (const cmd of ["help find 말", "help card a", "help read a#b"]) {
      const none = await help(cmd, { access: { ready: true, read: false, readIt: false } });
      expect(none).toMatchObject({ content: HELP_NOT_FOUND, error: false });
      for (const f of [none.d.find, none.d.card, none.d.section]) expect(f).not.toHaveBeenCalled();
      expect((await help(cmd, { access: { ready: false, read: true, readIt: true } })).error).toBe(true);
      expect(await help(cmd)).toMatchObject({ content: HELP_NOT_FOUND, error: false });
    }
  });

  it("서버 실패(403 등)는 짧은 오류", async () => {
    const bad = () => Promise.reject(new Error(`권한이\n없습니다.${"x".repeat(500)}`));
    for (const cmd of ["help find 말", "help card a", "help read a#b"]) {
      const r = await help(cmd, { find: bad, card: bad, section: bad });
      expect(r.error).toBe(true);
      expect(r.content.startsWith("도움말을 가져오지 못했습니다. 권한이 없습니다.")).toBe(true);
      expect(r.content.length).toBeLessThan(250);
    }
  });

  it("find 는 독자별로 불러 사용자 먼저 합치고 겹친 것을 뺀다. 5개까지이고 IT 몫을 남긴다", async () => {
    const find = vi.fn(async (_q: string, a: string) => (a === "user" ? ["a", "b", "c", "d", "e"] : ["a/it", "a", "b/it", "c/it"]).map((x) => item(x)));
    const r = await help("help find 여러 값", { access: BOTH, find });
    expect(find.mock.calls).toEqual([["여러 값", "user"], ["여러 값", "it"]]);
    expect(r.content.split("\n").map((l) => l.split("\t")[0])).toEqual(["a", "b", "c", "a/it", "b/it"]);
    expect((await help("help find 말", { find })).content.split("\n")).toHaveLength(5);
    expect(find.mock.calls.slice(2)).toEqual([["말", "user"]]);
  });

  it("find 줄에 pageId·이름·설명·맞은 절이 있고, 한쪽이 실패하면 얻은 것만 낸다", async () => {
    const find = async (_q: string, a: string) => {
      if (a === "it") throw new Error("x");
      return [item("ruleEdit", { desc: "룰을\n고침", hit: { ref: "ruleEdit#연산자", title: "연산자" } }), item("widget:w", { pageId: null })];
    };
    const r = await help("help find 말", { access: BOTH, find });
    expect(r.content).toBe("ruleEdit\tm:g/ruleEdit\t이름 ruleEdit\t룰을 고침\t절 「연산자」 = help read ruleEdit#연산자\nwidget:w\t-\t이름 widget:w\t설명");
  });

  it("find 는 1,000자에서 줄 단위로 자르고 다음 명령을 적는다", async () => {
    const find = async () => Array.from({ length: 5 }, (_, i) => item(`r${i}`, { desc: "가".repeat(280) }));
    const r = await help("help find 말", { find });
    expect(r.content.length).toBeLessThanOrEqual(1_000);
    expect(r.content.split("\n").at(-1)).toBe("(잘림) 다음: help find 더 좁은 말");
    expect(r.content.split("\n").slice(0, -1).every((l) => l.endsWith("가"))).toBe(true);
    const one = await help("help find 말", { find: async () => [item("r", { desc: "가".repeat(2_000) })] });
    expect(one.content.length).toBeLessThanOrEqual(1_000);
    expect(one.content).toContain("(잘림)");
  });

  it("card 는 OBJECT_ID·pageId·따옴표·꺾쇠를 받고 1,000자에서 자른다", async () => {
    for (const arg of ["ruleEdit", "mdm:dme/ruleEdit", '"ruleEdit"', "<ruleEdit>", "<mdm:dme/ruleEdit>", "ruleEdit#연산자"]) {
      const card = vi.fn(async (ref: string) => ({ ref: "ruleEdit", name: "룰 화면", pageId: "p", text: `글 ${ref}` }));
      const r = await help(`help card ${arg}`, { card });
      expect(r.content).toBe(`글 ${arg.includes("mdm:") ? "mdm:dme/ruleEdit" : "ruleEdit"}`);
    }
    const r = await help("help card a", { card: async () => ({ ref: "a", name: "가", pageId: null, text: "글".repeat(3_000) }) });
    expect(r.content).toHaveLength(1_000);
    expect(r.content.endsWith("(잘림) 다음: help find 가")).toBe(true);
  });

  it("card 는 두 독자를 합친다. 함께 들어가지 않으면 IT 카드는 다음 명령", async () => {
    const card = (n: number) => async (_r: string, a: string) => ({ ref: a === "it" ? "a/it.gen" : "a", name: "가", pageId: null, text: (a === "it" ? "나" : "글").repeat(n) });
    expect((await help("help card a", { access: BOTH, card: card(3) })).content).toBe("글글글\n\n[IT 담당자용]\n나나나");
    const long = (await help("help card a", { access: BOTH, card: card(600) })).content;
    expect(long).toBe(`${"글".repeat(600)}\n(잘림) 다음: help card a/it.gen`);
    const only = await help("help card a", { access: BOTH, card: async (r, a) => (a === "it" ? card(2)(r, a) : null) });
    expect(only.content).toBe("나나");
  });

  it("read 는 절 주소를 맞춰 부르고 첫 줄에 근거 표시를 준다", async () => {
    const reads: HelpSource[] = [];
    const section = vi.fn(async (ref: string) => ({ ref, name: "룰 화면", title: "연산자 한눈에 보기", text: "본문", next: null }));
    for (const arg of ["ruleEdit#연산자-한눈에-보기", "ruleEdit#연산자 한눈에 보기", "<ruleEdit>#<연산자 「한눈에」 보기>", '"ruleEdit#연산자-한눈에-보기"']) {
      const r = await help(`help read ${arg}`, { section, onRead: (s) => reads.push(s) });
      expect(r.content).toBe("[도움말: 룰 화면 > 연산자 한눈에 보기]\n본문");
      expect(section).toHaveBeenLastCalledWith("ruleEdit#연산자-한눈에-보기", "user");
    }
    await help("help read ruleEdit/user-operator#가~2", { section, onRead: (s) => reads.push(s) });
    expect(section).toHaveBeenLastCalledWith("ruleEdit/user-operator#가~2", "user");
    expect(reads[0]).toEqual({ ref: "ruleEdit#연산자-한눈에-보기", name: "룰 화면", title: "연산자 한눈에 보기", audience: "user" });
    expect(reads.at(-1)?.ref).toBe("ruleEdit/user-operator#가");
    for (const bad of ["ruleEdit", "#절", "ruleEdit#", "ruleEdit#「」"]) expect((await help(`help read ${bad}`, { section })).error).toBe(true);
  });

  it("read 는 사용자 문서가 없으면 IT 문서를 본다. 있으면 IT 를 부르지 않는다", async () => {
    const section = vi.fn(async (ref: string, a: string) => (a === "it" ? { ref, name: "n", title: "t", text: "IT", next: null } : null));
    expect((await help("help read a#b", { access: BOTH, section })).content).toContain("IT");
    expect(section).toHaveBeenCalledTimes(2);
    const both = vi.fn(async (ref: string) => ({ ref, name: "n", title: "t", text: "사용자", next: null }));
    await help("help read a#b", { access: BOTH, section: both });
    expect(both).toHaveBeenCalledTimes(1);
    const half = async (_r: string, a: string) => {
      if (a === "user") throw new Error("서버");
      return null;
    };
    expect((await help("help read a#b", { access: BOTH, section: half })).error).toBe(true);
  });

  it("read 원문은 2,000자까지. 이어지는 절이면 다음 명령을 적고 서버의 이어서 줄은 바꾼다", async () => {
    const at = (text: string, next: string | null) => help("help read a#b", { section: async (ref) => ({ ref, name: "n", title: "t", text, next }) });
    const part = (await at(`본문\n이어서: a#b~2`, "a#b~2")).content;
    expect(part).toBe("[도움말: n > t]\n본문\n(잘림) 다음: help read a#b~2");
    const long = (await at("가".repeat(5_000), null)).content.split("\n");
    expect(long.slice(1).join("\n")).toHaveLength(2_000);
    expect(long.at(-1)).toBe("(잘림) 다음: help card a");
  });

  it("도움말 글 속의 화면 설명 표시는 바꾼다", async () => {
    const r = await help("help read a#b", { section: async (ref) => ({ ref, name: "n", title: "t", text: `앞${SCREEN_MARKER}{"x":1}`, next: null }) });
    expect(r.content).not.toContain(SCREEN_MARKER);
    expect(r.content).toContain('{"x":1}');
  });
});

describe("보일 답 글", () => {
  it("근거 표시 줄과 줄 끝 근거를 뺀다", () => {
    expect(displayAnswer("저장하세요. [도움말: 룰 화면 > [저장] 하기]\n\n[도움말: 가 > 나], [도움말: 다]\n")).toBe("저장하세요.");
    expect(displayAnswer("답\n- 근거: [도움말: 가]")).toBe("답");
  });
  it("문장 안 근거와 주소는 이름만 남긴다", () => {
    expect(displayAnswer("[도움말: 룰 화면]을 보세요")).toBe("「룰 화면」을 보세요");
    expect(displayAnswer("[권한 작업대](commPermBench)와 [저장](버튼) 「사용자 관리」(mcm:csa/commUserMng) 화면")).toBe("「권한 작업대」와 [저장](버튼) 「사용자 관리」 화면");
    expect(displayAnswer("[누리집](https://a.b/c) [저장]")).toBe("[누리집](https://a.b/c) [저장]");
  });
  it("코드 블록은 그대로 둔다", () => {
    const code = "```\n[도움말: 가]\n[a](b)\n```";
    expect(displayAnswer(code)).toBe(code);
  });
});

describe("근거 표시", () => {
  const read: HelpSource[] = [
    { ref: "a/it.gen", name: "룰 화면", title: null, audience: "it" },
    { ref: "a", name: "룰 화면", title: null, audience: "user" },
    { ref: "a#연산자", name: "룰 화면", title: "[연산자] `IN` 보기", audience: "user" },
    { ref: "b#절", name: "룰", title: "절", audience: "user" },
  ];
  const refs = (t: string) => citedSources(t, read).map((s) => s.ref);

  it("읽은 절만 주소가 된다", () => {
    expect(refs("답 [도움말: 룰 > 절]\n[도움말: 룰 화면 > [연산자] IN 보기]")).toEqual(["b#절", "a#연산자"]);
    expect(refs("답 **[도움말：룰>절]**")).toEqual(["b#절"]);
  });

  it("절 이름이 다르면 읽은 문서까지만, 같은 이름이면 사용자 문서", () => {
    expect(citedSources("[도움말: 룰 화면 > 지어낸 절]", read)).toEqual([{ ref: "a", name: "룰 화면", title: null, audience: "user" }]);
    expect(refs("[도움말: 룰 화면]")).toEqual(["a"]);
  });

  it("읽지 않은 것·주소만 적은 것·표시가 아닌 글은 열지 않는다", () => {
    for (const t of ["[도움말: 사용자 관리 > 등록]", "[도움말: a#연산자]", "[도움말: 룰렛 > 절]", "룰 화면 > 절", ""]) expect(refs(t)).toEqual([]);
    expect(citedSources("[도움말: 룰 > 절]", [])).toEqual([]);
  });
});
