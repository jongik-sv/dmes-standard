/**
 * commPermBench 실연결 API — POST /api/mcm/oasis/commPermBench/{action}, body `{ meta, params, grids }`.
 *
 * 모양 = types.ts `PermBenchApi`(시험 가짜 API bench.fixture.ts 와 같다). 화면은 인터페이스만 안다.
 * D36: 목록 입력은 params 배열이 아니라 grids 로 보낸다(saveDraft = `grids.changes.rows`, 응답 `grids.draft`).
 * 응답 envelope 풀기 = commRoleGrpMng/api.ts `unwrapPayload` 와 같은 규칙(meta.success=false 면 throw).
 * 실패 = 보통 HTTP 200 + meta.success=false(meta.message "CODE: 설명"). 예외 경로의 HTTP 400 등 2xx 가 아닌 응답도 본문을 읽어야 해서 공용 json-api-client 대신 fetch 를 부른다(readResponse).
 */
import {
  PERM_ERROR_CODES,
  PermApplyError,
  type ApplyParams,
  type ApplyResult,
  type CompareRolesResult,
  type DraftResult,
  type ExplainParams,
  type ExplainResult,
  type GroupSameRow,
  type ImpactResult,
  type MergePlanResult,
  type NewAddonRow,
  type ObjRoleRow,
  type PermBenchApi,
  type RetireRow,
  type RoleSimilarResult,
  type RoleWarnRow,
  type SaveDraftRequest,
  type SearchBenchParams,
  type SearchBenchResult,
  type SearchUserTeamsResult,
  type TeamListRow,
  type TeamStdRow,
  type SearchHistoryDtlResult,
  type SearchHistoryParams,
  type SearchHistoryResult,
  type SearchMenuTreeParams,
  type SearchMenuTreeResult,
  type SearchRolePermParams,
  SearchRolePermsParams,
  type SearchRolePermResult,
  type SimCheckRow,
  type SplitPlanResult,
  type SplitTp,
  type YN,
} from "./types";

const OASIS_BASE = "/api/mcm/oasis/commPermBench";
const SCREEN_ID = "commPermBench";
/** 팀 기본 권한 화면의 조회 action(그 화면 파일은 import 하지 않고 여기서 얇게 부른다). */
const TEAM_SCREEN_ID = "commTeamStdMng";

export interface CactusEnvelope {
  meta?: { success?: boolean; message?: string };
  data?: Record<string, unknown>;
  grids?: Record<string, { rows?: unknown[] }>;
}

const APPLY_CODES = PERM_ERROR_CODES;

/**
 * 실패 envelope 를 오류로 바꾼다. 서버 BusinessException 문구 = "CODE: 설명"(BE 계약).
 * 앞 코드가 PermApplyErrorCode 면 PermApplyError(code, 설명), 아니면 일반 Error.
 * 충돌 범위(scopes): BE 는 칸을 따로 주지 않고 상세에 「group:G,role:R,user:U」 로 싣는다(PermDraftFingerprint.scopeKeys).
 * failureFromMessage 가 그 목록을 접두째 읽는다(scopeNames 가 종류별로 이름을 찾는다). data.scopes 가 오면 그것을 먼저 쓴다(예비).
 */
export function failureOf(env: CactusEnvelope): Error {
  const message = env.meta?.message?.trim() || "요청이 거부되었습니다.";
  const scopesRaw = env.data?.["scopes"];
  const scopes = Array.isArray(scopesRaw) ? scopesRaw.map(String) : typeof scopesRaw === "string" ? scopesRaw.split(",").filter(Boolean) : [];
  return failureFromMessage(message, scopes);
}

const SCOPE_RE = /^(?:user|group|role|dept):\S.*$/;

/** PERM_CONFLICT 상세 「group:G,role:R,user:U」 → ["group:G","role:R","user:U"](접두 유지, 같은 ID 가 종류만 달라도 가른다). 모든 항목이 그 모양일 때만, 아니면 []. */
export function scopesOfDetail(detail: string): string[] {
  const items = detail.split(",").map((s) => s.trim()).filter(Boolean);
  return items.length && items.every((s) => SCOPE_RE.test(s)) ? items : [];
}

