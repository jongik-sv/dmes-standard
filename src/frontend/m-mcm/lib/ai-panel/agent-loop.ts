import { parseA2uiSurface, summarizeSurface, type A2uiSurface } from "@dk-oasis/shared/chat-panel";
import { splitFollowups } from "./followups";
import { MAX_STEPS, QUESTION_MAX, RESULT_MAX, SCREEN_MARKER, type AiMessage, type AiStepReply, type AiToolCall, type ToolOutcome, type TurnRecord } from "./types";

/** 함께 보내는 지난 질문 수(글). */
export const HISTORY_TURNS = 10;
/** 그중 실행한 코드와 결과까지 보내는 최근 질문 수. */
export const HISTORY_DETAIL_TURNS = 3;
/** 지난 질문의 도구 결과 글자 수. */
const HISTORY_RESULT_MAX = 2_000;
/** 화면 설명 글자 수. */
const SCREEN_MAX = 24_000;
/** 서버 상한(200KB) 아래로 잡는다. */
const BODY_MAX_BYTES = 180 * 1024;
/** 한 답에서 실행하는 도구 호출 수. */
const CALLS_MAX = 8;

export interface TurnDeps {
  step: (messages: AiMessage[], stepNo: number) => Promise<AiStepReply>;
  runCode: (code: string) => Promise<ToolOutcome>;
  runMenu: (command: string) => Promise<ToolOutcome>;
  /** AI 예약 등록. AI 예약이 켜진 서버만 이 도구를 준다. */
  makeSchedule?: (input: Record<string, unknown>) => Promise<ToolOutcome>;
  /** 지금 대상 화면의 설명(JSON). 없으면 null. */
  describe: () => string | null;
  history: readonly TurnRecord[];
  /** 이번 질문에 붙인 그림(data URL). */
  images?: readonly string[];
  /** 붙인 그림의 이름(images 와 같은 순서). 화면의 파일 칸이 이 이름으로 원본을 받는다. */
  imageNames?: readonly string[];
  signal: AbortSignal;
  /** 진행 한 줄. */
  onPhase?: (phase: "ai" | "menu" | "code" | "schedule") => void;
}

/** ui = AI 가 show_ui 로 만든 작은 화면 — 답 아래에 붙는다. */
export type TurnOutcome = { kind: "answer" | "error" | "aborted"; text: string; record: TurnRecord; suggestions?: string[]; ui?: A2uiSurface };

/** 작은 화면 도구. 부르면 이번 질문이 끝난다. */
export const TOOL_UI = "show_ui";
/** AI 예약 등록 도구(서버 AiPanelPrompt.TOOL_SCHEDULE). */
export const TOOL_SCHEDULE = "make_schedule";
/** 작은 화면만 오고 글이 없을 때의 답 — 단추가 있으면 고르기, 없으면(표 등) 보기. */
const uiAnswer = (s: A2uiSurface) => {
  const kinds = new Set(Object.values(s.components).map((c) => c.component));
  if (kinds.has("PickList")) return "아래에서 골라 주세요.";
  if (kinds.has("FormCard")) return "아래 칸을 채워 주세요.";
  return kinds.has("Button") ? "아래 화면에서 골라 주세요." : "아래 화면을 확인해 주세요.";
};
/** 지난 질문의 작은 화면 인자 — 화면 JSON 은 다시 보내지 않는다. */
const PAST_UI_INPUT = { ui: "(지난 작은 화면 — 생략)" };

