import { describe, expect, it } from "vitest";
import type { ScreenFormDescription } from "@dk-oasis/shared/screen-ops";
import { pressCardText } from "./press-card";

const field = (key: string, value: string, label = key) => ({ key, label, editable: true, value, type: "text" });
const form = (gridId: string, fields: ReturnType<typeof field>[], title = "컬럼 상세"): ScreenFormDescription => ({ gridId, title, key: "k", canNew: false, fields });

describe("pressCardText", () => {
  it("card_lists_form_values_with_ai_mark: 폼 값을 적고 AI 가 넣은 칸에 ● 를 붙인다", () => {
    const text = pressCardText({
      screen: "컬럼 사전",
      button: { label: "저장", place: "" },
      forms: [form("detail", [field("logical", "설비 상태 코드", "논리명"), field("physical", "EQP_STAT_CD", "표준 물리명")])],
      aiFilled: new Set(["detail|logical"]),
      gridEdits: [],
      why: "새 컬럼을 저장합니다.",
    });
    expect(text).toBe("컬럼 사전 › [저장]\n- 논리명: 설비 상태 코드 ●\n- 표준 물리명: EQP_STAT_CD\n까닭: 새 컬럼을 저장합니다.");
  });

  it("자리와 행을 머리에 적고, 까닭이 없으면 까닭 줄을 빼고, 긴 값은 줄인다", () => {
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

  it("card_lists_grid_edits_capped_10: 목록마다 고친 행 수를 적고 고친 칸은 10줄까지", () => {
    const cells = Array.from({ length: 12 }, (_, i) => `${i} 상태: 사용`);
    const text = pressCardText({
      screen: "메뉴 관리",
      button: { label: "저장", place: "메뉴" },
      forms: [],
      aiFilled: new Set(),
      gridEdits: [
        { title: "메뉴", rows: 7, cells },
        { title: "", rows: 1, cells: ["9 이름: 가"] },
      ],
      why: "순서를 저장합니다.",
    });
    const lines = text.split("\n");
    expect(lines[0]).toBe("메뉴 관리 › 메뉴 › [저장]");
    expect(lines[1]).toBe("- 목록 「메뉴」 고친 행 7개");
    expect(lines.slice(2, 12)).toEqual(cells.slice(0, 10).map((c) => `· ${c}`));
    expect(lines[12]).toBe("· … 외 2칸");
    expect(lines[13]).toBe("- 목록 고친 행 1개");
    expect(lines[14]).toBe("· 9 이름: 가");
    expect(lines[15]).toBe("까닭: 순서를 저장합니다.");
  });
});
