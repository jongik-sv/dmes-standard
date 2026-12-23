/** @vitest-environment happy-dom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ draftDoc: vi.fn(), listReports: vi.fn(), previewJob: vi.fn(), saveJob: vi.fn() }));
vi.mock("@/page-components/cmq/aiAgentJob/api", () => api);

import { JOBS_CHANGED_EVENT } from "@/page-components/cmq/aiAgentJob/model";
import type { ReportOption } from "@/page-components/cmq/aiAgentJob/types";
import { makeSchedule, matchReceivers, nameDiffers, matchReports, readSchedule, requestText } from "./make-schedule";

const users = [
  { userId: "U1", userNm: "김하나", deptCd: "D1" },
  { userId: "U2", userNm: "이두리", deptCd: "D1" },
  { userId: "U3", userNm: "이두리", deptCd: "D2" },
];
const report = (rptId: string, rptNm: string, over: Partial<ReportOption> = {}): ReportOption => ({ rptId, rptNm, rptDesc: "", denyReason: "", ownerOnly: false, users, ...over });
const RUN = report("jobRunDaily", "[견본] 예약 작업 실행 보고서");
const PRD = report("prodDaily", "생산일보 보고서");

const DSP = report("dispatchSample", "[견본] 배차정보 조회 보고서");
const DOC = report("AI_DOC", "AI가 구성하는 보고서", { ownerOnly: true, users: [] });
const DRAFT = { title: "기존 컬럼 진행현황", prompt: "- 목적: 진행", planJson: "{}", outline: ["요약: 핵심 수치", "시스템별: 막대 차트"], tables: ["기존 컬럼"], fixedDates: [] as string[] };
/** 2026-12-23(수) 19:50. */
const NOW = new Date(2026, 11, 23, 19, 50);

const setup = (yes = true) => {
  const ctl = new AbortController();
  const confirm = vi.fn<(text: string) => Promise<boolean>>(async () => yes);
  return { ctl, confirm, deps: { question: "아침 7시에 예약 작업 실행 보고서 만들어줘", signal: ctl.signal, confirm } };
};
const ARGS = { report: "예약 작업 실행 보고서", repeat: "매일", time: "7:00" };

beforeEach(() => {
  for (const f of Object.values(api)) f.mockReset();
  api.listReports.mockResolvedValue([RUN, PRD]);
  api.previewJob.mockResolvedValue({ scheduleDesc: "매일 07:00", nextRuns: ["2026-12-24T07:00:00", "2026-12-25T07:00:00"], enabled: true });
  api.saveJob.mockResolvedValue(undefined);
});

