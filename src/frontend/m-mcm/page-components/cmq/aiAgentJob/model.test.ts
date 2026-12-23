import { describe, expect, it } from "vitest";

import { canKeepForm, checkJob, dashDate, editDoc, emptyJob, fixedNotice, headlineFacts, needsDraft, newsText, nextDateAt, repeatForm, resultDay, scheduleParams, shortDateTime, statusOf, withDraft, withReport } from "./model";
import { AI_DOC } from "./types";

const base = { ...emptyJob("jobRunDaily"), jobNm: " 아침 보고서 " };

describe("예약 폼", () => {
  it("반복 종류에 쓰지 않는 칸은 보내지 않는다", () => {
    expect(scheduleParams({ ...base, days: [3, 1], dayOfMonth: "15" })).toMatchObject({ jobNm: "아침 보고서", repeatTp: "DAILY", days: null, dayOfMonth: null, receiversJson: null });
    expect(scheduleParams({ ...base, repeatTp: "WEEKLY", days: [3, 1] })).toMatchObject({ days: "1,3", dayOfMonth: null });
    expect(scheduleParams({ ...base, repeatTp: "MONTHLY", dayOfMonth: "15" })).toMatchObject({ days: null, dayOfMonth: "15" });
    expect(scheduleParams({ ...base, receivers: ["U1", "U2"] }).receiversJson).toBe('["U1","U2"]');
  });

  it("한 번은 날짜를 보내고, 되풀이하는 예약은 날짜를 보내지 않는다", () => {
    expect(scheduleParams({ ...base, repeatTp: "ONCE", runDate: "2026-12-23" })).toMatchObject({ repeatTp: "ONCE", runDate: "2026-12-23", days: null, dayOfMonth: null });
    expect(scheduleParams({ ...base, runDate: "2026-12-23" }).runDate).toBeNull();
    expect(checkJob({ ...base, repeatTp: "ONCE" })).toBe("실행 날짜를 입력하세요.");
    expect(checkJob({ ...base, repeatTp: "ONCE", runDate: "2026-12-23" })).toBeNull();
  });

  it("그 시각이 다음에 오는 날 — 지났거나 지금이면 내일(연말도)", () => {
    expect(nextDateAt("19:55", new Date(2026, 11, 23, 19, 54, 59))).toBe("2026-12-23");
    expect(nextDateAt("19:55", new Date(2026, 11, 23, 19, 55))).toBe("2026-12-24");
    expect(nextDateAt("07:00", new Date(2026, 11, 31, 8, 0))).toBe("2027-01-01");
  });

  it("주기 식은 앞뒤 빈칸을 빼고 시각 없이 보낸다. 비어 있으면 알린다", () => {
    const cron = { ...base, repeatTp: "CRON" as const, cronExpr: " 0 7 1 * * " };
    expect(scheduleParams(cron)).toMatchObject({ repeatTp: "CRON", cronExpr: "0 7 1 * *", time: null, days: null, dayOfMonth: null, runDate: null });
    expect(scheduleParams(base).cronExpr).toBeNull();
    expect(checkJob({ ...cron, time: "" })).toBeNull();
    expect(checkJob({ ...cron, cronExpr: " " })).toBe("실행 주기를 입력하세요.");
  });

  it("빠진 값을 하나만 알린다", () => {
    expect(checkJob(base)).toBeNull();
    expect(checkJob({ ...base, rptId: "" })).toContain("보고서 양식");
    expect(checkJob({ ...base, time: "" })).toContain("실행 시각");
    expect(checkJob({ ...base, time: "24:00" })).toContain("실행 시각");
    expect(checkJob({ ...base, repeatTp: "WEEKLY", days: [] })).toContain("요일");
    expect(checkJob({ ...base, receivers: Array.from({ length: 21 }, (_, i) => `U${i}`) })).toContain("20명");
  });

  it("양식을 바꾸면 새 레포트가 할당되지 않은 사람을 뺀다", () => {
    const next = withReport({ ...base, receivers: ["U1", "U2"] }, { rptId: "b", rptNm: "B", rptDesc: "", denyReason: "", ownerOnly: false, users: [{ userId: "U2", userNm: "", deptCd: "" }] });
    expect(next).toMatchObject({ rptId: "b", receivers: ["U2"] });
  });
});

