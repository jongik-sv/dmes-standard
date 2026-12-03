import { describe, expect, it, vi } from "vitest";

vi.mock("@dk-oasis/shared/portal-shell-core", () => ({ composePageName: (p: string, n: string) => `${p}${n}` }));
import type { PortalShellMenuItem } from "@dk-oasis/shared/portal-shell-core";
import { runMenuCommand, type MenuCliDeps } from "./menu-cli";

const page = (moduleId: string, componentPath: string, displayText: string) =>
  ({ id: componentPath, name: displayText, displayText, type: "page", items: [], parentId: null, expended: null, path: "/", moduleId, pageName: componentPath, componentPath }) as unknown as PortalShellMenuItem;
const dir = (displayText: string, items: PortalShellMenuItem[]) =>
  ({ id: displayText, name: displayText, displayText, type: "dir", items, parentId: null, expended: null, path: "/", moduleId: null, pageName: null }) as unknown as PortalShellMenuItem;

const ITEMS = [
  dir("부재료 관리", [page("mls", "lsi/a", "소모실적 조회"), page("mls", "lsi/b", "재고 조회")]),
  dir("기준정보", [dir("데이터", [page("mdm", "dmd/c", "항목\n편집"), page("mdm", "dmd/secret", "권한 없는 화면")])]),
];
function deps(over: Partial<MenuCliDeps> = {}): MenuCliDeps {
  return { items: ITEMS, allowed: new Set(["mls:lsi/a", "mls:lsi/b", "mdm:dmd/c"]), help: () => null, open: vi.fn(async () => '{"pageId":"x"}'), ...over };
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
    expect(await run("menu open mls:lsi/a", d)).toEqual({ content: "열었습니다: 소모실적 조회", error: false, screen: '{"pageId":"x"}' });
    expect(d.open).toHaveBeenCalledWith("mls:lsi/a");
    expect((await run("menu open <mls:lsi/a>", d)).error).toBe(false);
  });

  it("없는 화면·권한 없는 화면·실패는 오류이고 열지 않는다", async () => {
    const d = deps();
    for (const id of ["zz:zz/zz", "mdm:dmd/secret", "소모실적 조회", "javascript:alert(1)"]) expect((await run(`menu open ${id}`, d)).error).toBe(true);
    expect(d.open).not.toHaveBeenCalled();
    expect(await run("menu open mls:lsi/a", deps({ open: async () => Promise.reject(new Error("10초")) }))).toEqual({ content: "10초", error: true });
  });

  it("help 는 등록된 글만", async () => {
    expect((await run("menu help mls:lsi/a")).content).toBe("등록된 설명이 없습니다.");
    expect((await run("menu help mls:lsi/a", deps({ help: () => "설명" }))).content).toBe("설명");
    expect((await run("menu help mdm:dmd/secret", deps({ help: () => "설명" }))).error).toBe(true);
  });

  it("모르는 명령은 쓰는 법을 알린다", async () => {
    for (const c of ["", "list", "menu", "menu delete x", "menu listx", "menu open", "menu find  ", "rm -rf /"]) {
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
