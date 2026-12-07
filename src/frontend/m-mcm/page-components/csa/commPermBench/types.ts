/**
 * commPermBench (권한 작업대) 화면 계약 타입.
 *
 * 정본: docs/perm-bench/decompose.md §0.3 「작업대 API」 — 칸 이름을 그대로(UPPER_SNAKE) 쓴다.
 * 결정 D36(win30): 목록 입력은 OASIS params 배열이 아니라 grids 로 보낸다.
 *   → saveDraft 요청 = `grids.changes.rows`(칸 TP·KEY1·KEY2·OP·BTN_PERM·POPUP_PERM·AI_PERM), 응답 = `grids.draft`.
 *
 * 호출 = POST /api/mcm/oasis/commPermBench/{action}. 시험은 bench.fixture.ts 의 가짜 API 가 같은 모양으로 답한다.
 */

/** 단계 1·2 공통: 현재 값(CUR)으로 답할지, 저장된 초안을 얹은 값(DRAFT)으로 답할지. */
export type PermSource = "CUR" | "DRAFT";

export type YN = "Y" | "N";

/** 못 쓰는 이유 — 서버 `DenyReason` enum 과 같은 이름. */
export type PermDenyReason =
  | "NO_PERM"
  | "NOT_IN_OBJ"
  | "ROLE_UNUSED"
  | "GROUP_UNUSED"
  | "OBJ_UNUSED"
  | "MENU_HIDDEN"
  | "NO_ROLE";

/** 쓰는 이유 — 서버 `GrantReason` enum 과 같은 이름. */
export type PermGrantReason = "PERM" | "SYSADMIN";

export type PermReason = PermDenyReason | PermGrantReason;

/** 퍼미션 칸 종류. BTN = 버튼(BTN_PERM), POPUP = 팝업을 여는 action(POPUP_PERM). */
export type PermKind = "BTN" | "POPUP";

/** SYSADMIN 역할 ID — 퍼미션 행 없이 모든 사용 오브젝트의 허용 값 전부(D13). */
export const PERM_SYSADMIN_ROLE_ID = "SYSADMIN";

// ── searchBench (1단계) ─────────────────────────────────────

export interface SearchBenchParams {
  /** 이름·부서·사번 부분 일치. 빈 값 = 전체. */
  userQ?: string;
  roleGroupId?: string;
  roleId?: string;
}

export interface BenchUserRow {
  USER_ID: string;
  USER_NM: string;
  DEPT_NM: string | null;
  USE_TP: YN;
  /** 인사 상태. null = 활성(관리자·협력사). LEAVE·RETIRED 는 팀 표준 계산에서 빠진다. 옛 서버는 칸이 없다. */
  HR_ST?: string | null;
}

/** 사용자-팀 소속 구분. MAIN 주 팀 · SUB 보조 팀 · PREV 이전 팀(발령 뒤 1개월). */
export type TeamTp = "MAIN" | "SUB" | "PREV";

// ── searchUserTeams (4단계, phase4-contract.md §3.6) ─────────

export interface BenchTeamRow {
  USER_TEAM_ID: string;
  USER_ID: string;
  DEPT_CD: string;
  DEPT_NM: string | null;
  TEAM_TP: TeamTp;
  /** 「YYYY-MM-DD HH:mm:ss」 또는 null. */
  START_ACTIVE_DATE: string | null;
  END_ACTIVE_DATE: string | null;
  RSN: string | null;
  LIVE_YN: YN;
}

/** 팀 표준(팀 → 역할 그룹). */
export interface BenchDeptGroupRow {
  DEPT_CD: string;
  ROLE_GROUP_ID: string;
}

export interface SearchUserTeamsResult {
  teams: BenchTeamRow[];
  deptGroups: BenchDeptGroupRow[];
  /** 인사 상태. searchBench 사용자 줄에 HR_ST 칸이 없을 때만 쓴다. */
  users?: { USER_ID: string; HR_ST: string | null }[];
}

export interface BenchGroupRow {
  ROLE_GROUP_ID: string;
  ROLE_GROUP_NM: string;
  /** 역할 그룹 설명(편집 창 처음 값). 옛 서버는 칸이 없다. */
  ROLE_GROUP_DESC?: string | null;
  USE_TP: YN;
  USER_CNT: number;
  /** "Y" = 팀 표준에 넣을 수 없는 그룹(시스템 관리자·데이터 권한, 4단계). 옛 서버는 칸이 없다. */
  TEAM_STD_BLOCK_YN?: YN;
  /** 초안에만 있는 새 그룹(ROLEGROUP ADD, 2단계). 서버 응답에는 없고 draft.overlayBench 가 붙인다. */
  isNew?: boolean;
}

export interface BenchRoleRow {
  ROLE_ID: string;
  ROLE_NM: string;
  USE_TP: YN;
  GROUP_CNT: number;
  USER_CNT: number;
  /** 퍼미션 행 수. SYSADMIN = -1(퍼미션 없이 모든 값, commRoleMng 와 같음). */
  PERM_CNT: number;
  /** 역할 종류(2단계). B = 기본 · A = 추가. 옛 서버는 칸이 없다(= B). */
  ROLE_KIND_TP?: RoleKindTp;
  ROLE_DESC?: string | null;
  EXCEPT_RSN?: string | null;
  /** 최하위 폴더 수(1단계 RoleSimilarity.folderCnt). */
  FOLDER_CNT?: number;
  /** 초안에만 있는 새 역할(ROLE ADD, 2단계). 서버 응답에는 없고 draft.overlayBench 가 붙인다. */
  isNew?: boolean;
}

