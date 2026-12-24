import { describe, expect, it, vi } from "vitest";
import { historyMessages, runTurn, type TurnDeps } from "./agent-loop";
import { SCREEN_MARKER, type AiMessage, type AiStepReply, type AiToolCall, type TurnRecord } from "./types";

const text = (t: string): AiStepReply => ({ text: t, toolCalls: [], finish: "stop", thinking: false, remainingToday: 1 });
const tools = (...calls: Partial<AiToolCall>[]): AiStepReply => ({ text: "", toolCalls: calls.map((c, i) => ({ id: `x${i}`, name: "run_code", input: { code: "1" }, ...c })), finish: "tool", thinking: false, remainingToday: 1 });

function harness(replies: (AiStepReply | Error)[], over: Partial<TurnDeps> = {}) {
  const sent: AiMessage[][] = [];
  const ctl = new AbortController();
  const deps: TurnDeps = {
    step: vi.fn(async (m: AiMessage[]) => {
      sent.push(JSON.parse(JSON.stringify(m)));
      const r = replies.shift() ?? text("끝");
      if (r instanceof Error) throw r;
      return r;
    }),
    runCode: vi.fn(async () => ({ content: "42", error: false })),
    runMenu: vi.fn(async () => ({ content: "열었습니다", error: false, screen: '{"s":2}' })),
    describe: () => '{"s":1}',
    history: [],
    signal: ctl.signal,
    ...over,
  };
  return { deps, sent, ctl };
}

/** 서버가 보는 규칙 — 도구 호출 바로 뒤에 짝이 맞는 결과, 마지막은 user·tool. */
function assertPaired(messages: AiMessage[]) {
  let waiting: string[] = [];
  for (const m of messages) {
    if (m.role === "tool") {
      expect([...m.toolResults.map((r) => r.toolCallId)].sort()).toEqual([...waiting].sort());
      waiting = [];
    } else {
      expect(waiting).toEqual([]);
      if (m.role === "assistant") waiting = (m.toolCalls ?? []).map((c) => c.id);
    }
  }
  expect(messages[messages.length - 1].role).not.toBe("assistant");
}

