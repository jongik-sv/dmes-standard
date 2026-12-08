import { describe, expect, it, vi } from "vitest";
import { historyMessages, runTurn, type TurnDeps } from "./agent-loop";
import { parseA2uiSurface } from "@dk-oasis/shared/chat-panel";
import { uiActionLine, uiActionQuestion, uiActionValues } from "./ui-action";
import { QUESTION_MAX, type AiMessage, type AiStepReply, type AiToolCall, type TurnRecord } from "./types";

const text = (t: string): AiStepReply => ({ text: t, toolCalls: [], finish: "stop", thinking: false, remainingToday: 1 });
const calls = (t: string, ...cs: Partial<AiToolCall>[]): AiStepReply => ({ text: t, toolCalls: cs.map((c, i) => ({ id: `x${i}`, name: "run_code", input: { code: "1" }, ...c })), finish: "tool", thinking: false, remainingToday: 1 });

const ui = [
  {
    version: "1.0",
    createSurface: {
      surfaceId: "pick",
      catalogId: "dmes-chat/v1",
      dataModel: { sel: [] },
      components: [
        { id: "root", component: "Column", children: ["p", "b"] },
        { id: "p", component: "ChoicePicker", label: "사용자", options: [{ label: "HONG01", value: "HONG01" }], value: { "@path": "/sel" } },
        { id: "b", component: "Button", child: "bt", action: { event: { name: "pick_user", context: { userId: { "@path": "/sel" } } } } },
        { id: "bt", component: "Text", text: "이 사람으로" },
      ],
    },
  },
];

function harness(replies: AiStepReply[], over: Partial<TurnDeps> = {}) {
  const sent: AiMessage[][] = [];
  const deps: TurnDeps = {
    step: vi.fn(async (m: AiMessage[]) => {
      sent.push(JSON.parse(JSON.stringify(m)));
      return replies.shift() ?? text("끝");
    }),
    runCode: vi.fn(async () => ({ content: "42", error: false })),
    runMenu: vi.fn(async () => ({ content: "열었습니다", error: false })),
    describe: () => null,
    history: [],
    signal: new AbortController().signal,
    ...over,
  };
  return { deps, sent };
}

describe("runTurn — show_ui", () => {
  it("show_ui 하나면 검사해 붙이고 질문을 끝낸다. 기록의 결과는 요약 한 줄", async () => {
    const h = harness([calls("", { name: "show_ui", input: { ui } })]);
    const r = await runTurn("홍길동 퇴직", h.deps);
    expect(r.kind).toBe("answer");
    expect(r.text).toBe("아래 화면에서 골라 주세요.");
    expect(r.ui?.surfaceId).toBe("pick");
    expect(h.deps.step).toHaveBeenCalledTimes(1);
    expect(r.record.messages[1]).toEqual({ role: "tool", toolResults: [{ toolCallId: "x0", content: expect.stringContaining("작은 화면 pick(입력 칸 1개, 단추 pick_user)"), error: false }] });
  });

  it("JSON 글로 와도 읽는다(괄호 하나 빠짐 포함). 답 글이 있으면 그 글", async () => {
    const s = JSON.stringify(ui);
    const h = harness([calls("누구인가요?", { name: "show_ui", input: { ui: `${s.slice(0, -4)}]}]` } })]);
    const r = await runTurn("q", h.deps);
    expect(r).toMatchObject({ kind: "answer", text: "누구인가요?" });
    expect(r.ui?.surfaceId).toBe("pick");
  });

  it("틀린 화면은 오류를 돌려주고 고쳐 쓰게 한다", async () => {
    const bad = [{ version: "1.0", createSurface: { surfaceId: "s", components: [{ id: "root", component: "Text", text: "$/name 님" }] } }];
    const h = harness([calls("", { name: "show_ui", input: { ui: bad } }), calls("", { name: "show_ui", input: { ui } })]);
    const r = await runTurn("q", h.deps);
    expect(r.ui?.surfaceId).toBe("pick");
    const res = h.sent[1][2];
    expect(res.role === "tool" && res.toolResults[0]).toMatchObject({ error: true, content: expect.stringContaining("그대로 보입니다") });
  });

  it("다른 도구와 함께 부른 show_ui 는 그리지 않는다 — 다른 도구는 실행하고 show_ui 만 다시 부르게 한다", async () => {
    const h = harness([calls("", { name: "run_code" }, { name: "show_ui", input: { ui } }), text("끝")]);
    const r = await runTurn("q", h.deps);
    expect(r.ui).toBeUndefined();
    expect(h.deps.runCode).toHaveBeenCalledTimes(1);
    const res = h.sent[1][2];
    expect(res.role === "tool" && res.toolResults.map((x) => x.error)).toEqual([false, true]);
    expect(res.role === "tool" && res.toolResults[1].content).toContain("함께 부르지 않습니다");
  });

  it("단추 없는 화면(표)만 오면 「확인해 주세요」", async () => {
    const table = [{ version: "1.0", createSurface: { surfaceId: "t", components: [{ id: "root", component: "Table", columns: [{ key: "a", label: "A" }], rows: [{ a: 1 }] }] } }];
    const r = await runTurn("q", harness([calls("", { name: "show_ui", input: { ui: table } })]).deps);
    expect(r.text).toBe("아래 화면을 확인해 주세요.");
  });

  it("인자가 없거나 비면 실행하지 않는다", async () => {
    const h = harness([calls("", { name: "show_ui", input: {}, invalid: true }), text("죄송")]);
    const r = await runTurn("q", h.deps);
    expect(r.ui).toBeUndefined();
    const res = h.sent[1][2];
    expect(res.role === "tool" && res.toolResults[0].content).toContain("배열이어야");
  });
});

