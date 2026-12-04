/** @vitest-environment happy-dom */
/** 도움말 모달 — 서버 글·권한 탭·문서 사이 링크. JSX 없이 createElement 로 쓴다. */
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MantineProvider } from "@mantine/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { HelpAudience, HelpDocument } from "./help-doc";
import { HelpDocModal, type HelpDocTab } from "./HelpDocModal";
import { HelpRefModal } from "./HelpRefModal";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { access, load } = vi.hoisted(() => ({
  access: { ready: true, read: true, readIt: true, userId: "u1" },
  load: vi.fn(),
}));
vi.mock("./help-doc", () => ({
  HELP_NOT_FOUND: "볼 수 있는 도움말에는 없습니다. IT 담당자에게 문의하세요.",
  useHelpAccess: () => ({ ...access }),
  loadHelpDoc: load,
}));

const sec = (ref: string, title: string, level = 2) => ({ ref, title, level });
const DOCS: Record<string, { name: string; text: string; sections?: HelpDocument["sections"] }> = {
  jobSchedMng: { name: "예약 작업 관리", text: "# 예약 작업\n\n## 처음\n\n[값 연결](../commWidgetMng/it-link.md#둘째-절) [개발](it.md) [바깥](https://example.com/a) [끊김](../x/notes.md)\n" },
  "jobSchedMng/it": { name: "처리기 만들기", text: "# 처리기\n\n## 만들기\n\nIT 본문\n" },
  "commWidgetMng/it-link": { name: "값 연결 안내", text: "## 첫 절\n\n가\n\n## 둘째 절\n\n나 본문\n", sections: [sec("commWidgetMng/it-link#첫-절", "첫 절"), sec("commWidgetMng/it-link#둘째-절", "둘째 절")] },
  dup: {
    name: "겹친 제목",
    text: "# 제목\n\n머리글 본문\n\n## 가\n\n하나\n\n## 가-2\n\n둘\n\n## 가\n\n셋\n\n## 개요\n\n넷\n\n#### 깊은 절\n\n다섯\n",
    sections: [sec("dup#개요", "개요"), sec("dup#가", "가"), sec("dup#가-2", "가-2"), sec("dup#가-3", "가"), sec("dup#개요-2", "개요"), sec("dup#깊은-절", "깊은 절", 4)],
  },
};
const docOf = (ref: string): HelpDocument | null =>
  DOCS[ref] ? { ref, pageId: null, sections: [], ...DOCS[ref], docs: [] } : null;

const TABS: HelpDocTab[] = [
  { key: "use", tab: "사용 방법", title: "사용 방법 제목", ariaLabel: "사용 방법", ref: "jobSchedMng", audience: "user", testId: "h-doc" },
  { key: "dev", tab: "만들기", title: "만들기 제목", ariaLabel: "만들기", ref: "jobSchedMng/it", audience: "it", testId: "h-dev-doc" },
];

let root: Root | null = null;
const scrolled: string[] = [];

async function render(el: ReactElement) {
  const host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root!.render(createElement(MantineProvider, null, el)));
}
const $ = (sel: string) => document.querySelector<HTMLElement>(sel);
const tid = (id: string) => $(`[data-testid="${id}"]`);
const link = (text: string) => [...document.querySelectorAll("a")].find((a) => a.textContent === text)!;
async function click(el: Element, type = "click") {
  const ev = new MouseEvent(type, { bubbles: true, cancelable: true });
  await act(async () => {
    el.dispatchEvent(ev);
  });
  // act 는 끝날 때 그리므로, 그린 뒤의 절 이동(타이머)은 한 번 더 기다린다.
  for (let i = 0; i < 2; i += 1) await act(async () => void (await new Promise((r) => setTimeout(r, 20))));
  return ev;
}
const modal = (extra: Partial<Parameters<typeof HelpDocModal>[0]> = {}) =>
  createElement(HelpDocModal, { open: true, onClose: () => {}, docs: TABS, className: "cm-test-help", testIdPrefix: "h", ...extra });

beforeEach(() => {
  Object.assign(access, { ready: true, read: true, readIt: true, userId: "u1" });
  load.mockReset().mockImplementation(async (ref: string) => docOf(ref));
  scrolled.length = 0;
  // 목차 단추로 옮기면 그 절(section)이 초점을 받고, #### 은 제목을 바로 올린다.
  HTMLElement.prototype.focus = function (this: HTMLElement) {
    if (this.tagName === "SECTION") scrolled.push(this.textContent ?? "");
  };
  Element.prototype.scrollIntoView = function (this: Element) {
    if (this.tagName === "H4") scrolled.push(this.textContent ?? "");
  };
});
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
});

