import { describe, expect, it } from "vitest";
import type { ScreenDescription } from "@dk-oasis/shared/screen-ops";
import { screenText } from "./screen-text";

const base: ScreenDescription = { conditions: [], canSearch: false, grids: [], forms: [], searchMenu: [], newButtons: [], buttons: [], limited: false, trees: [] };
const node = (id: string, depth: number, more: Partial<{ expanded: boolean; selected: boolean; hasChildren: boolean }> = {}) => ({
  id,
  label: `이름${id}`,
  depth,
  parentId: null,
  expanded: false,
  selected: false,
  hasChildren: false,
  ...more,
});

describe("screenText 트리", () => {
  it("노드를 깊이만큼 들여 쓰고 펼침·선택과 남은 수를 적는다", () => {
    const d: ScreenDescription = {
      ...base,
      trees: [{ treeId: "menuTree", title: "메뉴", nodes: [node("A", 0, { hasChildren: true, expanded: true }), node("B", 1, { hasChildren: true, selected: true }), node("C", 1)], more: 3 }],
    };
    const out = JSON.parse(screenText(d, { pageId: "p", title: "t" }, "2026-12-04", 0));
    expect(out.trees).toEqual([{ treeId: "menuTree", title: "메뉴", nodes: ["이름A [A] ▾", "  이름B [B] ▸ (선택)", "  이름C [C]", "외 3개"] }]);
  });

  it("트리는 폼 뒤에 싣고 긴 노드 이름은 앞만 싣는다", () => {
    const long = { ...node("L", 0), label: "가".repeat(100) };
    const d: ScreenDescription = {
      ...base,
      forms: [{ gridId: "form", title: "상세", key: "k", canNew: false, fields: [] }],
      trees: [{ treeId: "main", title: "", nodes: [long], more: 0 }],
    };
    const out = JSON.parse(screenText(d, { pageId: "p", title: "t" }, "2026-12-04", 0));
    expect(Object.keys(out).slice(-2)).toEqual(["forms", "trees"]);
    expect(out.trees[0].nodes).toEqual([`${"가".repeat(80)}… [L]`]);
  });

  it("트리가 없으면 싣지 않는다", () => {
    expect(JSON.parse(screenText(base, { pageId: "p", title: "t" }, "2026-12-04", 0)).trees).toBeUndefined();
  });
});

describe("screenText 입력 폼", () => {
  it("필수 칸은 required: true 로 싣고 아닌 칸은 적지 않는다(13e W3)", () => {
    const f = (key: string, more: Partial<{ required: boolean; value: string }> = {}) => ({ key, label: key, type: "text", editable: true, value: "", ...more });
    const d: ScreenDescription = { ...base, forms: [{ gridId: "form", title: "상세", key: "k", canNew: false, fields: [f("표기", { required: true, value: "보온로" }), f("의미 번호", { required: true }), f("약어")] }] };
    const out = JSON.parse(screenText(d, { pageId: "p", title: "t" }, "2026-12-04", 0));
    expect(out.forms[0].fields.map((x: { key: string; required?: boolean }) => [x.key, x.required])).toEqual([
      ["표기", true],
      ["의미 번호", true],
      ["약어", undefined],
    ]);
  });

  it("막힌(editable false) 칸은 required 를 싣지 않는다(fix1 Z4)", () => {
    const d: ScreenDescription = { ...base, forms: [{ gridId: "form", title: "상세", key: "k", canNew: false, fields: [{ key: "코드", label: "코드", type: "text", editable: false, value: "A", required: true }] }] };
    const out = JSON.parse(screenText(d, { pageId: "p", title: "t" }, "2026-12-04", 0));
    expect(out.forms[0].fields[0].required).toBeUndefined();
  });
});