export interface BenchUserGroupRow {
  USER_ID: string;
  ROLE_GROUP_ID: string;
  /** 소속 기간(2단계 D26). 비면 상시. yyyy-MM-dd 또는 ISO. 기간 밖 줄도 내려와 화면이 「끝남」을 보인다. */
  START_ACTIVE_DATE?: string | null;
  END_ACTIVE_DATE?: string | null;
  PERIOD_RSN?: string | null;
}

export interface BenchGroupRoleRow {
  ROLE_GROUP_ID: string;
  ROLE_ID: string;
}

export interface SearchBenchResult {
  users: BenchUserRow[];
  groups: BenchGroupRow[];
  roles: BenchRoleRow[];
  userGroups: BenchUserGroupRow[];
  groupRoles: BenchGroupRoleRow[];
  /** 로그인한 관리자(bench-be f3 추가). ME_SYSADMIN = SYSADMIN 인가(로그인 없음 = "N"). 옛 서버는 칸이 없다. */
  me?: BenchMeRow[];
  /** 팀 소속·팀 표준(api.searchBench 가 searchUserTeams 로 붙인다). */
  teams?: BenchTeamRow[];
  deptGroups?: BenchDeptGroupRow[];
  /** 팀 소속 읽기에 실패했다 — 화면이 팀 표준으로 받는 권한을 모른다고 알린다. */
  teamsFailed?: boolean;
}

export interface BenchMeRow {
  ME_SYSADMIN: YN;
}

// ── 팀 목록·팀 표준 읽기(commTeamStdMng, 설계서 G1·G3) — 작업대 「팀」 모드가 쓰는 칸만 ──

export interface TeamListRow {
  DEPT_CD: string;
  DEPT_NM: string | null;
  MAIN_CNT: number;
  SUB_CNT: number;
  PREV_CNT: number;
  STD_GRP_CNT: number;
}

export interface TeamStdRow {
  ROLE_GROUP_ID: string;
  SELECTED_YN: YN;
  /** 값이 있으면 팀 표준에 넣을 수 없다. */
  DISABLED_RSN: string | null;
}

// ── searchMenuTree (1단계) ──────────────────────────────────

/** 메뉴 셋(TB_MCM_SEC_MENU.MENU_TP). 빈 값·null 은 WEB 으로 본다. */
export type MenuTp = "WEB" | "MOBIL";

/** 메뉴 칸 「메뉴 셋」 고르기 값. ALL = 모든 셋(서버에는 빈 menuTp 로 보낸다). */
export type MenuSetChoice = MenuTp | "ALL";

/** userId(사람 기준) 또는 roleId(역할 기준) 중 하나. */
export interface SearchMenuTreeParams {
  userId?: string;
  roleId?: string;
  source: PermSource;
  /**
   * 메뉴 셋(m23 D5). 주면 그 셋 화면 줄과 그 줄이 든 폴더만 오고, 폴더 VISIBLE 도 그 셋으로 다시 센다(포털과 같다).
   * 빈 값·없음 = 모든 셋.
   */
  menuTp?: MenuTp | "";
  /** 사람 기준 미리보기에서 끈(눈 아이콘) 역할 그룹·역할 ID(쉼표). 계산에만 사용 안 함으로 얹는다 — 초안·DB 는 그대로. */
  offGroupIds?: string;
  offRoleIds?: string;
  /** 사람 기준 미리보기에서 켠(눈 아이콘) 역할 그룹·역할 ID(쉼표). 그 사람이 받았다고 보고 계산한다 — 초안·DB 는 그대로. */
  onGroupIds?: string;
  onRoleIds?: string;
}

export interface BenchMenuRow {
  MENU_ID: string;
  PARENT_MENU_ID: string | null;
  MENU_NM: string;
  /** 화면 메뉴만 값이 있다. 모듈·폴더는 null. */
  OBJECT_ID: string | null;
  /** 서버는 형제 순서 MENU_SEQ 를 8자리 0 채움 글로 준다(2026-11-27 FULL_SEQ 삭제, 없으면 null). 줄 순서는 서버 순서를 따르고 이 값으로 정렬하지 않는다. */
  SORT_SEQ: string | null;
  SHOW_TP: YN;
  USE_TP: YN;
  /** 그 사람(역할)이 메뉴에서 이 화면을 보는지. */
  VISIBLE: YN;
  /** 이유. VISIBLE = N 이면 못 보는 이유, VISIBLE = Y 면 MENU_HIDDEN(권한은 닿지만 메뉴에서 숨김 — 그 화면이나 위 폴더, bench-be #11) 또는 null. */
  REASON: PermDenyReason | null;
  /**
   * 오브젝트 사용 여부(OBJ.USE_TP). 화면 메뉴 줄에만 값이 있다. BE 결정 13b(확정, 2026-11-27) — 없으면(옛 서버·모듈·폴더)
   * 화면이 사람 기준 트리의 REASON·explain 으로 판정한다.
   */
  OBJ_USE_TP?: YN | null;
  /** 화면 줄의 메뉴 셋(서버가 null 을 WEB 으로 맞춰 준다). 모듈·폴더는 null. 옛 서버는 칸이 없다(m23). */
  MENU_TP?: string | null;
  /** 화면 줄 설명 = 메뉴 설명, 비면 오브젝트 프로그램 설명(툴팁). 모듈·폴더·옛 서버는 null·없음. */
  MENU_DESC?: string | null;
  /** 화면 줄: 그 오브젝트를 건 메뉴 줄 수(모든 셋 합). 모듈·폴더는 null(m23). */
  MENU_CNT?: number | null;
  /** 화면 줄: MENU_CNT 2 이상일 때 자리 목록 「모듈 › 폴더 › 화면 (WEB) · … (MOBIL)」. 한 곳이면 null(m23). */
  MENU_PLACES?: string | null;
}