export function clipText(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max)}…(잘림: 전체 ${text.length}자 중 ${max}자)`;
}

function withScreen(text: string, screen: string | null | undefined): string {
  return screen ? `${text}${SCREEN_MARKER}${clipText(screen, SCREEN_MAX)}` : text;
}

/** 그림을 뺀 크기 — 그림은 서버가 따로 센다. */
const bytes = (messages: readonly AiMessage[]) =>
  new TextEncoder().encode(JSON.stringify(messages.map((m) => (m.role === "user" ? { ...m, images: undefined } : m)))).length;

/** 그림 이름 — 이 이름을 화면의 파일 칸에 넣을 수 있음을 함께 알린다. */
const imageUse = (names: readonly string[] | undefined) => (names?.length ? `: ${names.join(", ")}. 화면에 그림을 받는 칸이 있으면 이 이름을 넣어 원본 파일을 붙일 수 있음` : "");

/** 이번 질문 글 — 붙인 그림의 이름을 덧붙인다. 글자 수 상한을 넘으면 사용자 글을 자르지 않고 이름을 뺀다. */
function askedQuestion(question: string, names: readonly string[] | undefined): string {
  if (!names?.length) return question;
  const note = `\n(붙인 그림 ${names.length}장${imageUse(names)})`;
  return question.length + note.length <= QUESTION_MAX ? question + note : question;
}

/** 지난 질문 글 — 그림은 다시 보내지 않고 장수와 이름만 적는다. */
function pastQuestion(t: TurnRecord): string {
  if (!t.imageCount) return t.question;
  const note = `\n(그림 ${t.imageCount}장을 붙였음${imageUse(t.imageNames)})`;
  return `${t.question.slice(0, QUESTION_MAX - note.length)}${note}`;
}

/** 이번 질문이 너무 크면 앞선 화면 설명을 뺀다(가장 나중 것만 남긴다). */
function fitTurn(turn: AiMessage[]): AiMessage[] {
  if (bytes(turn) <= BODY_MAX_BYTES) return turn;
  const has = (m: AiMessage) => (m.role === "user" ? m.text.includes(SCREEN_MARKER) : m.role === "tool" && m.toolResults.some((r) => r.content.includes(SCREEN_MARKER)));
  const last = turn.map(has).lastIndexOf(true);
  const strip = (s: string) => s.split(SCREEN_MARKER)[0];
  return turn.map((m, i): AiMessage => {
    if (i === last) return m;
    if (m.role === "user") return { ...m, text: strip(m.text) };
    return m.role === "tool" ? { ...m, toolResults: m.toolResults.map((r) => ({ ...r, content: strip(r.content) })) } : m;
  });
}

/** 지난 질문들 → 메시지. 최근 것일수록 자세하다. 크기를 넘으면 오래된 것부터 뺀다. */
export function historyMessages(history: readonly TurnRecord[], maxBytes: number): AiMessage[] {
  const recent = history.slice(-HISTORY_TURNS);
  const parts = recent.map((t, i): AiMessage[] => {
    const detail = i >= recent.length - HISTORY_DETAIL_TURNS ? t.messages : [];
    return [
      { role: "user", text: pastQuestion(t) },
      ...detail.map(
        (m): AiMessage =>
          m.role === "tool"
            ? { role: "tool", toolResults: m.toolResults.map((r) => ({ ...r, content: clipText(r.content.split(SCREEN_MARKER)[0], HISTORY_RESULT_MAX) })) }
            : m.role === "assistant" && m.toolCalls?.some((c) => c.name === TOOL_UI)
              ? { ...m, toolCalls: m.toolCalls.map((c) => (c.name === TOOL_UI ? { ...c, input: PAST_UI_INPUT } : c)) }
              : m,
      ),
      { role: "assistant", text: t.answer },
    ];
  });
  while (parts.length > 0 && bytes(parts.flat()) > maxBytes) parts.shift();
  return parts.flat();
}

/** 도구 호출 ID 를 우리가 정한다 — 빈 ID·겹친 ID 를 주는 AI 서버가 있다. */
function normalizeCalls(calls: readonly AiToolCall[], stepNo: number): AiToolCall[] {
  const seen = new Set<string>();
  return calls.slice(0, CALLS_MAX).map((c, i) => {
    const id = c.id && c.id.length <= 100 && !seen.has(c.id) ? c.id : `call_${stepNo}_${i}`;
    seen.add(id);
    return { ...c, id, name: c.name.slice(0, 100) || "unknown", input: c.invalid ? {} : c.input };
  });
}

/** 질문 하나를 끝까지 돈다 — AI 호출과 도구 실행을 번갈아 최대 MAX_STEPS 번. 던지지 않는다. */
export async function runTurn(question: string, deps: TurnDeps): Promise<TurnOutcome> {
  const record: TurnRecord = { question, messages: [], answer: "", ...(deps.images?.length ? { imageCount: deps.images.length } : {}), ...(deps.imageNames?.length ? { imageNames: deps.imageNames } : {}) };
  const end = (kind: TurnOutcome["kind"], text: string): TurnOutcome => {
    record.answer = kind === "answer" ? text : kind === "aborted" ? "(사용자가 멈췄습니다)" : "(답하지 못했습니다)";
    return { kind, text, record };
  };
  const aborted = () => deps.signal.aborted;
  /** 화면에 한 일 — 상한에 걸리면 알려 사용자가 이어서 시킬 수 있게 한다. 같은 일은 한 번만 적는다. */
  const done = new Set<string>();
  const asked: AiMessage = { role: "user", text: withScreen(askedQuestion(question, deps.imageNames), safeDescribe(deps)), ...(deps.images?.length ? { images: [...deps.images] } : {}) };

  for (let stepNo = 0; stepNo < MAX_STEPS; stepNo += 1) {
    if (aborted()) return end("aborted", "");
    deps.onPhase?.("ai");
    // 마지막 호출이면 보내는 글에만 「도구를 부르지 말고 답하라」 를 붙인다 — 기록에는 남기지 않는다(fix1 Z6).
    const turn = fitTurn([asked, ...(stepNo === MAX_STEPS - 1 ? withLastStepNote(record.messages) : record.messages)]);
    const messages = [...historyMessages(deps.history, Math.max(0, BODY_MAX_BYTES - bytes(turn))), ...turn];
    let reply: AiStepReply;
    try {
      reply = await deps.step(messages, stepNo);
    } catch (e) {
      return aborted() ? end("aborted", "") : end("error", e instanceof Error && e.message ? e.message : "AI 서버에 연결할 수 없습니다.");
    }
    if (aborted()) return end("aborted", "");
    if (reply.finish === "truncated") return end("error", "답이 길어 끊겼습니다. 질문을 나누어 다시 물어 주세요.");
    // 추천 질문 줄은 화면과 기록에 남기지 않는다.
    const split = splitFollowups(reply.text);
    const text = split.text.trim();
    // 마지막 답은 브라우저가 맡는다 — 서버는 마지막 호출에도 도구 호출·빈 글을 그대로 준다. 한 일은 여기서만 정확히 안다(최종 검토 2 G6).
    const last = stepNo === MAX_STEPS - 1;
    if (reply.toolCalls.length === 0) {
      if (text) return { ...end("answer", text), suggestions: split.suggestions };
      return end("answer", last ? limitAnswer([...done], "") : "답이 비어 있습니다. 다시 물어 주세요.");
    }
    const calls = normalizeCalls(reply.toolCalls, stepNo);
    // 작은 화면 하나만 불렀으면 검사해 붙이고 끝낸다 — 실행하는 일이 없으므로 마지막 호출이어도 된다.
    const ui = calls.length === 1 && calls[0].name === TOOL_UI ? showUi(calls[0]) : null;
    if (ui?.surface) {
      record.messages.push(
        { role: "assistant", text, toolCalls: calls.map(({ id, name, input }) => ({ id, name, input })) },
        { role: "tool", toolResults: [{ toolCallId: calls[0].id, content: ui.out.content, error: false }] },
      );
      return { ...end("answer", text || uiAnswer(ui.surface)), suggestions: split.suggestions, ui: ui.surface };
    }
    // 마지막 호출에서도 도구를 불렀다 — 실행하지 않고 한 일·못 한 일 답으로 끝낸다(빈 답 금지, Haiku-2 #1).
    if (last) return end("answer", limitAnswer([...done], text));

    const outs: { call: AiToolCall; out: ToolOutcome }[] = [];
    for (const call of calls) {
      // 멈춘 뒤 남은 호출은 실행하지 않되 짝을 맞춰 적는다 — 앞서 칸을 바꿨다면 다음 질문이 그 사실을 안다.
      const out: ToolOutcome = aborted()
        ? { content: "사용자가 멈춰 실행하지 않았습니다.", error: true }
        : call.name === TOOL_UI
          ? // 다른 도구와 함께 부른 화면은 그 결과를 보기 전에 쓴 값이다 — 그리지 않고 다시 부르게 한다.
            (ui?.out ?? { content: "show_ui 는 다른 도구와 함께 부르지 않습니다. 다른 도구의 결과를 읽은 뒤 show_ui 만 다시 부르세요.", error: true })
          : await runTool(call, deps);
      for (const d of out.done?.split(" · ") ?? []) if (d.trim()) addDone(done, d.trim());
      outs.push({ call, out });
    }
    // 화면 설명은 한 걸음에 하나, 가장 나중 것만 붙인다 — 앞의 것은 이미 낡았고 fitTurn 은 한 걸음 안의 설명을 빼지 않는다(13f A2).
    const lastScreen = outs.map(({ out }) => !!out.screen).lastIndexOf(true);
    const results = outs.map(({ call, out }, i) => ({
      toolCallId: call.id,
      content: withScreen(clipText(out.content, RESULT_MAX) || "(빈 결과)", i === lastScreen ? out.screen : null),
      error: out.error,
    }));
    record.messages.push(
      { role: "assistant", text, toolCalls: calls.map(({ id, name, input }) => ({ id, name, input })) },
      { role: "tool", toolResults: results },
    );
  }
  // 반복은 마지막 호출에서 늘 돌아간다 — 여기는 오지 않는다.
  return end("answer", limitAnswer([...done], ""));
}

/** 넣은 칸 줄 — 「칸 n개 넣음(상태)」. 실행마다 따로 나오므로 같은 상태끼리 더한다. */
const FILL_DONE = /^칸 (\d+)개 넣음\((.+)\)$/;

/** 한 일을 더한다 — 같은 일은 한 번만, 넣은 칸 줄은 같은 상태끼리 수를 더한다(놓인 자리는 처음 나온 자리). */
function addDone(done: Set<string>, item: string): void {
  const m = FILL_DONE.exec(item);
  if (!m) {
    done.add(item);
    return;
  }
  const same = [...done].find((d) => FILL_DONE.exec(d)?.[2] === m[2]);
  if (same === undefined) {
    done.add(item);
    return;
  }
  // 순서를 지키며 그 자리의 줄을 바꾼다.
  const list = [...done];
  const total = Number(FILL_DONE.exec(same)?.[1] ?? 0) + Number(m[1]);
  list[list.indexOf(same)] = `칸 ${total}개 넣음(${m[2]})`;
  done.clear();
  for (const d of list) done.add(d);
}

/** 마지막 호출 앞 도구 결과에 붙이는 말. */
const LAST_STEP_NOTE = `[알림] 다음이 이 질문의 마지막 AI 호출입니다(최대 ${MAX_STEPS}번). 도구를 부르지 말고, 여기까지 한 일과 못 한 일을 사용자에게 답하세요.`;

/** 마지막 도구 결과 끝에 LAST_STEP_NOTE 를 붙인 사본. 원래 메시지는 바꾸지 않는다. */
function withLastStepNote(messages: readonly AiMessage[]): AiMessage[] {
  const out = [...messages];
  const at = out.length - 1;
  const m = out[at];
  if (m?.role !== "tool" || m.toolResults.length === 0) return out;
  const results = m.toolResults.map((r, i) => (i === m.toolResults.length - 1 ? { ...r, content: `${r.content}\n${LAST_STEP_NOTE}` } : r));
  out[at] = { ...m, toolResults: results };
  return out;
}

/** 상한에 걸렸을 때의 답 — 한 일(화면에 한 일 기록)과 못 한 일. AI 가 마지막에 쓴 글이 있으면 「실행 안 됨」 을 붙여 싣는다. */
function limitAnswer(done: readonly string[], aiText: string): string {
  const next = aiText.replace(/\s+/g, " ").trim();
  return [
    `질문 하나에 AI 를 ${MAX_STEPS}번까지 부를 수 있어 여기서 멈췄습니다.`,
    `여기까지 한 일: ${done.length > 0 ? done.join(" · ") : "기록된 화면 조작 없음"}`,
    "못 한 일: 질문의 나머지는 하지 못했습니다. 이어서 할 일을 다시 말씀해 주세요.",
    // AI 가 마지막에 쓴 글은 확인되지 않은 말이다 — 실행하지 않았다고 밝혀 따로 싣는다(fix1 Z5).
    ...(next ? [`AI 의 마지막 글(실행 안 됨): ${next}`] : []),
  ].join("\n");
}

function safeDescribe(deps: TurnDeps): string | null {
  try {
    return deps.describe();
  } catch {
    return null;
  }
}

/** 작은 화면을 검사한다. 맞으면 surface, 틀리면 AI 가 고칠 오류 결과. */
function showUi(call: AiToolCall): { surface?: A2uiSurface; out: ToolOutcome } {
  // 배열로 정했지만 사내 모델이 JSON 글로 줄 때가 있다 — 글도 읽는다(괄호 짝은 검사기가 맞춘다).
  const ui = call.input.ui;
  if (call.invalid || !(Array.isArray(ui) || (typeof ui === "string" && ui.trim()))) return { out: { content: "ui 는 A2UI 메시지 배열이어야 합니다. 고쳐서 다시 부르세요.", error: true } };
  const r = parseA2uiSurface(ui);
  if (!r.ok) return { out: { content: `작은 화면을 그리지 못했습니다. 고쳐서 show_ui 를 다시 부르세요. 고친 이야기는 답에 쓰지 않습니다.\n- ${r.errors.join("\n- ")}`, error: true } };
  return { surface: r.surface, out: { content: `사용자에게 보였습니다: ${summarizeSurface(r.surface)}. 사용자의 답은 다음 질문으로 옵니다.`, error: false } };
}

async function runTool(call: AiToolCall, deps: TurnDeps): Promise<ToolOutcome> {
  if (call.name === TOOL_SCHEDULE && deps.makeSchedule) {
    if (call.invalid) return { content: "인자를 읽을 수 없습니다. 도구 정의대로 다시 부르세요.", error: true };
    deps.onPhase?.("schedule");
    try {
      return await deps.makeSchedule(call.input);
    } catch (e) {
      return { content: e instanceof Error ? e.message : "실행하지 못했습니다.", error: true };
    }
  }
  if (call.name !== "menu_cli" && call.name !== "run_code") return { content: "없는 도구입니다. menu_cli, run_code, show_ui 만 있습니다.", error: true };
  if (call.invalid) return { content: "인자를 읽을 수 없습니다. 도구 정의대로 다시 부르세요.", error: true };
  const value = call.input[call.name === "menu_cli" ? "command" : "code"];
  if (typeof value !== "string" || !value.trim()) return { content: "인자가 비었습니다.", error: true };
  try {
    deps.onPhase?.(call.name === "menu_cli" ? "menu" : "code");
    return await (call.name === "menu_cli" ? deps.runMenu(value) : deps.runCode(value));
  } catch (e) {
    return { content: e instanceof Error ? e.message : "실행하지 못했습니다.", error: true };
  }
}
