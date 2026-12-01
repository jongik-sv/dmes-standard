/** api.ts 요청 모양·응답 풀기. */
import { describe, expect, it } from "vitest";
import { createTeamStdApi } from "./api";

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });

describe("commTeamStdMng api", () => {
  it("saveTeamStd: 넣기·빼기는 grids 로, impact 는 data.result 에서 편다", async () => {
    let url = "";
    let body: Record<string, unknown> = {};
    const api = createTeamStdApi((async (u: string, init: RequestInit) => {
      url = u;
      body = JSON.parse(init.body as string);
      return json({ meta: { success: true }, data: { result: { impact: { rows: [{ LOSE_USER_CNT: 5 }] } } } });
    }) as unknown as typeof fetch);
    const res = await api.saveTeamStd({ deptCd: "QC", add: ["G1"], del: [], previewYn: "Y" });
    expect(url).toBe("/api/mcm/oasis/commTeamStdMng/saveTeamStd");
    expect(body.params).toEqual({ DEPT_CD: "QC", PREVIEW_YN: "Y", CONFIRM_LOSS: "N" });
    expect(body.grids).toEqual({ add: { rows: [{ ROLE_GROUP_ID: "G1" }] }, del: { rows: [] } });
    expect(res).toEqual({ result: [], impact: [{ LOSE_USER_CNT: 5 }] });
  });

  it("searchHrApplyHist: 기간은 yyyyMMdd 로 보낸다", async () => {
    let body: Record<string, unknown> = {};
    const api = createTeamStdApi((async (_u: string, init: RequestInit) => {
      body = JSON.parse(init.body as string);
      return json({ meta: { success: true }, data: { result: {} } });
    }) as unknown as typeof fetch);
    await api.searchHrApplyHist({ fromDt: "2026-11-01", toDt: "2026-12-01" });
    expect(body.params).toEqual({ DEPT_CD: "", FROM_DT: "20261101", TO_DT: "20261201" });
  });

  it("실패 envelope 의 서버 문구를 던진다", async () => {
    const api = createTeamStdApi((async () => json({ meta: { success: false, message: "PERM_TEAM_STD_SENSITIVE: G_ADMIN" } })) as unknown as typeof fetch);
    await expect(api.searchTeamStd({ deptCd: "QC" })).rejects.toThrow("G_ADMIN");
  });
});