export interface SearchMenuTreeResult {
  menus: BenchMenuRow[];
}

// ── explain (1단계) ─────────────────────────────────────────

export interface ExplainParams {
  userId: string;
  objectId: string;
  source: PermSource;
  /** 사람 기준 미리보기에서 끈(눈 아이콘) 역할 그룹·역할 ID(쉼표). 계산에만 사용 안 함으로 얹는다 — 초안·DB 는 그대로. */
  offGroupIds?: string;
  offRoleIds?: string;
  /** 사람 기준 미리보기에서 켠(눈 아이콘) 역할 그룹·역할 ID(쉼표). 그 사람이 받았다고 보고 계산한다 — 초안·DB 는 그대로. */
  onGroupIds?: string;
  onRoleIds?: string;
}

export interface ExplainButtonRow {
  CODE: string;
  KIND: PermKind;
  /** 오브젝트 허용 값(OBJ.BTN_PERM·POPUP_PERM)에 있는지. */
  ALLOWED: YN;
  /** 이 사람이 실제로 쓰는지(런타임 게이트와 같은 계산). */
  GRANTED: YN;
  REASON: PermReason;
  /** 이 값을 켠 역할 ID 들(콤마). 없으면 null. */
  ROLES: string | null;
  /** 그 역할을 준 그룹 ID 들(콤마). 없으면 null. */
  GROUPS: string | null;
}

export interface ExplainPathRow {
  ROLE_GROUP_ID: string;
  ROLE_ID: string;
  BTN_PERM: string | null;
  POPUP_PERM: string | null;
}

export interface ExplainResult {
  buttons: ExplainButtonRow[];
  paths: ExplainPathRow[];
}

// ── searchRolePerm (1단계) ──────────────────────────────────

export interface SearchRolePermParams {
  roleId: string;
  /** 메뉴 모듈·폴더 ID. 빈 값 = 역할의 모든 퍼미션. */
  menuFolderId?: string;
  source: PermSource;
}

/** 역할 여러 개를 한 번에(2026-11-29 m25 F1). 서버에는 쉼표로 이어 roleIds 로 보낸다. 줄마다 ROLE_ID 가 있다. */
export interface SearchRolePermsParams {
  roleIds: readonly string[];
  source: PermSource;
}

export interface RolePermRow {
  ROLE_ID: string;
  OBJECT_ID: string;
  OBJECT_NM: string;
  /** 대표 메뉴 경로 「모듈 › 폴더 › 화면」(WEB 줄 먼저, 그다음 트리 순서 — m23 D10). 메뉴에 없으면 빈 값·null 일 수 있다. */
  MENU_PATH: string;
  OBJ_BTN_PERM: string | null;
  OBJ_POPUP_PERM: string | null;
  /** 「조회만」 프리셋(D18, 서버 PermTokens.readPreset). */
  OBJ_READ_PERM: string | null;
  BTN_PERM: string | null;
  POPUP_PERM: string | null;
  /** AI 권한(D48, 쉼표). null·없음 = AI 가 아무 버튼도 못 누름. 그 줄 BTN ∪ POPUP 안의 값만 쓴다. */
  AI_PERM?: string | null;
  DATA_PERM: string | null;
  /** 그 오브젝트를 건 메뉴 줄 수(모든 셋 합, 메뉴에 없으면 0). 2 이상이면 화면이 「외 N곳」을 붙인다(m23 D10). 옛 서버는 칸이 없다. */
  MENU_CNT?: number | null;
}

export interface SearchRolePermResult {
  perms: RolePermRow[];
}

// ── 초안 (2단계) ─────────────────────────────────────────────

/**
 * USER_GRP = 사람↔그룹(KEY1 USER_ID, KEY2 ROLE_GROUP_ID) · GRP_ROLE = 그룹↔역할(KEY1 ROLE_GROUP_ID, KEY2 ROLE_ID) · ROLE_OBJ = 퍼미션(KEY1 ROLE_ID, KEY2 OBJECT_ID).
 * 4단계: DEPT_GRP = 팀 표준(KEY1 DEPT_CD, KEY2 ROLE_GROUP_ID, ADD·DEL) · USER_TEAM = 이전 팀 끝내기(KEY1 USER_TEAM_ID, KEY2 "", UPD).
 */
export type PermChangeTp = "USER_GRP" | "GRP_ROLE" | "ROLE_OBJ" | "ROLE" | "ROLEGROUP" | "DEPT_GRP" | "USER_TEAM";

/** 역할 종류(2단계 D17). B = 기본 역할 · A = 더한 화면만 가진 추가 역할. */
export type RoleKindTp = "B" | "A";

