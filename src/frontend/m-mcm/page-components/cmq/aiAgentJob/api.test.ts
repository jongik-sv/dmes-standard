import { afterEach, describe, expect, it, vi } from "vitest";

const request = vi.hoisted(() => vi.fn());
vi.mock("@/lib/http/json-api-client", () => ({ createJsonApiClient: () => ({ request }) }));

import { changeOwner, draftDoc, getJob, listJobs, openResult, runJobNow, saveJob, searchOwners } from "./api";
import { EMPTY_DOC, emptyJob } from "./model";
import { AI_DOC } from "./types";

const ok = (result: unknown) => ({ meta: { success: true }, data: { result } });
const sent = () => request.mock.calls[0] as [string, { body: { meta: unknown; params: Record<string, string> } }];

afterEach(() => request.mockReset());

describe("aiAgentJob 호출", () => {
  it("저장은 글자 값만 보내고 빈 칸은 키를 뺀다", async () => {
    request.mockResolvedValue(ok({ job: {} }));
    await saveJob({ ...emptyJob("jobRunDaily"), jobId: "AI_1", repeatTp: "WEEKLY", days: [5, 1], receivers: ["U1"], ver: 0 });
    const [url, { body }] = sent();
    expect(url).toBe("/api/mcm/oasis/aiAgentJob/save");
    expect(body).toEqual({
      meta: { menuId: "aiAgentJob" },
      params: { jobId: "AI_1", rptId: "jobRunDaily", repeatTp: "WEEKLY", days: "1,5", time: "07:00", receiversJson: '["U1"]', ver: "0" },
    });
  });

  it("전체 예약은 searchAll 을 부르고 정지 상태를 읽는다", async () => {
    request.mockResolvedValue(ok({ rows: [{ jobId: "a", useYn: "Y", recvCnt: 2 }], enabled: false, stopYn: "Y", maxJobs: 5 }));
    const list = await listJobs("all", { keyword: "", useYn: "Y" });
    expect(sent()[0]).toBe("/api/mcm/oasis/aiAgentJob/searchAll");
    expect(sent()[1].body.params).toEqual({ useYn: "Y" });
    expect(list).toMatchObject({ enabled: false, stopped: true, maxJobs: 5, rows: [{ jobId: "a", recvCnt: 2, ownerNm: "" }] });
  });

  it("결과의 보고서 문장·계산 값·자료를 읽는다", async () => {
    request.mockResolvedValue(
      ok({
        runId: "r1",
        status: "DONE",
        hasReport: true,
        rowCnt: 1,
        columns: [{ field: "JOB_ID", header: "작업" }],
        rows: [{ JOB_ID: "x" }],
        facts: [{ key: "run_cnt", label: "실행 건수", text: "1건" }],
        report: { aiWritten: true, summary: ["1건 실행"], checks: [], headline: ["run_cnt"] },
      }),
    );
    const d = await openResult("r1");
    expect(d).toMatchObject({ read: true, hasReport: true, aiWritten: true, summary: ["1건 실행"], headline: ["run_cnt"] });
    expect(d.columns[0].field).toBe("JOB_ID");
  });

  it("보고서가 없는 결과(자료 없음)도 연다", async () => {
    request.mockResolvedValue(ok({ runId: "r2", status: "NO_DATA", msg: "자료가 없습니다", hasReport: false }));
    expect(await openResult("r2")).toMatchObject({ hasReport: false, msg: "자료가 없습니다", rows: [], facts: [], aiWritten: false });
  });

  it("되풀이하는 예약은 매주로 등록했어도 주기 식으로 읽고, 저장할 때 식만 보낸다", async () => {
    request.mockResolvedValue(ok({ job: { jobId: "a", rptId: "jobRunDaily", repeatTp: "WEEKLY", days: "1,3", time: "06:30", cronExpr: "30 6 * * 1,3", receivers: ["U1"], ver: 2 } }));
    const job = await getJob("a");
    expect(job).toMatchObject({ repeatTp: "CRON", cronExpr: "30 6 * * 1,3", receivers: ["U1"], ver: 2 });
    await saveJob(job);
    expect(request.mock.calls[1][1].body.params).toEqual({ jobId: "a", rptId: "jobRunDaily", repeatTp: "CRON", cronExpr: "30 6 * * 1,3", receiversJson: '["U1"]', ver: "2" });
  });

  it("새 담당자를 찾고 바꾼다 — 바꿀 때 읽은 VER 를 함께 보낸다", async () => {
    request.mockResolvedValueOnce(ok({ users: [{ userId: "U2", userNm: "이두리" }] }));
    expect(await searchOwners("a", "이두")).toEqual([{ userId: "U2", userNm: "이두리", deptCd: "" }]);
    expect(sent()[0]).toBe("/api/mcm/oasis/aiAgentJob/ownerSearch");
    request.mockResolvedValueOnce(ok({ jobId: "a", ownerUsrId: "U2" }));
    await changeOwner("a", "U2", 3);
    expect(request.mock.calls[1][0]).toBe("/api/mcm/oasis/aiAgentJob/changeOwner");
    expect(request.mock.calls[1][1].body.params).toEqual({ jobId: "a", ownerUsrId: "U2", ver: "3" });
  });

  it("한 번만 실행하는 예약은 날짜와 함께 읽고 보낸다", async () => {
    request.mockResolvedValueOnce(ok({ job: { jobId: "a", repeatTp: "ONCE", runDate: "2026-12-23", time: "19:55", ver: 1 } }));
    const job = await getJob("a");
    expect(job).toMatchObject({ repeatTp: "ONCE", runDate: "2026-12-23", time: "19:55" });
    request.mockResolvedValueOnce(ok({ job: {} }));
    await saveJob({ ...job, rptId: "dispatchSample" });
    expect(request.mock.calls[1][1].body.params).toEqual({ jobId: "a", rptId: "dispatchSample", repeatTp: "ONCE", runDate: "2026-12-23", time: "19:55", ver: "1" });
  });

  it("AI 가 구성하는 보고서는 요청·프롬프트를 보내 구성을 받고, 저장할 때 구성과 요청을 함께 보낸다", async () => {
    request.mockResolvedValueOnce(ok({ title: "진행현황", promptTxt: "- 목적", planJson: "{}", outline: ["요약: 핵심 수치"], tables: ["기존 컬럼"], fixedDates: ["2026-11-01"] }));
    const asked = { ...emptyJob(AI_DOC), doc: { ...EMPTY_DOC, request: " 진행현황 보고서 " } };
    const draft = await draftDoc(asked, { pageId: "mdm:dml/lgcColMng" });
    expect(sent()[0]).toBe("/api/mcm/oasis/aiAgentJob/draft");
    expect(sent()[1].body.params).toEqual({ reqTxt: "진행현황 보고서", pageId: "mdm:dml/lgcColMng", repeatTp: "DAILY", time: "07:00" });
    expect(draft).toEqual({ title: "진행현황", prompt: "- 목적", planJson: "{}", outline: ["요약: 핵심 수치"], tables: ["기존 컬럼"], fixedDates: ["2026-11-01"] });

    request.mockResolvedValueOnce(ok({ title: "진행현황", planJson: "{}" }));
    await draftDoc({ ...asked, keepForm: true, repeatTp: "CRON", doc: { ...asked.doc, planJson: '{"v":1}' } });
    expect(request.mock.calls[1][1].body.params).toEqual({ reqTxt: "진행현황 보고서", repeatTp: "CRON", cronExpr: "0 7 * * *", keepYn: "Y", planJson: '{"v":1}' });

    request.mockResolvedValueOnce(ok({ job: {} }));
    await saveJob({ ...emptyJob(AI_DOC), doc: { ...EMPTY_DOC, request: "진행현황 보고서", prompt: "- 목적", extra: "보류 목록", planJson: "{}" } });
    expect(request.mock.calls[2][1].body.params).toEqual({
      rptId: AI_DOC, repeatTp: "DAILY", time: "07:00", promptTxt: "- 목적", addPromptTxt: "보류 목록", planJson: "{}", reqTxt: "진행현황 보고서",
    });
  });

  it("저장된 구성과 결과 문서를 읽는다. 고정 양식에는 없다", async () => {
    request.mockResolvedValueOnce(ok({ job: { jobId: "a", rptId: AI_DOC, repeatTp: "DAILY", time: "07:00", reqTxt: "요청", promptTxt: "- 목적", planJson: "{}", outline: ["요약"], tables: ["기존 컬럼"] } }));
    expect((await getJob("a")).doc).toEqual({ request: "요청", prompt: "- 목적", extra: "", planJson: "{}", stale: false, outline: ["요약"], tables: ["기존 컬럼"], fixedDates: [] });
    request.mockResolvedValueOnce(ok({ job: { jobId: "b", rptId: "jobRunDaily", repeatTp: "DAILY", time: "07:00", reqTxt: "요청" } }));
    expect((await getJob("b")).doc).toEqual(EMPTY_DOC);
    request.mockResolvedValueOnce(ok({ runId: "r", rptId: AI_DOC, status: "DONE", hasReport: true, doc: { title: "진행현황", pages: [] } }));
    expect((await openResult("r")).doc).toMatchObject({ title: "진행현황" });
  });

  it("업무 거절은 서버 문구로 던지고, 지금 실행의 미접수는 던지지 않는다", async () => {
    request.mockResolvedValueOnce({ meta: { success: false, message: "예약을 찾을 수 없습니다" } });
    await expect(getJob("x")).rejects.toThrow("예약을 찾을 수 없습니다");
    request.mockResolvedValueOnce(ok({ accepted: false, message: "이미 대기 중입니다" }));
    expect(await runJobNow("a")).toEqual({ accepted: false, message: "이미 대기 중입니다" });
  });
});