describe("AI 가 구성하는 보고서", () => {
  const draft = { title: "진행현황", prompt: "- 목적", planJson: "{}", outline: ["요약"], tables: ["기존 컬럼"], fixedDates: ["2026-11-01"] };

  it("구성하지 않았거나 요청·프롬프트를 고치면 다시 구성해야 한다", () => {
    const form = editDoc(emptyJob(AI_DOC), { request: "진행현황" });
    expect(checkJob(emptyJob(AI_DOC))).toContain("요청");
    expect(checkJob(form)).toBeNull();
    expect(needsDraft(form)).toBe(true);
    const made = withDraft(form, draft);
    expect(needsDraft(made)).toBe(false);
    expect(made.doc).toMatchObject({ request: "진행현황", prompt: "- 목적", outline: ["요약"] });
    expect(needsDraft(editDoc(made, { extra: "보류 목록" }))).toBe(true);
    expect(needsDraft(emptyJob("jobRunDaily"))).toBe(false);
  });

  it("한 번 실행한 결과를 반복 예약으로 바꾸면 구성을 그대로 쓰고, 정해진 날짜로 조회하면 알린다", () => {
    const doc = withDraft(editDoc(emptyJob(AI_DOC), { request: "11월 현황" }), draft).doc;
    const form = repeatForm({ jobNm: "11월 현황", doc, kept: true, repeats: false });
    expect(form).toMatchObject({ jobId: "", ver: null, rptId: AI_DOC, repeatTp: "CRON", keepForm: true, jobNm: "11월 현황", receivers: [] });
    expect(form.doc).toBe(doc);
    expect(needsDraft(form)).toBe(false);
    expect(fixedNotice(form)).toContain("2026-11-01");
    expect(fixedNotice({ ...form, repeatTp: "ONCE" })).toBeNull();
    expect(fixedNotice({ ...form, doc: { ...doc, fixedDates: [] } })).toBeNull();
    expect(fixedNotice(editDoc(form, { extra: "부서별" }))).toBeNull();
  });

  it("양식 고정은 이미 구성한 반복 예약에만 있다", () => {
    const made = withDraft({ ...emptyJob(AI_DOC), repeatTp: "CRON" }, draft);
    expect(canKeepForm(made)).toBe(true);
    expect(canKeepForm({ ...made, repeatTp: "ONCE" })).toBe(false);
    expect(canKeepForm({ ...emptyJob(AI_DOC), repeatTp: "CRON" })).toBe(false);
    expect(canKeepForm({ ...made, rptId: "jobRunDaily" })).toBe(false);
  });

  it("대상일은 고정 양식만 전날이고, 구성한 보고서는 조회한 날이다", () => {
    const r = { baseDd: "20261222", endedAt: "2026-12-23T22:07:10", schedAt: "2026-12-23T22:07:00" };
    expect(resultDay({ ...r, rptId: "jobRunDaily" })).toBe("2026-12-22");
    expect(resultDay({ ...r, rptId: AI_DOC })).toBe("2026-12-23");
    expect(resultDay({ ...r, rptId: AI_DOC, endedAt: "" })).toBe("2026-12-23");
  });
});

describe("표시", () => {
  it("서버 시각 글자를 시간대 변환 없이 요일까지 보인다", () => {
    expect(shortDateTime("2026-12-24T07:00:00")).toBe("12-24(목) 07:00");
    expect(shortDateTime("2027-01-01T00:00:00")).toBe("01-01(금) 00:00");
    expect(shortDateTime("")).toBe("");
  });

  it("대상일과 상태 이름", () => {
    expect(dashDate("20261222")).toBe("2026-12-22");
    expect(dashDate("")).toBe("");
    expect(statusOf("DONE_NOAI")?.tone).toBe("warning");
    expect(statusOf("")).toBeNull();
  });

  it("핵심 숫자는 양식 순서대로, 계산 값이 있는 것만", () => {
    const facts = [
      { key: "ok", label: "정상", text: "3건" },
      { key: "run", label: "실행", text: "5건" },
    ];
    expect(headlineFacts({ headline: ["run", "none", "ok"], facts }).map((f) => f.text)).toEqual(["5건", "3건"]);
  });
});

describe("포털 알림 문구", () => {
  it("예약 이름과 결과를 알린다", () => {
    expect(newsText({ jobNm: "아침", status: "DONE" })).toBe("「아침」 결과가 나왔습니다.");
    expect(newsText({ jobNm: "아침", status: "DONE_NOAI" })).toContain("나왔습니다");
    expect(newsText({ jobNm: "아침", status: "BLOCKED" })).toBe("「아침」 결과를 만들지 못했습니다(권한 없음).");
  });
});
