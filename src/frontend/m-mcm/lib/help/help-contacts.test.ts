import { describe, expect, it } from "vitest";

import { contactText, withContacts, type HelpContact } from "./help-doc";
import { withoutTitle } from "./help-links";

const SCREEN: HelpContact = { name: "최계정(샘플)", dept: "정보기술팀", phone: "1003", mail: "sample@example.com" };

describe("도움말 담당자", () => {
  it("contact_text: 이름 · 부서 · ☎ 전화 · 메일, 여럿이면 / 로 잇고 빈 칸은 뺀다", () => {
    expect(contactText([SCREEN])).toBe("최계정(샘플) · 정보기술팀 · ☎ 1003 · sample@example.com");
    expect(contactText([{ name: "가(샘플)", phone: "내선 2002" }, { name: "나(샘플)", dept: "", phone: "3001" }])).toBe("가(샘플) · ☎ 내선 2002 / 나(샘플) · ☎ 3001");
    expect(contactText([{ name: "", phone: "1001" }, { name: "가", phone: " " }])).toBe("");
    expect(contactText(undefined)).toBe("");
  });

  it("with_contacts_top: # 제목 바로 아래 인용 칸으로 넣어 제목을 빼도 맨 위에 남는다", () => {
    const text = "# 사용자 관리 사용 방법\n\n앞 글\n\n## 한눈에 보기\n\n글\n";
    const out = withContacts(text, [SCREEN]);
    expect(out).toBe("# 사용자 관리 사용 방법\n\n> **담당자** 최계정(샘플) · 정보기술팀 · ☎ 1003 · sample@example.com\n\n앞 글\n\n## 한눈에 보기\n\n글\n");
    expect(withoutTitle(out).trimStart().startsWith("> **담당자** 최계정(샘플)")).toBe(true);
  });

  it("with_contacts_empty: 담당자가 없으면 글을 그대로 둔다(아무것도 보이지 않는다)", () => {
    const text = "# 제목\n\n글\n";
    expect(withContacts(text, [])).toBe(text);
    expect(withContacts(text, undefined)).toBe(text);
  });

  it("with_contacts_no_title: 제목이 없으면 맨 앞에 넣고, 마크다운 기호는 글자로 바꾼다", () => {
    expect(withContacts("글\n", [{ name: "*별*_밑_", phone: "1001" }])).toBe("> **담당자** \\*별\\*\\_밑\\_ · ☎ 1001\n\n글\n");
  });
});
