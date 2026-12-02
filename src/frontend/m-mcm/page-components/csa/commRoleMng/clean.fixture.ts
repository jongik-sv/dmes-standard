/**
 * 역할 관리 정리 창(비교 · 합치기 · 나누기 · 사용 안 함) 시험 고정 자료 + 가짜 API — phase5-contract.md §3.5.
 * 시험과 서버(S4 · S5) 머지 전 화면 확인만 쓴다. 운영 코드는 import 하지 않는다. 칸 이름 · 형 = §3.3 · §3.4.
 */
import {
  PermApplyError,
  type CompareRolesResult,
  type ImpactResult,
  type MergePlanResult,
  type RolePermRow,
  type SplitPlanResult,
  type SplitTp,
} from "../commPermBench/types";
import type { ApplyRoleCleanParams, ApplyRoleCleanResult, RoleCleanApi } from "./clean-api";

export const ROLE_A = "ROLE_QC_VIEW";
export const ROLE_B = "ROLE_QC_VIEW2";

export const ROLE_NAMES: Readonly<Record<string, string>> = {
  ROLE_QC_VIEW: "품질 조회",
  ROLE_QC_VIEW2: "품질 조회 2",
  ROLE_QC_WIDE: "품질 전체",
  ROLE_QC_EXTRA: "품질 보고 추가",
  ROLE_MES_ALL: "생산 전체",
};
export const roleNameOf = (id: string): string => ROLE_NAMES[id] ?? id;

/** 사용자 수. */
export const USER_CNT: Readonly<Record<string, number>> = { ROLE_QC_VIEW: 12, ROLE_QC_VIEW2: 3, ROLE_QC_WIDE: 8, ROLE_QC_EXTRA: 0, ROLE_MES_ALL: 20 };

// ── searchRoleCompare ───────────────────────────────────────

export const COMPARE: CompareRolesResult = {
  summary: [
    { ROLE_A: ROLE_A, ROLE_B: ROLE_B, SAME_PCT: 91.7, SCREEN_PCT: 80, A_IN_B_PCT: 100, B_IN_A_PCT: 91.7, USER_CNT_A: 12, USER_CNT_B: 3, GROUP_CNT_A: 4, GROUP_CNT_B: 1, BOTH_USER_CNT: 2 },
  ],
  rows: [
    { OBJECT_ID: "qcm0001", OBJECT_NM: "품질 검사", KIND: "-", VALUE: null, SIDE: "BOTH" },
    { OBJECT_ID: "qcm0001", OBJECT_NM: "품질 검사", KIND: "B", VALUE: "search", SIDE: "BOTH" },
    { OBJECT_ID: "qcm0002", OBJECT_NM: "품질 보고", KIND: "-", VALUE: null, SIDE: "BOTH" },
    { OBJECT_ID: "qcm0002", OBJECT_NM: "품질 보고", KIND: "B", VALUE: "search", SIDE: "BOTH" },
    { OBJECT_ID: "qcm0002", OBJECT_NM: "품질 보고", KIND: "B", VALUE: "save", SIDE: "A" },
    { OBJECT_ID: "qcm0003", OBJECT_NM: "품질 이력", KIND: "-", VALUE: null, SIDE: "A" },
    { OBJECT_ID: "qcm0003", OBJECT_NM: "품질 이력", KIND: "B", VALUE: "search", SIDE: "A" },
    { OBJECT_ID: "qcm0004", OBJECT_NM: "품질 통계", KIND: "-", VALUE: null, SIDE: "B" },
    { OBJECT_ID: "qcm0004", OBJECT_NM: "품질 통계", KIND: "B", VALUE: "search", SIDE: "B" },
  ],
};

/** 같은 역할끼리 100% — 같음 읽기 시험용. */
export const COMPARE_SAME: CompareRolesResult = {
  summary: [{ ...COMPARE.summary[0], SAME_PCT: 100, SCREEN_PCT: 100, A_IN_B_PCT: 100, B_IN_A_PCT: 100 }],
  rows: COMPARE.rows.filter((r) => r.SIDE === "BOTH"),
};

// ── searchRolePerm(keep 역할 퍼미션) ────────────────────────

