import { describe, expect, it } from "vitest";

import { checkQuestion, doQuestion, GUIDE_ACTION, GUIDE_SURFACE, guideCard, localCheck, stepHint, stepMarkdown, verdictOf } from "./guide-flow";
import { analyzeStep, type GuideTask } from "./guide-steps";

const TASK: GuideTask = {
  index: 0,
  title: "새 용어 등록",
  line: 0,
  steps: [
    analyzeStep(1, "「검색어」에 표기를 입력하고 [조회]를 누르세요. 같은 용어가 이미 있는지 확인합니다."),
    analyzeStep(2, "「표기」, 「의미 번호」, 「정의」를 입력하세요."),
    analyzeStep(3, "[저장]을 누르세요. `저장했습니다 「x」`가 표시됩니다."),
  ],
};

describe("stepMarkdown·stepHint", () => {
  it("「」·[] 를 굵게, 코드 표시 안은 그대로", () => {
    expect(stepMarkdown(TASK.steps[2].text)).toBe("**[저장]**을 누르세요. `저장했습니다 「x」`가 표시됩니다.");
    expect(stepMarkdown("「검색어」에 [조회]")).toBe("**「검색어」**에 **[조회]**");
  });

  it("누를 단추가 있으면 누르면 확인, 없으면 [확인]", () => {
    expect(stepHint(TASK.steps[0])).toBe("[조회] 단추를 누르면 바로 확인합니다. 다른 방법으로 했으면 [확인]을 누르세요.");
    expect(stepHint(TASK.steps[1])).toBe("다 했으면 [확인]을 누르세요.");
  });
});

describe("guideCard", () => {
  it("제목·단계 글·안내와 [확인]·[AI가 대신 하기]·[건너뛰기] 단추", () => {
    const s = guideCard(TASK, 0);
    expect(s.surfaceId).toBe(GUIDE_SURFACE);
    expect(s.components.root.children).toEqual(["title", "body", "hint", "b_check", "b_auto", "b_skip"]);
    expect(s.components.title.text).toBe("**새 용어 등록** · 1 / 3단계");
    expect(s.components.body.text).toBe("**「검색어」**에 표기를 입력하고 **[조회]**를 누르세요. 같은 용어가 이미 있는지 확인합니다.");
    expect((s.components.b_check.action as { event: { name: string } }).event.name).toBe(GUIDE_ACTION.check);
    expect(s.components.b_auto_t.text).toBe("AI가 대신 하기");
  });

  it("앞선 확인 결과를 한 줄로 붙인다", () => {
    const s = guideCard(TASK, 0, { ok: false, text: "「검색어」 칸이 비어 있습니다." });
    expect(s.components.root.children).toContain("note");
    expect(s.components.note.text).toBe("다시 확인해 주세요: 「검색어」 칸이 비어 있습니다.");
    expect(guideCard(TASK, 0, { ok: true, plain: true, text: "[저장] 처리를 마친 뒤 카드의 [확인]을 누르세요." }).components.note.text).toBe("[저장] 처리를 마친 뒤 카드의 [확인]을 누르세요.");
  });
});

describe("localCheck", () => {
  const probe = (values: Record<string, string>, pressed: string[] = []) => ({
    field: (n: string) => (n in values ? { found: true, value: values[n] } : { found: false, value: "" }),
    pressed: new Set(pressed),
  });

  it("빈 검색어는 막고, 누르지 않은 단추를 알린다", () => {
    expect(localCheck(TASK.steps[0], probe({ 검색어: "  " }))).toEqual({
      ok: false,
      problems: ["「검색어」 칸이 비어 있습니다.", "[조회] 단추를 아직 누르지 않았습니다."],
      passed: [],
    });
  });

  it("입력하고 눌렀으면 통과, 화면에서 못 찾은 칸은 검사하지 않는다", () => {
    expect(localCheck(TASK.steps[0], probe({ 검색어: "출하" }, ["조회"]))).toEqual({ ok: true, problems: [], passed: ["「검색어」 입력됨(출하)", "[조회] 누름"] });
    expect(localCheck(TASK.steps[1], probe({ 표기: "출하" })).ok).toBe(true);
  });
});

describe("AI 질문·판정", () => {
  it("확인 질문은 머리말·단계·규칙 결과를 담는다", () => {
    const q = checkQuestion("용어 관리", TASK, 0, ["「검색어」 입력됨(출하)", "[조회] 누름"]);
    expect(q.split("\n")).toEqual([
      "[따라 하기 확인] 「용어 관리」 화면 「새 용어 등록」 1/3단계",
      "단계: 「검색어」에 표기를 입력하고 [조회]를 누르세요. 같은 용어가 이미 있는지 확인합니다.",
      "화면 규칙으로 확인한 것: 「검색어」 입력됨(출하), [조회] 누름",
      "지금 화면을 보고 사용자가 이 단계를 맞게 했는지 판단한다.",
    ]);
    expect(doQuestion("용어 관리", TASK, 1).startsWith("[따라 하기 대신] 「용어 관리」 화면 「새 용어 등록」 2/3단계만 한다.")).toBe(true);
  });

  it("첫 말로 통과·다시를 가르고, 그 밖은 unknown", () => {
    expect(verdictOf("통과. 같은 용어가 없습니다.")).toBe("pass");
    expect(verdictOf("**다시**: 검색어가 비었습니다.")).toBe("retry");
    expect(verdictOf("화면을 확인했습니다.")).toBe("unknown");
    // 모델이 자주 쓰는 모양
    expect(verdictOf("다시입니다. 표기가 비었습니다.")).toBe("retry");
    expect(verdictOf("> 다시 — 이미 있는 용어입니다.")).toBe("retry");
    expect(verdictOf("「다시」 검색어를 넣어 주세요.")).toBe("retry");
    expect(verdictOf("**통과**")).toBe("pass");
    expect(verdictOf("  ## 통과\n같은 용어가 없습니다.")).toBe("pass");
  });
});