describe("make_schedule 인자 읽기", () => {
  it("양식은 이름이 같거나 말한 낱말이 모두 든 것만 고른다 — 「보고서」 만으로는 고르지 않는다", () => {
    const all = [RUN, PRD];
    expect(matchReports("생산일보보고서", all)).toEqual([PRD]);
    expect(matchReports("예약 작업 보고서", all)).toEqual([RUN]);
    expect(matchReports("생산일보", all)).toEqual([PRD]);
    expect(matchReports("보고서", all)).toEqual([]);
    expect(matchReports("출하 보고서", all)).toEqual([]);
  });

  it("화면 이름에 엑셀·html·레포트·작업이 섞여 있어도 그 화면의 양식을 고른다", () => {
    const all = [RUN, PRD, DSP];
    for (const said of ["배차정보 조회", "배차정보조회", "배차정보 조회 엑셀 html 레포트", "배차정보 조회 엑셀·HTML 레포트 작업"]) expect(matchReports(said, all)).toEqual([DSP]);
    expect(matchReports("예약 작업 보고서", all)).toEqual([RUN]);
    expect(matchReports("엑셀 작업", all)).toEqual([]);
    expect(matchReports("출하 엑셀", all)).toEqual([]);
  });

  it("되풀이한다는 말이 없으면 묻지 않고 한 번 — 그 시각이 다음에 오는 날로 정한다", () => {
    const of = (input: Record<string, unknown>) => readSchedule({ report: "배차정보 조회", time: "19:55", ...input }, [DSP], NOW);
    expect(of({})).toMatchObject({ form: { repeatTp: "ONCE", runDate: "2026-12-23", time: "19:55" }, missing: [] });
    expect(of({ time: "19:50" })).toMatchObject({ form: { runDate: "2026-12-24" }, missing: [] });
    expect(of({ time: "7:00", repeat: "한 번" })).toMatchObject({ form: { runDate: "2026-12-24", time: "07:00" }, missing: [] });
    expect(of({ date: "모레" }).form.runDate).toBe("2026-12-25");
    expect(of({ date: "2027-01-04" }).form.runDate).toBe("2027-01-04");
    expect(of({ date: "다음 주" }).missing).toEqual(["실행 날짜: 예) 2026-12-24, 오늘, 내일, 모레"]);
    expect(of({ repeat: "매일", date: "내일" }).form).toMatchObject({ repeatTp: "DAILY", runDate: "" });
    expect(of({ repeat: "직접 설정", cron: "0 9,14 * * 1-5", time: "" })).toMatchObject({ form: { repeatTp: "CRON", cronExpr: "0 9,14 * * 1-5" }, missing: [] });
    expect(of({ repeat: "직접 설정" }).missing).toEqual(["실행 주기: 예) 평일 9시와 14시"]);
    expect(of({ repeat: "매시간" }).missing).toEqual(["반복: 한 번, 매일, 평일, 매주, 매월"]);
  });

  it("AI 가 구성하는 보고서를 쓸 수 없으면, 없는 양식·빠진 시각은 고를 수 있는 값과 함께 모두 되묻는다", () => {
    const r = readSchedule({ report: "출하 보고서", repeat: "매일" }, [RUN, PRD]);
    expect(r.report).toBeNull();
    expect(r.missing).toHaveLength(2);
    expect(r.missing[0]).toContain("「출하 보고서」 양식은 없습니다");
    expect(r.missing[0]).toContain("생산일보 보고서");
    expect(r.missing[0]).toContain("아직 예약할 수 없다고 먼저 알리세요");
    expect(readSchedule({}, [{ ...RUN, rptDesc: "실행 건수" }]).missing[0]).toContain("실행 보고서(내용: 실행 건수)");
  });

  it("예약 이름에 양식 이름의 낱말이 하나도 없으면 다르다고 본다", () => {
    expect(nameDiffers("화면 사용 통계 보고서", RUN.rptNm)).toBe(true);
    expect(nameDiffers("아침 예약 점검", RUN.rptNm)).toBe(false);
    expect(nameDiffers("", RUN.rptNm)).toBe(false);
    expect(nameDiffers("보고서", RUN.rptNm)).toBe(false);
  });

  it("매주는 요일을, 매월은 28일까지의 날짜를 받는다", () => {
    expect(readSchedule({ report: "생산일보", repeat: "매주", days: ["금요일", "월", "월"], time: "07:00" }, [PRD])).toMatchObject({ form: { repeatTp: "WEEKLY", days: [5, 1] }, missing: [] });
    expect(readSchedule({ report: "생산일보", repeat: "매주", time: "07:00" }, [PRD]).missing).toEqual(["요일: 월, 화, 수, 목, 금, 토, 일"]);
    expect(readSchedule({ report: "생산일보", repeat: "매월", dayOfMonth: 5, time: "07:00" }, [PRD])).toMatchObject({ form: { repeatTp: "MONTHLY", dayOfMonth: "5" }, missing: [] });
    expect(readSchedule({ report: "생산일보", repeat: "매월", dayOfMonth: 31, time: "07:00" }, [PRD]).missing).toEqual(["날짜: 매월 1일부터 28일까지"]);
  });

  it("받는 사람은 할당된 사람 한 명으로 정해질 때만 넣는다", () => {
    expect(matchReceivers(["본인", "김하나", "U3", "U1"], PRD)).toEqual({ users: [users[0], users[2]], problem: "" });
    expect(matchReceivers(["이두리"], PRD).problem).toContain("이두리(D1, U2), 이두리(D2, U3)");
    expect(matchReceivers(["박없음"], PRD).problem).toContain("받을 수 있는 사람 — 김하나(D1, U1), 이두리(D1, U2), 이두리(D2, U3). 이 양식의 맞춤 레포트가 할당된 사람만");
    expect(matchReceivers(["박없음"], { ...PRD, users: [] }).problem).toContain("받을 수 있는 다른 사람이 없습니다");
    expect(matchReceivers(["김하나"], { ...PRD, ownerOnly: true }).problem).toContain("다른 사람에게 보낼 수 없습니다");
    expect(matchReceivers(["나"], { ...PRD, ownerOnly: true })).toEqual({ users: [], problem: "" });
  });

  it("이름을 잘못 잘라 넘겨도(「김하나도」 → 「김」, 「김하나도」) 넣지 않고 비슷한 이름을 되묻는다", () => {
    for (const said of ["김", "김하나도"]) {
      const r = matchReceivers([said], PRD);
      expect(r.users).toEqual([]);
      expect(r.problem).toContain("비슷한 이름 — 김하나(D1, U1). ");
    }
    const many = Array.from({ length: 13 }, (_, i) => ({ userId: `M${i}`, userNm: `최${i}`, deptCd: "" }));
    expect(matchReceivers(["최"], { ...PRD, users: many }).problem).toContain("최9(M9) 외 3명");
  });
});

