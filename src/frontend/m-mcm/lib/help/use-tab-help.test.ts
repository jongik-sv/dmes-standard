import { describe, expect, it } from "vitest";

import type { HelpIndexItem } from "./help-doc";
import { screenHelpMap, tabsOf } from "./use-tab-help";

const item = (over: Partial<HelpIndexItem>): HelpIndexItem => ({
  ref: "termMng",
  objectId: "termMng",
  pageId: "mdm:dma/termMng",
  name: "용어 관리",
  desc: "",
  group: "마루 MDM",
  type: "screen",
  keywords: [],
  ...over,
});

describe("탭 줄 도움말 — 화면별 도움말 묶기", () => {
  it("pageId 와 모듈 없는 주소로 같은 화면을 찾고, 사용자 문서 다음에 IT 문서를 탭으로 둔다", () => {
    const map = screenHelpMap(
      [item({}), item({ ref: "rule-make", pageId: null, type: "flow", name: "룰 만들기" })],
      [item({ ref: "termMng/it", name: "용어 관리 IT" })]
    );
    const help = map.get("mdm:dma/termMng");
    expect(help).toBe(map.get("dma/termMng"));
    expect(tabsOf(help!).map((t) => [t.ref, t.audience])).toEqual([
      ["termMng", "user"],
      ["termMng/it", "it"],
    ]);
    // 흐름 도움말은 화면 단추에 쓰지 않는다.
    expect([...map.values()].some((h) => h.name === "룰 만들기")).toBe(false);
  });

  it("IT 문서만 볼 수 있으면 IT 탭만 둔다", () => {
    const help = screenHelpMap([], [item({ ref: "jobSchedMng/it", pageId: "mcm:csa/jobSchedMng", name: "처리기 만들기" })]).get("csa/jobSchedMng")!;
    expect(tabsOf(help).map((t) => t.key)).toEqual(["it1"]);
  });
});