/** 서버 PermChange.attrs(camelCase). ROLE·ROLEGROUP·USER_GRP 의 부가 값. 값 있는 칸만 둔다. */
export interface PermChangeAttrs {
  roleNm?: string;
  roleDesc?: string;
  roleKindTp?: RoleKindTp;
  exceptRsn?: string;
  useTp?: YN;
  roleGroupNm?: string;
  roleGroupDesc?: string;
  /** yyyy-MM-dd. endDate "" = 상시로 되돌림. */
  startDate?: string;
  endDate?: string;
  periodRsn?: string;
  /** 합치기·나누기로 역할을 없앨 때(ROLE UPD useTp=N). */
  retireTp?: RetireTp;
  /** 대신 들어가는 역할(쉼표 ID 목록). */
  intoRoleIds?: string;
  /** ROLE_OBJ ADD·UPD 의 AI 권한(D48, 쉼표). 키 없음 = 처음 값(BTN ∪ POPUP), "" = 없음. */
  aiPerm?: string;
}

export type PermChangeOp = "ADD" | "DEL" | "UPD";

/** 서버 PermChange record 와 1:1(D36). saveDraft 요청 `grids.changes.rows` 의 한 줄. */
export interface PermChangeRow {
  TP: PermChangeTp;
  KEY1: string;
  KEY2: string;
  OP: PermChangeOp;
  /** ROLE_OBJ 의 ADD·UPD 만 값. 그 밖은 null. */
  BTN_PERM: string | null;
  POPUP_PERM: string | null;
  /**
   * ROLE_OBJ ADD·UPD 의 AI 권한(D48, 쉼표 — 서버 attrs aiPerm). "" = AI 못 누름. 화면이 만드는 ADD·UPD 줄은 늘 글자를 싣는다.
   * 없음(옛 초안) = 서버 처음 값(BTN ∪ POPUP). DEL 은 싣지 않는다.
   */
  AI_PERM?: string | null;
  // 2단계 평평한 칸 — grid 행 안 객체 값은 OASIS 를 통과한다고 확인되지 않아 attrs 대신 칸으로 보낸다(서버 parse 가 값 있는 칸만 attrs 로 모음).
  ROLE_NM?: string | null;
  ROLE_DESC?: string | null;
  ROLE_KIND_TP?: string | null;
  EXCEPT_RSN?: string | null;
  USE_TP?: string | null;
  ROLE_GROUP_NM?: string | null;
  ROLE_GROUP_DESC?: string | null;
  START_DATE?: string | null;
  END_DATE?: string | null;
  PERIOD_RSN?: string | null;
  /** 합치기·나누기 표시(ROLE UPD useTp=N 에만): MERGE | SPLIT 과 대신 들어가는 역할 ID(쉼표). */
  RETIRE_TP?: string | null;
  INTO_ROLE_IDS?: string | null;
}

export interface SaveDraftRequest {
  grids: { changes: { rows: PermChangeRow[] } };
}

/**
 * 초안 CHANGES_JSON 원소. 서버 저장 모양이라 키가 camelCase 다(bench-be 계약 ⑤-2, null 포함).
 * 요청 rows(PermChangeRow, SNAKE)와 섞지 않는다 — 바꿀 때는 toDraftChange·fromDraftChange.
 */
export interface DraftChange {
  tp: PermChangeTp;
  key1: string;
  key2: string;
  op: PermChangeOp;
  btnPerm: string | null;
  popupPerm: string | null;
  /** 2단계. 비면 {}. 옛 초안(칸 없음)은 {} 로 읽는다. */
  attrs: PermChangeAttrs;
}

/** 요청 행 평평한 칸 ↔ attrs 키 짝. */
export const ATTR_FIELDS: ReadonlyArray<readonly [keyof PermChangeRow, keyof PermChangeAttrs]> = [
  ["ROLE_NM", "roleNm"], ["ROLE_DESC", "roleDesc"], ["ROLE_KIND_TP", "roleKindTp"], ["EXCEPT_RSN", "exceptRsn"], ["USE_TP", "useTp"],
  ["ROLE_GROUP_NM", "roleGroupNm"], ["ROLE_GROUP_DESC", "roleGroupDesc"],
  ["START_DATE", "startDate"], ["END_DATE", "endDate"], ["PERIOD_RSN", "periodRsn"],
  ["RETIRE_TP", "retireTp"], ["INTO_ROLE_IDS", "intoRoleIds"],
  ["AI_PERM", "aiPerm"],
];

/** 요청 행 → attrs. 값이 있는 칸만(빈 글 ""도 값 — END_DATE "" = 상시), null·undefined 는 뺀다. */
export const attrsOfRow = (r: PermChangeRow): PermChangeAttrs => {
  const out: Record<string, string> = {};
  for (const [f, a] of ATTR_FIELDS) {
    const v = r[f];
    if (typeof v === "string") out[a] = v;
  }
  return out as PermChangeAttrs;
};

export const toDraftChange = (r: PermChangeRow): DraftChange => ({
  tp: r.TP,
  key1: r.KEY1,
  key2: r.KEY2,
  op: r.OP,
  btnPerm: r.BTN_PERM ?? null,
  popupPerm: r.POPUP_PERM ?? null,
  attrs: attrsOfRow(r),
});