describe("make_schedule 등록", () => {
  it("「배차정보 조회를 … 19시 55분에 예약해줘」 는 되묻지 않고 카드 한 번으로 등록한다", async () => {
    api.listReports.mockResolvedValue([RUN, { ...DSP, rptDesc: "견본 자료" }]);
    api.previewJob.mockResolvedValue({ scheduleDesc: "한 번 2026-12-23(수) 19:55", nextRuns: ["2026-12-23T19:55:00"], enabled: true });
    const { confirm, deps } = setup();
    const r = await makeSchedule({ report: "배차정보 조회", time: "19:55" }, deps);
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(confirm.mock.calls[0][0]).toContain("- 주기: 한 번 2026-12-23(수) 19:55");
    expect(confirm.mock.calls[0][0]).not.toContain("주의");
    expect(api.saveJob).toHaveBeenCalledWith(expect.objectContaining({ rptId: "dispatchSample", repeatTp: "ONCE", runDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/), time: "19:55" }), deps.question);
    expect(r.error).toBe(false);
    expect(r.content).toContain("[HTML 저장]");
  });

  it("서버가 확인한 값으로 카드를 띄우고 [계속] 뒤에만 저장한다. 사용자가 쓴 말을 함께 남긴다", async () => {
    const { confirm, deps } = setup();
    const changed = vi.fn();
    window.addEventListener(JOBS_CHANGED_EVENT, changed, { once: true });
    confirm.mockImplementation(async () => {
      expect(api.saveJob).not.toHaveBeenCalled();
      return true;
    });
    const r = await makeSchedule({ ...ARGS, receivers: ["김하나"] }, deps);
    const card = confirm.mock.calls[0][0];
    expect(card).toContain("- 보고서 양식: [견본] 예약 작업 실행 보고서");
    expect(card).toContain("- 주기: 매일 07:00");
    expect(card).toContain("- 다음 실행: 12-24(목) 07:00, 12-25(금) 07:00");
    expect(card).toContain("- 받는 사람: 본인, 김하나(D1, U1)");
    const form = expect.objectContaining({ jobId: "", rptId: "jobRunDaily", repeatTp: "DAILY", time: "07:00", receivers: ["U1"] });
    expect(api.previewJob).toHaveBeenCalledWith(form);
    expect(api.saveJob).toHaveBeenCalledWith(form, deps.question);
    expect(r).toMatchObject({ error: false, content: expect.stringContaining("등록했습니다"), done: expect.stringContaining("등록") });
    expect(changed).toHaveBeenCalledTimes(1);
  });

  it("[아니요] 면 저장하지 않는다", async () => {
    const { deps } = setup(false);
    const r = await makeSchedule(ARGS, deps);
    expect(api.saveJob).not.toHaveBeenCalled();
    expect(r.content).toContain("등록하지 않았습니다");
    expect(r.done).toBeUndefined();
  });

  it("카드를 띄운 채 멈추면 저장하지 않는다", async () => {
    const { ctl, confirm, deps } = setup();
    confirm.mockImplementation(async () => {
      ctl.abort();
      return true;
    });
    expect((await makeSchedule(ARGS, deps)).content).toContain("멈췄습니다");
    expect(api.saveJob).not.toHaveBeenCalled();
  });

  it("빠진 값이 있으면 서버에 묻지도 카드를 띄우지도 않고 되묻게 한다", async () => {
    const { confirm, deps } = setup();
    const r = await makeSchedule({ report: "생산일보", repeat: "매일" }, deps);
    expect(r.content).toContain("되묻고");
    expect(r.content).not.toContain("반복");
    expect(r.content).toContain("실행 시각");
    expect(api.previewJob).not.toHaveBeenCalled();
    expect(confirm).not.toHaveBeenCalled();
  });

  it("권한이 없거나 서버가 거절하면 그 까닭을 돌려주고 카드를 띄우지 않는다", async () => {
    const { confirm, deps } = setup();
    api.listReports.mockResolvedValueOnce([{ ...RUN, denyReason: "AI 예약 권한이 없습니다" }]);
    expect(await makeSchedule({}, deps)).toMatchObject({ error: true, content: expect.stringContaining("AI 예약 권한이 없습니다") });
    api.previewJob.mockRejectedValueOnce(new Error("AI 예약은 한 사람이 5개까지 등록할 수 있습니다"));
    expect((await makeSchedule(ARGS, deps)).content).toContain("5개까지");
    api.previewJob.mockResolvedValueOnce({ scheduleDesc: "", nextRuns: [], enabled: false });
    expect((await makeSchedule(ARGS, deps)).content).toContain("꺼져 있습니다");
    expect(confirm).not.toHaveBeenCalled();
    expect(api.saveJob).not.toHaveBeenCalled();
  });

  it("없는 보고서를 부탁한 뒤 다른 양식을 고르면, 없는 보고서 이름을 붙이지 않고 카드에 실제 내용을 보인다", async () => {
    api.listReports.mockResolvedValue([{ ...RUN, rptDesc: "전날 예약 작업의 실행 건수" }]);
    const { deps, confirm } = setup();
    const asked = await makeSchedule({ report: "화면 사용 통계", repeat: "매일", time: "16:50" }, deps);
    expect(asked.content).toContain("「화면 사용 통계」 양식은 없습니다");
    expect(confirm).not.toHaveBeenCalled();
    await makeSchedule({ ...ARGS, name: "화면 사용 통계 보고서" }, deps);
    expect(confirm.mock.calls[0][0]).toContain("- 이름: [견본] 예약 작업 실행 보고서");
    expect(confirm.mock.calls[0][0]).toContain("- 보고서 내용: 전날 예약 작업의 실행 건수");
    expect(api.saveJob.mock.calls[0][0]).toMatchObject({ jobNm: "" });
  });

  it("사용자가 정한 이름은 그대로 두고, 양식과 다르면 카드에서 알린다", async () => {
    const { deps, confirm } = setup();
    await makeSchedule({ ...ARGS, name: "공장장 아침 메모" }, deps);
    expect(confirm.mock.calls[0][0]).toContain("- 이름: 공장장 아침 메모");
    expect(confirm.mock.calls[0][0]).toContain("예약 이름과 양식 이름이 다릅니다");
    expect(api.saveJob.mock.calls[0][0]).toMatchObject({ jobNm: "공장장 아침 메모" });
  });
});