/** "CODE: 설명" 문구 → 아는 코드면 PermApplyError, 아니면 일반 Error. */
export function failureFromMessage(message: string, scopes: string[] = []): Error {
  const m = /^([A-Z][A-Z0-9_]*)\s*:\s*([\s\S]*)$/.exec(message.trim());
  const code = m ? APPLY_CODES.find((c) => c === m[1]) : undefined;
  if (!code || !m) return new Error(message);
  const detail = m[2].trim();
  const sc = scopes.length || code !== "PERM_CONFLICT" ? scopes : scopesOfDetail(detail);
  return new PermApplyError(code, detail || message, sc);
}

/** HTTP 상태별 기본 문구(서버가 문구를 주지 않을 때). json-api-client 와 같은 말. */
const STATUS_TEXT: Record<number, string> = {
  400: "잘못된 요청입니다.",
  401: "로그인이 필요합니다.",
  403: "권한이 없습니다.",
  404: "요청한 데이터를 찾을 수 없습니다.",
  409: "다른 요청과 충돌했습니다. 잠시 뒤 다시 시도합니다.",
  500: "서버 오류가 발생했습니다.",
  502: "서버에서 응답을 받지 못했습니다(게이트웨이 오류). 잠시 뒤 다시 시도합니다.",
  503: "서비스를 일시적으로 사용할 수 없습니다.",
  504: "서버 응답 시간이 지났습니다. 잠시 뒤 다시 시도합니다.",
};

/** fetch 자체가 실패했을 때(TypeError "Failed to fetch" 등) 보이는 글. */
export const NETWORK_ERROR_TEXT = "서버에 연결하지 못했습니다. 네트워크를 확인한 뒤 다시 시도합니다.";

/**
 * HTTP 응답 → 본문. 2xx 가 아니어도 본문을 읽는다.
 * 공용 json-api-client 는 2xx 가 아니면 `error.message`·`message` 만 읽어 Cactus envelope 의 `meta.message`("NOT_FOUND: …")를 잃는다.
 * 그래서 이 화면은 fetch 를 직접 부르고, 실패 envelope 를 failureOf 로 바꾼다(2xx 가 아닌 응답의 "NOT_FOUND: …" 도 코드로 읽는다).
 */
export async function readResponse(res: Response): Promise<unknown> {
  const body = (await res.json().catch(() => null)) as (CactusEnvelope & { message?: string; error?: { message?: string } }) | null;
  if (body?.meta && body.meta.success === false) throw failureOf(body);
  if (!res.ok) {
    const msg = body?.meta?.message || body?.error?.message || body?.message || STATUS_TEXT[res.status] || `요청을 처리하지 못했습니다. (${res.status})`;
    throw failureFromMessage(msg);
  }
  return body;
}

/** 칸 값이 `{ rows }` 모양이면 rows 를, 아니면 그대로. */
const rowsIfGrid = (v: unknown): unknown =>
  v && typeof v === "object" && !Array.isArray(v) && Array.isArray((v as { rows?: unknown }).rows) ? (v as { rows: unknown[] }).rows : v;

/**
 * 응답 모양(BE 5c9075d4b 대조, f10):
 *   - 그리드 하나 action(searchMenuTree·searchRolePerm·loadDraft·saveDraft·apply·searchHistory·searchHistoryDtl) = 맨 위 `grids.<칸>.rows`
 *   - 여러 칸 action(searchBench·explain·impact) = `data.result.<칸>`(줄 배열)
 *   - `data.grids.<칸>.rows` 도 받아 둔다(예비).
 * apply 의 칸 이름이 `result` 라 data.result(Map) 를 먼저 펴고 그리드 칸이 덮어쓴다.
 */
export function unwrapPayload<T>(res: unknown): T {
  const env = res as CactusEnvelope;
  if (env?.meta && env.meta.success === false) throw failureOf(env);
  const out: Record<string, unknown> = {};
  const data = env?.data;
  if (data) {
    for (const [k, v] of Object.entries(data)) if (k !== "grids" && k !== "result") out[k] = v;
    const inner = data["result"];
    if (inner && typeof inner === "object" && !Array.isArray(inner)) {
      for (const [k, v] of Object.entries(inner as Record<string, unknown>)) out[k] = rowsIfGrid(v);
    }
    const dg = data["grids"];
    if (dg && typeof dg === "object") {
      for (const [k, v] of Object.entries(dg as Record<string, { rows?: unknown[] }>)) out[k] = v?.rows ?? [];
    }
  }
  if (env?.grids) for (const [key, val] of Object.entries(env.grids)) if (!(key in out)) out[key] = val?.rows ?? [];
  return out as T;
}