export const KEEP_PERMS: RolePermRow[] = [
  {
    ROLE_ID: ROLE_A, OBJECT_ID: "qcm0001", OBJECT_NM: "품질 검사", MENU_PATH: "품질 › 검사",
    OBJ_BTN_PERM: "search,save,delete", OBJ_POPUP_PERM: null, OBJ_READ_PERM: "search", BTN_PERM: "search", POPUP_PERM: null, DATA_PERM: null,
  },
  {
    ROLE_ID: ROLE_A, OBJECT_ID: "qcm0002", OBJECT_NM: "품질 보고", MENU_PATH: "품질 › 보고",
    OBJ_BTN_PERM: "search,save", OBJ_POPUP_PERM: null, OBJ_READ_PERM: "search", BTN_PERM: "search,save", POPUP_PERM: null, DATA_PERM: null,
  },
];

// ── searchMergePlan ─────────────────────────────────────────

/** 없앨 역할(B)에만 있는 화면 1개(qcm0004). 그룹 2개(그중 A 도 가진 그룹 1개). */
export const MERGE_PLAN: MergePlanResult = {
  summary: [{ KEEP_ROLE_ID: ROLE_A, RETIRE_ROLE_ID: ROLE_B, GROUP_CNT: 2, GROUP_HAVE_KEEP_CNT: 1, KEEP_ONLY_GAIN_USER_CNT: 2, DATA_PERM_YN: "N" }],
  groups: [
    { ROLE_GROUP_ID: "RG_QC", HAS_KEEP_YN: "Y" },
    { ROLE_GROUP_ID: "RG_QC_SUB", HAS_KEEP_YN: "N" },
  ],
  onlyRetire: [
    { OBJECT_ID: "qcm0004", OBJECT_NM: "품질 통계", FOLDER_PATH: "품질 › 통계", BTN_PERM: "search", POPUP_PERM: null, REGISTER_YN: "Y", ADD_GAIN_USER_CNT: 12, DROP_LOSE_USER_CNT: 3 },
  ],
};

/** 한쪽에만 있던 권한이 없는 합치기. */
export const MERGE_PLAN_NO_ONLY: MergePlanResult = { ...MERGE_PLAN, onlyRetire: [] };

// ── searchSplitPlan ─────────────────────────────────────────

const PERM = (partNo: number, id: string, nm: string) => ({ PART_NO: partNo, OBJECT_ID: id, OBJECT_NM: nm, BTN_PERM: "search", POPUP_PERM: null });

const SPLIT_SCREENS = [
  { OBJECT_ID: "qcm0001", OBJECT_NM: "품질 검사", FOLDER_ID: "F_QC", FOLDER_PATH: "품질 › 검사" },
  { OBJECT_ID: "qcm0002", OBJECT_NM: "품질 보고", FOLDER_ID: "F_QC", FOLDER_PATH: "품질 › 보고" },
  { OBJECT_ID: "qcm0003", OBJECT_NM: "품질 이력", FOLDER_ID: "F_HIS", FOLDER_PATH: "품질 › 이력" },
];

const SPLIT_BASE = { ROLE_ID: ROLE_A, GROUP_CNT: 2, USER_CNT: 12, BLOCK_CD: null, DATA_PERM_YN: "N" as const, LOST_TOKENS: null };

/** 폴더별 — 조각 둘(① 새 역할 · ② 기존 역할과 100% 같음 → 다시 씀). */
export const SPLIT_FOLDER: SplitPlanResult = {
  summary: [{ ...SPLIT_BASE, SPLIT_TP: "FOLDER" }],
  parts: [
    { PART_NO: 1, SUGGEST_ID: "ROLE_QC_VIEW_F1", SUGGEST_NM: "검사 담당", ROLE_KIND_TP: "B", FOLDER_ID: "F_QC", FOLDER_PATH: "품질 › 검사", REUSE_ROLE_ID: null, STANDARD_ROLE_ID: null },
    { PART_NO: 2, SUGGEST_ID: "ROLE_QC_VIEW_F2", SUGGEST_NM: "이력 담당", ROLE_KIND_TP: "B", FOLDER_ID: "F_HIS", FOLDER_PATH: "품질 › 이력", REUSE_ROLE_ID: "ROLE_QC_EXTRA", STANDARD_ROLE_ID: null },
  ],
  partPerms: [PERM(1, "qcm0001", "품질 검사"), PERM(1, "qcm0002", "품질 보고"), PERM(2, "qcm0003", "품질 이력")],
  screens: SPLIT_SCREENS,
  groups: [{ ROLE_GROUP_ID: "RG_QC" }, { ROLE_GROUP_ID: "RG_QC_SUB" }],
};

