/** @vitest-environment happy-dom */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { blockedReason } from "./dialog-block";

/** 공통 Modal 과 같은 모양 — 제목·본문·바닥 단추. */
function dialog(title: string, body: string, footer = "바닥단추") {
  const d = document.createElement("section");
  d.setAttribute("role", "dialog");
  d.setAttribute("aria-modal", "true");
  d.innerHTML = `<header><h2 class="mantine-Modal-title">${title}</h2></header><div class="cm-modal-body"><div class="error-modal__body"><p>${body}</p></div><div class="cm-modal-footer"><button>${footer}</button></div></div>`;
  document.body.appendChild(d);
  return d;
}

// happy-dom 은 배치를 계산하지 않는다 — 붙은 요소는 보이는 것으로 본다.
const real = HTMLElement.prototype.getClientRects;
beforeEach(() => {
  HTMLElement.prototype.getClientRects = function () {
    return (this.isConnected ? [{}] : []) as unknown as DOMRectList;
  };
});
afterEach(() => {
  HTMLElement.prototype.getClientRects = real;
  document.body.innerHTML = "";
});

describe("blockedReason — 대화 상자가 막을 때 AI 가 읽는 글", () => {
  it("창이 없거나 허용한 수 안이면 null", () => {
    expect(blockedReason()).toBeNull();
    dialog("퇴직 처리 · 사용자", "저장 전에 바뀌는 내용을 확인하세요.");
    expect(blockedReason(1)).toBeNull();
  });

  it("맨 위 창의 제목과 본문 글을 싣고, 창의 단추는 press 로 닫거나 이어서 하라고 알린다(#22)", () => {
    dialog("오류", "입력값이 올바르지 않습니다: 없는 마스터 데이터입니다: CHK_CD1");
    const why = blockedReason(0) ?? "";
    expect(why).toContain("「오류」");
    expect(why).toContain("없는 마스터 데이터입니다: CHK_CD1");
    expect(why).not.toContain("바닥단추");
    expect(why).toContain("buttons()");
    expect(why).toContain("press");
    expect(why).toContain("사용자에게");
  });

  it("본문 글은 200자에서 자른다", () => {
    dialog("오류", "쀍".repeat(500));
    expect((blockedReason(0) ?? "").match(/쀍+/)?.[0].length).toBe(200);
  });
});
