import { describe, expect, it } from "vitest";
import type { ChatPanelItem } from "@dk-oasis/shared/chat-panel";
import { buildConversationJson, buildFeedbackParams, didWork, shouldAskFeedback } from "./feedback";
import type { AiMessage, TurnRecord } from "./types";

const call = (name: string, input: Record<string, unknown>): AiMessage => ({ role: "assistant", text: "", toolCalls: [{ id: "c1", name, input }] });
const record = (...messages: AiMessage[]): TurnRecord => ({ question: "q", messages, answer: "a" });

describe("didWork — 일을 한 답", () => {
  it("코드 실행·화면 열기는 일, 도움말·메뉴 찾기·작은 화면·도구 없음은 아니다", () => {
    expect(didWork(record(call("run_code", { code: "search()" })))).toBe(true);
    expect(didWork(record(call("menu_cli", { command: "menu open mcm/roleMng" })))).toBe(true);
    expect(didWork(record(call("menu_cli", { command: "  menu open x" })))).toBe(true);
    expect(didWork(record(call("menu_cli", { command: "menu find 역할" })))).toBe(false);
    expect(didWork(record(call("menu_cli", { command: "help find 저장" })))).toBe(false);
    expect(didWork(record(call("menu_cli", { command: "menu list" })))).toBe(false);
    expect(didWork(record(call("show_ui", { ui: [] })))).toBe(false);
    expect(didWork(record())).toBe(false);
    expect(didWork(record({ role: "assistant", text: "답" }))).toBe(false);
  });
});

describe("shouldAskFeedback — 가끔 묻기", () => {
  const base = { didWork: true, askedThisConversation: false, rate: 0.2, random: 0.1 };
  it("일을 했고, 이 대화에서 안 물었고, random < rate 일 때만", () => {
    expect(shouldAskFeedback(base)).toBe(true);
    expect(shouldAskFeedback({ ...base, random: 0.2 })).toBe(false);
    expect(shouldAskFeedback({ ...base, random: 0.9 })).toBe(false);
    expect(shouldAskFeedback({ ...base, didWork: false })).toBe(false);
    expect(shouldAskFeedback({ ...base, askedThisConversation: true })).toBe(false);
    expect(shouldAskFeedback({ ...base, alreadyRated: true })).toBe(false);
  });
  it("rate 0 = 안 물음, 1 = 늘(일을 한 답에서), 범위 밖·NaN 은 자른다", () => {
    expect(shouldAskFeedback({ ...base, rate: 0, random: 0 })).toBe(false);
    expect(shouldAskFeedback({ ...base, rate: 1, random: 0.999 })).toBe(true);
    expect(shouldAskFeedback({ ...base, rate: 5, random: 0.999 })).toBe(true);
    expect(shouldAskFeedback({ ...base, rate: -1, random: 0 })).toBe(false);
    expect(shouldAskFeedback({ ...base, rate: Number.NaN, random: 0 })).toBe(false);
  });
});

const items: ChatPanelItem[] = [
  { id: "i1", kind: "user", text: "역할 복사해줘", images: [{ id: "g", url: "data:image/png;base64,AAAA", name: "캡처.png" }] },
  { id: "i2", kind: "code", text: "search()" },
  { id: "i3", kind: "changes", changes: [{ label: "R1 이름", before: "", after: "김" }, { label: "[저장] 누름", before: "", after: "", fixed: true }] },
  { id: "i4", kind: "assistant", text: "복사했습니다", suggestions: ["더"], links: [{ id: "0", label: "역할 관리" }], feedback: { asked: true } },
];
const history = [record(call("run_code", { code: "search()" }), { role: "tool", toolResults: [{ toolCallId: "c1", content: "3건", error: false }] })];

describe("buildFeedbackParams — 보낼 값", () => {
  const base = { turnId: "t1", pageId: "mcm/roleMng", question: "역할 복사해줘", ratedItemId: "i4", items, history };

  it("4~5 점은 점수만(대화·아쉬운 점 없음). 사용자 ID 는 보내지 않는다", () => {
    const p = buildFeedbackParams({ ...base, score: 5, source: "ASKED", comment: "좋음" });
    expect(p).toEqual({ turnId: "t1", score: 5, source: "ASKED", question: "역할 복사해줘", pageId: "mcm/roleMng" });
  });

  it("1~3 점은 아쉬운 점(앞뒤 빈칸 뗌, 500자)과 대화 전체(보인 대화 + 도구 기록)를 보낸다. 그림은 이름만", () => {
    const p = buildFeedbackParams({ ...base, score: 2, source: "USER", comment: `  ${"가".repeat(600)} ` });
    expect(p.source).toBe("USER");
    expect(p.commentTxt).toBe("가".repeat(500));
    const conv = JSON.parse(String(p.convJson));
    expect(conv).toMatchObject({ v: 1, ratedItemId: "i4", truncated: false });
    expect(conv.items[0]).toEqual({ id: "i1", kind: "user", text: "역할 복사해줘", images: ["캡처.png"] });
    expect(conv.items[2].changes).toEqual([{ label: "R1 이름", before: "", after: "김" }, { label: "[저장] 누름", fixed: true }]);
    expect(conv.items[3]).toMatchObject({ kind: "assistant", links: ["역할 관리"], suggestions: ["더"] });
    expect(conv.transcript[0].messages[0].toolCalls[0]).toMatchObject({ name: "run_code", input: { code: "search()" } });
    expect(String(p.convJson)).not.toContain("base64");
  });

  it("아쉬운 점이 비면 칸을 빼고, 잘못된 pageId 는 보내지 않는다. 질문은 2000자", () => {
    const p = buildFeedbackParams({ ...base, pageId: "<x>", question: "q".repeat(2100), score: 1, source: "ASKED", comment: "  " });
    expect(p).not.toHaveProperty("commentTxt");
    expect(p).not.toHaveProperty("pageId");
    expect(String(p.question)).toHaveLength(2000);
    expect(p).toHaveProperty("convJson");
  });
});

describe("buildConversationJson — 상한", () => {
  it("넘으면 오래된 기록부터 빼고 truncated 로 표시한다", () => {
    const big = Array.from({ length: 5 }, (_, i) => ({ question: `q${i}`, messages: [], answer: "x".repeat(1000) }));
    const s = buildConversationJson({ ratedItemId: "i4", items, history: big, max: 3000 });
    expect(s.length).toBeLessThanOrEqual(3000);
    const conv = JSON.parse(s);
    expect(conv.truncated).toBe(true);
    expect(conv.transcript.map((t: TurnRecord) => t.question)).toEqual(conv.transcript.length ? ["q3", "q4"].slice(-conv.transcript.length) : []);
    expect(conv.items).toHaveLength(4);
  });

  it("한 항목이 너무 크면 뒤쪽 글만 남긴 올바른 JSON 객체", () => {
    const huge: ChatPanelItem[] = [{ id: "a", kind: "assistant", text: '"\\'.repeat(5000) }];
    const s = buildConversationJson({ ratedItemId: "a", items: huge, history: [], max: 2000 });
    expect(s.length).toBeLessThanOrEqual(2000);
    const conv = JSON.parse(s);
    expect(conv.truncated).toBe(true);
    expect(typeof conv.tail).toBe("string");
  });
});