export const fromDraftChange = (c: DraftChange): PermChangeRow => {
  const row: PermChangeRow = {
    TP: c.tp,
    KEY1: c.key1,
    KEY2: c.key2 ?? "",
    OP: c.op,
    BTN_PERM: c.btnPerm ?? null,
    POPUP_PERM: c.popupPerm ?? null,
  };
  const attrs = c.attrs ?? {};
  const flat = row as unknown as Record<string, string>;
  for (const [f, a] of ATTR_FIELDS) {
    const v = attrs[a];
    if (typeof v === "string") flat[f] = v;
  }
  return row;
};

/** 초안 한 줄. 초안이 없어도 한 줄이 온다(CHANGES_JSON "[]"·CHANGE_CNT 0·U_AT null). */
export interface DraftRow {
  /** DraftChange[] 의 JSON 문자열(camelCase 키). */
  CHANGES_JSON: string;
  CHANGE_CNT: number;
  /** 마지막 저장 시각(「yyyy-MM-dd HH:mm:ss」, 서버 시간대). 초안이 없으면 null. */
  U_AT: string | null;
}

export interface DraftResult {
  draft: DraftRow[];
}

// ── impact (2단계) ───────────────────────────────────────────

export interface ImpactSummaryRow {
  GAIN_USER_CNT: number;
  LOSE_USER_CNT: number;
  SCREEN_CNT: number;
}

export interface ImpactRow {
  USER_ID: string;
  USER_NM: string;
  OBJECT_ID: string;
  OBJECT_NM: string;
  /** 얻는 action(콤마). 없으면 빈 글("") — 옛 응답 대비 null 도 받는다. */
  GAINED: string | null;
  /** 잃는 action(콤마). 없으면 빈 글(""). */
  LOST: string | null;
}

export interface ImpactResult {
  summary: ImpactSummaryRow[];
  /** 앞 500줄까지. */
  impacts: ImpactRow[];
  /** 역할 중복 방지 점검(A23). 옛 서버에는 칸이 없다. */
  similar?: SimCheckRow[];
  /** ④ 새 추가 역할 제안(2단계). 옛 서버에는 칸이 없다. */
  newAddon?: NewAddonRow[];
  /** 새 그룹과 권한이 같은 기존 그룹(D22). */
  groupSame?: GroupSameRow[];
  /** 역할 이름·폴더 경고(D23·D24). */
  roleWarn?: RoleWarnRow[];
  /** 없앤 역할 검사(3단계). 옛 서버에는 칸이 없다. */
  retire?: RetireRow[];
}

// ── 합치기·나누기 (role-copy-dedup 3단계, phase3-contract.md §3.6) ──────────

export type SplitTp = "FOLDER" | "SCREEN" | "READEDIT" | "PLUS";
export type RetireTp = "MERGE" | "SPLIT";

export interface MergePlanSummaryRow {
  KEEP_ROLE_ID: string;
  RETIRE_ROLE_ID: string;
  GROUP_CNT: number;
  GROUP_HAVE_KEEP_CNT: number;
  KEEP_ONLY_GAIN_USER_CNT: number;
  DATA_PERM_YN: YN;
}

/** 없앨 역할(B)에만 있는 화면 하나. ADD = A 에 더함 때 새로 얻는 사람, DROP = 버림 때 잃는 사람. */
export interface MergeOnlyRow {
  OBJECT_ID: string;
  OBJECT_NM: string | null;
  FOLDER_PATH: string | null;
  BTN_PERM: string | null;
  POPUP_PERM: string | null;
  /** 없앨 역할(B)의 AI 권한(D48). 옛 서버는 칸이 없다 — 그때는 B 의 BTN ∪ POPUP 으로 본다. */
  AI_PERM?: string | null;
  REGISTER_YN: YN;
  ADD_GAIN_USER_CNT: number;
  DROP_LOSE_USER_CNT: number;
}

export interface MergePlanResult {
  summary: MergePlanSummaryRow[];
  groups: { ROLE_GROUP_ID: string; HAS_KEEP_YN: YN }[];
  onlyRetire: MergeOnlyRow[];
}

export type SplitBlockCd = "LOSS" | "DATA_PERM" | "SPLIT_TOO_MANY" | "ONE_PART";

export interface SplitPlanSummaryRow {
  ROLE_ID: string;
  SPLIT_TP: SplitTp;
  GROUP_CNT: number;
  USER_CNT: number;
  BLOCK_CD: SplitBlockCd | null;
  DATA_PERM_YN: YN;
  LOST_TOKENS: string | null;
}

export interface SplitPartRow {
  PART_NO: number;
  SUGGEST_ID: string | null;
  SUGGEST_NM: string;
  ROLE_KIND_TP: RoleKindTp;
  FOLDER_ID: string | null;
  FOLDER_PATH: string | null;
  /** 100% 같은 기존 역할(있으면 새로 만들지 않고 다시 쓴다). */
  REUSE_ROLE_ID: string | null;
  /** 같은 폴더 표준 역할 후보(참고만). */
  STANDARD_ROLE_ID: string | null;
}

export interface SplitPartPermRow {
  PART_NO: number;
  OBJECT_ID: string;
  OBJECT_NM: string | null;
  BTN_PERM: string | null;
  POPUP_PERM: string | null;
  /** 나눌 역할의 AI 권한(D48). 없으면 초안 줄에 싣지 않는다(서버 처음 값 = BTN ∪ POPUP). */
  AI_PERM?: string | null;
}

