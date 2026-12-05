/** @vitest-environment happy-dom */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { DmesUiProvider } from "@dk-oasis/shared/ui-provider";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  access: { ready: true, read: true, readIt: false, userId: "u1" },
  index: vi.fn(),
  find: vi.fn(),
  doc: vi.fn(),
  opened: [] as string[],
}));
vi.mock("@/lib/help/help-doc", () => ({
  HELP_NOT_FOUND: "없는 도움말",
  useHelpAccess: () => h.access,
  fetchHelpIndex: h.index,
  findHelp: h.find,
  loadHelpDoc: h.doc,
}));
vi.mock("@/lib/portal-menu-store", () => {
  const ids = new Set(["mdm:dme/ruleEdit"]);
  return { usePortalMenuItems: () => null, usePortalMenuPageIds: () => ids, menuItemPageId: () => null };
});
vi.mock("@dk-oasis/shared/widget", () => ({ openPortalPage: (p: string) => h.opened.push(p) }));
import HelpDocPage from "./page";

const idx = (ref: string, name: string, pageId: string | null) => ({ ref, objectId: ref, pageId, name, desc: `${name} 설명`, group: "마루 MDM", type: "screen", keywords: [] });
const doc = (ref: string, text: string, pageId: string | null = null, docs = [{ ref, name: ref }]) => ({ ref, name: ref, pageId, text, docs, sections: [{ ref: `${ref}#저장`, title: "저장", level: 2 }] });
const USER = [idx("ruleEdit", "룰 화면", "mdm:dme/ruleEdit"), idx("ruleMng", "룰", "mdm:dme/ruleMng")];

let root: Root;
let el: HTMLElement;
const wait = (ms = 0) => act(async () => void (await new Promise((r) => setTimeout(r, ms))));
const q = (id: string) => el.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const click = (id: string) => act(async () => q(id)!.click());
const input = () => (q("help-query")!.matches("input") ? q("help-query") : q("help-query")!.querySelector("input")) as HTMLInputElement;
const type = (v: string) =>
  act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input(), v);
    input().dispatchEvent(new Event("input", { bubbles: true }));
  });
async function draw() {
  await act(async () => root.render(createElement(DmesUiProvider, null as never, createElement(HelpDocPage))));
  await wait();
}

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  Object.assign(h.access, { ready: true, read: true, readIt: false });
  h.opened.length = 0;
  h.index.mockReset().mockImplementation(async (a: string) => (a === "user" ? USER : [idx("ruleEdit/it.gen", "구조", "mdm:dme/ruleEdit")]));
  h.find.mockReset().mockResolvedValue([]);
  h.doc.mockReset().mockImplementation(async (ref: string) => doc(ref, `# ${ref}\n\n머리글 ${ref}\n\n## 저장\n본문 ${ref}`));
  // PageLayout 의 사용자 확인 요청이 밖으로 나가지 않게 한다.
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 401 })));
  Element.prototype.scrollTo = () => {};
  el = document.createElement("div");
  document.body.append(el);
  root = createRoot(el);
});
afterEach(async () => {
  await act(async () => root.unmount());
  el.remove();
  vi.unstubAllGlobals();
});

