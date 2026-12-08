import { describe, expect, it } from "vitest";
import type { ScreenFormDescription } from "@dk-oasis/shared/screen-ops";
import { AI_MARK, pressCardModel, pressCardSurface, pressCardText } from "./press-card";
import { pickCoversCard } from "./code-runner";

const field = (key: string, value: string, label = key): ScreenFormDescription["fields"][number] => ({ key, label, editable: true, value, type: "text" });
const form = (gridId: string, fields: ReturnType<typeof field>[], title = "컬럼 상세"): ScreenFormDescription => ({ gridId, title, key: "k", canNew: false, fields });

describe("pressCardText", () => {
  it("card_lists_form_values_with_ai_mark: 폼 값을 적고 AI 가 넣은 칸에 ● 를 붙인다", () => {
    const text = pressCardText({
      screen: "컬럼 사전",
      button: { label: "저장", place: "" },
      forms: [form("detail", [field("logical", "설비 상태 코드", "논리명"), field("physical", "EQP_STAT_CD", "표준 물리명")])],
      aiFilled: new Set(["detail|k|logical", "detail|old|physical"]),
      gridEdits: [],
      why: "새 컬럼을 저장합니다.",
    });
    expect(text).toBe("컬럼 사전 › [저장]\n- 논리명: 설비 상태 코드 ●\n- 표준 물리명: EQP_STAT_CD\nAI 설명: 새 컬럼을 저장합니다.");
  });

  it("자리와 행을 머리에 적고, AI 설명이 없으면 그 줄을 빼고, 긴 값은 줄인다", () => {
    const text = pressCardText({
      screen: "컬럼 사전",
      button: { label: "삭제", place: "분해 결과", row: "T2" },
      forms: [form("detail", [field("desc", "가".repeat(100), "설명")])],
      aiFilled: new Set(),
      gridEdits: [],
      why: "",
    });
    expect(text).toBe(`컬럼 사전 › 분해 결과 › [삭제] (행 T2)\n- 설명: ${"가".repeat(60)}…`);
  });

  it("고르는 칸은 값 대신 선택지 이름을 보인다. 모르는 값은 그대로", () => {
    const options = [{ value: "CD_10", label: "코드 10자리" }, { value: "Y", label: "사용" }];
    const text = pressCardText({
      screen: "컬럼 사전",
      button: { label: "저장", place: "" },
      forms: [form("d", [{ ...field("domain", "CD_10", "도메인"), options }, { ...field("use", "Y,CD_10", "쓰임"), options }, { ...field("x", "Z", "기타"), options }])],
      aiFilled: new Set(),
      gridEdits: [],
      why: "",
    });
    expect(text.split("\n").slice(1)).toEqual(["- 도메인: 코드 10자리", "- 쓰임: 사용, 코드 10자리", "- 기타: Z"]);
  });

  it("card_skips_empty_and_caps_12: 빈 칸은 빼고 12줄 넘으면 남은 칸 수만 적는다", () => {
    const fields = Array.from({ length: 15 }, (_, i) => field(`f${i}`, `v${i}`));
    const text = pressCardText({
      screen: "화면",
      button: { label: "저장", place: "" },
      forms: [form("a", [field("empty", ""), field("blank", "   "), ...fields.slice(0, 10)]), form("b", fields.slice(10))],
      aiFilled: new Set(),
      gridEdits: [],
      why: "",
    });
    const lines = text.split("\n");
    expect(lines).toHaveLength(1 + 12 + 1);
    expect(lines[1]).toBe("- f0: v0");
    expect(lines[12]).toBe("- f11: v11");
    expect(lines[13]).toBe("- … 외 3칸");
    expect(text).not.toContain("empty");
    expect(text).not.toContain("blank");
  });

  it("form_heads: formHeads 면 폼마다 이름·건 줄을 먼저 적고, 칸 12줄 상한은 폼을 합쳐 센다", () => {
    const many = Array.from({ length: 11 }, (_, i) => field(`f${i}`, `v${i}`));
    const text = pressCardText({
      screen: "용어 관리",
      button: { label: "삭제", place: "" },
      forms: [{ ...form("a", many, "용어 상세"), key: "신규" }, { ...form("b", [field("g", "1"), field("h", "2")], ""), key: "입력#2" }, { ...form("c", [field("i", "3")], "유사어"), key: "S1" }],
      formHeads: true,
      aiFilled: new Set(["a|신규|f0"]),
      gridEdits: [],
      why: "",
    });
    expect(text.split("\n")).toEqual([
      "용어 관리 › [삭제]",
      "- 입력 폼 「용어 상세」 (신규)",
      ...many.map((f, i) => `· ${f.label}: v${i}${i === 0 ? " ●" : ""}`),
      "- 입력 폼",
      "· g: 1",
      "- 입력 폼 「유사어」 (건 S1)",
      "- … 외 2칸",
    ]);
  });

  it("form_heads_skip_empty: 값이 하나도 없는 폼은 머리 줄도 싣지 않는다(13e W6, #35 빈 「팀 표준 역할 그룹」)", () => {
    const text = pressCardText({
      screen: "팀 기본 권한",
      button: { label: "저장", place: "" },
      forms: [{ ...form("a", [field("d", "+ 물류팀 그룹")], "저장 안 한 팀 표준 변경"), key: "DEPT_007" }, { ...form("b", [field("pick", "")], "팀 표준 역할 그룹"), key: "입력" }],
      formHeads: true,
      aiFilled: new Set(["b|입력|pick"]),
      gridEdits: [],
      why: "",
    });
    expect(text.split("\n")).toEqual(["팀 기본 권한 › [저장]", "- 입력 폼 「저장 안 한 팀 표준 변경」 (건 DEPT_007)", "· d: + 물류팀 그룹"]);
  });

  it("form_heads_keep_keyed_record: 건 키가 있는 폼은 보이는 값이 비어도 「(건 X)」 머리를 싣는다(fix1 Z9)", () => {
    const text = pressCardText({
      screen: "용어 관리",
      button: { label: "삭제", place: "" },
      forms: [{ ...form("a", [field("f", "")], "용어 상세"), key: "T001" }, { ...form("b", [field("g", "")], "고르기"), key: "입력" }],
      formHeads: true,
      aiFilled: new Set(),
      gridEdits: [],
      why: "",
    });
    expect(text.split("\n")).toEqual(["용어 관리 › [삭제]", "- 입력 폼 「용어 상세」 (건 T001)"]);
  });

  it("card_lists_grid_edits_capped_10: 목록마다 고친 행 수를 적고 고친 칸은 10줄까지", () => {
    const cells = Array.from({ length: 12 }, (_, i) => `${i} 상태: 사용`);
    const text = pressCardText({
      screen: "메뉴 관리",
      button: { label: "저장", place: "메뉴" },
      forms: [],
      aiFilled: new Set(),
      gridEdits: [
        { title: "메뉴", inserted: 1, deleted: 2, updated: 7, hidden: 3, cells },
        { title: "", inserted: 0, deleted: 0, updated: 1, hidden: 0, cells: ["9 이름: 가"] },
        { title: "권한", unreadable: true },
      ],
      why: "순서를 저장합니다.",
    });
    const lines = text.split("\n");
    expect(lines[0]).toBe("메뉴 관리 › 메뉴 › [저장]");
    expect(lines[1]).toBe("- 목록 「메뉴」 추가 1행 · 삭제 2행 · 바뀐 행 7개 (걸러 숨은 행 3개 포함)");
    expect(lines.slice(2, 12)).toEqual(cells.slice(0, 10).map((c) => `· ${c}`));
    expect(lines[12]).toBe("· … 외 2칸");
    expect(lines[13]).toBe("- 목록 바뀐 행 1개");
    expect(lines[14]).toBe("· 9 이름: 가");
    expect(lines[15]).toBe("- 목록 「권한」: 바뀐 내용을 읽지 못함");
    expect(lines[16]).toBe("AI 설명: 순서를 저장합니다.");
  });

  it("card_lists_checked_rows: 체크된 행은 목록마다 한 줄, 이름 5개까지, 체크 없는 목록은 싣지 않는다", () => {
    const text = pressCardText({
      screen: "사용자 역할 복사",
      button: { label: "선택 사용자를 대상자로 넣기", place: "" },
      forms: [],
      aiFilled: new Set(),
      gridEdits: [],
      checked: [
        { title: "전체 사용자", keys: ["U1", "U2"], hidden: 0 },
        { title: "대상자", keys: [], hidden: 0 },
        { title: "", keys: ["A", "B", "C", "D", "E", "F"], hidden: 1 },
        { title: "숨음", keys: [], hidden: 2 },
        { title: "기록", unreadable: true },
      ],
      why: "",
    });
    expect(text.split("\n")).toEqual([
      "사용자 역할 복사 › [선택 사용자를 대상자로 넣기]",
      "- 체크된 행 (전체 사용자) 2개: U1, U2",
      "- 체크된 행 7개: A, B, C, D, E 외 2개 (걸러 숨은 행 1개 포함)",
      "- 체크된 행 (숨음) 2개 (걸러 숨은 행 2개 포함)",
      "- 체크된 행 (기록): 읽지 못함",
    ]);
  });

  it("card_target_row_first_no_checked: 고른 행에 일하는 단추는 머리 바로 아래 고른 행을 싣고 체크된 행은 싣지 않는다(13i)", () => {
    const text = pressCardText({
      screen: "메뉴 관리",
      button: { label: "행삭제", place: "메뉴 목록" },
      forms: [],
      aiFilled: new Set(),
      gridEdits: [{ title: "메뉴 목록", inserted: 0, updated: 0, deleted: 1, hidden: 0, cells: ["메뉴 C · C (삭제)"] }],
      checked: [{ title: "메뉴 목록", keys: ["메뉴 B · B"], hidden: 0 }],
      target: { title: "메뉴 목록", name: "메뉴 A · A" },
      why: "A 를 뺍니다.",
      warning: "경고",
    });
    expect(text.split("\n")).toEqual(["메뉴 관리 › 메뉴 목록 › [행삭제]", "경고", "- 고른 행 (메뉴 목록): 메뉴 A · A", "- 목록 「메뉴 목록」 삭제 1행", "· 메뉴 C · C (삭제)", "AI 설명: A 를 뺍니다."]);
  });
});

