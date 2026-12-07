/** @vitest-environment happy-dom */
import type { ChatPanelItem } from "@dk-oasis/shared/chat-panel";
import { describe, expect, it } from "vitest";
import { chatFileName, chatHtml, pressedLine } from "./chat-export";

const now = new Date(2026, 11, 4, 9, 5);
const doc = (items: ChatPanelItem[], truncated = false) =>
  new DOMParser().parseFromString(chatHtml(items, new Map([["q", { at: now, screen: "사용자 관리" }]]), now, truncated), "text/html");

describe("대화 내려받기", () => {
  it("질문(시각·화면·그림), 답(표·근거), 바꾼 값, 코드, 오류를 순서대로 넣는다", () => {
    const d = doc([
      { id: "q", kind: "user", text: "몇 건?", images: [{ id: "1", url: "data:image/png;base64,AAAA", name: "a.png" }] },
      { id: "c", kind: "code", text: "x < 1" },
      { id: "ch", kind: "changes", changes: [{ label: "1 수량", before: "", after: "3" }], note: "되돌렸습니다" },
      { id: "a", kind: "assistant", text: "**2건**\n\n| 가 | 나 |\n|---|---|\n| 1 | 2 |", links: [{ id: "0", label: "사용자 관리 > 찾기" }], suggestions: ["다음?"] },
      { id: "e", kind: "error", text: "오류" },
    ]);
    const text = d.body.textContent ?? "";
    for (const s of ["질문 · 2026-12-04 09:05 · 화면: 사용자 관리", "몇 건?", "x < 1", "1 수량 (빈값) → 3", "되돌렸습니다", "2건", "근거: 사용자 관리 > 찾기", "오류"]) expect(text).toContain(s);
    expect(text).not.toContain("다음?");
    expect(d.querySelectorAll("td")).toHaveLength(2);
    expect(d.querySelector("img")?.getAttribute("src")).toBe("data:image/png;base64,AAAA");
    expect(text).not.toContain("앞부분은");
    expect(doc([], true).body.textContent).toContain("앞부분은 빠졌습니다");
  });

  it("HTML 과 바깥 주소는 글자로만 남는다", () => {
    const evil = `<img src=x onerror=alert(1)><script>1</script> "'`;
    const d = doc([
      { id: "q", kind: "user", text: evil, images: [{ id: "1", url: 'data:image/png;base64,AA"><script>', name: evil }, { id: "2", url: "https://a/b.png", name: "b" }] },
      { id: "a", kind: "assistant", text: `${evil}\n\n\`${evil}\`\n- ${evil}`, links: [{ id: "0", label: evil }] },
      { id: "s", kind: "status", text: evil },
      { id: "c", kind: "code", text: `</pre>${evil}` },
    ]);
    expect(d.querySelectorAll("img, script, a, iframe")).toHaveLength(0);
    expect(d.body.textContent).toContain(evil);
  });

  it("export_includes_pressed_line: AI 가 누른 단추와 사용자가 확인한 시각을 남긴다", () => {
    const at = new Date(2026, 11, 4, 12, 1);
    expect(pressedLine("저장", at)).toBe("AI가 [저장]을 눌렀습니다 — 사용자 확인 12:01");
    expect(pressedLine("삭제", new Date(2026, 11, 4, 9, 5))).toBe("AI가 [삭제]를 눌렀습니다 — 사용자 확인 09:05");
    expect(pressedLine("Save", at)).toBe("AI가 [Save]을(를) 눌렀습니다 — 사용자 확인 12:01");
    // 묻지 않고 누른 단추 — 까닭을 적는다.
    expect(pressedLine("저장", at, "auto")).toBe("AI가 [저장]을 눌렀습니다 — 자동 처리 12:01");
    expect(pressedLine("저장", at, "again")).toBe("AI가 [저장]을 눌렀습니다 — 확인한 같은 작업 12:01");
    const d = doc([
      { id: "q", kind: "user", text: "저장해 줘" },
      { id: "p", kind: "status", text: pressedLine("저장", at) },
    ]);
    expect(d.body.textContent).toContain("AI가 [저장]을 눌렀습니다 — 사용자 확인 12:01");
  });

  it("export_pressed_change_fixed: 바꾼 내용의 누른 단추 줄은 「되돌릴 수 없음」 과 함께 남고 칸 수에 들지 않는다", () => {
    const at = new Date(2026, 11, 4, 12, 1);
    const d = doc([{ id: "p", kind: "changes", changes: [{ label: pressedLine("저장", at), before: "", after: "", fixed: true }] }]);
    const text = d.body.textContent ?? "";
    expect(text).toContain("AI가 [저장]을 눌렀습니다 — 사용자 확인 12:01 · 되돌릴 수 없음");
    expect(text).not.toContain("바꾼 값 1개");
    expect(text).not.toContain("(빈값)");
  });

  it("파일 이름", () => expect(chatFileName(now)).toBe("AI대화_20261204_0905.html"));
});
