import { afterEach, describe, expect, it, vi } from "vitest";

const request = vi.hoisted(() => vi.fn());
vi.mock("@/lib/http/json-api-client", () => ({ createJsonApiClient: () => ({ request }) }));

import { getJob, listJobs, openResult, runJobNow, saveJob } from "./api";
import { emptyJob } from "./model";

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

  it("예약 한 건을 폼 값으로 읽는다", async () => {
    request.mockResolvedValue(ok({ job: { jobId: "a", repeatTp: "WEEKLY", days: "1,3", time: "06:30", receivers: ["U1"], ver: 2 } }));
    expect(await getJob("a")).toMatchObject({ repeatTp: "WEEKLY", days: [1, 3], dayOfMonth: "1", time: "06:30", receivers: ["U1"], ver: 2 });
  });

  it("한 번만 실행하는 예약은 날짜와 함께 읽고 보낸다", async () => {
    request.mockResolvedValueOnce(ok({ job: { jobId: "a", repeatTp: "ONCE", runDate: "2026-12-23", time: "19:55", ver: 1 } }));
    const job = await getJob("a");
    expect(job).toMatchObject({ repeatTp: "ONCE", runDate: "2026-12-23", time: "19:55" });
    request.mockResolvedValueOnce(ok({ job: {} }));
    await saveJob({ ...job, rptId: "dispatchSample" });
    expect(request.mock.calls[1][1].body.params).toEqual({ jobId: "a", rptId: "dispatchSample", repeatTp: "ONCE", runDate: "2026-12-23", time: "19:55", ver: "1" });
  });

  it("업무 거절은 서버 문구로 던지고, 지금 실행의 미접수는 던지지 않는다", async () => {
    request.mockResolvedValueOnce({ meta: { success: false, message: "예약을 찾을 수 없습니다" } });
    await expect(getJob("x")).rejects.toThrow("예약을 찾을 수 없습니다");
    request.mockResolvedValueOnce(ok({ accepted: false, message: "이미 대기 중입니다" }));
    expect(await runJobNow("a")).toEqual({ accepted: false, message: "이미 대기 중입니다" });
  });
});