describe("screenText 단추", () => {
  const b = (label: string, kind: "direct" | "confirm", more: Partial<{ place: string; disabled: boolean; row: string }> = {}) => ({ id: `id-${label}-${more.row ?? ""}`, label, place: "", kind, disabled: false, ...more });

  it("단추를 한 줄로 적는다 — 확인 단추는 (확인), 막힌 것은 (막힘), 자리는 괄호, 행마다 있는 단추는 한 번만", () => {
    const d: ScreenDescription = {
      ...base,
      buttons: [
        b("조회", "direct"),
        b("신규", "direct"),
        b("저장", "confirm", { disabled: true }),
        b("분해", "direct", { place: "분해 결과" }),
        b("용어 등록", "confirm", { place: "분해 결과", row: "1" }),
        b("용어 등록", "confirm", { place: "분해 결과", row: "2" }),
      ],
    };
    const out = JSON.parse(screenText(d, { pageId: "p", title: "t" }, "2026-12-04", 0));
    expect(out.buttons).toBe("조회 · 신규 · 저장(확인)(막힘) · 분해 (분해 결과) · 용어 등록(확인) (분해 결과, 행마다)");
  });

  it("denied_button_reason: 권한이 없어 막힌 단추는 (막힘: 권한) 으로 적는다(13g A5, #26)", () => {
    const d: ScreenDescription = { ...base, buttons: [b("조회", "direct"), { ...b("저장", "confirm", { disabled: true }), disabledBy: "권한" as const }, b("삭제", "confirm", { disabled: true })] };
    expect(JSON.parse(screenText(d, { pageId: "p", title: "t" }, "2026-12-04", 0)).buttons).toBe("조회 · 저장(확인)(막힘: 권한) · 삭제(확인)(막힘)");
  });

  it("ai_denied_button_reason: AI 권한이 없는 단추는 (막힘: AI 권한) — 사람 권한 막힘이 먼저, 행마다 까닭이 섞이면 (막힘)(D48)", () => {
    const d: ScreenDescription = {
      ...base,
      buttons: [
        b("조회", "direct"),
        { ...b("엑셀", "confirm", { disabled: true }), disabledBy: "AI 권한" as const },
        { ...b("저장", "confirm", { disabled: true }), disabledBy: "권한" as const },
        { ...b("용어 등록", "confirm", { place: "분해 결과", row: "1", disabled: true }), disabledBy: "AI 권한" as const },
        { ...b("용어 등록", "confirm", { place: "분해 결과", row: "2", disabled: true }), disabledBy: "AI 권한" as const },
        { ...b("확정", "confirm", { place: "분해 결과", row: "1", disabled: true }), disabledBy: "AI 권한" as const },
        { ...b("확정", "confirm", { place: "분해 결과", row: "2", disabled: true }), disabledBy: "권한" as const },
      ],
    };
    expect(JSON.parse(screenText(d, { pageId: "p", title: "t" }, "2026-12-07", 0)).buttons).toBe(
      "조회 · 엑셀(확인)(막힘: AI 권한) · 저장(확인)(막힘: 권한) · 용어 등록(확인)(막힘: AI 권한) (분해 결과, 행마다) · 확정(확인)(막힘) (분해 결과, 행마다)",
    );
  });

  it("단추가 없으면 싣지 않는다", () => {
    expect(JSON.parse(screenText(base, { pageId: "p", title: "t" }, "2026-12-04", 0)).buttons).toBeUndefined();
  });
});

describe("screenText 막힘 안내", () => {
  it("맨 위 창에 누를 단추가 없으면 blockedBy 를 단추 줄 앞에 싣는다(13f-C 수정 2회차 1)", () => {
    const why = "화면에 대화 상자 「알림」가 열려 있어 그 창 밖은 조작할 수 없습니다. 사용자에게 「알림」 창을 닫아 달라고 안내하세요.";
    const out = JSON.parse(screenText({ ...base, buttons: [], blockedBy: why }, { pageId: "p", title: "t" }, "2026-12-05", 0));
    expect(out.blockedBy).toBe(why);
    expect(JSON.parse(screenText(base, { pageId: "p", title: "t" }, "2026-12-05", 0)).blockedBy).toBeUndefined();
  });
});

describe("screenText 창 안 목록", () => {
  it("창 안 목록은 place(창 제목)를 싣고 화면 목록은 싣지 않는다. 창 뒤 목록은 editable 을 싣지 않는다(13f-C)", () => {
    const cols = [{ key: "MENU_NM", label: "메뉴명", editable: true }];
    const d: ScreenDescription = {
      ...base,
      grids: [
        { gridId: "main", title: "메뉴 목록", rowKey: "id", rowCount: 2, columns: cols, canFill: false, canReorder: false },
        { gridId: "modal-menuField", title: "메뉴 필드 목록", place: "메뉴 필드 관리", rowKey: "rid", rowCount: 3, columns: cols, canFill: true, canReorder: false },
      ],
    };
    const out = JSON.parse(screenText(d, { pageId: "p", title: "t" }, "2026-12-04", 0));
    expect(out.grids.map((g: { gridId: string; place?: string; columns: { editable?: boolean }[] }) => [g.gridId, g.place, g.columns[0].editable])).toEqual([
      ["main", undefined, undefined],
      ["modal-menuField", "메뉴 필드 관리", true],
    ]);
    // 창 뒤 목록은 describe 가 능력을 내세우지 않으므로(canReorder false, checkable·dropTo 없음) 아무 능력도 싣지 않는다.
    for (const k of ["canReorder", "checkable", "checkedHidden", "canDoubleClick", "dropTo"]) expect(out.grids[0], k).not.toHaveProperty(k);
  });
});