describe("AI 가 구성하는 보고서", () => {
  const SAID = "기존 컬럼 관리의 진행현황을 조사할 자료를 만들기 위해 5분 뒤 실행하도록 예약 작업을 만들어줘.";
  const at = (h: number, m: number, sec = 0) => vi.setSystemTime(new Date(2026, 11, 23, h, m, sec));

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    at(22, 0, 20);
    api.listReports.mockResolvedValue([DOC, RUN, DSP]);
    api.draftDoc.mockResolvedValue(DRAFT);
    api.previewJob.mockResolvedValue({ scheduleDesc: "한 번 2026-12-23(수) 22:06", nextRuns: ["2026-12-23T22:06:00"], enabled: true });
  });
  afterEach(() => void vi.useRealTimers());

  it("맞는 양식이 없어도 되묻지 않는다 — 구성을 만들어 카드 한 번으로 등록하고, 사용자가 쓴 말과 프롬프트를 남긴다", async () => {
    const { confirm, deps } = setup();
    const onDraft = vi.fn();
    const r = await makeSchedule({ report: "기존 컬럼 관리 진행현황", afterMinutes: 5 }, { ...deps, question: SAID, pageId: "mdm:x", onDraft });
    expect(onDraft).toHaveBeenCalledTimes(1);
    expect(api.draftDoc).toHaveBeenCalledWith(expect.objectContaining({ repeatTp: "ONCE", keepForm: false, doc: expect.objectContaining({ request: expect.stringContaining(SAID) }) }), { pageId: "mdm:x", signal: expect.anything() });
    expect(confirm).toHaveBeenCalledTimes(1);
    const card = confirm.mock.calls[0][0];
    for (const line of ["- 보고서: 기존 컬럼 진행현황", "- 파일: 엑셀, PPT", "- 1쪽 요약: 핵심 수치", "- 사용 자료: 기존 컬럼", "- 받는 사람: 본인"]) expect(card).toContain(line);
    expect(api.saveJob.mock.calls[0][0]).toMatchObject({ rptId: "AI_DOC", repeatTp: "ONCE", runDate: "2026-12-23", time: "22:06", doc: { prompt: "- 목적: 진행", planJson: "{}" } });
    expect(r.error).toBe(false);
    expect(r.content).toContain("[PPT 저장]");
  });

  it("이름이 맞는 고정 양식이 하나면 그 양식으로 등록한다", async () => {
    const { deps } = setup();
    await makeSchedule({ report: "배차정보 조회", time: "23:55" }, deps);
    expect(api.draftDoc).not.toHaveBeenCalled();
    expect(api.saveJob.mock.calls[0][0]).toMatchObject({ rptId: "dispatchSample", time: "23:55" });
  });

  it("때를 말하지 않으면 다음 분, 자정을 넘기면 다음 날이다. 되풀이하면 시각을 되묻는다", () => {
    const of = (input: Record<string, unknown>, now: Date) => readSchedule(input, [DOC, RUN], now);
    expect(of({ report: "x" }, new Date(2026, 11, 23, 22, 0, 20)).form).toMatchObject({ rptId: "AI_DOC", runDate: "2026-12-23", time: "22:02" });
    expect(of({ report: "x", afterMinutes: "5분" }, new Date(2026, 11, 31, 23, 58)).form).toMatchObject({ runDate: "2027-01-01", time: "00:03" });
    expect(of({ report: "x", time: "19:55" }, new Date(2026, 11, 23, 19, 50))).toMatchObject({ relative: false, missing: [], form: { time: "19:55", runDate: "2026-12-23" } });
    expect(of({ report: "x", repeat: "매일" }, new Date()).missing).toEqual(["실행 시각: 예) 07:00"]);
  });

  it("구성하거나 카드를 보는 사이 시각이 지나면 「몇 분 뒤」 는 다음 분으로 옮긴다", async () => {
    const { confirm, deps } = setup();
    confirm.mockImplementation(async () => {
      at(22, 9);
      return true;
    });
    const r = await makeSchedule({ report: "진행현황", afterMinutes: 5 }, deps);
    expect(api.saveJob.mock.calls[0][0]).toMatchObject({ time: "22:10" });
    expect(r.content).toContain("22:10");
  });

  it("[아니요]·멈춤·구성 실패면 저장하지 않고 까닭을 알린다. 같이 받을 사람은 되묻지 않고 카드에 적는다", async () => {
    const no = setup(false);
    await makeSchedule({ report: "진행현황", receivers: ["김하나"] }, no.deps);
    expect(no.confirm.mock.calls[0][0]).toContain("담당자만 받습니다");
    const stop = setup();
    api.draftDoc.mockImplementationOnce(async () => {
      stop.ctl.abort();
      throw new Error("aborted");
    });
    expect((await makeSchedule({ report: "진행현황" }, stop.deps)).content).toContain("멈췄습니다");
    api.draftDoc.mockRejectedValueOnce(new Error("요청에 맞는 자료를 찾지 못했습니다"));
    expect(await makeSchedule({ report: "진행현황" }, setup().deps)).toMatchObject({ error: true, content: expect.stringContaining("자료를 찾지 못했습니다") });
    expect(api.saveJob).not.toHaveBeenCalled();
  });

  it("요청에는 사용자가 쓴 말을 그대로 두고, 앞 대화에서 모은 내용을 더한다", () => {
    expect(requestText({ report: "진행현황", request: "시스템별 비교" }, "진행현황 보고서 만들어줘")).toBe("진행현황 보고서 만들어줘\n시스템별 비교");
    expect(requestText({}, "가".repeat(900))).toHaveLength(500);
  });
});
