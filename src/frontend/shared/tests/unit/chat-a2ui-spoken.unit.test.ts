/** @vitest-environment happy-dom */
import { act, createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ChatPanel, parseA2uiSurface, type A2uiSurface, type ChatPanelProps } from "../../src/components/chat-panel";
import { confirmAnswer, dateOf, matchSpoken, numberOf, ordinalOf, timeOf } from "../../src/components/chat-panel/a2ui/spoken";
import { getAtPath } from "../../src/components/chat-panel/a2ui/surface";
import { renderWithMantine, rerender, type Rendered } from "./mantine-test-utils";

const surfaceOf = (components: unknown[], dataModel: Record<string, unknown> = {}): A2uiSurface => {
  const r = parseA2uiSurface([{ version: "1.0", createSurface: { surfaceId: "s1", catalogId: "dmes-chat/v1", dataModel, components } }]);
  if (!r.ok) throw new Error(r.errors.join("\n"));
  return r.surface;
};

/** 고르기(ChoicePicker) + 단추 하나. */
const choice = () =>
  surfaceOf(
    [
      { id: "root", component: "Column", children: ["picker", "ok"] },
      {
        id: "picker",
        component: "ChoicePicker",
        label: "사유",
        variant: "mutuallyExclusive",
        options: [
          { label: "고장", value: "BROKEN" },
          { label: "점검", value: "CHECK" },
          { label: "자재 부족", value: "SHORT" },
        ],
        value: { "@path": "/reason" },
        "@checks": [{ condition: { "@call": "required", args: { value: { "@path": "/reason" } } }, message: "하나를 고르세요" }],
      },
      { id: "ok", component: "Button", child: "okText", variant: "primary", action: { event: { name: "pick_reason", context: { reason: { "@path": "/reason" } } } } },
      { id: "okText", component: "Text", text: "보내기" },
    ],
    { reason: [] },
  );

/** 단추 둘(예·아니요 꼴). */
const twoButtons = () =>
  surfaceOf([
    { id: "root", component: "Row", children: ["a", "b"] },
    { id: "a", component: "Button", child: "at", action: { event: { name: "keep" } } },
    { id: "at", component: "Text", text: "그대로 두기" },
    { id: "b", component: "Button", child: "bt", action: { event: { name: "drop" } } },
    { id: "bt", component: "Text", text: "지우기" },
  ]);

const pickList = () =>
  surfaceOf([
    {
      id: "root",
      component: "PickList",
      options: [
        { value: "41000205", title: "정시우 (41000205)", sub: "영업1팀" },
        { value: "41000207", title: "조예준 (41000207)", sub: "영업1팀" },
        { value: "41000301", title: "한지민 (41000301)", sub: "품질팀" },
      ],
      action: { event: { name: "pick_user" } },
    },
  ]);

const form = () =>
  surfaceOf([
    {
      id: "root",
      component: "FormCard",
      title: "작업 중지 요청",
      fields: [
        { key: "qty", label: "수량", type: "number", required: true },
        { key: "reason", label: "사유", required: true },
        { key: "day", label: "중지일", type: "date" },
        { key: "kind", label: "구분", type: "select", options: ["긴급", "일반"] },
      ],
      actionLabel: "요청",
      action: { event: { name: "stop_req" } },
    },
  ]);

const oneField = () =>
  surfaceOf([
    {
      id: "root",
      component: "FormCard",
      fields: [{ key: "memo", label: "메모", required: true }],
      action: { event: { name: "memo" } },
    },
  ]);

const TODAY = new Date(2026, 11, 9);

describe("말 풀기 낱말", () => {
  it("자리 — 첫 번째·두번째·2번·마지막", () => {
    expect(ordinalOf("첫 번째")).toBe(0);
    expect(ordinalOf("두번째로 해줘")).toBe(1);
    expect(ordinalOf("2번")).toBe(1);
    expect(ordinalOf("세 번째 거")).toBe(2);
    expect(ordinalOf("마지막 거로")).toBe(-1);
    expect(ordinalOf("고장")).toBeNull();
  });
  it("숫자·날짜·시각", () => {
    expect(numberOf("5개")).toBe(5);
    expect(numberOf("1,200")).toBe(1200);
    expect(numberOf("삼십오")).toBe(35);
    expect(numberOf("열")).toBe(10);
    expect(dateOf("내일", TODAY)).toBe("2026-12-10");
    expect(dateOf("12월 24일", TODAY)).toBe("2026-12-24");
    expect(dateOf("2027-01-05", TODAY)).toBe("2027-01-05");
    expect(timeOf("오후 2시 반")).toBe("14:30");
    expect(timeOf("09:05")).toBe("09:05");
  });
  it("확인 카드 답 — 계속 쪽·아니요 쪽·모름", () => {
    for (const t of ["계속", "네", "예", "응", "그래", "진행해", "확인", "좋아", "OK", "yes", "계속해 주세요", "네 계속해"]) expect(confirmAnswer(t)).toBe("yes");
    for (const t of ["아니요", "아니", "아니오", "취소", "그만", "멈춰", "no", "아니 취소"]) expect(confirmAnswer(t)).toBe("no");
    for (const t of ["수량 5", "왜 묻는 거야", "", "어", "네?", "계속?"]) expect(confirmAnswer(t)).toBeNull();
  });
  it("문장으로 된 말은 확인 카드 답이 아니다 — 2026-12-09 「서비스 목록 닫기」 는 이 길로 눌리지 않았다", () => {
    for (const t of ["서비스 목록에는 그리드 설정에서 엑셀 내려 받을 수 있는데", "서비스 목록을 엑셀로 내려받을 수 있어?", "엑셀로 받아줘"]) expect(confirmAnswer(t)).toBeNull();
  });
});