describe("screenText 행 키", () => {
  it("row_key_field: 그리드의 rowKey 는 rows() 의 __key 라고 알린다 — 모든 행에 붙는다(13h H5)", () => {
    const d: ScreenDescription = { ...base, grids: [{ gridId: "main", title: "목록", rowKey: "TERM_ID", rowCount: 2, columns: [], canFill: false, canReorder: false }] };
    expect(JSON.parse(screenText(d, { pageId: "p", title: "t" }, "2026-12-05", 0)).grids[0]).toMatchObject({ rowKey: "__key", keyColumn: "TERM_ID" });
    // 화면이 만든 키(__rowId)는 실제 열이 아니라 싣지 않는다(13h 고침 1회 #5).
    const synthetic: ScreenDescription = { ...d, grids: [{ ...d.grids[0], rowKey: "__rowId" }] };
    expect(JSON.parse(screenText(synthetic, { pageId: "p", title: "t" }, "2026-12-05", 0)).grids[0]).not.toHaveProperty("keyColumn");
  });
});

describe("screenText 그리드 능력", () => {
  const grid = { gridId: "main", title: "목록", rowKey: "id", rowCount: 2, columns: [], canFill: false, canReorder: false };
  it("grid_capabilities: 지시문이 가리키는 checkable·checkedHidden·canReorder·canDoubleClick·dropTo 를 참일 때만 싣는다(13f 수정 1)", () => {
    const on: ScreenDescription = { ...base, grids: [{ ...grid, canReorder: true, checkable: true, checkedHidden: 3, canDoubleClick: true, dropTo: ["menuTree"] }] };
    const out = JSON.parse(screenText(on, { pageId: "p", title: "t" }, "2026-12-04", 0));
    expect(out.grids[0]).toMatchObject({ canReorder: true, checkable: true, checkedHidden: 3, canDoubleClick: true, dropTo: ["menuTree"] });
    const off: ScreenDescription = { ...base, grids: [{ ...grid, checkedHidden: 0, dropTo: [] }] };
    const plain = JSON.parse(screenText(off, { pageId: "p", title: "t" }, "2026-12-04", 0)).grids[0];
    for (const k of ["canReorder", "checkable", "checkedHidden", "canDoubleClick", "dropTo"]) expect(plain, k).not.toHaveProperty(k);
  });
});

describe("screenText 지운 행(13i I2)", () => {
  it("저장 전 지움 표시한 행 수를 목록마다 싣는다. 없으면 싣지 않는다", () => {
    const grid = { gridId: "list", title: "목록", rowKey: "ID", rowCount: 44, columns: [], canFill: false, canReorder: false };
    const d: ScreenDescription = { ...base, grids: [{ ...grid, deleted: 1 }, { ...grid, gridId: "other" }] };
    const out = JSON.parse(screenText(d, { pageId: "p", title: "t" }, "2026-12-05", 0));
    expect(out.grids[0]).toMatchObject({ gridId: "list", rowCount: 44, deleted: 1 });
    expect(out.grids[1].deleted).toBeUndefined();
  });
});

describe("screenText 고른 행에 일하는 단추(13i I3)", () => {
  it("단추 줄에 (고른 행에 일함) 을 붙이고, 같은 이름이라도 그렇지 않은 단추와 합치지 않는다", () => {
    const d: ScreenDescription = {
      ...base,
      buttons: [
        { id: "a", label: "행삭제", place: "목록", kind: "confirm", disabled: false, acts: "고른 행에 일함" },
        { id: "b", label: "행복사", place: "목록", kind: "direct", disabled: true, acts: "고른 행에 일함" },
        { id: "c", label: "행삭제", place: "목록", kind: "confirm", disabled: false },
      ],
    };
    expect(JSON.parse(screenText(d, { pageId: "p", title: "t" }, "2026-12-05", 0)).buttons).toBe("행삭제(확인)(고른 행에 일함) (목록) · 행복사(막힘)(고른 행에 일함) (목록) · 행삭제(확인) (목록)");
  });
});

describe("screenText 조회 영역·같은 이름 단추 (13j J1)", () => {
  it("조회 영역이 여럿이면 이름을 싣고, 자리가 다른 [조회] 둘을 따로 적는다", () => {
    const d: ScreenDescription = {
      ...base,
      canSearch: true,
      searchAreas: ["쿼리 목록", "쿼리 결과"],
      buttons: [
        { id: "a", label: "조회", place: "맞춤 레포트 조회", kind: "direct", disabled: false },
        { id: "b", label: "조회", place: "쿼리 목록", kind: "direct", disabled: false },
      ],
    };
    const out = JSON.parse(screenText(d, { pageId: "p", title: "t" }, "2026-12-05", 0));
    expect(out.searchAreas).toEqual(["쿼리 목록", "쿼리 결과"]);
    expect(out.buttons).toBe("조회 (맞춤 레포트 조회) · 조회 (쿼리 목록)");
  });

  it("영역이 하나면 searchAreas 를 싣지 않는다", () => {
    const out = JSON.parse(screenText({ ...base, canSearch: true }, { pageId: "p", title: "t" }, "2026-12-05", 0));
    expect(out.searchAreas).toBeUndefined();
  });
});