describe("runTurn", () => {
  it("글이면 끝난다. 질문 끝에 화면 설명이 붙고 기록에는 안 붙는다", async () => {
    const h = harness([text(" 안녕 ")]);
    const r = await runTurn("질문", h.deps);
    expect(r).toMatchObject({ kind: "answer", text: "안녕", record: { question: "질문", messages: [], answer: "안녕" } });
    expect(h.sent[0]).toEqual([{ role: "user", text: `질문${SCREEN_MARKER}{"s":1}` }]);
  });

  it("도구 결과를 돌려주고 이어 간다. 화면이 바뀌면 결과 끝에 설명", async () => {
    const h = harness([tools({ name: "menu_cli", input: { command: "menu open a:b/c" } }, { name: "run_code" }), text("끝")]);
    const r = await runTurn("q", h.deps);
    expect(r.kind).toBe("answer");
    expect(h.sent[1][2]).toEqual({ role: "tool", toolResults: [{ toolCallId: "x0", content: `열었습니다${SCREEN_MARKER}{"s":2}`, error: false }, { toolCallId: "x1", content: "42", error: false }] });
    h.sent.forEach(assertPaired);
  });

  it("대상 화면이 없으면 설명을 붙이지 않는다", async () => {
    const h = harness([text("a")], { describe: () => null });
    await runTurn("q", h.deps);
    expect(h.sent[0]).toEqual([{ role: "user", text: "q" }]);
  });

  it("16번째도 도구를 부르면 실행하지 않고, 빈 답 대신 한 일·못 한 일 답으로 끝낸다(13e W8, Haiku-2 #1)", async () => {
    const h = harness(Array.from({ length: 20 }, () => tools({})));
    const r = await runTurn("q", h.deps);
    expect(r.kind).toBe("answer");
    expect(r.text).toContain("16번");
    expect(r.text).toContain("여기까지 한 일: 기록된 화면 조작 없음");
    expect(r.text).toContain("못 한 일:");
    expect(r.record.answer).toBe(r.text);
    expect(h.deps.step).toHaveBeenCalledTimes(16);
    expect(h.deps.runCode).toHaveBeenCalledTimes(15);
    h.sent.forEach(assertPaired);
  });

  it("last_step_note: 마지막 호출 앞 도구 결과에 「도구를 부르지 말고 한 일·못 한 일을 답하라」 를 붙인다", async () => {
    const h = harness([...Array.from({ length: 15 }, () => tools({})), text("여기까지 사용자를 추가했고 역할그룹은 못 했습니다.")]);
    const r = await runTurn("q", h.deps);
    expect(r).toMatchObject({ kind: "answer", text: "여기까지 사용자를 추가했고 역할그룹은 못 했습니다." });
    const lastTool = h.sent[15][h.sent[15].length - 1] as Extract<AiMessage, { role: "tool" }>;
    expect(lastTool.toolResults[lastTool.toolResults.length - 1].content).toContain("다음이 이 질문의 마지막 AI 호출입니다");
    // 기록(다음 질문의 지난 대화)에는 남기지 않는다(fix1 Z6).
    expect(JSON.stringify(r.record.messages)).not.toContain("마지막 AI 호출");
    // 그 앞 결과에는 붙이지 않는다.
    const earlier = h.sent[14][h.sent[14].length - 1] as Extract<AiMessage, { role: "tool" }>;
    expect(earlier.toolResults[0].content).not.toContain("마지막 AI 호출");
  });

  it("step_limit_tells_done: 상한에 걸리면 지금까지 한 일을 한 줄로 적고(같은 일은 한 번) AI 가 쓴 글도 싣는다", async () => {
    const done = ["열기 사용자 관리", "조건 1개 · 조회 3건", "[행복사] 누름", "[행복사] 누름", undefined];
    const h = harness([...Array.from({ length: 15 }, () => tools({})), { ...tools({}), text: "역할그룹을 등록하겠습니다." }], {
      runCode: vi.fn(async () => ({ content: "1", error: false, done: done.shift() })),
    });
    const r = await runTurn("q", h.deps);
    expect(r.kind).toBe("answer");
    expect(r.text.split("\n")).toEqual([
      "질문 하나에 AI 를 16번까지 부를 수 있어 여기서 멈췄습니다.",
      "여기까지 한 일: 열기 사용자 관리 · 조건 1개 · 조회 3건 · [행복사] 누름",
      "못 한 일: 질문의 나머지는 하지 못했습니다. 이어서 할 일을 다시 말씀해 주세요.",
      "AI 의 마지막 글(실행 안 됨): 역할그룹을 등록하겠습니다.",
    ]);
  });

  it("last_step_blank_tells_done: 마지막 호출의 답이 비면 「답이 비어 있습니다」 대신 한 일·못 한 일 답으로 끝낸다 — 마지막 답은 브라우저가 맡는다(최종 검토 2 G6)", async () => {
    const h = harness([...Array.from({ length: 15 }, () => tools({})), text("  ")], {
      runCode: vi.fn(async () => ({ content: "1", error: false, done: "[저장] 누름" })),
    });
    const r = await runTurn("q", h.deps);
    expect(r.kind).toBe("answer");
    expect(r.text.split("\n")).toEqual([
      "질문 하나에 AI 를 16번까지 부를 수 있어 여기서 멈췄습니다.",
      "여기까지 한 일: [저장] 누름",
      "못 한 일: 질문의 나머지는 하지 못했습니다. 이어서 할 일을 다시 말씀해 주세요.",
    ]);
    // 마지막이 아니면 그대로 「답이 비어 있습니다」.
    const early = await runTurn("q", harness([text("")]).deps);
    expect(early.text).toBe("답이 비어 있습니다. 다시 물어 주세요.");
  });

  it("step_limit_sums_fills: 여러 실행의 「칸 n개 넣음(…)」 은 지우지 않고 같은 상태끼리 더한다(fix2)", async () => {
    const done = ["칸 1개 넣음(저장 안 됨)", "칸 1개 넣음(저장 안 됨)", "칸 2개 넣음(저장됨) · [저장] 누름"];
    const h = harness(Array.from({ length: 20 }, () => tools({})), {
      runCode: vi.fn(async () => ({ content: "1", error: false, done: done.shift() })),
    });
    const r = await runTurn("q", h.deps);
    expect(r.text).toContain("여기까지 한 일: 칸 2개 넣음(저장 안 됨) · 칸 2개 넣음(저장됨) · [저장] 누름");
  });

  it("깨진 인자·빈 인자·모르는 도구는 실행하지 않고 오류 결과로 돌려준다", async () => {
    const h = harness([tools({ invalid: true, input: { code: "bad" } }, { input: {} }, { name: "save_all" }, { name: "menu_cli", input: { command: 1 as never } }), text("끝")]);
    await runTurn("q", h.deps);
    const t = h.sent[1][2] as Extract<AiMessage, { role: "tool" }>;
    expect(t.toolResults.map((r) => r.error)).toEqual([true, true, true, true]);
    expect((h.sent[1][1] as Extract<AiMessage, { role: "assistant" }>).toolCalls?.[0].input).toEqual({});
    expect(h.deps.runCode).not.toHaveBeenCalled();
  });

  it("make_schedule 은 붙어 있을 때만 실행한다. 빠진 인자는 도구가 되묻게 그대로 넘긴다", async () => {
    const makeSchedule = vi.fn(async () => ({ content: "등록했습니다", error: false, done: "AI 예약 등록" }));
    const on = harness([tools({ name: "make_schedule", input: { repeat: "매일" } }), text("끝")], { makeSchedule });
    await runTurn("q", on.deps);
    expect(makeSchedule).toHaveBeenCalledWith({ repeat: "매일" });
    expect((on.sent[1][2] as Extract<AiMessage, { role: "tool" }>).toolResults[0]).toMatchObject({ content: "등록했습니다", error: false });
    const off = harness([tools({ name: "make_schedule", input: {} }), text("끝")]);
    await runTurn("q", off.deps);
    expect((off.sent[1][2] as Extract<AiMessage, { role: "tool" }>).toolResults[0]).toMatchObject({ error: true });
  });

  it("빈 ID·겹친 ID 를 바로잡는다", async () => {
    const h = harness([tools({ id: "" }, { id: "a" }, { id: "a" }), text("끝")]);
    await runTurn("q", h.deps);
    assertPaired(h.sent[1]);
    const ids = (h.sent[1][1] as Extract<AiMessage, { role: "assistant" }>).toolCalls?.map((c) => c.id);
    expect(new Set(ids).size).toBe(3);
    expect(ids).not.toContain("");
  });

  it("도구가 던지면 오류 결과. 결과는 4,000자에서 자른다. 빈 결과도 글을 준다", async () => {
    const h = harness([tools({}), tools({}), tools({}), text("끝")]);
    h.deps.runCode = vi.fn().mockRejectedValueOnce(new Error("망함")).mockResolvedValueOnce({ content: "가".repeat(9_000), error: false }).mockResolvedValueOnce({ content: "", error: false });
    await runTurn("q", h.deps);
    const results = h.sent[3].filter((m) => m.role === "tool").map((m) => (m as Extract<AiMessage, { role: "tool" }>).toolResults[0]);
    expect(results[0]).toMatchObject({ content: "망함", error: true });
    expect(results[1].content.length).toBeLessThan(4_100);
    expect(results[1].content).toContain("잘림: 전체 9000자");
    expect(results[2].content).toBe("(빈 결과)");
  });

  it("끊긴 답은 도구를 실행하지 않고 오류", async () => {
    const h = harness([{ ...tools({}), finish: "truncated" }]);
    expect(await runTurn("q", h.deps)).toMatchObject({ kind: "error", text: expect.stringContaining("끊겼습니다") });
    expect(h.deps.runCode).not.toHaveBeenCalled();
  });

  it("서버 오류 문구를 그대로 알린다", async () => {
    const h = harness([new Error("AI 서버에 연결할 수 없습니다.")]);
    expect(await runTurn("q", h.deps)).toMatchObject({ kind: "error", text: "AI 서버에 연결할 수 없습니다.", record: { answer: "(답하지 못했습니다)" } });
  });

  it("한 답의 호출은 8개까지, 화면 설명이 실패해도 던지지 않는다", async () => {
    const h = harness([tools(...Array.from({ length: 20 }, () => ({}))), text("끝")], {
      describe: () => {
        throw new Error("x");
      },
    });
    expect((await runTurn("q", h.deps)).kind).toBe("answer");
    expect(h.deps.runCode).toHaveBeenCalledTimes(8);
    h.sent.forEach(assertPaired);
  });

  it("이번 질문이 너무 크면 앞선 화면 설명부터 뺀다", async () => {
    const big = JSON.stringify({ s: "가".repeat(23_000) });
    const h = harness([tools({ name: "menu_cli", input: { command: "a" } }), tools({ name: "menu_cli", input: { command: "a" } }), tools({ name: "menu_cli", input: { command: "a" } }), text("끝")], {
      describe: () => big,
      runMenu: async () => ({ content: "열었습니다", error: false, screen: big }),
    });
    await runTurn("q", h.deps);
    expect(JSON.stringify(h.sent[3]).match(/화면 설명/g)).toHaveLength(1);
    expect(new TextEncoder().encode(JSON.stringify(h.sent[3])).length).toBeLessThan(200_000);
  });

  it("one_screen_per_step: 한 답의 여러 호출이 모두 화면 설명을 주면 마지막 결과에만 붙인다 — 한 걸음 안에서도 크기를 지킨다(13f A2)", async () => {
    const big = JSON.stringify({ s: "가".repeat(23_000) });
    let n = 0;
    const calls = Array.from({ length: 8 }, () => ({}));
    const h = harness([tools(...calls), text("끝")], {
      describe: () => null,
      runCode: async () => ({ content: `결과${(n += 1)}`, error: false, screen: big.replace("가", String(n)) }),
    });
    await runTurn("q", h.deps);
    const results = (h.sent[1].at(-1) as Extract<AiMessage, { role: "tool" }>).toolResults;
    expect(results.map((r) => r.content.includes(SCREEN_MARKER))).toEqual([false, false, false, false, false, false, false, true]);
    // 마지막 결과의 화면 설명은 마지막 실행 뒤의 것이다.
    expect(results[7].content).toContain('{"s":"8');
    expect(results[0].content).toBe("결과1");
    expect(new TextEncoder().encode(JSON.stringify(h.sent[1])).length).toBeLessThan(180 * 1024);
    h.sent.forEach(assertPaired);
  });

  it("멈추면 늦게 온 답을 버리고 도구를 실행하지 않는다", async () => {
    const h = harness([]);
    h.deps.step = vi.fn(async () => {
      h.ctl.abort();
      return tools({});
    });
    expect((await runTurn("q", h.deps)).kind).toBe("aborted");
    expect(h.deps.runCode).not.toHaveBeenCalled();
  });

  it("도구 실행 중 멈추면 남은 호출은 실행하지 않고 짝을 맞춰 기록한다", async () => {
    const h = harness([tools({}), tools({}, {})]);
    let n = 0;
    h.deps.runCode = vi.fn(async () => {
      if ((n += 1) === 2) h.ctl.abort();
      return { content: "1", error: false };
    });
    const r = await runTurn("q", h.deps);
    expect(r).toMatchObject({ kind: "aborted", record: { answer: "(사용자가 멈췄습니다)" } });
    expect(r.record.messages).toHaveLength(4);
    assertPaired([...r.record.messages, { role: "user", text: "q" }]);
    expect(JSON.stringify(r.record.messages[3])).toContain("실행하지 않았습니다");
    expect(h.deps.runCode).toHaveBeenCalledTimes(2);
  });
});

