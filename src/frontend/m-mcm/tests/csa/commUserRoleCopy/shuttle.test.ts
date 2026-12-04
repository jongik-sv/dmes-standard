import { describe, expect, it } from "vitest";

import { savePayload, targetRows, targetTitle } from "@/page-components/csa/commUserRoleCopy/shuttle";

const user = (id: string, nm: string) => ({ USER_ID: id, USER_EMP_NO: `E${id}`, USER_NM: nm, DEPT_NM: "생산" });

describe("사용자 권한 일괄 등록 셔틀 — 대상자 행과 저장 값", () => {
  it("셔틀로 넣은 대상자는 추가(inserted) 행이다 — 확인 카드가 이름으로 싣는다", () => {
    const prev = targetRows([], [user("U0001", "가")]);
    const rows = targetRows(prev, [user("U0003", "김철수"), user("U0004", "이영희")]);
    expect(rows.map((r) => [r.__rowId, r.USER_ID, r.nativeeditor_status])).toEqual([
      ["ut-0-U0001", "U0001", "inserted"],
      ["ut-1-U0003", "U0003", "inserted"],
      ["ut-2-U0004", "U0004", "inserted"],
    ]);
    // 받은 행의 다른 값(CHK 등)은 옮기지 않는다.
    expect(Object.keys(rows[1]).sort()).toEqual(["DEPT_NM", "USER_EMP_NO", "USER_ID", "USER_NM", "__rowId", "nativeeditor_status"]);
  });

  it("저장 값은 네 칸만 보낸다 — 행 상태·행 키는 보내지 않는다", () => {
    const rows = targetRows([], [user("U0003", "김철수")]);
    expect(savePayload(rows)).toEqual([{ USER_ID: "U0003", USER_EMP_NO: "EU0003", USER_NM: "김철수", DEPT_NM: "생산" }]);
  });

  it("대상자 목록 제목에 권한을 줄 source 사용자를 붙인다. 조회 전이면 이름만", () => {
    expect(targetTitle([])).toBe("권한 복사 받을 대상자");
    expect(targetTitle([{ USER_ID: "U0009", USER_EMP_NO: "E9", USER_NM: "홍길동" }])).toBe("권한 복사 받을 대상자 ← 홍길동(U0009)");
    expect(targetTitle([{ USER_ID: "U0009", USER_EMP_NO: "E9", USER_NM: "" }])).toBe("권한 복사 받을 대상자 ← U0009");
  });
});
