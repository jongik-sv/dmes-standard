/**
 * 역할 관리 「점검」 입력 · 출력 타입 — 5단계 계약(docs/perm-bench/role-copy-dedup/phase5-contract.md §3.3)의 칸 이름 · 형 그대로.
 *
 * action(객체 commRoleMng):
 *   - searchRoleCheck — 목록 칸 · 띠(checks · summary)
 *   - searchRoleRank  — 한 역할 대 전체 순위(rank · summary)
 *   - searchRoleMap   — 중복 지도(roles · cells · summary)
 *   - checkRolePerms  — 만들기 전 · 저장 전 확인(summary · rank)
 *   - saveCleanState  — 그대로 둠 · 되돌리기(checks · summary)
 * 칸 이름은 동결이다. 바꿀 일이 생기면 조정자에게 알린다(계약 §2.2).
 */

/** 점검 칩 코드(목록 CHIPS 쉼표 글의 한 조각). */
export type CheckChip = "SAME" | "NEAR" | "PLUS" | "INC" | "NOUSE" | "FOLD";

/** 정리 상태. TODO = 할 일, KEEP = 그대로 둠, DONE = 처리함, NONE = 점검할 것 없음. */
export type CleanSt = "TODO" | "KEEP" | "DONE" | "NONE";

/** searchRoleCheck `checks[]` — SYSADMIN 을 뺀 모든 역할 한 줄. */
export interface RoleCheckRow extends Record<string, unknown> {
  ROLE_ID: string;
  /** 가장 비슷한 역할(문턱 없음). 낱개를 하나도 같이 안 가지면 null. */
  SIM_ROLE_ID: string | null;
  SAME_PCT: number | null;
  SCREEN_PCT: number | null;
  /** 이 역할 권한 중 그 역할에도 있는 비율(포함). */
  IN_PCT: number | null;
  /** §3.2 칩 코드 쉼표. 없으면 "". */
  CHIPS: string;
  PLUS_BASE_ROLE_ID: string | null;
  /** PLUS 더한 화면 쉼표. */
  PLUS_OBJECT_IDS: string | null;
  INC_ROLE_ID: string | null;
  INC_PCT: number | null;
  FOLDER_CNT: number;
  /** 폴더 경로 쉼표. 없으면 "". */
  FOLDER_NMS: string;
  USER_CNT: number;
  GROUP_CNT: number;
  CLEAN_ST: CleanSt;
  /** KEEP 했는데 권한이 바뀜. */
  STALE_YN: "Y" | "N";
  CLEAN_RSN: string | null;
  CLEAN_USER_ID: string | null;
  CLEAN_AT: string | null;
}

/** searchRoleCheck `summary[0]` — 띠. */
export interface RoleCheckSummary extends Record<string, unknown> {
  TODO_CNT: number;
  /** 예: `2026-Q4`. */
  QTR: string;
  QTR_DONE_CNT: number;
  /** 0-100 정수. 할 일 + 끝냄이 0 이면 100. */
  QTR_PCT: number;
  /** 띠 기준 글에 쓰는 값(화면이 상수로 갖지 않는다). */
  WARN_PCT: number;
  PLUS_SCREEN_MAX: number;
  NO_USER_MIN_AGE_DAYS: number;
}

export interface SearchRoleCheckResult {
  checks: RoleCheckRow[];
  summary: RoleCheckSummary[];
}

/** searchRoleRank `rank[]`. */
export interface RoleRankRow extends Record<string, unknown> {
  ROLE_ID: string;
  SAME_PCT: number;
  SCREEN_PCT: number;
  /** 이 역할 낱개 중 그 역할에 있는 %. */
  IN_PCT: number;
  /** 그 역할 낱개 중 이 역할에 있는 %. */
  OTHER_IN_PCT: number;
  COMMON_CNT: number;
  ONLY_A_CNT: number;
  ONLY_B_CNT: number;
  USER_CNT: number;
  GROUP_CNT: number;
}

