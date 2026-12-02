/**
 * 「점검」 응답 fixture — 계약 §3.3 칸 이름 그대로 한 벌. vitest 와 서버(S4 · S5) 머지 전 화면 확인용이다.
 * 운영 코드에서 import 하지 않는다. 칩 6종 · CLEAN_ST 4종 · REASON_CD 7종이 한 번씩 나온다.
 */
import type {
  CheckPermsSummary,
  CheckReasonCd,
  CheckRolePermsResult,
  RoleCheckRow,
  RoleCheckSummary,
  RoleMapCell,
  RoleMapRole,
  RoleRankRow,
  SaveCleanStateResult,
  SearchRoleCheckResult,
  SearchRoleMapResult,
  SearchRoleRankResult,
} from "./check-types";

const base = (o: Partial<RoleCheckRow> & { ROLE_ID: string }): RoleCheckRow => ({
  SIM_ROLE_ID: null,
  SAME_PCT: null,
  SCREEN_PCT: null,
  IN_PCT: null,
  CHIPS: "",
  PLUS_BASE_ROLE_ID: null,
  PLUS_OBJECT_IDS: null,
  INC_ROLE_ID: null,
  INC_PCT: null,
  FOLDER_CNT: 1,
  FOLDER_NMS: "",
  USER_CNT: 0,
  GROUP_CNT: 0,
  CLEAN_ST: "NONE",
  STALE_YN: "N",
  CLEAN_RSN: null,
  CLEAN_USER_ID: null,
  CLEAN_AT: null,
  ...o,
});

/** 역할 이름(화면 이름 찾기용 — 서버 응답엔 없다). */
export const FIXTURE_ROLE_NAMES: Readonly<Record<string, string>> = {
  MDM_STEWARD: "MDM 담당자",
  MDM_STEWARD_QC: "MDM 담당자(품질)",
  MDM_STEWARD_2: "MDM 담당자(신)",
  MDM_VIEW: "MDM 조회",
  MDM_VIEW_OLD: "MDM 조회(옛)",
  PRD_PLANNER: "생산 계획 담당",
  PRD_PLANNER_2: "생산 계획 담당(2공장)",
  QC_INSP: "품질 검사원",
  PRD_VIEW: "생산 조회 추가",
  LOG_ANALYST: "로그 분석",
};

export const fixtureChecks: RoleCheckRow[] = [
  // SAME + 받은 사람 0 → 사용 안 함 권장, TODO
  base({
    ROLE_ID: "MDM_STEWARD_2",
    SIM_ROLE_ID: "MDM_STEWARD",
    SAME_PCT: 100,
    SCREEN_PCT: 100,
    IN_PCT: 100,
    CHIPS: "SAME",
    USER_CNT: 0,
    GROUP_CNT: 0,
    CLEAN_ST: "TODO",
  }),
  // NEAR + 받은 사람 있음 → 비교 후 합치기, TODO
  base({
    ROLE_ID: "MDM_STEWARD_QC",
    SIM_ROLE_ID: "MDM_STEWARD",
    SAME_PCT: 93.3,
    SCREEN_PCT: 87.5,
    IN_PCT: 100,
    CHIPS: "NEAR,PLUS",
    PLUS_BASE_ROLE_ID: "MDM_STEWARD",
    PLUS_OBJECT_IDS: "QCS",
    USER_CNT: 6,
    GROUP_CNT: 1,
    CLEAN_ST: "TODO",
  }),
  // INC + KEEP
  base({
    ROLE_ID: "MDM_VIEW_OLD",
    SIM_ROLE_ID: "MDM_VIEW",
    SAME_PCT: 83.3,
    SCREEN_PCT: 83.3,
    IN_PCT: 100,
    CHIPS: "INC",
    INC_ROLE_ID: "MDM_VIEW",
    INC_PCT: 100,
    USER_CNT: 2,
    GROUP_CNT: 1,
    CLEAN_ST: "KEEP",
    CLEAN_RSN: "구매팀(옛) 전용으로 분리 유지",
    CLEAN_USER_ID: "admin",
    CLEAN_AT: "2026-12-01 10:20:00",
  }),
  // NOUSE + 폴더 여러 곳(참고) + 할 일
  base({
    ROLE_ID: "LOG_ANALYST",
    CHIPS: "NOUSE,FOLD",
    FOLDER_CNT: 2,
    FOLDER_NMS: "시스템 › 로그, 시스템 › 통계",
    USER_CNT: 0,
    GROUP_CNT: 0,
    CLEAN_ST: "TODO",
  }),
  // 폴더 여러 곳만(참고) → 정리할 것 아님(NONE)
  base({
    ROLE_ID: "MDM_STEWARD",
    SIM_ROLE_ID: "MDM_STEWARD_QC",
    SAME_PCT: 93.3,
    SCREEN_PCT: 100,
    IN_PCT: 93.3,
    CHIPS: "FOLD",
    FOLDER_CNT: 2,
    FOLDER_NMS: "기준정보 › 품목, 생산 › BOM·라우팅",
    USER_CNT: 34,
    GROUP_CNT: 3,
    CLEAN_ST: "NONE",
  }),
  // KEEP 했는데 권한 바뀜 → 다시 할 일(STALE)
  base({
    ROLE_ID: "PRD_VIEW",
    SIM_ROLE_ID: "PRD_PLANNER",
    SAME_PCT: 100,
    SCREEN_PCT: 100,
    IN_PCT: 100,
    CHIPS: "SAME",
    USER_CNT: 15,
    GROUP_CNT: 2,
    CLEAN_ST: "TODO",
    STALE_YN: "Y",
    CLEAN_RSN: "조회만 따로 두기로 함",
    CLEAN_USER_ID: "admin",
    CLEAN_AT: "2026-11-20 09:00:00",
  }),
  // 처리함
  base({ ROLE_ID: "PRD_PLANNER_2", USER_CNT: 0, GROUP_CNT: 0, CLEAN_ST: "DONE", CLEAN_RSN: "2공장 통합", CLEAN_USER_ID: "admin", CLEAN_AT: "2026-11-30 17:00:00" }),
  // 문제 없음
  base({ ROLE_ID: "QC_INSP", SIM_ROLE_ID: "MDM_VIEW", SAME_PCT: 12.5, SCREEN_PCT: 14.3, IN_PCT: 20, USER_CNT: 18, GROUP_CNT: 2, CLEAN_ST: "NONE" }),
  // 비슷한 역할 없음(낱개 공통 0)
  base({ ROLE_ID: "MDM_VIEW", USER_CNT: 120, GROUP_CNT: 5, CLEAN_ST: "NONE" }),
  base({ ROLE_ID: "PRD_PLANNER", USER_CNT: 22, GROUP_CNT: 2, CLEAN_ST: "NONE" }),
];