/** 화면별 — screenParts 없이 부르면 막힘(LOSS). 고르면 조각 둘. */
export const SPLIT_SCREEN: SplitPlanResult = {
  summary: [{ ...SPLIT_BASE, SPLIT_TP: "SCREEN" }],
  parts: [
    { PART_NO: 1, SUGGEST_ID: "ROLE_QC_VIEW_S1", SUGGEST_NM: "품질 조회 나머지", ROLE_KIND_TP: "B", FOLDER_ID: null, FOLDER_PATH: null, REUSE_ROLE_ID: null, STANDARD_ROLE_ID: null },
    { PART_NO: 2, SUGGEST_ID: "ROLE_QC_VIEW_S2", SUGGEST_NM: "품질 조회 일부", ROLE_KIND_TP: "B", FOLDER_ID: null, FOLDER_PATH: null, REUSE_ROLE_ID: null, STANDARD_ROLE_ID: null },
  ],
  partPerms: [PERM(1, "qcm0001", "품질 검사"), PERM(1, "qcm0002", "품질 보고"), PERM(2, "qcm0003", "품질 이력")],
  screens: SPLIT_SCREENS,
  groups: [{ ROLE_GROUP_ID: "RG_QC" }, { ROLE_GROUP_ID: "RG_QC_SUB" }],
};

/** 화면별인데 아직 안 골라 서버가 LOSS 로 막은 계획(조각 없음). */
export const SPLIT_SCREEN_BLOCKED: SplitPlanResult = {
  summary: [{ ...SPLIT_BASE, SPLIT_TP: "SCREEN", BLOCK_CD: "LOSS", LOST_TOKENS: "qcm0001:search" }],
  parts: [],
  partPerms: [],
  screens: SPLIT_SCREENS,
  groups: SPLIT_SCREEN.groups,
};

/** 기존 역할 + 작은 역할 — 조각 ① 기존 역할 다시 씀(REUSE) · ② 더한 화면만 새 역할. */
export const SPLIT_PLUS: SplitPlanResult = {
  summary: [{ ...SPLIT_BASE, SPLIT_TP: "PLUS" }],
  parts: [
    { PART_NO: 1, SUGGEST_ID: null, SUGGEST_NM: "품질 전체", ROLE_KIND_TP: "B", FOLDER_ID: null, FOLDER_PATH: null, REUSE_ROLE_ID: "ROLE_QC_WIDE", STANDARD_ROLE_ID: null },
    { PART_NO: 2, SUGGEST_ID: "ROLE_QC_VIEW_ADD", SUGGEST_NM: "품질 이력 추가", ROLE_KIND_TP: "A", FOLDER_ID: "F_HIS", FOLDER_PATH: "품질 › 이력", REUSE_ROLE_ID: null, STANDARD_ROLE_ID: null },
  ],
  partPerms: [PERM(1, "qcm0001", "품질 검사"), PERM(1, "qcm0002", "품질 보고"), PERM(2, "qcm0003", "품질 이력")],
  screens: SPLIT_SCREENS,
  groups: SPLIT_FOLDER.groups,
};

export const SPLIT_PLANS: Readonly<Record<Exclude<SplitTp, "READEDIT">, SplitPlanResult>> = { FOLDER: SPLIT_FOLDER, SCREEN: SPLIT_SCREEN, PLUS: SPLIT_PLUS };

// ── applyRoleClean ──────────────────────────────────────────

/** 미리보기 — 얻는 사람 12 · 잃는 사람 0. 새 조각이 기존 역할과 90% 이상(경고) 줄 하나. */
export const PREVIEW: ImpactResult = {
  summary: [{ GAIN_USER_CNT: 12, LOSE_USER_CNT: 0, SCREEN_CNT: 1 }],
  impacts: [{ USER_ID: "u001", USER_NM: "김품질", OBJECT_ID: "qcm0004", OBJECT_NM: "품질 통계", GAINED: "search", LOST: "" }],
  similar: [
    {
      ROLE_ID: "ROLE_QC_VIEW_F1", VERDICT: "WARN", REASON_CD: "NEAR", SIM_ROLE_ID: "ROLE_QC_WIDE", SAME_PCT: 92, SCREEN_PCT: 90, CONTAIN_PCT: 95,
      DIFF_CNT: 2, PLUS_BASE_ROLE_ID: null, PLUS_OBJECT_IDS: null, ALT_ROLE_IDS: null,
    },
  ],
  retire: [{ ROLE_ID: ROLE_B, RETIRE_TP: "MERGE", INTO_ROLE_IDS: ROLE_A, GROUP_CNT: 2, GAIN_USER_CNT: 12, LOSE_USER_CNT: 0, FAIL_CD: null }],
};