export interface SplitPlanResult {
  summary: SplitPlanSummaryRow[];
  parts: SplitPartRow[];
  partPerms: SplitPartPermRow[];
  screens: { OBJECT_ID: string; OBJECT_NM: string | null; FOLDER_ID: string | null; FOLDER_PATH: string | null }[];
  groups: { ROLE_GROUP_ID: string }[];
}

export type RetireFailCd = "GROUP_LEFT" | "INTO_MISSING" | "LOSS" | "DATA_PERM";

/** impact `retire` 줄 — 없앤 역할(ROLE UPD useTp=N)마다 하나. */
export interface RetireRow {
  ROLE_ID: string;
  RETIRE_TP: RetireTp | null;
  INTO_ROLE_IDS: string | null;
  GROUP_CNT: number;
  GAIN_USER_CNT: number;
  LOSE_USER_CNT: number;
  FAIL_CD: RetireFailCd | null;
}

export interface NewAddonRow {
  ROLE_ID: string;
  BASE_ROLE_ID: string;
  /** 쉼표 ID 목록. */
  ADDED_OBJECT_IDS: string;
  SUGGEST_ROLE_ID: string;
  SUGGEST_ROLE_NM: string;
  GROUP_IDS: string;
}

export interface GroupSameRow {
  ROLE_GROUP_ID: string;
  SAME_GROUP_ID: string;
}

export interface RoleWarnRow {
  ROLE_ID: string;
  WARN_CD: "NAME_WORD";
  DETAIL: string | null;
}

// ── 역할 중복 방지 (role-copy-dedup 1단계, phase1-contract.md §3 「FE」) ──────────

export type SimVerdict = "OK" | "WARN" | "BLOCK";
export type SimReasonCd = "SAME" | "NEAR" | "DIFF_SMALL" | "PLUS" | "NONE";

/** impact `similar` 줄 — 초안이 바꾼 역할마다 하나. pct 는 소수 1자리. 쉼표 칸 = ID 를 쉼표로 이은 글. */
export interface SimCheckRow {
  ROLE_ID: string;
  VERDICT: SimVerdict;
  REASON_CD: SimReasonCd;
  SIM_ROLE_ID: string | null;
  SAME_PCT: number | null;
  SCREEN_PCT: number | null;
  CONTAIN_PCT: number | null;
  DIFF_CNT: number | null;
  PLUS_BASE_ROLE_ID: string | null;
  PLUS_OBJECT_IDS: string | null;
  ALT_ROLE_IDS: string | null;
}

/** searchRoleSimilar `roles` — 역할 칸 칩(동일/유사 n%/폴더 N곳). */
export interface RoleSimRow {
  ROLE_ID: string;
  SIM_ROLE_ID: string | null;
  SAME_PCT: number | null;
  SAME_YN: YN;
  FOLDER_CNT: number;
}

/** searchRoleSimilar `pairs` — 비슷한 역할 쌍. */
export interface SimPairRow {
  ROLE_A: string;
  ROLE_B: string;
  SAME_PCT: number;
  SCREEN_PCT: number;
  USER_CNT_A: number;
  USER_CNT_B: number;
  GROUP_CNT_A: number;
  GROUP_CNT_B: number;
}

/** searchRoleSimilar `contains` — 작은 역할이 큰 역할 안에 들어감. */
export interface SimContainRow {
  SMALL_ROLE_ID: string;
  BIG_ROLE_ID: string;
  CONTAIN_PCT: number;
  SAME_PCT: number;
  OUTSIDE_CNT: number;
  SMALL_USER_CNT: number;
  BOTH_USER_CNT: number;
}

/** searchRoleSimilar `plus` — 기존 역할 + 화면 조금. */
export interface SimPlusRow {
  ROLE_ID: string;
  BASE_ROLE_ID: string;
  CONTAIN_PCT: number;
  ADDED_OBJECT_IDS: string | null;
  ALT_ROLE_IDS: string | null;
  USER_CNT: number;
  GROUP_CNT: number;
}

/** searchRoleSimilar `noUser` — 받는 사람이 없는 역할(생성 30일 미만 제외). */
export interface SimNoUserRow {
  ROLE_ID: string;
  ROLE_NM: string | null;
  GROUP_CNT: number;
}

/** searchRoleSimilar `multiFolder` — 화면이 여러 폴더에 흩어진 역할. FOLDER_PATHS = 경로 목록 글. */
export interface SimMultiFolderRow {
  ROLE_ID: string;
  FOLDER_CNT: number;
  FOLDER_PATHS: string | null;
}

/** searchRoleSimilar `groupPlus` — 기존 그룹 + 역할 하나. */
export interface SimGroupPlusRow {
  ROLE_GROUP_ID: string;
  BASE_GROUP_ID: string;
  ADDED_ROLE_ID: string;
}

export interface RoleSimilarResult {
  roles: RoleSimRow[];
  pairs: SimPairRow[];
  contains: SimContainRow[];
  plus: SimPlusRow[];
  noUser: SimNoUserRow[];
  multiFolder: SimMultiFolderRow[];
  groupPlus: SimGroupPlusRow[];
}

/** searchRoleCompare(api.compareRoles) `summary` — 한 줄. */
export interface CompareSummaryRow {
  ROLE_A: string;
  ROLE_B: string;
  SAME_PCT: number;
  SCREEN_PCT: number;
  A_IN_B_PCT: number;
  B_IN_A_PCT: number;
  USER_CNT_A: number;
  USER_CNT_B: number;
  GROUP_CNT_A: number;
  GROUP_CNT_B: number;
  BOTH_USER_CNT: number;
}