export const fixtureCheckSummary: RoleCheckSummary = {
  TODO_CNT: 4,
  QTR: "2026-Q4",
  QTR_DONE_CNT: 2,
  QTR_PCT: 33,
  WARN_PCT: 90,
  PLUS_SCREEN_MAX: 3,
  NO_USER_MIN_AGE_DAYS: 30,
};

export const fixtureSearchRoleCheck: SearchRoleCheckResult = {
  checks: fixtureChecks,
  summary: [fixtureCheckSummary],
};

const rankRow = (o: Partial<RoleRankRow> & { ROLE_ID: string }): RoleRankRow => ({
  SAME_PCT: 0,
  SCREEN_PCT: 0,
  IN_PCT: 0,
  OTHER_IN_PCT: 0,
  COMMON_CNT: 0,
  ONLY_A_CNT: 0,
  ONLY_B_CNT: 0,
  USER_CNT: 0,
  GROUP_CNT: 0,
  ...o,
});

export const fixtureRank: RoleRankRow[] = [
  rankRow({ ROLE_ID: "MDM_STEWARD", SAME_PCT: 93.3, SCREEN_PCT: 87.5, IN_PCT: 100, OTHER_IN_PCT: 93.3, COMMON_CNT: 14, ONLY_A_CNT: 0, ONLY_B_CNT: 1, USER_CNT: 34, GROUP_CNT: 3 }),
  rankRow({ ROLE_ID: "MDM_STEWARD_2", SAME_PCT: 91, SCREEN_PCT: 87.5, IN_PCT: 100, OTHER_IN_PCT: 91, COMMON_CNT: 14, ONLY_A_CNT: 0, ONLY_B_CNT: 2, USER_CNT: 0, GROUP_CNT: 0 }),
  rankRow({ ROLE_ID: "MDM_VIEW", SAME_PCT: 52.4, SCREEN_PCT: 71.4, IN_PCT: 100, OTHER_IN_PCT: 52.4, COMMON_CNT: 11, ONLY_A_CNT: 0, ONLY_B_CNT: 10, USER_CNT: 120, GROUP_CNT: 5 }),
  rankRow({ ROLE_ID: "QC_INSP", SAME_PCT: 8.3, SCREEN_PCT: 14.3, IN_PCT: 10, OTHER_IN_PCT: 20, COMMON_CNT: 2, ONLY_A_CNT: 18, ONLY_B_CNT: 8, USER_CNT: 18, GROUP_CNT: 2 }),
  rankRow({ ROLE_ID: "PRD_PLANNER", SAME_PCT: 3, SCREEN_PCT: 5, IN_PCT: 3, OTHER_IN_PCT: 5, COMMON_CNT: 1, ONLY_A_CNT: 20, ONLY_B_CNT: 12, USER_CNT: 22, GROUP_CNT: 2 }),
  rankRow({ ROLE_ID: "PRD_VIEW", SAME_PCT: 1, SCREEN_PCT: 2, IN_PCT: 1, OTHER_IN_PCT: 2, COMMON_CNT: 1, ONLY_A_CNT: 22, ONLY_B_CNT: 8, USER_CNT: 15, GROUP_CNT: 2 }),
];

