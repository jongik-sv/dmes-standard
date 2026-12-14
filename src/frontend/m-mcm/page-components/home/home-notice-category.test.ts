import { describe, expect, it } from "vitest";

import { firstUrgent, noticeCategory, noticeCategoryTone, type NoticeBoardRow } from "./types";

const row = (id: string, cat: string | null): NoticeBoardRow => ({
  NOTICE_ID: id,
  TITLE: id,
  CONTENT_FORMAT: "TEXT",
  NOTICE_CATEGORY: cat,
  PIN_YN: "N",
  POST_START_DT: null,
  POST_END_DT: null,
  C_USR_ID: null,
  C_AT: null,
});

describe("홈 공지 분류 — MDM 마스터코드 NOTICE_CTG", () => {
  it("빈 값만 NORMAL 로 보고, MDM 에서 더한 코드는 그대로 둔다", () => {
    expect(noticeCategory(null)).toBe("NORMAL");
    expect(noticeCategory(" ")).toBe("NORMAL");
    expect(noticeCategory("MAINT")).toBe("MAINT");
    expect(noticeCategory("NEWS")).toBe("NEWS");
  });

  it("배지 색은 코드로 정하고 모르는 코드는 neutral", () => {
    expect(noticeCategoryTone("URGENT")).toBe("danger");
    expect(noticeCategoryTone("NEWS")).toBe("neutral");
  });

  it("긴급 띠는 URGENT 코드만 고른다", () => {
    expect(firstUrgent([row("a", "NEWS"), row("b", "URGENT")])?.NOTICE_ID).toBe("b");
    expect(firstUrgent([row("a", "NEWS")])).toBeNull();
  });
});