describe("추천 질문", () => {
  it("답과 기록에서 줄을 떼고 따로 준다. 다음 질문에도 보내지 않는다", async () => {
    const h = harness([text('답입니다. [도움말: 룰 > 절]\n<<<FOLLOWUPS>>>["하나","둘"]')]);
    const r = await runTurn("q", h.deps);
    expect(r).toMatchObject({ kind: "answer", text: "답입니다. [도움말: 룰 > 절]", suggestions: ["하나", "둘"], record: { answer: "답입니다. [도움말: 룰 > 절]" } });
    expect(JSON.stringify(historyMessages([r.record], 1e6))).not.toContain("FOLLOWUPS");
    expect(h.deps.step).toHaveBeenCalledTimes(1);
  });

  it("줄뿐인 답은 빈 답으로 보고 추천도 없다", async () => {
    const r = await runTurn("q", harness([text('\n<<<FOLLOWUPS>>>["하나"]')]).deps);
    expect(r.text).toContain("답이 비어 있습니다");
    expect(r.suggestions).toBeUndefined();
  });

  it("도구와 함께 온 줄은 기록에 남기지 않고, 끊긴 답·멈춘 답에는 추천이 없다", async () => {
    const h = harness([{ ...tools({}), text: '찾는 중\n<<<FOLLOWUPS>>>["하나"]' }, { ...text('답\n<<<FOLLOWUPS>>>["하'), finish: "truncated" }]);
    const r = await runTurn("q", h.deps);
    expect(r).toMatchObject({ kind: "error" });
    expect(r.suggestions).toBeUndefined();
    expect((r.record.messages[0] as { text: string }).text).toBe("찾는 중");
    expect(JSON.stringify(r)).not.toContain("FOLLOWUPS");
  });
});

