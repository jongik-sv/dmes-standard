import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fetchAiPanelInfo, requestStep } from "./api";

const reply = (result: unknown) => new Response(JSON.stringify({ meta: { success: true }, data: { result } }));
const fetchMock = vi.fn();

beforeEach(() => vi.stubGlobal("fetch", fetchMock));
afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
});

describe("aiPanel 호출", () => {
  it("info 의 새 칸이 없거나 참이 아니면 끈 것으로 본다", async () => {
    fetchMock.mockResolvedValueOnce(reply({ enabled: true, modelLabel: "m", remainingToday: 1, thinkingSelectable: true, imageInput: true }));
    expect(await fetchAiPanelInfo()).toEqual({ enabled: true, modelLabel: "m", remainingToday: 1, thinkingSelectable: true, imageInput: true });
    fetchMock.mockResolvedValueOnce(reply({ enabled: true, thinkingSelectable: "true" }));
    expect(await fetchAiPanelInfo()).toMatchObject({ thinkingSelectable: false, imageInput: false });
  });

  it("thinking 은 켰을 때만 보내고 그림은 messagesJson 안에 있다", async () => {
    fetchMock.mockImplementation(async () => reply({ text: "a", toolCalls: [], finish: "stop" }));
    const messages = [{ role: "user" as const, text: "q", images: ["data:image/png;base64,AA=="] }];
    await requestStep({ turnId: "t", stepNo: 0, pageId: null, messages, thinking: true }, new AbortController().signal);
    await requestStep({ turnId: "t", stepNo: 0, pageId: null, messages, thinking: false }, new AbortController().signal);
    const params = fetchMock.mock.calls.map((c) => JSON.parse(c[1].body).params);
    expect(params.map((p) => p.thinking)).toEqual([true, undefined]);
    expect(JSON.parse(params[0].messagesJson)).toEqual(messages);
  });
});
