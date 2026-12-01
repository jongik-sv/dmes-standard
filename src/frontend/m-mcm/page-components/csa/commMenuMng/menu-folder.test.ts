import { describe, expect, it } from "vitest";
import { folderRowError, folderSaveRow, normalizeViewYn } from "./menu-folder";

describe("메뉴 폴더 저장 규칙(메뉴 관리·작업대 폴더 편집 공통)", () => {
  it("표시 여부는 N 만 미표시, 그 밖은 표시", () => {
    expect([normalizeViewYn("n"), normalizeViewYn(null), normalizeViewYn(""), normalizeViewYn("Y")]).toEqual(["N", "Y", "Y", "Y"]);
  });

  it("바뀐 줄만 필수 칸을 본다", () => {
    expect(folderRowError({ MENU_ID: "", nativeeditor_status: "" })).toBeNull();
    expect(folderRowError({ MENU_ID: "F1", MENU_SEQ: "10", MENU_NM: " ", nativeeditor_status: "updated" })).toBe("MENU_NM 은 필수입니다 (MENU_ID=F1).");
    expect(folderRowError({ MENU_ID: "F1", MENU_SEQ: "10", MENU_NM: "생산", nativeeditor_status: "updated" })).toBeNull();
  });

  it("보낼 줄은 화면 내부 칸을 빼고 표시 여부를 Y/N 으로 맞춘다", () => {
    expect(folderSaveRow({ MENU_ID: "F1", MENU_SEQ: "10", MENU_NM: "생산", PARENT_MENU_ID: null, MENU_VIEW_YN: "", __rowId: "x", nativeeditor_status: "updated" })).toEqual({
      MENU_ID: "F1", MENU_SEQ: "10", MENU_NM: "생산", PARENT_MENU_ID: "", MENU_VIEW_YN: "Y", nativeeditor_status: "updated",
    });
  });
});