describe("그림", () => {
  const images = [`data:image/png;base64,${"A".repeat(1_000_000)}`, "data:image/jpeg;base64,BB=="];

  it("이번 질문의 모든 걸음에 붙고 크기 계산에는 들지 않는다. 화면 설명도 그대로 붙는다", async () => {
    const big = JSON.stringify({ s: "가".repeat(20_000) });
    const h = harness([tools({ name: "menu_cli", input: { command: "a" } }), text("끝")], { images, describe: () => big, history: [{ question: "앞", messages: [], answer: "답" }] });
    const r = await runTurn("이 오류 뭐야?", h.deps);
    for (const sent of h.sent) {
      expect(sent[0]).toEqual({ role: "user", text: "앞" });
      expect(sent[2]).toMatchObject({ role: "user", images });
      expect((sent[2] as { text: string }).text.startsWith(`이 오류 뭐야?${SCREEN_MARKER}`)).toBe(true);
    }
    expect(r.record.imageCount).toBe(2);
    expect(JSON.stringify(r.record)).not.toContain("base64");
  });

  it("다음 질문에는 장수만 보낸다. 2,000자를 넘지 않는다", () => {
    const m = historyMessages([{ question: "가".repeat(2_000), messages: [], answer: "a", imageCount: 2 }], 1e6);
    const q = (m[0] as { text: string; images?: string[] }).text;
    expect(q).toHaveLength(2_000);
    expect(q.endsWith("\n(그림 2장을 붙였음)")).toBe(true);
    expect(m[0]).not.toHaveProperty("images");
  });

  it("이름을 주면 화면에 넣을 수 있는 이름으로 알린다. 다음 질문에서도 남고, 글자 수를 넘으면 사용자 글을 두고 이름을 뺀다", async () => {
    const h = harness([text("a")], { images, imageNames: ["a.jpg", "b.jpg"] });
    const r = await runTurn("등록해줘", h.deps);
    expect((h.sent[0].at(-1) as { text: string }).text).toContain("등록해줘\n(붙인 그림 2장: a.jpg, b.jpg. 화면에 그림을 받는 칸이 있으면");
    expect(r.record).toMatchObject({ question: "등록해줘", imageNames: ["a.jpg", "b.jpg"] });
    expect((historyMessages([r.record], 1e6)[0] as { text: string }).text).toContain("(그림 2장을 붙였음: a.jpg, b.jpg.");

    const long = harness([text("a")], { images, imageNames: ["a.jpg", "b.jpg"] });
    await runTurn("가".repeat(2_000), long.deps);
    expect((long.sent[0].at(-1) as { text: string }).text.split(SCREEN_MARKER)[0]).toBe("가".repeat(2_000));
  });

  it("그림이 없으면 칸을 만들지 않는다", async () => {
    const h = harness([text("a")], { images: [] });
    expect((await runTurn("q", h.deps)).record).not.toHaveProperty("imageCount");
    expect(h.sent[0][0]).not.toHaveProperty("images");
  });
});

