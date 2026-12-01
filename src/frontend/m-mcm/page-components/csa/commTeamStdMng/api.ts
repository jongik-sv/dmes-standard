/**
 * commTeamStdMng 실연결 API — POST /api/mcm/oasis/commTeamStdMng/{action}, body `{ meta, params, grids }`.
 *
 * 응답 읽기(envelope 풀기·실패 문구)는 작업대 api.ts 와 같은 규칙이라 그대로 가져다 쓴다.
 * 목록 입력(넣을 그룹·뺄 그룹)은 params 배열이 아니라 `grids.add.rows`·`grids.del.rows` 로 보낸다.
 */
import { NETWORK_ERROR_TEXT, readResponse, unwrapPayload } from "../commPermBench/api";
import type {
  HrApplyRow,
  HrHistParams,
  SaveTeamStdParams,
  SaveTeamStdResult,
  SearchTeamsResult,
  StdGroupRow,
  TeamMemberRow,
  TeamStFilter,
  TeamStdApi,
} from "./types";

const OASIS_BASE = "/api/mcm/oasis/commTeamStdMng";
export const SCREEN_ID = "commTeamStdMng";

type Grids = Record<string, { rows: Record<string, unknown>[] }>;

const rowsOf = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);

export function createTeamStdApi(fetchImpl: typeof fetch = (...a) => fetch(...a)): TeamStdApi {
  async function call(action: string, params: Record<string, string> = {}, grids?: Grids): Promise<Record<string, unknown>> {
    let res: Response;
    try {
      res = await fetchImpl(`${OASIS_BASE}/${action}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ meta: { menuId: SCREEN_ID }, params, ...(grids ? { grids } : {}) }),
      });
    } catch (e) {
      if (e instanceof TypeError) throw new Error(NETWORK_ERROR_TEXT, { cause: e });
      throw e;
    }
    return unwrapPayload<Record<string, unknown>>(await readResponse(res));
  }

  return {
    async searchTeams(p: { st: TeamStFilter }): Promise<SearchTeamsResult> {
      // KEYWORD 는 보내지 않는다 — 팀 코드·팀명은 화면에서 거른다(Q-004)
      const r = await call("searchTeams", { ST: p.st });
      return { teams: rowsOf(r.teams), summary: rowsOf(r.summary) };
    },
    async searchTeamStd(p: { deptCd: string }) {
      return { stdGroups: rowsOf<StdGroupRow>((await call("searchTeamStd", { DEPT_CD: p.deptCd })).stdGroups) };
    },
    async searchTeamMembers(p: { deptCd: string }) {
      return { members: rowsOf<TeamMemberRow>((await call("searchTeamMembers", { DEPT_CD: p.deptCd })).members) };
    },
    async searchHrApplyHist(p: HrHistParams) {
      const r = await call("searchHrApplyHist", { DEPT_CD: p.deptCd ?? "", FROM_DT: p.fromDt.replaceAll("-", ""), TO_DT: p.toDt.replaceAll("-", "") });
      return { hrHist: rowsOf<HrApplyRow>(r.hrHist) };
    },
    async saveTeamStd(p: SaveTeamStdParams): Promise<SaveTeamStdResult> {
      const params: Record<string, string> = {
        DEPT_CD: p.deptCd,
        PREVIEW_YN: p.previewYn ?? "N",
        CONFIRM_LOSS: p.confirmLoss ?? "N",
      };
      if (p.applyMemo !== undefined) params.APPLY_MEMO = p.applyMemo;
      const rows = (ids: string[]) => ({ rows: ids.map((id) => ({ ROLE_GROUP_ID: id })) });
      const r = await call("saveTeamStd", params, { add: rows(p.add), del: rows(p.del) });
      return { result: rowsOf(r.result), impact: rowsOf(r.impact) };
    },
  };
}