/** 미리보기 — 잃는 사람 3명(저장 전 한 번 더 확인). */
export const PREVIEW_LOSE: ImpactResult = { ...PREVIEW, summary: [{ GAIN_USER_CNT: 0, LOSE_USER_CNT: 3, SCREEN_CNT: 1 }], similar: [] };

/** 미리보기 — 같은 역할이 있어(SAME) 새 조각을 기존 역할로 바꿔 쓸 수 있다. */
export const PREVIEW_SAME: ImpactResult = {
  ...PREVIEW,
  similar: [
    {
      ROLE_ID: "ROLE_QC_VIEW_F1", VERDICT: "BLOCK", REASON_CD: "SAME", SIM_ROLE_ID: "ROLE_QC_WIDE", SAME_PCT: 100, SCREEN_PCT: 100, CONTAIN_PCT: 100,
      DIFF_CNT: 0, PLUS_BASE_ROLE_ID: null, PLUS_OBJECT_IDS: null, ALT_ROLE_IDS: null,
    },
  ],
};

export const APPLIED: ApplyRoleCleanResult = { APPLY_ID: "AP20261202000001", CHANGE_CNT: 5 };

export const needConfirmError = (n = 3): PermApplyError => new PermApplyError("PERM_NEED_CONFIRM", String(n));

export interface FakeRoleCleanOptions {
  merge?: MergePlanResult;
  compare?: CompareRolesResult;
  /** 미리보기 응답(안 주면 PREVIEW). 함수면 부를 때마다 계산. */
  preview?: ImpactResult | ((p: ApplyRoleCleanParams) => ImpactResult);
  /** 저장(previewYn=N) 응답 대신 던질 오류. 함수면 부를 때마다 계산(undefined = 성공). */
  applyError?: Error | ((p: ApplyRoleCleanParams) => Error | undefined);
  /** 읽기 · 쓰기가 늦게 끝나게(기본 바로). */
  delayMs?: number;
}

export interface FakeRoleCleanApi extends RoleCleanApi {
  readonly calls: Array<{ action: string; arg: unknown }>;
}

/** 가짜 API — 창 시험이 부른 것을 `calls` 로 확인한다. */
export function createFakeRoleCleanApi(opt: FakeRoleCleanOptions = {}): FakeRoleCleanApi {
  const calls: FakeRoleCleanApi["calls"] = [];
  const wait = <T,>(v: () => T): Promise<T> => new Promise((res, rej) => setTimeout(() => { try { res(v()); } catch (e) { rej(e); } }, opt.delayMs ?? 0));
  const api = {
    calls,
    compareRoles: (p: { roleA: string; roleB?: string }) => {
      calls.push({ action: "compareRoles", arg: p });
      return wait(() => opt.compare ?? COMPARE);
    },
    searchMergePlan: (p: { keepRoleId: string; retireRoleId: string }) => {
      calls.push({ action: "searchMergePlan", arg: p });
      return wait(() => {
        const base = opt.merge ?? MERGE_PLAN;
        const s = base.summary[0];
        return { ...base, summary: [{ ...s, KEEP_ROLE_ID: p.keepRoleId, RETIRE_ROLE_ID: p.retireRoleId }] };
      });
    },
    searchSplitPlan: (p: { roleId: string; splitTp: SplitTp; screenParts?: string }) => {
      calls.push({ action: "searchSplitPlan", arg: p });
      return wait(() => {
        if (p.splitTp === "SCREEN") return p.screenParts ? SPLIT_SCREEN : SPLIT_SCREEN_BLOCKED;
        if (p.splitTp === "PLUS") return SPLIT_PLUS;
        return SPLIT_FOLDER;
      });
    },
    searchRolePerm: (p: { roleId: string; source: string }) => {
      calls.push({ action: "searchRolePerm", arg: p });
      return wait(() => ({ perms: KEEP_PERMS.filter((x) => x.ROLE_ID === p.roleId) }));
    },
    searchRolePerms: (p: { roleIds: readonly string[]; source: string }) => {
      calls.push({ action: "searchRolePerms", arg: p });
      return wait(() => ({ perms: KEEP_PERMS.filter((x) => p.roleIds.includes(x.ROLE_ID)) }));
    },
    applyRoleClean: (p: ApplyRoleCleanParams) => {
      calls.push({ action: "applyRoleClean", arg: p });
      return wait(() => {
        if (p.previewYn === "Y") return typeof opt.preview === "function" ? opt.preview(p) : opt.preview ?? PREVIEW;
        const err = typeof opt.applyError === "function" ? opt.applyError(p) : opt.applyError;
        if (err) throw err;
        return APPLIED;
      });
    },
  };
  return api as unknown as FakeRoleCleanApi;
}
