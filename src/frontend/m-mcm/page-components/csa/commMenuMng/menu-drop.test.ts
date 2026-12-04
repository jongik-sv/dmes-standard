import { describe, expect, it } from "vitest";
import { folderDropError, parentFolderChoices, planMenuDrop, planUnplacedDrop } from "./menu-drop";
import { folderOrder } from "./menu-order";

// 모듈 M1 아래 그룹 폴더 G1·G2.
const folders = folderOrder([
  { MENU_ID: "M1", PARENT_MENU_ID: "", MENU_SEQ: "10" },
  { MENU_ID: "G1", PARENT_MENU_ID: "M1", MENU_SEQ: "10" },
  { MENU_ID: "G2", PARENT_MENU_ID: "M1", MENU_SEQ: "20" },
] as never);
const keyOf = (r: { MENU_ID?: unknown }) => String(r.MENU_ID);

describe("트리 폴더에 놓기(마우스·AI 공통)", () => {
  it("drop_to_module_folder_blocked_both_plan_helpers — 계획 함수 planMenuDrop·planUnplacedDrop 둘 다 모듈 폴더와 없는 폴더를 막는다", () => {
    const menus = [{ MENU_ID: "A", PARENT_MENU_ID: "G1" }];
    const objects = [{ OBJECT_ID: "O1" }];
    expect(planMenuDrop(folders, menus, "M1", keyOf)).toEqual({ error: expect.stringContaining("모듈(최상위) 폴더") });
    expect(planUnplacedDrop(folders, objects, "M1")).toEqual({ error: expect.stringContaining("모듈(최상위) 폴더") });
    expect(planMenuDrop(folders, menus, "X9", keyOf)).toEqual({ error: expect.stringContaining("없는 폴더") });
    expect(planUnplacedDrop(folders, objects, "X9")).toEqual({ error: expect.stringContaining("없는 폴더") });
    expect(folderDropError(folders, "G2")).toBeNull();
  });

  it("메뉴 행은 이미 그 폴더에 있는 것과 삭제 표시한 것을 빼고 옮긴다", () => {
    const menus = [
      { MENU_ID: "A", PARENT_MENU_ID: "G1" },
      { MENU_ID: "B", PARENT_MENU_ID: "G2" },
      { MENU_ID: "C", PARENT_MENU_ID: "G1", nativeeditor_status: "deleted" },
    ];
    expect(planMenuDrop(folders, menus, "G2", keyOf)).toEqual({ keys: new Set(["A"]) });
    expect(planMenuDrop(folders, [menus[1]], "G2", keyOf)).toEqual({ keys: new Set() });
  });

  it("오브젝트는 그룹 폴더면 그대로 넣는다", () => {
    const objects = [{ OBJECT_ID: "O1" }, { OBJECT_ID: "O2" }];
    expect(planUnplacedDrop(folders, objects, "G1")).toEqual({ objects });
  });
});

describe("상세 폼 「상위 폴더」 선택지(13d U, #17)", () => {
  const tree = [
    { MENU_ID: "M1", PARENT_MENU_ID: "", MENU_SEQ: "10", MENU_NM: "모듈" },
    { MENU_ID: "G2", PARENT_MENU_ID: "M1", MENU_SEQ: "20", MENU_NM: "그룹 둘" },
    { MENU_ID: "G1", PARENT_MENU_ID: "M1", MENU_SEQ: "10", MENU_NM: "그룹 하나" },
  ];

  it("parent_choices_skip_module_folder — 모듈(최상위) 폴더는 고를 수 없다", () => {
    expect(parentFolderChoices(tree as never, folders)).toEqual([
      { value: "G1", label: "그룹 하나 (G1)" },
      { value: "G2", label: "그룹 둘 (G2)" },
    ]);
  });

  it("이미 모듈 폴더 아래 있는 옛 행은 지금 값을 남겨 빈칸으로 보이지 않게 한다", () => {
    expect(parentFolderChoices(tree as never, folders, "M1").map((o) => o.value)).toEqual(["G1", "G2", "M1"]);
  });
});