describe("helpDoc 화면", () => {
  it("권한 확인이 끝나기 전과 권한이 없을 때는 서버를 부르지 않는다", async () => {
    h.access.ready = false;
    await draw();
    h.access.ready = true;
    h.access.read = false;
    await draw();
    expect(q("help-denied")).not.toBeNull();
    expect(h.index).not.toHaveBeenCalled();
  });

  it("readIt 만 있으면 IT 목록으로 시작하고 고르기를 숨긴다", async () => {
    Object.assign(h.access, { read: false, readIt: true });
    await draw();
    expect(h.index.mock.calls.map((c) => c[0])).toEqual(["it"]);
    expect(q("help-audience")).toBeNull();
    expect(q("help-row-ruleEdit/it.gen")).not.toBeNull();
  });

  it("업무 묶음 제목을 누르면 접고, 다시 누르면 펼친다", async () => {
    await draw();
    const sec = document.querySelector<HTMLButtonElement>(".hd-sec__btn")!;
    const list = () => sec.closest("section")!.querySelector("ul")!;
    expect(sec.getAttribute("aria-expanded")).toBe("true");
    await act(async () => sec.click());
    expect(sec.getAttribute("aria-expanded")).toBe("false");
    expect(list().hidden).toBe(true);
    await act(async () => sec.click());
    expect(list().hidden).toBe(false);
  });

  it("read 만 있으면 사용자 목록만 부른다", async () => {
    await draw();
    expect(h.index.mock.calls.map((c) => c[0])).toEqual(["user"]);
    expect(q("help-audience")).toBeNull();
  });

  it("문서를 열고, 메뉴에 있는 화면만 [화면 열기] 를 보인다", async () => {
    h.doc.mockImplementation(async (ref: string) => doc(ref, `본문 ${ref}`, `mdm:dme/${ref}`));
    await draw();
    await click("help-row-ruleEdit");
    await wait();
    expect(q("help-doc-title")!.textContent).toBe("룰 화면");
    expect(q("help-row-ruleEdit")!.getAttribute("aria-current")).toBe("true");
    await click("help-open-page");
    expect(h.opened).toEqual(["mdm:dme/ruleEdit"]);
    await click("help-row-ruleMng");
    await wait();
    expect(q("help-open-page")).toBeNull();
  });

  it("늦게 온 앞 문서가 새 문서를 덮지 않는다", async () => {
    const late: Record<string, (v: unknown) => void> = {};
    h.doc.mockImplementation((ref: string) => new Promise((r) => (late[ref] = r)));
    await draw();
    await click("help-row-ruleEdit");
    await click("help-row-ruleMng");
    await act(async () => late.ruleMng(doc("ruleMng", "새 문서")));
    await act(async () => late.ruleEdit(doc("ruleEdit", "옛 문서")));
    await wait();
    expect(el.textContent).toContain("새 문서");
    expect(el.textContent).not.toContain("옛 문서");
  });

  it("잠시 멈추면 찾고 Enter 는 바로 찾는다. 앞 찾기는 멈추고, 비우면 목록으로 돌아간다", async () => {
    let first: AbortSignal | undefined;
    h.find.mockImplementation((_q: string, _a: string, s: AbortSignal) => ((first ??= s), new Promise(() => {})));
    await draw();
    await type("저장");
    expect(h.find).not.toHaveBeenCalled();
    await wait(350);
    expect(h.find.mock.calls.map((c) => c[0])).toEqual(["저장"]);
    h.find.mockResolvedValue([{ ref: "ruleEdit", pageId: null, name: "룰 화면", desc: "d", hit: { ref: "ruleEdit#저장", title: "저장" } }]);
    await type("저장 단추");
    await act(async () => void input().dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })));
    await wait();
    expect(first?.aborted).toBe(true);
    expect(q("help-row-ruleEdit")!.textContent).toContain("절: 저장");
    expect(q("help-row-ruleMng")).toBeNull();
    await click("help-row-ruleEdit");
    await wait();
    expect(h.doc).toHaveBeenLastCalledWith("ruleEdit", "user", "u1");
    expect(document.activeElement?.getAttribute("data-level")).toBe("2");
    await type("");
    expect(q("help-row-ruleMng")).not.toBeNull();
  });

  it("찾은 것이 없으면 안내를 보인다", async () => {
    await draw();
    await type("없는말");
    await wait(350);
    expect(q("help-list-empty")!.textContent).toBe("없는 도움말");
  });

  it("목록·문서 실패는 [다시 시도] 로 다시 부른다", async () => {
    h.index.mockRejectedValueOnce(new Error("목록 실패"));
    await draw();
    expect(q("help-list-error")!.textContent).toBe("목록 실패");
    const retry = () => act(async () => [...el.querySelectorAll("button")].find((b) => b.textContent === "다시 시도")!.click());
    await retry();
    await wait();
    h.doc.mockRejectedValueOnce(new Error("문서 실패"));
    await click("help-row-ruleEdit");
    await wait();
    expect(q("help-doc-error")!.textContent).toBe("문서 실패");
    await retry();
    await wait();
    expect(el.textContent).toContain("본문 ruleEdit");
    // 제목 줄과 첫 절 사이의 머리글도 보인다.
    expect(el.textContent).toContain("머리글 ruleEdit");
    expect(el.querySelector(".cm-doc-body h1")).toBeNull();
  });

  it("상대 링크는 같은 화면에서 열고, 볼 수 없는 IT 문서는 부르지 않는다", async () => {
    h.doc.mockImplementation(async (ref: string) => doc(ref, ref === "ruleEdit" ? "## 저장\n[룰](../ruleMng/user.md) [구조](it.gen.md)" : `본문 ${ref}`));
    await draw();
    await click("help-row-ruleEdit");
    await wait();
    const link = (t: string) => [...el.querySelectorAll("a")].find((a) => a.textContent === t)!;
    await act(async () => link("룰").click());
    await wait();
    expect(el.textContent).toContain("본문 ruleMng");
    expect(q("help-row-ruleMng")!.getAttribute("aria-current")).toBe("true");
    await click("help-row-ruleEdit");
    await wait();
    const calls = h.doc.mock.calls.length;
    await act(async () => link("구조").click());
    await wait();
    expect(q("help-doc-none")!.textContent).toBe("없는 도움말");
    expect(h.doc.mock.calls.length).toBe(calls);
  });

  it("「IT 담당자」로 바꾸면 보던 화면의 IT 문서로 따라간다", async () => {
    h.access.readIt = true;
    h.doc.mockImplementation(async (ref: string, a: string) => doc(a === "it" ? `${ref}/it.gen` : ref, `${a} 본문`));
    await draw();
    await click("help-row-ruleEdit");
    await wait();
    const it = q("help-audience")!.querySelector<HTMLInputElement>('input[value="it"]')!;
    await act(async () => it.click());
    await wait();
    expect(h.doc).toHaveBeenLastCalledWith("ruleEdit", "it", "u1");
    expect(el.textContent).toContain("it 본문");
    expect(q("help-row-ruleEdit/it.gen")!.getAttribute("aria-current")).toBe("true");
  });
});