describe("matchSpoken", () => {
  it("단추 글이면 그 단추를 누른다", () => {
    const s = twoButtons();
    expect(matchSpoken(s, s.dataModel, "지우기")?.press).toEqual({ kind: "button", id: "b", scope: "", label: "지우기" });
    expect(matchSpoken(s, s.dataModel, "그대로 두기로 해줘")?.press).toMatchObject({ id: "a" });
    const yn = surfaceOf([
      { id: "root", component: "Row", children: ["y", "n"] },
      { id: "y", component: "Button", child: "yt", action: { event: { name: "yes" } } },
      { id: "yt", component: "Text", text: "예" },
      { id: "n", component: "Button", child: "nt", action: { event: { name: "no" } } },
      { id: "nt", component: "Text", text: "아니요" },
    ]);
    expect(matchSpoken(yn, yn.dataModel, "아니요")?.press).toMatchObject({ id: "n" });
  });

  it("고르기 — 글 그대로, 자리, 겹치는 글 하나. 고르는 것만 있는 화면은 바로 누른다", () => {
    const s = choice();
    const a = matchSpoken(s, s.dataModel, "고장이요")!;
    expect(getAtPath(a.model, "/reason")).toEqual(["BROKEN"]);
    expect(a.changed).toEqual(["/reason"]);
    expect(a.press).toMatchObject({ kind: "button", id: "ok" });
    expect(getAtPath(matchSpoken(s, s.dataModel, "두 번째")!.model, "/reason")).toEqual(["CHECK"]);
    expect(getAtPath(matchSpoken(s, s.dataModel, "마지막")!.model, "/reason")).toEqual(["SHORT"]);
    expect(getAtPath(matchSpoken(s, s.dataModel, "자재")!.model, "/reason")).toEqual(["SHORT"]);
  });

  it("PickList — 이름·사번·자리로 고르고 그 부품 단추를 누른다", () => {
    const s = pickList();
    const a = matchSpoken(s, s.dataModel, "조예준")!;
    expect(getAtPath(a.model, "/__pick/root")).toEqual(["41000207"]);
    expect(a.press).toEqual({ kind: "composite", id: "root", scope: "" });
    expect(getAtPath(matchSpoken(s, s.dataModel, "41000301")!.model, "/__pick/root")).toEqual(["41000301"]);
    expect(getAtPath(matchSpoken(s, s.dataModel, "첫 번째 사람으로")!.model, "/__pick/root")).toEqual(["41000205"]);
  });

  it("FormCard — 「칸 이름 값」 을 여럿 넣는다. 보내기 말이 없으면 누르지 않는다", () => {
    const s = form();
    const a = matchSpoken(s, s.dataModel, "수량은 5개 사유는 설비 고장이요 중지일 내일 구분 긴급", TODAY)!;
    expect(getAtPath(a.model, "/__form/root")).toEqual({ qty: 5, reason: "설비 고장", day: "2026-12-10", kind: "긴급" });
    expect(a.changed).toHaveLength(4);
    expect(a.press).toBeUndefined();
  });

  it("FormCard — 보내기 말이 있고 검사를 통과하면 누른다. 필수가 비면 누르지 않는다", () => {
    const s = form();
    expect(matchSpoken(s, s.dataModel, "수량 3 사유 점검 보내기")?.press).toEqual({ kind: "composite", id: "root", scope: "" });
    const half = matchSpoken(s, s.dataModel, "수량 3 보내기")!;
    expect(getAtPath(half.model, "/__form/root/qty")).toBe(3);
    expect(half.press).toBeUndefined();
  });

  it("칸 이름 없이 값만 — 빈 필수 칸이 하나뿐이면 그 칸에. 칸 하나짜리 화면은 바로 누른다", () => {
    const s = form();
    const filled = matchSpoken(s, s.dataModel, "수량 7")!.model;
    const b = matchSpoken(s, filled, "모터 과열")!;
    expect(getAtPath(b.model, "/__form/root/reason")).toBe("모터 과열");
    const one = oneField();
    const c = matchSpoken(one, one.dataModel, "모터 교체 예정")!;
    expect(getAtPath(c.model, "/__form/root/memo")).toBe("모터 교체 예정");
    expect(c.press).toMatchObject({ kind: "composite" });
  });

  it("맞는 것이 없거나 묻는 말이면 null — 글은 AI 로 간다", () => {
    const s = choice();
    expect(matchSpoken(s, s.dataModel, "오늘 날씨")).toBeNull();
    expect(matchSpoken(s, s.dataModel, "고장은 뭐야?")).toBeNull();
    expect(matchSpoken(twoButtons(), twoButtons().dataModel, "지우기 하면 어떻게 돼")).toBeNull();
    const f = form();
    expect(matchSpoken(f, f.dataModel, "이 화면 설명해줘")).toBeNull();
    // 아니라는 말 — 거꾸로 누르지 않게 AI 로 보낸다.
    expect(matchSpoken(twoButtons(), twoButtons().dataModel, "지우기 하지마")).toBeNull();
    expect(matchSpoken(s, s.dataModel, "고장 아니야")).toBeNull();
    expect(matchSpoken(s, s.dataModel, "고장 말고 다른 거")).toBeNull();
  });
});

