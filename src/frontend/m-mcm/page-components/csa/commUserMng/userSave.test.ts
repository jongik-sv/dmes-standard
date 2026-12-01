import { describe, expect, it } from "vitest";
import { SELF_LOCKOUT_MSG } from "./detailUtils";
import { emptyUserRow, requiredError, userSaveError, userSaveMessage, userSavePayload } from "./userSave";

describe("사용자 저장 규칙(사용자 관리·작업대 사용자 편집 공통)", () => {
  const ok = { ...emptyUserRow(), USER_ID: "u1", USER_EMP_NO: "100", USER_NM: "홍길동", EMAIL: "u1@example.com", nativeeditor_status: "inserted" };

  it("새 행 기본값 — 사용, 내부, 기한 99991231", () => {
    expect(emptyUserRow()).toMatchObject({ USE_TP: "Y", IN_OUT_EMP_TP: "I", END_ACTIVE_DATE: "99991231", PWD_EXPIRY_EXEMPT_YN: "N" });
  });

  it("필수 칸이 비면 그 칸 이름을 알린다", () => {
    expect(requiredError({ ...ok, EMAIL: " " })).toBe("EMAIL 는 필수 입력 항목 입니다.");
    expect(userSaveError([ok], "admin", "20261201")).toBeNull();
  });

  it("본인 계정을 기간 밖으로 두면 막는다", () => {
    const self = { ...ok, USER_ID: "admin", END_ACTIVE_DATE: "20200101", nativeeditor_status: "updated" };
    expect(userSaveError([self], "admin", "20261201")).toBe(SELF_LOCKOUT_MSG);
  });

  it("보낼 줄은 화면 내부 칸을 빼고 rowStatus 를 붙인다", () => {
    const [p] = userSavePayload([{ ...ok, __rowId: "r1" }]) as unknown as Record<string, unknown>[];
    expect(p.rowStatus).toBe("inserted");
    expect("__rowId" in p || "nativeeditor_status" in p).toBe(false);
  });

  it("새 계정이 있으면 임시 비밀번호 안내를 붙인다", () => {
    expect(userSaveMessage(1, false)).toBe("1건 저장 되었습니다.");
    expect(userSaveMessage(1, true)).toContain("임시 비밀번호");
  });
});