describe("지난 대화", () => {
  const turn = (i: number, size = 10): TurnRecord => ({
    question: `q${i}`,
    answer: `a${i}`,
    messages: [
      { role: "assistant", text: "", toolCalls: [{ id: `c${i}`, name: "run_code", input: { code: `code${i}` } }] },
      { role: "tool", toolResults: [{ toolCallId: `c${i}`, content: `${"r".repeat(size)}${SCREEN_MARKER}{"big":1}`, error: false }] },
    ],
  });
  const all = Array.from({ length: 12 }, (_, i) => turn(i));

  it("최근 10번은 글, 최근 3번은 코드와 결과도. 옛 화면 설명은 뺀다", () => {
    const m = historyMessages(all, 1e6);
    expect(m.filter((x) => x.role === "user").map((x) => (x as { text: string }).text)).toEqual(Array.from({ length: 10 }, (_, i) => `q${i + 2}`));
    expect(m.filter((x) => x.role === "tool")).toHaveLength(3);
    const json = JSON.stringify(m);
    expect(json).toContain("code11");
    expect(json).not.toContain("code8");
    expect(json).not.toContain("화면 설명");
    assertPaired([...m, { role: "user", text: "q" }]);
  });

  it("긴 결과를 줄이고, 크기를 넘으면 오래된 것부터 뺀다", () => {
    expect(JSON.stringify(historyMessages([turn(0, 9_000)], 1e6)).length).toBeLessThan(2_400);
    const m = historyMessages(all, 300);
    expect(new TextEncoder().encode(JSON.stringify(m)).length).toBeLessThanOrEqual(300);
    expect((m[0] as { text: string }).text).not.toBe("q2");
    expect(historyMessages(all, 0)).toEqual([]);
  });

  it("이번 질문 앞에 붙는다", async () => {
    const h = harness([text("a")], { history: all });
    await runTurn("지금", h.deps);
    expect(h.sent[0][h.sent[0].length - 1]).toEqual({ role: "user", text: `지금${SCREEN_MARKER}{"s":1}` });
    assertPaired(h.sent[0]);
  });
});