// ── 채팅창에서 ─────────────────────────────────────────────

let r: Rendered | null = null;
afterEach(() => {
  r?.unmount();
  r = null;
});
function props(over: Partial<ChatPanelProps> = {}): ChatPanelProps {
  return { title: "AI 도우미", items: [], width: 380, onWidthChange: vi.fn(), onSend: vi.fn(), onStop: vi.fn(), onNew: vi.fn(), onClose: vi.fn(), onUndo: vi.fn(), ...over };
}
const show = (p: ChatPanelProps) => {
  const el = createElement(ChatPanel, p);
  if (r) rerender(r, el);
  else r = renderWithMantine(el);
};
const tid = (id: string) => document.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
const input = () => document.querySelector('[data-testid="chat-input"]') as HTMLTextAreaElement;
function say(text: string) {
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(input(), text);
    input().dispatchEvent(new Event("input", { bubbles: true }));
  });
  act(() => void input().dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key: "Enter" })));
}

describe("ChatPanel 말·글로 답하기", () => {
  it("확인 카드 — 진행 중이어도 「계속」·「아니요」 로 답한다. 다른 글은 칸에 두고 안내한다", () => {
    const onYes = vi.fn();
    const onNo = vi.fn();
    const p = props({ busyText: "확인 기다림", confirm: { text: "저장할까요?", onYes, onNo } });
    show(p);
    say("수량 5");
    expect(onYes).not.toHaveBeenCalled();
    expect(input().value).toBe("수량 5");
    expect(tid("chat-confirm-hint")?.textContent).toBe("확인 카드는 「계속」 또는 「아니요」로 답합니다");
    expect((tid("chat-send") as HTMLButtonElement).disabled).toBe(false);
    say("어");
    say("네?");
    expect(onYes).not.toHaveBeenCalled();
    say("네 계속해");
    expect(onYes).toHaveBeenCalledTimes(1);
    expect(input().value).toBe("");
    expect(tid("chat-confirm-hint")).toBeNull();
    say("아니요");
    expect(onNo).toHaveBeenCalledTimes(1);
    expect(p.onSend).not.toHaveBeenCalled();
  });

  it("열린 작은 화면에 맞으면 값을 넣고 단추를 누른다 — AI 에 글로 보내지 않는다", () => {
    const onUiAction = vi.fn();
    const p = props({ items: [{ id: "a1", kind: "assistant", text: "사유를 고르세요", ui: choice() }], onUiAction });
    show(p);
    say("두 번째");
    expect(p.onSend).not.toHaveBeenCalled();
    expect(input().value).toBe("");
    expect(onUiAction).toHaveBeenCalledWith("a1", { surfaceId: "s1", name: "pick_reason", context: { reason: ["CHECK"] }, userMessage: "보내기" });
    expect(document.querySelector('[data-testid="chat-ui"] [data-flash]')).not.toBeNull();
  });

  it("값만 넣고 누르지 않는 말 — 칸에 들어가고 보내지 않는다", () => {
    const onUiAction = vi.fn();
    const p = props({ items: [{ id: "a1", kind: "assistant", text: "", ui: form() }], onUiAction });
    show(p);
    say("수량 4");
    expect(p.onSend).not.toHaveBeenCalled();
    expect(onUiAction).not.toHaveBeenCalled();
    expect((document.querySelector('input[aria-label="수량"]') as HTMLInputElement).value).toBe("4");
  });

  it("맞지 않는 글, 잠긴 화면, 다음 질문 뒤의 화면은 AI 로 보낸다", () => {
    const onUiAction = vi.fn();
    const p = props({ items: [{ id: "a1", kind: "assistant", text: "", ui: choice() }], onUiAction });
    show(p);
    say("오늘 날씨 알려줘");
    expect(p.onSend).toHaveBeenLastCalledWith("오늘 날씨 알려줘");
    show({ ...p, items: [{ id: "a1", kind: "assistant", text: "", ui: choice(), uiLocked: true }] });
    say("고장");
    expect(p.onSend).toHaveBeenLastCalledWith("고장");
    show({ ...p, items: [{ id: "a1", kind: "assistant", text: "", ui: choice() }, { id: "u2", kind: "user", text: "다른 질문" }] });
    say("점검");
    expect(p.onSend).toHaveBeenLastCalledWith("점검");
    expect(onUiAction).not.toHaveBeenCalled();
  });
});