describe("historyMessages — 지난 작은 화면", () => {
  it("지난 질문의 show_ui 인자는 생략 표시로 바꿔 보낸다", () => {
    const t: TurnRecord = {
      question: "q",
      messages: [
        { role: "assistant", text: "", toolCalls: [{ id: "a", name: "show_ui", input: { ui } }] },
        { role: "tool", toolResults: [{ toolCallId: "a", content: "사용자에게 보였습니다", error: false }] },
      ],
      answer: "골라 주세요",
    };
    const out = historyMessages([t], 100_000);
    expect(out[1]).toEqual({ role: "assistant", text: "", toolCalls: [{ id: "a", name: "show_ui", input: { ui: "(지난 작은 화면 — 생략)" } }] });
    expect(JSON.stringify(out)).not.toContain("ChoicePicker");
  });
});

describe("ui-action", () => {
  const a = { surfaceId: "pick", name: "pick_user", context: { userId: ["HONG01"], top: true, memo: null }, userMessage: "이 사람으로" };
  it("채팅 한 줄은 단추 글과 값, AI 글은 단추 이름과 JSON", () => {
    expect(uiActionLine(a)).toBe("이 사람으로 · HONG01 · 예 · (빈값)");
    expect(uiActionQuestion(a)).toBe('[작은 화면 답] 사용자가 작은 화면 pick 에서 「이 사람으로」(pick_user) 단추를 눌렀다. 이 값으로 하던 일을 이어 한다.\n값: {"userId":["HONG01"],"top":true,"memo":null}');
  });
  it("고르기 칸의 값은 보이던 글로 바꿔 보인다(AI 글은 값 그대로)", async () => {
    const r = await runTurn("q", harness([calls("", { name: "show_ui", input: { ui } })]).deps);
    expect(uiActionLine({ ...a, context: { userId: ["HONG01"] } }, r.ui)).toBe("이 사람으로 · HONG01");
    const named = { ...r.ui!, components: { ...r.ui!.components, p: { ...r.ui!.components.p, options: [{ label: "홍길동 (HONG01)", value: "HONG01" }] } } };
    expect(uiActionLine({ ...a, context: { userId: ["HONG01"] } }, named)).toBe("이 사람으로 · 홍길동 (HONG01)");
  });

  it("FormCard 는 「칸 이름 값」, select 값은 보이던 글, 빈 칸은 뺀다", () => {
    const form = parseA2uiSurface([
      {
        version: "1.0",
        createSurface: {
          surfaceId: "retire",
          catalogId: "dmes-chat/v1",
          components: [
            {
              id: "root",
              component: "FormCard",
              fields: [
                { key: "reason", label: "사유", type: "select", options: [{ value: "RESIGN", label: "퇴사" }, "계약 종료"], required: true },
                { key: "memo", label: "메모" },
                { key: "notify", label: "본인에게 알림", type: "checkbox" },
              ],
              actionLabel: "사유 넣기",
            },
          ],
        },
      },
    ]);
    if (!form.ok) throw new Error(form.errors.join());
    const act = { surfaceId: "retire", name: "retire", context: { reason: "RESIGN", memo: "", notify: true }, userMessage: "사유 넣기" };
    expect(uiActionLine(act, form.surface)).toBe("사유 넣기 · 사유 퇴사 · 본인에게 알림 예");
    expect(uiActionLine({ ...act, context: { reason: "계약 종료", memo: "인사팀 통보", notify: false } }, form.surface)).toBe("사유 넣기 · 사유 계약 종료 · 메모 인사팀 통보 · 본인에게 알림 아니오");
  });

  it("값이 길면 질문 글자 수 안으로 자른다", () => {
    const q = uiActionQuestion({ ...a, context: { body: "가".repeat(5000) } });
    expect(q.length).toBeLessThanOrEqual(QUESTION_MAX);
    expect(q.endsWith("…(잘림)")).toBe(true);
  });
});

describe("uiActionValues", () => {
  it("picked_values: 고른 값과 보인 이름을 모두 싣고 빈 값·참거짓은 뺀다", () => {
    const surface = {
      surfaceId: "why",
      dataModel: {},
      components: {
        root: { id: "root", component: "PickList" as const, options: [{ value: "vendor", title: "업체 요청" }], action: { event: { name: "why" } } },
      },
    };
    const values = uiActionValues({ surfaceId: "why", name: "why", userMessage: "이 사유로", context: { value: "vendor", note: "", notify: true, ids: ["A1", 7] } }, surface);
    expect(values).toEqual(["vendor", "업체 요청", "A1", "7"]);
  });
});
