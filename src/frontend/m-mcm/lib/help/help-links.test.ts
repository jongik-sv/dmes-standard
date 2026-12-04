import { describe, expect, it } from "vitest";

import { audienceOfRef, headingKey, headingOf, helpHref, parseHelpHref, resolveHelpLink, rewriteHelpLinks, splitHelpRef, withoutTitle } from "./help-links";

const ORIGIN = "https://portal.example";

describe("splitHelpRef", () => {
  it.each([
    ["ruleEdit", "ruleEdit", null],
    ["ruleEdit/user", "ruleEdit", null],
    ["ruleEdit/user-operator#연산자", "ruleEdit/user-operator", "연산자"],
    ["ruleEdit#연산자-한눈에-보기~2", "ruleEdit", "연산자-한눈에-보기"],
    ["widget:rule-calc#12-채워지는-조건", "widget:rule-calc", "12-채워지는-조건"],
  ])("%s", (ref, doc, slug) => {
    expect(splitHelpRef(ref)).toEqual({ ref: doc, slug });
  });

  it("문서 이름으로 독자를 정한다", () => {
    expect(audienceOfRef("ruleEdit")).toBe("user");
    expect(audienceOfRef("ruleEdit/user-operator")).toBe("user");
    expect(audienceOfRef("commWidgetMng/it")).toBe("it");
    expect(audienceOfRef("commWidgetMng/it-link#31-화면이")).toBe("it");
    expect(audienceOfRef("ruleEdit/it.gen")).toBe("it");
  });
});

describe("resolveHelpLink", () => {
  it.each([
    ["../ruleMng/user.md", "ruleEdit", "ruleMng", null, "user"],
    ["../ruleMng/user.md#새-룰", "ruleEdit/user-operator", "ruleMng", "새-룰", "user"],
    ["../../mcm/commUserMng/user.md", "ruleEdit", "commUserMng", null, "user"],
    ["it-link.md", "commWidgetMng/it", "commWidgetMng/it-link", null, "it"],
    ["./it.md#22-%EA%B3%B5%ED%86%B5-%EC%B9%B8", "commWidgetMng/it-link", "commWidgetMng/it", "22-공통-칸", "it"],
    ["../../../widget/rule-calc/user.md", "commWidgetMng/it", "widget:rule-calc", null, "user"],
    ["../../screen/mdm/ruleMng/user.md", "flow:rule-make", "ruleMng", null, "user"],
    ["../user-create/user.md", "flow:rule-make", "flow:user-create", null, "user"],
    ["../codeMng/user.md", "mdm:dme/ruleEdit", "codeMng", null, "user"],
    ["../codeMng/it.gen.md", "ruleEdit", "codeMng/it.gen", null, "it"],
    ["#지금-실행", "jobSchedMng", "jobSchedMng", "지금-실행", "user"],
    ["#지금-실행", "jobSchedMng/it", "jobSchedMng/it", "지금-실행", "it"],
  ])("%s (%s 안)", (href, from, ref, slug, audience) => {
    expect(resolveHelpLink(href, from)).toEqual({ ref, slug, audience });
  });

  it.each([
    "https://example.com/user.md",
    "mailto:a@example.com",
    "//example.com/user.md",
    "/ruleMng/user.md",
    "../../../../docs/guide/README.md",
    "../../../../../../etc/user.md",
    "../ruleMng/ai.gen.md",
    "../ruleMng/notes.md",
    "../ruleMng/",
    "..%5CruleMng/user.md",
    "%E0%A4%A/user.md",
    "#",
    "",
  ])("풀 수 없는 주소 %s 는 null", (href) => {
    expect(resolveHelpLink(href, "ruleEdit")).toBeNull();
  });
});

describe("표시 주소", () => {
  it("만든 주소를 다시 읽으면 같다", () => {
    const t = { ref: "ruleEdit/user-operator", slug: "연산자-한눈에-보기", audience: "user" as const };
    const href = helpHref(t, ORIGIN);
    expect(new URL(href).origin).toBe(ORIGIN);
    expect(parseHelpHref(href, ORIGIN)).toEqual(t);
  });

  it("바깥 링크는 표시 주소가 아니다", () => {
    expect(parseHelpHref("https://example.com/#help=ruleEdit", ORIGIN)).toBeNull();
    expect(parseHelpHref(`${ORIGIN}/portal`, ORIGIN)).toBeNull();
  });

  it("상대 링크만 바꾸고 바깥 링크·풀 수 없는 링크·코드는 그대로 둔다", () => {
    const md = [
      "[룰](../ruleMng/user.md) 과 [바깥](https://example.com) 과 [없음](../x/notes.md)",
      "`[코드](../ruleMng/user.md)` 뒤 [둘](it.md)",
      "```",
      "[울타리](../ruleMng/user.md)",
      "```",
      "![그림](../ruleMng/user.md)",
    ].join("\n");
    expect(rewriteHelpLinks(md, "ruleEdit", ORIGIN).split("\n")).toEqual([
      `[룰](${ORIGIN}/#help=ruleMng) 과 [바깥](https://example.com) 과 [없음](../x/notes.md)`,
      "`[코드](../ruleMng/user.md)` 뒤 " + `[둘](${ORIGIN}/#help=ruleEdit%2Fit)`,
      "```",
      "[울타리](../ruleMng/user.md)",
      "```",
      "![그림](../ruleMng/user.md)",
    ]);
  });
});

describe("절 찾기 — 서버의 절 목록을 따른다", () => {
  const sec = (slug: string, title: string, level = 2) => ({ ref: `x/it#${slug}`, title, level });

  it("제목 없는 「개요」 절과 실제 「개요」 제목을 가린다", () => {
    const list = [sec("개요", "개요"), sec("조회", "조회"), sec("개요-2", "개요")];
    expect(headingOf(list, "개요")).toEqual({ level: 2, key: "개요", fromEnd: 1 });
    expect(headingOf(list, "개요-2")).toEqual({ level: 2, key: "개요", fromEnd: 0 });
  });

  it("번호가 겹친 절 주소도 목록의 자리로 찾는다", () => {
    const list = [sec("가", "가"), sec("가-2", "가-2"), sec("가-3", "가")];
    expect(headingOf(list, "가-2")).toEqual({ level: 2, key: "가2", fromEnd: 0 });
    expect(headingOf(list, "가-3")).toEqual({ level: 2, key: "가", fromEnd: 0 });
    expect(headingOf(list, "가")).toEqual({ level: 2, key: "가", fromEnd: 1 });
  });

  it("쪽 번호(~n)는 무시하고, 수준이 다른 같은 제목은 세지 않는다", () => {
    const list = [sec("저장", "저장"), sec("저장-2", "저장", 3)];
    expect(headingOf(list, "저장~3")).toEqual({ level: 2, key: "저장", fromEnd: 0 });
    expect(headingOf(list, "없음")).toBeNull();
  });

  it("서식이 달라도 같은 제목으로 본다", () => {
    expect(headingKey("1.5 `A_B` **굵게** [링크](../x/user.md)")).toBe(headingKey("1.5 A_B 굵게 링크"));
  });

  it("글에서 생성 주석과 맨 앞 제목 줄만 뺀다", () => {
    expect(withoutTitle("<!-- AUTO -->\n# 제목\n\n머리글\n\n## 절\n")).toBe("\n머리글\n\n## 절\n");
    expect(withoutTitle("## 절\n\n# 뒤\n")).toBe("## 절\n\n# 뒤\n");
  });
});
