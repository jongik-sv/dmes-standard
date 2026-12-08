import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fetchAiPanelInfo, requestStep, sendFeedback } from "./api";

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
    expect(await fetchAiPanelInfo()).toEqual({ enabled: true, modelLabel: "m", remainingToday: 1, thinkingSelectable: true, imageInput: true, feedbackRate: 0 });
    fetchMock.mockResolvedValueOnce(reply({ enabled: true, thinkingSelectable: "true", feedbackRate: "0.5" }));
    expect(await fetchAiPanelInfo()).toMatchObject({ thinkingSelectable: false, imageInput: false, feedbackRate: 0 });
  });

  it("feedbackRate 는 숫자만 받고 0~1 로 자른다", async () => {
    for (const [given, want] of [[0.2, 0.2], [1.5, 1], [-1, 0]] as const) {
      fetchMock.mockResolvedValueOnce(reply({ enabled: true, feedbackRate: given }));
      expect((await fetchAiPanelInfo()).feedbackRate).toBe(want);
    }
  });

  it("feedback 은 params 그대로 aiPanel/feedback 으로 보내고 대화 저장 여부를 돌려준다", async () => {
    fetchMock.mockResolvedValueOnce(reply({ saved: true, conversationSaved: true }));
    expect(await sendFeedback({ turnId: "t", score: 2, source: "USER" })).toEqual({ conversationSaved: true });
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toContain("/api/mcm/oasis/aiPanel/feedback");
    expect(JSON.parse(init.body).params).toEqual({ turnId: "t", score: 2, source: "USER" });
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ meta: { success: false, message: "만족도는 1~5 사이여야 합니다." } })));
    await expect(sendFeedback({ turnId: "t", score: 9, source: "USER" })).rejects.toThrow("만족도는 1~5 사이여야 합니다.");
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
