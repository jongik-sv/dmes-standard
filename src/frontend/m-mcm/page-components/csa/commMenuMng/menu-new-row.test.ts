import { describe, expect, it } from "vitest";

import { emptyRow, newMenuRow } from "./menu-new-row";

/** 메뉴 목록 그리드 열 키 — GridPanel 은 기본값이 없는 열을 "" 로 채워 보낸다. */
const LIST_KEYS = [
  "MENU_SEQ", "MENU_ID", "MENU_NM", "PARENT_MENU_ID", "OBJECT_ID", "USE_TP",
  "MENU_TP", "START_ACTIVE_DATE", "END_ACTIVE_DATE", "MENU_VIEW_YN", "MENU_DESC",
];

/** GridPanel [행추가] 가 보내는 새 행 — 화면이 준 defaultRowValues 위에 빈 열만 "" 로 채운다. */
function gridAddedRow(defaults: Record<string, unknown>, tempId: string): Record<string, unknown> {
  const row: Record<string, unknown> = { ...defaults };
  for (const k of LIST_KEYS) row[k] = row[k] ?? "";
  return { ...row, __gridTempId: tempId, __rowId: "" };
}

describe("메뉴 관리 [행추가] 새 행", () => {
  it("사용 구분·메뉴 셋·표시 여부·유효 기간 기본값이 들어 있다", () => {
    const sent = gridAddedRow(emptyRow("F01", "MOBIL"), "__new_1");
    const row = newMenuRow(sent, "F01", "MOBIL", "__new_1");
    expect(row.USE_TP).toBe("Y");
    expect(row.MENU_TP).toBe("MOBIL");
    expect(row.MENU_VIEW_YN).toBe("Y");
    expect(row.START_ACTIVE_DATE).toMatch(/^\d{8}$/);
    expect(row.END_ACTIVE_DATE).toBe("99991231");
    expect(row.PARENT_MENU_ID).toBe("F01");
    expect(row.MENU_ID).toBe("");
    expect(row.MENU_SEQ).toBe("");
    expect(row.__gridTempId).toBe("__new_1");
    expect(row.nativeeditor_status).toBe("inserted");
  });

  it("그리드가 열 키 없이 보내도(권한 작업대 「새로」) 조회 조건의 메뉴 셋으로 기본값을 채운다", () => {
    const row = newMenuRow({ __gridTempId: "__new_ow_1", __rowId: "" }, "F01", "MOBIL", "__new_ow_1");
    expect(row).toMatchObject({ USE_TP: "Y", MENU_TP: "MOBIL", MENU_VIEW_YN: "Y", END_ACTIVE_DATE: "99991231" });
  });

  it("행복사는 원본 값을 이어받고 PK 만 비운다", () => {
    const source = {
      MENU_ID: "M001", MENU_SEQ: "00000010", MENU_NM: "원본", PARENT_MENU_ID: "F09", OBJECT_ID: "OBJ1",
      USE_TP: "N", MENU_TP: "WEB", START_ACTIVE_DATE: "20260101", END_ACTIVE_DATE: "20261231", MENU_VIEW_YN: "N",
      __gridTempId: "__new_2",
    };
    const row = newMenuRow(source, "F01", "WEB", "__new_2");
    expect(row).toMatchObject({ MENU_NM: "원본", OBJECT_ID: "OBJ1", USE_TP: "N", MENU_VIEW_YN: "N", END_ACTIVE_DATE: "20261231" });
    expect(row.MENU_ID).toBe("");
    expect(row.MENU_SEQ).toBe("");
    expect(row.PARENT_MENU_ID).toBe("F01");
  });
});