/** searchRoleCompare(api.compareRoles) `rows` — 낱개 값 하나. KIND B=버튼·P=팝업·-=값 없이 화면만. */
export type CompareKind = "B" | "P" | "-";
export type CompareSide = "BOTH" | "A" | "B";
export interface CompareLineRow {
  OBJECT_ID: string;
  OBJECT_NM: string | null;
  KIND: CompareKind;
  VALUE: string | null;
  SIDE: CompareSide;
}

export interface CompareRolesResult {
  summary: CompareSummaryRow[];
  rows: CompareLineRow[];
}

/** searchObjRoles `roles` — 이 화면을 가진 역할. SYSADMIN_YN=Y 줄이 맨 위(값 = 오브젝트 허용 값). */
export interface ObjRoleRow {
  ROLE_ID: string;
  ROLE_NM: string | null;
  ROLE_USE_TP: YN | null;
  BTN_PERM: string | null;
  POPUP_PERM: string | null;
  SYSADMIN_YN: YN;
}

// ── apply (2단계) ────────────────────────────────────────────

export interface ApplyParams {
  /** 잃는 사람이 있어도 적용할지. N 이면 서버가 PERM_NEED_CONFIRM 으로 막는다. */
  confirmLoss: YN;
  memo: string;
  /** 비슷한 역할(WARN) 사유. 5자 미만이면 서버가 PERM_SIM_REASON 으로 막는다(A23). */
  simReason?: string;
}

export interface ApplyResultRow {
  APPLY_ID: string;
  CHANGE_CNT: number;
}

export interface ApplyResult {
  result: ApplyResultRow[];
}

/**
 * 작업대 실패 코드. 서버 BusinessException 문구 = "CODE: 상세"(bench-be 계약 ①·⑤).
 * - PERM_NO_USER = 로그인 없음 · PERM_DRAFT_BUSY = 같은 관리자의 동시 첫 저장 · PERM_DRAFT_CORRUPT = 초안 JSON 깨짐
 * - PERM_FORBIDDEN = SYSADMIN 역할이 걸린 변경(GRP_ROLE·USER_GRP 는 SYSADMIN 사용자만, ROLE_OBJ 의 SYSADMIN ADD·UPD 는 늘 금지)
 * - NOT_FOUND = 변경 대상(사람·그룹·역할·오브젝트)이 없음. 서버는 HTTP 200 + meta.success=false 로 "NOT_FOUND: 변경 대상이 없습니다: {key}" 를 준다
 * - PERM_DRAFT_BUSY 는 초안 동시 저장의 잠금 충돌에도 온다
 * - PERM_DRAFT_CORRUPT 는 초안 범위가 기준 지문(base fingerprint)에 없을 때도 온다 → 「초안 버리기」로 이끈다
 * - PERM_BAD_VALUE = 입력 값 형식 오류(이력 기간 형식·양 끝 포함 366일 넘음 등)
 * - PERM_BUSY = 잠금 대기 5초 넘음·교착·APPLY_ID 충돌 → 잠시 뒤 다시 시도
 * - VALIDATION_ERROR(적용할 초안 없음·메모 1,000자 넘음)·PERM_REQUIRED·PERM_BAD_SOURCE·PERM_NOT_READY·PERM_DRAFT_NOT_READY = 서버 상세 글을 그대로 보인다(f10 실응답 대조)
 * - PERM_LAST_SYSADMIN = 적용 결과 활성 SYSADMIN 보유자 0명 · PERM_SELF_LOCKOUT = 본인 SYSADMIN 해제(perm-crudfix c5 c, 적용 전체 거절·초안 남음)
 * - PERM_CONFLICT 상세 = 범위 목록 「group:G,role:R,user:U」(쓰기 단계 제약 위반도 같은 모양). api.ts 가 접두를 떼어 scopes 로 읽는다
 */
export type PermApplyErrorCode =
  | "PERM_CONFLICT"
  | "PERM_NEED_CONFIRM"
  | "PERM_NOT_IN_OBJ"
  | "PERM_EMPTY_BTN"
  | "PERM_NO_USER"
  | "PERM_DRAFT_BUSY"
  | "PERM_DRAFT_CORRUPT"
  | "PERM_FORBIDDEN"
  | "PERM_BAD_VALUE"
  | "PERM_BUSY"
  | "NOT_FOUND"
  | "VALIDATION_ERROR"
  | "PERM_REQUIRED"
  | "PERM_BAD_SOURCE"
  | "PERM_NOT_READY"
  | "PERM_DRAFT_NOT_READY"
  | "PERM_LAST_SYSADMIN"
  | "PERM_SELF_LOCKOUT"
  | "PERM_SIM_SAME"
  | "PERM_SIM_REASON"
  | "PERM_PERIOD"
  | "PERM_DUP_ID"
  | "PERM_SPLIT_LOSS"
  | "PERM_TEAM_STD_SENSITIVE";

