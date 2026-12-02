/**
 * 역할 관리 정리(비교·합치기·나누기·사용 안 함) 서버 부르기 — phase5-contract.md §3.3·§3.4·§3.5.
 *
 * 읽기 4개(searchRoleCompare · searchMergePlan · searchSplitPlan · searchRolePerm)는 작업대(commPermBench) 와 입력·출력이 같은 별칭 action 이다.
 * 그래서 작업대 `createPermBenchApi` 를 그대로 쓰되, URL 의 서비스 이름만 commRoleMng 로 바꾼다(권한 검사 = URL `/oasis/{serviceId}/{action}`).
 * `applyRoleClean` 은 역할 관리에만 있는 쓰기 action — 미리보기(`previewYn=Y`)와 저장(`N`)을 한 곳에서 부른다.
 */
import { createPermBenchApi, failureFromMessage, NETWORK_ERROR_TEXT, readResponse, unwrapPayload } from "../commPermBench/api";
import { benchErrorText } from "../commPermBench/draft";
import { fmtNum } from "../commPermBench/model";
import { PermApplyError, type ImpactResult, type PermBenchApi, type PermChangeRow, type RetireRow, type SimCheckRow } from "../commPermBench/types";

const BENCH_URL = "/api/mcm/oasis/commPermBench/";
const ROLE_URL = "/api/mcm/oasis/commRoleMng/";
const SCREEN_ID = "commRoleMng";

export type CleanKind = "MERGE" | "SPLIT" | "OFF";
export type YN = "Y" | "N";

export interface ApplyRoleCleanParams {
  kind: CleanKind;
  /** 없앨 · 나눌 · 끌 역할. */
  targetRoleId: string;
  /** 5~1,000자. 서버가 memo 와 simReason 둘 다로 넘긴다(A12). */
  reason: string;
  previewYn: YN;
  /** 잃는 사람이 있어도 저장할지. */
  confirmLoss: YN;
  changes: readonly PermChangeRow[];
}

export interface ApplyRoleCleanResult {
  APPLY_ID: string;
  CHANGE_CNT: number;
}

/** 창이 쓰는 API 모양 — 시험은 clean.fixture.ts 의 가짜를 넣는다. */
export interface RoleCleanApi extends Pick<PermBenchApi, "compareRoles" | "searchMergePlan" | "searchSplitPlan" | "searchRolePerm" | "searchRolePerms"> {
  applyRoleClean(p: ApplyRoleCleanParams & { previewYn: "Y" }): Promise<ImpactResult>;
  applyRoleClean(p: ApplyRoleCleanParams & { previewYn: "N" }): Promise<ApplyRoleCleanResult>;
}

/** 작업대 fetch → 역할 관리 fetch. URL 의 서비스 이름과 body 의 `meta.menuId` 를 바꾼다. */
export function roleMngFetch(base: typeof fetch): typeof fetch {
  return (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const body = typeof init?.body === "string" ? init.body.replace('"menuId":"commPermBench"', `"menuId":"${SCREEN_ID}"`) : init?.body;
    return base(url.replace(BENCH_URL, ROLE_URL), { ...init, body });
  };
}

const rowsOf = <T,>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);

export function createRoleCleanApi(fetchImpl: typeof fetch = (...a) => fetch(...a)): RoleCleanApi {
  const bench = createPermBenchApi(roleMngFetch(fetchImpl));

  async function post(action: string, params: Record<string, string>, rows: readonly PermChangeRow[]): Promise<Record<string, unknown>> {
    let res: Response;
    try {
      res = await fetchImpl(`${ROLE_URL}${action}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ meta: { menuId: SCREEN_ID }, params, grids: { changes: { rows } } }),
      });
    } catch (e) {
      if (e instanceof TypeError) throw new Error(NETWORK_ERROR_TEXT, { cause: e });
      throw e instanceof Error ? failureFromMessage(e.message) : e;
    }
    return unwrapPayload<Record<string, unknown>>(await readResponse(res));
  }

  async function applyRoleClean(p: ApplyRoleCleanParams): Promise<ImpactResult | ApplyRoleCleanResult> {
    const r = await post(
      "applyRoleClean",
      { kind: p.kind, targetRoleId: p.targetRoleId, reason: p.reason, previewYn: p.previewYn, confirmLoss: p.confirmLoss },
      p.changes,
    );
    if (p.previewYn === "Y") {
      return {
        summary: rowsOf(r.summary),
        impacts: rowsOf(r.impacts),
        similar: rowsOf<SimCheckRow>(r.similar),
        retire: rowsOf<RetireRow>(r.retire),
      };
    }
    const first = rowsOf<ApplyRoleCleanResult>(r.result)[0];
    if (!first) throw new Error("저장 결과를 받지 못했습니다.");
    return first;
  }

  return {
    compareRoles: bench.compareRoles,
    searchMergePlan: bench.searchMergePlan,
    searchSplitPlan: bench.searchSplitPlan,
    searchRolePerm: bench.searchRolePerm,
    searchRolePerms: bench.searchRolePerms,
    applyRoleClean: applyRoleClean as RoleCleanApi["applyRoleClean"],
  };
}

// ── 실패 글 ──────────────────────────────────────────────────

/** 작업대 PERM_ERROR_CODES 에 없는 역할 관리 코드 → 사람이 읽는 글(앞 코드로 가른다). */
const CLEAN_CODE_TEXT: Readonly<Record<string, string>> = {
  PERM_CLEAN_REASON: "사유를 5자 이상 1,000자 이하로 적습니다.",
  PERM_SYSADMIN: "시스템 관리자(SYSADMIN) 역할은 정리할 수 없습니다.",
  PERM_NO_ROLE: "없는 역할입니다. 목록을 다시 조회합니다.",
  PERM_CLEAN_NOT_TODO: "정리할 것이 아닌 역할입니다. 목록을 다시 조회합니다.",
  PERM_CLEAN_BAD_ST: "그대로 둔 상태가 아니라 되돌릴 수 없습니다.",
};

export interface CleanError {
  message: string;
  /** PERM_NEED_CONFIRM 이면 잃는 사람 수. 아니면 null. */
  needConfirm: number | null;
}

/** 서버 실패 → 창에 보일 글. 잃는 사람 확인(PERM_NEED_CONFIRM)은 수를 따로 돌려준다. */
export function cleanErrorText(e: unknown): CleanError {
  if (e instanceof PermApplyError && e.code === "PERM_NEED_CONFIRM") {
    const n = /^\s*(\d+)\s*$/.exec(e.message)?.[1];
    return { message: `받는 사람 ${n ? fmtNum(+n) : "일부"}명이 권한을 잃습니다.`, needConfirm: n ? +n : 0 };
  }
  if (e instanceof Error && !(e instanceof PermApplyError)) {
    const m = /^([A-Z][A-Z0-9_]*)\s*:\s*([\s\S]*)$/.exec(e.message.trim());
    const text = m ? CLEAN_CODE_TEXT[m[1]] : undefined;
    if (text) return { message: m![2] && !text.includes(m![2]) ? `${text} (${m![2].trim()})` : text, needConfirm: null };
  }
  return { message: benchErrorText(e).message, needConfirm: null };
}