describe("HelpDocModal", () => {
  it("열 때 서버에서 글을 받아 보인다", async () => {
    await render(modal());
    expect(tid("h-doc")?.textContent).toContain("처음");
    expect(load.mock.calls).toEqual([["jobSchedMng", "user", "u1"], ["jobSchedMng/it", "it", "u1"]] satisfies [string, HelpAudience, string][]);
  });

  it("닫혀 있으면 부르지 않는다", async () => {
    await render(modal({ open: false }));
    expect(load).not.toHaveBeenCalled();
  });

  it("readIt 이 없으면 IT 탭이 없고 IT 문서를 부르지 않는다", async () => {
    access.readIt = false;
    await render(modal());
    expect(tid("h-tab-dev")).toBeNull();
    expect(load.mock.calls.map((c) => c[0])).toEqual(["jobSchedMng"]);
  });

  it("볼 수 있는 문서가 없으면 권한 없음 문구를 보이고 부르지 않는다", async () => {
    Object.assign(access, { read: false, readIt: false });
    await render(modal());
    expect(tid("h-body")?.textContent).toContain("볼 수 있는 도움말에는 없습니다. IT 담당자에게 문의하세요.");
    expect(tid("h-tab-dev")).toBeNull();
    expect(load).not.toHaveBeenCalled();
  });

  it("권한 확인 전에는 불러오는 중, 실패하면 실패 문구", async () => {
    access.ready = false;
    Object.assign(access, { read: false, readIt: false });
    await render(modal());
    expect(tid("h-body")?.textContent).toContain("도움말을 불러오는 중입니다.");
    act(() => root?.unmount());
    Object.assign(access, { ready: true, read: true, readIt: false });
    load.mockRejectedValue(new Error("x"));
    await render(modal());
    expect(tid("h-body")?.textContent).toContain("도움말을 불러오지 못했습니다.");
  });

  it("다른 문서 링크는 같은 모달에 탭을 더해 열고 그 절로 옮긴다", async () => {
    await render(modal());
    const ev = await click(link("값 연결"));
    expect(ev.defaultPrevented).toBe(true);
    expect(load).toHaveBeenLastCalledWith("commWidgetMng/it-link", "it", "u1");
    expect(tid("h-tab-link1")?.textContent).toBe("값 연결 안내");
    expect(tid("h-link1-doc")?.textContent).toContain("나 본문");
    expect(scrolled).toEqual([expect.stringContaining("나 본문")]);
    expect(document.querySelectorAll('[role="dialog"]').length).toBe(1);
  });

  it("이미 있는 탭의 문서는 그 탭으로 옮긴다. 가운데 단추도 새 창을 열지 않는다", async () => {
    await render(modal());
    const ev = await click(link("개발"), "auxclick");
    expect(ev.defaultPrevented).toBe(true);
    expect(tid("h-dev-doc")?.textContent).toContain("IT 본문");
    expect(tid("h-tab-link1")).toBeNull();
  });

  it("바깥 링크는 그대로 두고, 풀 수 없는 링크는 글자로만 보인다", async () => {
    await render(modal());
    // 모달 쪽 capture 처리가 끝난 뒤의 상태를 적고, 시험 환경이 실제로 접속하지 않게 막는다.
    let prevented: boolean | null = null;
    link("바깥").addEventListener("click", (e) => {
      prevented = e.defaultPrevented;
      e.preventDefault();
    });
    await click(link("바깥"));
    expect(prevented).toBe(false);
    expect(link("바깥").getAttribute("target")).toBe("_blank");
    expect(link("끊김")).toBeUndefined();
    expect(tid("h-doc")?.textContent).toContain("끊김");
  });
});

describe("HelpRefModal", () => {
  it("문서 이름이 제목이고 #절로 옮긴다. 링크는 같은 모달에서 열고 되돌아온다", async () => {
    await render(createElement(HelpRefModal, { open: true, onClose: () => {}, refId: "commWidgetMng/it-link#둘째-절~2", audience: "it" }));
    expect(load).toHaveBeenLastCalledWith("commWidgetMng/it-link", "it", "u1");
    expect($(".cm-help-ref-modal")?.textContent).toContain("값 연결 안내");
    expect(scrolled).toEqual([expect.stringContaining("나 본문")]);
    expect(tid("help-ref-back")).toBeNull();
  });

  it.each([
    ["가", "하나"],
    ["가-2~2", "둘"],
    ["가-3", "셋"],
    ["개요-2", "넷"],
    ["깊은-절", "깊은 절"],
  ])("서버 절 목록의 자리로 옮긴다: #%s", async (slug, text) => {
    await render(createElement(HelpRefModal, { open: true, onClose: () => {}, refId: `dup#${slug}`, audience: "user" }));
    expect(scrolled).toEqual([expect.stringContaining(text)]);
  });

  it("제목 줄만 빼고 머리글은 보인다. 「개요」 절은 맨 위다", async () => {
    await render(createElement(HelpRefModal, { open: true, onClose: () => {}, refId: "dup#개요", audience: "user" }));
    expect(tid("help-ref-body")?.textContent).toContain("머리글 본문");
    expect(tid("help-ref-body")?.querySelector("h1")).toBeNull();
    expect(scrolled).toEqual([]);
  });

  it("링크를 따라갔다가 「이전 도움말」로 돌아온다", async () => {
    await render(createElement(HelpRefModal, { open: true, onClose: () => {}, refId: "jobSchedMng", audience: "user" }));
    await click(link("개발"));
    expect(tid("help-ref")?.textContent).toContain("IT 본문");
    await click(tid("help-ref-back")!);
    expect(tid("help-ref")?.textContent).toContain("처음");
  });

  it("없는 문서·권한 없음은 안내 문구, refId 가 null 이면 그리지 않는다", async () => {
    await render(createElement(HelpRefModal, { open: true, onClose: () => {}, refId: "none", audience: "user" }));
    expect(tid("help-ref-denied")?.textContent).toContain("볼 수 있는 도움말에는 없습니다");
    act(() => root?.unmount());
    document.body.innerHTML = "";
    await render(createElement(HelpRefModal, { open: true, onClose: () => {}, refId: null, audience: "user" }));
    expect($(".cm-help-ref-modal")).toBeNull();
  });
});