describe("pressCardSurface·pickCoversCard", () => {
  const input = (over: Partial<Parameters<typeof pressCardModel>[0]> = {}) => ({
    screen: "사용자 관리",
    button: { label: "비활성화", place: "비활성화 · 김해동" },
    forms: [form("dialog", [field("reason", "업체 요청", "사유"), field("no", "41000132", "사번")], "비활성화")],
    aiFilled: new Set(["dialog|k|reason"]),
    gridEdits: [],
    why: "김해동 비활성화",
    ...over,
  });

  it("card_surface_table: 폼은 표로, AI 가 넣은 칸을 먼저, 값은 글자 그대로 싣고 단추는 없다", () => {
    const s = pressCardSurface(pressCardModel(input()));
    const root = s.components.root;
    expect(root.component).toBe("Column");
    expect(root.children).toEqual(["head", "form0", "why"]);
    expect(s.components.head.text).toBe("사용자 관리 › 비활성화 · 김해동 › [비활성화]");
    const table = s.components.form0;
    expect(table.component).toBe("ResultTable");
    expect(table.rows).toEqual([
      { label: "사유", value: "업체 요청", ai: AI_MARK },
      { label: "사번", value: "41000132", ai: "" },
    ]);
    expect((table.columns as { format: string }[]).every((c) => c.format === "text")).toBe(true);
    expect(Object.values(s.components).some((c) => c.component === "Button")).toBe(false);
  });

  it("card_surface_keeps_lines: 경고·고른 행·목록·체크 줄을 빼지 않는다", () => {
    const s = pressCardSurface(
      pressCardModel(
        input({
          warning: "바뀐 칸이 보이지 않습니다",
          gridEdits: [{ title: "사용자 목록", inserted: 1, updated: 0, deleted: 0, hidden: 0, cells: ["김해동 사용자명: 김해동"] }, { title: "역할", unreadable: true }],
          checked: [{ title: "사용자 목록", keys: ["a"], hidden: 0 }],
        }),
      ),
    );
    expect(s.components.root.children).toEqual(["head", "warning", "form0", "grid0", "grid1", "checked0", "why"]);
    expect(s.components.grid0.title).toBe("목록 「사용자 목록」 추가 1행");
    expect(s.components.grid1.text).toBe("목록 「역할」: 바뀐 내용을 읽지 못함");
    expect(s.components.checked0.text).toBe("체크된 행 (사용자 목록) 1개: a");
  });

  it("pick_covers_card: AI 가 넣은 칸이 모두 고른 값이고 다른 변경이 없을 때만 참", () => {
    expect(pickCoversCard(pressCardModel(input()), new Set(["업체 요청"]))).toBe(true);
    expect(pickCoversCard(pressCardModel(input()), new Set(["보안 점검"]))).toBe(false);
    expect(pickCoversCard(pressCardModel(input({ aiFilled: new Set() })), new Set(["업체 요청"]))).toBe(false);
    expect(pickCoversCard(pressCardModel(input({ warning: "경고" })), new Set(["업체 요청"]))).toBe(false);
    expect(pickCoversCard(pressCardModel(input({ target: { title: "목록", name: "김해동" } })), new Set(["업체 요청"]))).toBe(false);
    expect(
      pickCoversCard(pressCardModel(input({ gridEdits: [{ title: "목록", inserted: 1, updated: 0, deleted: 0, hidden: 0, cells: [] }] })), new Set(["업체 요청"])),
    ).toBe(false);
    expect(pickCoversCard(pressCardModel(input({ aiFilled: new Set(["dialog|k|reason", "dialog|k|no"]) })), new Set(["업체 요청"]))).toBe(false);
  });
});