export const fixtureSearchRoleRank: SearchRoleRankResult = {
  rank: fixtureRank,
  summary: [{ ROLE_ID: "MDM_STEWARD_QC", TOTAL_CNT: 7, SHOWN_CNT: 6 }],
};

const MAP_IDS = ["MDM_STEWARD", "MDM_STEWARD_QC", "MDM_STEWARD_2", "MDM_VIEW", "MDM_VIEW_OLD", "PRD_PLANNER", "PRD_VIEW"];
export const fixtureMapRoles: RoleMapRole[] = MAP_IDS.map((id, i) => ({
  ROLE_ID: id,
  ORD: i,
  MAX_PCT: [93.3, 93.3, 100, 83.3, 83.3, 100, 100][i],
}));
export const fixtureMapCells: RoleMapCell[] = [
  { ROLE_A: "MDM_STEWARD_QC", ROLE_B: "MDM_STEWARD", SAME_PCT: 93.3 },
  { ROLE_A: "MDM_STEWARD_2", ROLE_B: "MDM_STEWARD", SAME_PCT: 100 },
  { ROLE_A: "MDM_STEWARD_2", ROLE_B: "MDM_STEWARD_QC", SAME_PCT: 93.3 },
  { ROLE_A: "MDM_VIEW", ROLE_B: "MDM_STEWARD", SAME_PCT: 52.4 },
  { ROLE_A: "MDM_VIEW_OLD", ROLE_B: "MDM_VIEW", SAME_PCT: 83.3 },
  { ROLE_A: "PRD_VIEW", ROLE_B: "PRD_PLANNER", SAME_PCT: 100 },
  { ROLE_A: "PRD_VIEW", ROLE_B: "MDM_VIEW", SAME_PCT: 3 },
];
export const fixtureSearchRoleMap: SearchRoleMapResult = {
  roles: fixtureMapRoles,
  cells: fixtureMapCells,
  summary: [{ TOTAL_CNT: 7, SHOWN_CNT: 7, CUT_YN: "N" }],
};

const permSummary = (reason: CheckReasonCd, o: Partial<CheckPermsSummary> = {}): CheckPermsSummary => ({
  VERDICT: "OK",
  REASON_CD: reason,
  NEED_REASON_YN: "N",
  BEST_ROLE_ID: null,
  BEST_PCT: null,
  SUBSET_ROLE_ID: null,
  DIFF_CNT: null,
  PLUS_BASE_ROLE_ID: null,
  PLUS_OBJECT_IDS: null,
  FOLDER_CNT: null,
  ...o,
});

/** REASON_CD 7종 한 벌씩(서버 §3.2 「저장 전 확인」 표 순서). */
export const fixtureCheckPerms: Readonly<Record<CheckReasonCd, CheckPermsSummary>> = {
  EMPTY: permSummary("EMPTY"),
  SAME: permSummary("SAME", { VERDICT: "BLOCK", BEST_ROLE_ID: "MDM_STEWARD", BEST_PCT: 100, DIFF_CNT: 0 }),
  SUBSET: permSummary("SUBSET", { VERDICT: "WARN", NEED_REASON_YN: "Y", BEST_ROLE_ID: "MDM_STEWARD", BEST_PCT: 80, SUBSET_ROLE_ID: "MDM_STEWARD", DIFF_CNT: 3 }),
  NEAR: permSummary("NEAR", { VERDICT: "WARN", NEED_REASON_YN: "Y", BEST_ROLE_ID: "MDM_STEWARD", BEST_PCT: 93.3, DIFF_CNT: 1 }),
  DIFF_SMALL: permSummary("DIFF_SMALL", { VERDICT: "WARN", NEED_REASON_YN: "Y", BEST_ROLE_ID: "PRD_PLANNER", BEST_PCT: 70, DIFF_CNT: 2 }),
  PLUS: permSummary("PLUS", { VERDICT: "WARN", NEED_REASON_YN: "N", BEST_ROLE_ID: "MDM_STEWARD", BEST_PCT: 88, PLUS_BASE_ROLE_ID: "MDM_STEWARD", PLUS_OBJECT_IDS: "QCS", FOLDER_CNT: 2 }),
  NONE: permSummary("NONE", { VERDICT: "OK", BEST_ROLE_ID: "QC_INSP", BEST_PCT: 12.5, FOLDER_CNT: 1 }),
};

export const fixtureCheckRolePerms = (reason: CheckReasonCd): CheckRolePermsResult => ({
  summary: [fixtureCheckPerms[reason]],
  rank: fixtureRank.slice(0, 5),
});

/** saveCleanState 응답 — KEEP 한 줄. */
export const fixtureSaveCleanState: SaveCleanStateResult = {
  checks: [fixtureChecks[0] && { ...fixtureChecks[0], CLEAN_ST: "KEEP", CLEAN_RSN: "분리 유지", CLEAN_USER_ID: "admin", CLEAN_AT: "2026-12-02 09:00:00" }],
  summary: [{ ...fixtureCheckSummary, TODO_CNT: 3, QTR_DONE_CNT: 3, QTR_PCT: 43 }],
};