/** 아는 실패 코드 전부(api.ts 가 문구 앞 코드를 이 목록으로 읽는다). */
export const PERM_ERROR_CODES: readonly PermApplyErrorCode[] = [
  "PERM_CONFLICT",
  "PERM_NEED_CONFIRM",
  "PERM_NOT_IN_OBJ",
  "PERM_EMPTY_BTN",
  "PERM_NO_USER",
  "PERM_DRAFT_BUSY",
  "PERM_DRAFT_CORRUPT",
  "PERM_FORBIDDEN",
  "PERM_BAD_VALUE",
  "PERM_BUSY",
  "NOT_FOUND",
  "VALIDATION_ERROR",
  "PERM_REQUIRED",
  "PERM_BAD_SOURCE",
  "PERM_NOT_READY",
  "PERM_DRAFT_NOT_READY",
  "PERM_LAST_SYSADMIN",
  "PERM_SELF_LOCKOUT",
  "PERM_SIM_SAME",
  "PERM_SIM_REASON",
  "PERM_PERIOD",
  "PERM_DUP_ID",
  "PERM_SPLIT_LOSS",
  "PERM_TEAM_STD_SENSITIVE",
];

/** apply 실패. PERM_CONFLICT 면 scopes 에 충돌 범위(사람·그룹·역할 ID)가 온다. */
export class PermApplyError extends Error {
  readonly code: PermApplyErrorCode;
  readonly scopes: string[];

  constructor(code: PermApplyErrorCode, message: string, scopes: string[] = []) {
    super(message);
    this.name = "PermApplyError";
    this.code = code;
    this.scopes = scopes;
  }
}

// ── 이력 (2단계) ─────────────────────────────────────────────

export interface SearchHistoryParams {
  /** YYYY-MM-DD */
  fromDt?: string;
  toDt?: string;
  applyUserId?: string;
}

export interface HistoryRow {
  APPLY_ID: string;
  APPLY_USER_ID: string;
  /** ISO 시각. */
  APPLY_AT: string;
  CHANGE_CNT: number;
  GAIN_USER_CNT: number;
  LOSE_USER_CNT: number;
  APPLY_MEMO: string | null;
}

export interface SearchHistoryResult {
  his: HistoryRow[];
}

export interface HistoryDtlRow {
  SEQ_NO: number;
  TARGET_TP: PermChangeTp;
  KEY1: string;
  KEY2: string;
  OP_TP: PermChangeOp;
  BEFORE_VAL: string | null;
  AFTER_VAL: string | null;
}

export interface SearchHistoryDtlResult {
  dtl: HistoryDtlRow[];
}

// ── 화면이 쓰는 API 모양 ─────────────────────────────────────

/** api.ts(실연결)와 bench.fixture.ts(시험 가짜 API)가 함께 따르는 모양. 화면은 이 인터페이스만 안다. */
export interface PermBenchApi {
  searchBench(params: SearchBenchParams): Promise<SearchBenchResult>;
  /** 사람들의 팀 소속 행과 그 팀의 팀 표준(4단계). */
  searchUserTeams(params: { userIds: readonly string[] }): Promise<SearchUserTeamsResult>;
  /** 모든 팀(commTeamStdMng searchTeams). */
  searchTeams(): Promise<{ teams: TeamListRow[] }>;
  /** 팀 하나의 팀 표준과 고를 수 있는 그룹(commTeamStdMng searchTeamStd). */
  searchTeamStd(params: { deptCd: string }): Promise<{ stdGroups: TeamStdRow[] }>;
  searchMenuTree(params: SearchMenuTreeParams): Promise<SearchMenuTreeResult>;
  explain(params: ExplainParams): Promise<ExplainResult>;
  searchRolePerm(params: SearchRolePermParams): Promise<SearchRolePermResult>;
  /** 역할 여러 개의 모든 퍼미션 줄을 한 번에(폴더 없음). 줄은 요청 역할 순서로 역할마다 묶여 온다. */
  searchRolePerms(params: SearchRolePermsParams): Promise<SearchRolePermResult>;
  loadDraft(): Promise<DraftResult>;
  saveDraft(request: SaveDraftRequest): Promise<DraftResult>;
  discardDraft(): Promise<void>;
  impact(): Promise<ImpactResult>;
  /** 실패 = PermApplyError. */
  apply(params: ApplyParams): Promise<ApplyResult>;
  searchHistory(params: SearchHistoryParams): Promise<SearchHistoryResult>;
  searchHistoryDtl(params: { applyId: string }): Promise<SearchHistoryDtlResult>;
  /** 비슷한 역할 보고서·칩(params 없음). */
  searchRoleSimilar(): Promise<RoleSimilarResult>;
  /** 두 역할 비교(action searchRoleCompare). roleB 가 비면 서버가 roleA 와 가장 비슷한 역할을 고른다. */
  compareRoles(params: { roleA: string; roleB?: string }): Promise<CompareRolesResult>;
  /** 이 화면을 가진 역할. SYSADMIN 이 맨 위 줄. */
  searchObjRoles(params: { objectId: string }): Promise<{ roles: ObjRoleRow[] }>;
  /** 합치기 계획(3단계, CUR 기준). 남길 역할 A·없앨 역할 B. */
  searchMergePlan(params: { keepRoleId: string; retireRoleId: string }): Promise<MergePlanResult>;
  /** 나누기 계획(3단계, CUR 기준). screenParts = SCREEN 만 「OBJ:0,OBJ:2,…」(0 = 부분 ①, 1 = 부분 ②, 2 = 둘 다. K3 screenToPart 와 같다). */
  searchSplitPlan(params: { roleId: string; splitTp: SplitTp; screenParts?: string }): Promise<SplitPlanResult>;
}