type Grids = Record<string, { rows: Record<string, unknown>[] }>;

/** 응답 칸이 비어 오면 빈 배열로 채운다. */
const rowsOf = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);

/** 눈 아이콘 인자(끈·켠 그룹·역할) — 값이 있는 것만 보낸다. */
function simArgs(p: { offGroupIds?: string; offRoleIds?: string; onGroupIds?: string; onRoleIds?: string }): Record<string, string> {
  const out: Record<string, string> = {};
  if (p.offGroupIds) out.offGroupIds = p.offGroupIds;
  if (p.offRoleIds) out.offRoleIds = p.offRoleIds;
  if (p.onGroupIds) out.onGroupIds = p.onGroupIds;
  if (p.onRoleIds) out.onRoleIds = p.onRoleIds;
  return out;
}

export function createPermBenchApi(fetchImpl: typeof fetch = (...a) => fetch(...a)): PermBenchApi {
  async function call(action: string, params: Record<string, string> = {}, grids?: Grids, screen: string = SCREEN_ID): Promise<Record<string, unknown>> {
    let res: Response;
    try {
      res = await fetchImpl(`${screen === SCREEN_ID ? OASIS_BASE : `/api/mcm/oasis/${screen}`}/${action}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ meta: { menuId: screen }, params, ...(grids ? { grids } : {}) }),
      });
    } catch (e) {
      // 네트워크 오류(fetch 의 TypeError)는 영어 원문 대신 한국어 안내. 다른 곳에서 "CODE: 설명" 으로 던진 오류도 같은 규칙으로 읽는다
      if (e instanceof TypeError) throw new Error(NETWORK_ERROR_TEXT, { cause: e });
      throw e instanceof Error ? failureFromMessage(e.message) : e;
    }
    return unwrapPayload<Record<string, unknown>>(await readResponse(res));
  }

  async function searchUserTeams(p: { userIds: readonly string[] }): Promise<SearchUserTeamsResult> {
    // params 에 배열을 넣지 않는다 — 쉼표로 잇는다(searchRolePerms 와 같다)
    const r = await call("searchUserTeams", { userIds: p.userIds.join(",") });
    return { teams: rowsOf(r.teams), deptGroups: rowsOf(r.deptGroups), ...(Array.isArray(r.users) ? { users: rowsOf<NonNullable<SearchUserTeamsResult["users"]>[number]>(r.users) } : {}) };
  }

  /** 작업대 사람들의 팀 소속. 읽지 못해도 작업대는 연다(teamsFailed — 화면이 알린다). */
  async function teamsOf(userIds: string[]): Promise<Pick<SearchBenchResult, "teams" | "deptGroups" | "teamsFailed"> & Pick<SearchUserTeamsResult, "users">> {
    if (!userIds.length) return {};
    try {
      return await searchUserTeams({ userIds });
    } catch {
      return { teamsFailed: true };
    }
  }

  /** 사용자 줄에 HR_ST 칸이 없으면 searchUserTeams 의 값을 붙인다(searchBench 쪽이 먼저). */
  function withHrSt(users: SearchBenchResult["users"], hr: SearchUserTeamsResult["users"]): SearchBenchResult["users"] {
    if (!hr?.length) return users;
    const byId = new Map(hr.map((u) => [u.USER_ID, u.HR_ST]));
    return users.map((u) => (u.HR_ST !== undefined || !byId.has(u.USER_ID) ? u : { ...u, HR_ST: byId.get(u.USER_ID) }));
  }

  return {
    searchUserTeams,
    async searchTeams(): Promise<{ teams: TeamListRow[] }> {
      return { teams: rowsOf((await call("searchTeams", { ST: "all" }, undefined, TEAM_SCREEN_ID)).teams) };
    },
    async searchTeamStd(p: { deptCd: string }): Promise<{ stdGroups: TeamStdRow[] }> {
      return { stdGroups: rowsOf((await call("searchTeamStd", { DEPT_CD: p.deptCd }, undefined, TEAM_SCREEN_ID)).stdGroups) };
    },
    async searchBench(p: SearchBenchParams): Promise<SearchBenchResult> {
      const r = await call("searchBench", { userQ: p.userQ ?? "", roleGroupId: p.roleGroupId ?? "", roleId: p.roleId ?? "" });
      const benchUsers = rowsOf<SearchBenchResult["users"][number]>(r.users);
      const { users: hr, ...teams } = await teamsOf(benchUsers.map((u) => u.USER_ID));
      return {
        ...teams,
        users: withHrSt(benchUsers, hr),
        groups: rowsOf(r.groups),
        roles: rowsOf(r.roles),
        userGroups: rowsOf(r.userGroups),
        groupRoles: rowsOf(r.groupRoles),
        // ME_SYSADMIN(bench-be f3 추가) — 옛 서버는 칸이 없어 넣지 않는다(화면은 없으면 SYSADMIN 아님으로 본다)
        ...(Array.isArray(r.me) ? { me: rowsOf<{ ME_SYSADMIN: YN }>(r.me) } : {}),
      };
    },
    async searchMenuTree(p: SearchMenuTreeParams): Promise<SearchMenuTreeResult> {
      // menuTp 빈 값 = 모든 메뉴 셋(m23 D5)
      const r = await call("searchMenuTree", {
        userId: p.userId ?? "", roleId: p.roleId ?? "", source: p.source, menuTp: p.menuTp ?? "",
        ...simArgs(p),
      });
      return { menus: rowsOf(r.menus) };
    },
    async explain(p: ExplainParams): Promise<ExplainResult> {
      const r = await call("explain", {
        userId: p.userId, objectId: p.objectId, source: p.source,
        ...simArgs(p),
      });
      return { buttons: rowsOf(r.buttons), paths: rowsOf(r.paths) };
    },
    async searchRolePerm(p: SearchRolePermParams): Promise<SearchRolePermResult> {
      const r = await call("searchRolePerm", { roleId: p.roleId, menuFolderId: p.menuFolderId ?? "", source: p.source });
      return { perms: rowsOf(r.perms) };
    },
    async searchRolePerms(p: SearchRolePermsParams): Promise<SearchRolePermResult> {
      // params 에 배열을 넣지 않는다(BE 가이드 02 §6-E-2) — 쉼표로 잇는다
      const r = await call("searchRolePerm", { roleIds: p.roleIds.join(","), menuFolderId: "", source: p.source });
      return { perms: rowsOf(r.perms) };
    },
    async loadDraft(): Promise<DraftResult> {
      return { draft: rowsOf((await call("loadDraft")).draft) };
    },
    async saveDraft(req: SaveDraftRequest): Promise<DraftResult> {
      const rows = req.grids.changes.rows as unknown as Record<string, unknown>[];
      return { draft: rowsOf((await call("saveDraft", {}, { changes: { rows } })).draft) };
    },
    async discardDraft(): Promise<void> {
      await call("discardDraft");
    },
    async impact(): Promise<ImpactResult> {
      const r = await call("impact");
      // similar(A23) — 옛 서버는 칸이 없어 넣지 않는다
      return {
        summary: rowsOf(r.summary),
        impacts: rowsOf(r.impacts),
        ...(Array.isArray(r.similar) ? { similar: rowsOf<SimCheckRow>(r.similar) } : {}),
        // 2단계 블록 — 옛 서버는 칸이 없다
        ...(Array.isArray(r.newAddon) ? { newAddon: rowsOf<NewAddonRow>(r.newAddon) } : {}),
        ...(Array.isArray(r.groupSame) ? { groupSame: rowsOf<GroupSameRow>(r.groupSame) } : {}),
        ...(Array.isArray(r.roleWarn) ? { roleWarn: rowsOf<RoleWarnRow>(r.roleWarn) } : {}),
        ...(Array.isArray(r.retire) ? { retire: rowsOf<RetireRow>(r.retire) } : {}),
      };
    },
    async apply(p: ApplyParams): Promise<ApplyResult> {
      const params: Record<string, string> = { confirmLoss: p.confirmLoss, memo: p.memo };
      if (p.simReason !== undefined) params.simReason = p.simReason;
      return { result: rowsOf((await call("apply", params)).result) };
    },
    async searchHistory(p: SearchHistoryParams): Promise<SearchHistoryResult> {
      const r = await call("searchHistory", { fromDt: p.fromDt ?? "", toDt: p.toDt ?? "", applyUserId: p.applyUserId ?? "" });
      return { his: rowsOf(r.his) };
    },
    async searchHistoryDtl(p: { applyId: string }): Promise<SearchHistoryDtlResult> {
      return { dtl: rowsOf((await call("searchHistoryDtl", { applyId: p.applyId })).dtl) };
    },
    // ── 역할 중복 방지(phase1-contract.md §3) ──
    async searchRoleSimilar(): Promise<RoleSimilarResult> {
      const r = await call("searchRoleSimilar");
      return {
        roles: rowsOf(r.roles),
        pairs: rowsOf(r.pairs),
        contains: rowsOf(r.contains),
        plus: rowsOf(r.plus),
        noUser: rowsOf(r.noUser),
        multiFolder: rowsOf(r.multiFolder),
        groupPlus: rowsOf(r.groupPlus),
      };
    },
    async compareRoles(p: { roleA: string; roleB?: string }): Promise<CompareRolesResult> {
      const r = await call("searchRoleCompare", { roleA: p.roleA, roleB: p.roleB ?? "" });
      return { summary: rowsOf(r.summary), rows: rowsOf(r.rows) };
    },
    async searchObjRoles(p: { objectId: string }): Promise<{ roles: ObjRoleRow[] }> {
      return { roles: rowsOf((await call("searchObjRoles", { objectId: p.objectId })).roles) };
    },
    // ── 합치기·나누기(phase3-contract.md §3.2) ──
    async searchMergePlan(p: { keepRoleId: string; retireRoleId: string }): Promise<MergePlanResult> {
      const r = await call("searchMergePlan", { keepRoleId: p.keepRoleId, retireRoleId: p.retireRoleId });
      return { summary: rowsOf(r.summary), groups: rowsOf(r.groups), onlyRetire: rowsOf(r.onlyRetire) };
    },
    async searchSplitPlan(p: { roleId: string; splitTp: SplitTp; screenParts?: string }): Promise<SplitPlanResult> {
      const r = await call("searchSplitPlan", { roleId: p.roleId, splitTp: p.splitTp, screenParts: p.screenParts ?? "" });
      return { summary: rowsOf(r.summary), parts: rowsOf(r.parts), partPerms: rowsOf(r.partPerms), screens: rowsOf(r.screens), groups: rowsOf(r.groups) };
    },
  };
}

/**
 * 초안에만 있는 새 역할(ROLE ADD)은 DB 에 없어 CUR 로 조회하면 비어 온다(2단계 §3.6). 그 역할의 퍼미션·메뉴 트리 조회만 source=DRAFT 로 바꿔 보낸다.
 * - 서버 DRAFT 는 저장한 초안만 안다 → 보내기 전에 `beforeNew`(남은 저장 끝내기)를 기다린다.
 * - 새 역할은 현재 값에 퍼미션이 없으므로 돌려받은 줄의 BTN_PERM·POPUP_PERM 을 비운다(초안의 ROLE_OBJ 는 화면이 얹는다 — 그래야 「바뀐 것」이 현재 값 기준으로 남는다).
 * 그 밖의 호출은 그대로 넘긴다.
 */
export function withNewRoleSource(api: PermBenchApi, isNewRole: (roleId: string) => boolean, beforeNew: () => Promise<unknown> = async () => undefined): PermBenchApi {
  const blank = (r: SearchRolePermResult): SearchRolePermResult => ({ perms: r.perms.map((p) => ({ ...p, BTN_PERM: null, POPUP_PERM: null, AI_PERM: null })) });
  return {
    ...api,
    async searchRolePerm(p) {
      if (!isNewRole(p.roleId)) return api.searchRolePerm(p);
      await beforeNew();
      return blank(await api.searchRolePerm({ ...p, source: "DRAFT" }));
    },
    async searchRolePerms(p) {
      const fresh = p.roleIds.filter(isNewRole);
      if (!fresh.length) return api.searchRolePerms(p);
      const rest = p.roleIds.filter((id) => !isNewRole(id));
      await beforeNew();
      const [a, b] = await Promise.all([
        rest.length ? api.searchRolePerms({ ...p, roleIds: rest }) : Promise.resolve<SearchRolePermResult>({ perms: [] }),
        api.searchRolePerms({ ...p, roleIds: fresh, source: "DRAFT" }),
      ]);
      return { perms: [...a.perms, ...blank(b).perms] };
    },
    async searchMenuTree(p) {
      if (!p.roleId || !isNewRole(p.roleId)) return api.searchMenuTree(p);
      await beforeNew();
      return api.searchMenuTree({ ...p, source: "DRAFT" });
    },
  };
}