export interface RoleRankSummary extends Record<string, unknown> {
  ROLE_ID: string;
  /** 같이 가진 낱개가 있는 역할 수. */
  TOTAL_CNT: number;
  SHOWN_CNT: number;
}

export interface SearchRoleRankResult {
  rank: RoleRankRow[];
  summary: RoleRankSummary[];
}

/** searchRoleMap `roles[]` — 지도 가로 · 세로 역할. */
export interface RoleMapRole extends Record<string, unknown> {
  ROLE_ID: string;
  /** 0부터. */
  ORD: number;
  /** 가장 비슷한 상대 일치율. 없으면 0. */
  MAX_PCT: number;
}

/** searchRoleMap `cells[]` — 아래 삼각형(ORD_A > ORD_B)만, SAME_PCT > 0 인 칸만. */
export interface RoleMapCell extends Record<string, unknown> {
  ROLE_A: string;
  ROLE_B: string;
  SAME_PCT: number;
}

export interface RoleMapSummary extends Record<string, unknown> {
  /** 조건에 맞는 비교 대상 역할 수. */
  TOTAL_CNT: number;
  SHOWN_CNT: number;
  /** 잘렸으면 Y. */
  CUT_YN: "Y" | "N";
}

export interface SearchRoleMapResult {
  roles: RoleMapRole[];
  cells: RoleMapCell[];
  summary: RoleMapSummary[];
}

export type CheckVerdict = "OK" | "WARN" | "BLOCK";
export type CheckReasonCd = "EMPTY" | "SAME" | "SUBSET" | "NEAR" | "DIFF_SMALL" | "PLUS" | "NONE";

/** checkRolePerms `summary[0]`. 없는 값 = null. */
export interface CheckPermsSummary extends Record<string, unknown> {
  VERDICT: CheckVerdict;
  REASON_CD: CheckReasonCd;
  NEED_REASON_YN: "Y" | "N";
  BEST_ROLE_ID: string | null;
  BEST_PCT: number | null;
  /** 이 권한을 모두 가진 역할 중 낱개가 가장 적은 것. */
  SUBSET_ROLE_ID: string | null;
  DIFF_CNT: number | null;
  PLUS_BASE_ROLE_ID: string | null;
  /** 기존 역할에 없는 화면(「작은 역할」에 넣을 것) 쉼표. */
  PLUS_OBJECT_IDS: string | null;
  FOLDER_CNT: number | null;
}

export interface CheckRolePermsResult {
  summary: CheckPermsSummary[];
  /** searchRoleRank 와 같은 칸, 앞 5줄. */
  rank: RoleRankRow[];
}

/** checkRolePerms 입력 한 줄 — 저장 전 퍼미션 전부(빼기 대기 줄 제외). */
export interface CheckPermRow extends Record<string, unknown> {
  OBJECT_ID: string;
  BTN_PERM: string;
  POPUP_PERM: string;
}

export interface CheckRolePermsParams {
  /** 고치는 기존 역할. 새 역할이면 빔. */
  roleId?: string;
  perms: CheckPermRow[];
}

export interface SaveCleanStateParams {
  roleId: string;
  state: "KEEP" | "UNDO";
  /** KEEP 필수, 5-1,000자. */
  reason?: string;
}

export interface SaveCleanStateResult {
  checks: RoleCheckRow[];
  summary: RoleCheckSummary[];
}

/** 점검 조회 조건(화면에서 거른다 — 계약 A14). */
export type CheckFilter = "all" | "todo" | "sim" | "plus" | "inc" | "nouse" | "fold";

/** 서버 오류 코드(`코드: 설명`의 앞 코드). */
export const CHECK_ERROR_CODES = [
  "PERM_BAD_ROW",
  "PERM_NO_ROLE",
  "PERM_NO_OBJ",
  "PERM_SYSADMIN",
  "PERM_CLEAN_REASON",
  "PERM_CLEAN_NOT_TODO",
  "PERM_CLEAN_BAD_ST",
  "PERM_SIM_SAME",
  "PERM_SIM_REASON",
] as const;
export type CheckErrorCode = (typeof CHECK_ERROR_CODES)[number];
