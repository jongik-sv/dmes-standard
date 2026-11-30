/**
 * commUserMng 화면의 OASIS BFF 호출 래퍼.
 *
 * 호출 패턴: POST /api/mcm/oasis/commUserMng/{action} (BPMN action 11 enum — As-Is 1:1 보존)
 *   - searchCmUser          — 메인 사용자 그리드 조회 (ds_main + ds_mainAll chain)
 *   - saveCmUser            — 메인 그리드 수정 (status="updated" 분기만)
 *   - regCmUser             — 계정 생성
 *   - (deleteCmUser 는 2026-11-28 에 화면에서 뺐다 — 계정 삭제는 퇴직 처리(retire)로 바뀌었다)
 *   - reRegCmUser           — 계정 재생성 (단건)
 *   - searchUserRoleGrp     — 선택 사용자 보유 역할그룹 (ds_userRolegrp)
 *   - saveUserRoleGrp       — 역할그룹 추가/삭제 (이력 동시 기록)
 *   - searchRoleGrp         — 추가 가능 역할그룹 (ds_rolegrpList)
 *   - pwdinit               — 비밀번호 / SSO 비밀번호 초기화
 *   - saveUserRoleGrpCopy   — 역할그룹 복사
 *   - commonUserDept        — 부서 팝업 조회 (To-Be TB_MCM_DEPT_INFO)
 *
 * 2026-11-28 시안 「사용자 비활성화·퇴직 처리」 — 계정 상태 action (본문 DTO = CommUserMngStateRequest):
 *   - unlock · suspend · resume · retire · handover · searchOwned · searchRetirePreview · searchActiveUserLov
 *   - searchHrEvt · retryHrEvt · regHrEvtUser (ERP 인사 연동)
 * 업무 오류는 meta.message 「코드: 문구」 로 온다 — 화면은 userState.bizError 로 문구만 보인다.
 *
 * 분석리포트 §6 (SQL ID 20) / §8 (BPMN 11 action) / BPMN설계서 인용.
 *
 * 본 모듈 (mcm) 은 SqlSession 빈 미등록 — Phase 7 라우트 사용 금지.
 * 무조건 OASIS (`/api/mcm/oasis/...`) 만 사용 (docs/guide/FrontEnd/standard-v2/frontend-standard/01-rules-decisions-files.md §2-2-1-A).
 * W1·W2·W3·W4 정본 패턴 동일.
 */
import { createJsonApiClient } from "@/lib/http/json-api-client";
import type {
  CommUserMngAllRow,
  CommUserMngDeptRow,
  CommUserMngFilters,
  CommUserMngRoleGrpListRow,
  CommUserMngRoleGrpRow,
  CommUserMngRow,
  DeptLovRow,
  HandoverResult,
  HrEvtRow,
  HrResultRow,
  OwnedRow,
  RetireResult,
  RetirePreview,
  ActiveUserLovPayload,
} from "./types";

const api = createJsonApiClient();

const OASIS_BASE = "/api/mcm/oasis/commUserMng";

interface SearchCmUserDetailPayload {
  ds_detail?: CommUserMngRow[];
}

interface SearchCmUserPayload {
  ds_main?: CommUserMngRow[];
  ds_mainAll?: CommUserMngAllRow[];
  /** 「퇴직자가 담당인 데이터만」 조회에서 MDM 에 닿지 못했을 때의 안내 문구. */
  OWNED_ERROR?: string;
}

interface SaveCountPayload {
  cnt_save?: number;
}

/** saveUserRoleGrp 응답 — 시작 전(예정) 소속이 있어 건너뛴 줄이 있으면 cnt_skip·skip_msg 가 온다. */
export interface SaveRoleGrpPayload extends SaveCountPayload {
  cnt_skip?: number;
  skip_msg?: string;
}

/**
 * action=pwdinit 응답.
 *
 * 2026-09-28 신설 — 단건 비밀번호 초기화(SSO_RESET_FLAG="N") 성공 시 발급된 평문 초기 비밀번호를
 * BE 가 되돌려준다. 초기 비밀번호가 bcrypt 해시로만 남으면 관리자가 사용자에게 전달할 값을 알 수 없어
 * "초기화는 되는데 로그인할 수 없다" 가 되므로, FE 팝업에서 그대로 보여주고 복사하게 한다.
 * (기능설계서 M-032 — As-Is `pwdtmp` 콜백의 "임시비밀번호가 [...] 로 전송되었습니다" 대체.)
 *
 * SSO 일괄 초기화 분기는 평문 비밀번호를 반환하지 않는다(대상이 그리드 전 행이라 노출 범위가 커진다).
 */
export interface PwdInitPayload extends SaveCountPayload {
  /** 발급된 초기 비밀번호 (평문). 단건 분기만 존재. */
  INIT_PWD?: string;
  /** 초기 비밀번호를 발급받은 사용자 ID. 단건 분기만 존재. */
  INIT_PWD_USER_ID?: string;
}

interface SearchUserRoleGrpPayload {
  ds_userRolegrp?: CommUserMngRoleGrpRow[];
}

interface SearchRoleGrpPayload {
  ds_rolegrpList?: CommUserMngRoleGrpListRow[];
}

interface CommonUserDeptPayload {
  ds_userDept?: CommUserMngDeptRow[];
}

interface SearchDeptLovPayload {
  ds_deptLov?: DeptLovRow[];
}

/**
 * Cactus 표준 응답 envelope (W1·W2·W3·W4 정본 패턴):
 *  - data.{key} = scalar
 *  - grids.{key}.rows = list
 *  - data.result = Map (BPMN output="result") — 내부 key flat 전개
 */
interface CactusEnvelope {
  meta?: { success?: boolean; message?: string };
  data?: Record<string, unknown>;
  grids?: Record<string, { rows?: unknown[] }>;
}

function unwrapPayload<T>(res: unknown): T {
  const env = res as CactusEnvelope;
  // ★비즈니스 거부 판정 (2026-08-07) — OASIS 실행기는 GlobalExceptionHandler 를 우회해
  //   HTTP 200 + meta.success=false + meta.message 로 실패를 돌려준다. 이 판정이 없으면
  //   저장/조회 실패가 조용히 성공으로 처리돼 "버튼을 눌러도 아무 일이 없는" 증상이 된다
  //   (commMenuMng 저장 미동작의 실제 정체 — BE CoercionException 이 여기서 삼켜지고 있었다).
  if (env?.meta && env.meta.success === false) {
    throw new Error(env.meta.message?.trim() || "요청이 거부되었습니다.");
  }
  const out: Record<string, unknown> = {};
  if (env?.data) {
    Object.assign(out, env.data);
    const inner = env.data["result"];
    if (inner && typeof inner === "object" && !Array.isArray(inner)) {
      Object.assign(out, inner as Record<string, unknown>);
    }
  }
  if (env?.grids) {
    for (const [key, val] of Object.entries(env.grids)) {
      out[key] = val?.rows ?? [];
    }
  }
  return out as T;
}

async function callAction<T>(
  action: string,
  params: Record<string, unknown>,
  grids?: Record<string, { rows: Record<string, unknown>[] }>,
): Promise<T> {
  const res = await api.request<unknown>(`${OASIS_BASE}/${action}`, {
    method: "POST",
    body: {
      meta: { userId: "admin", menuId: "commUserMng" },
      params,
      ...(grids ? { grids } : {}),
    },
  });
  return unwrapPayload<T>(res);
}

/** action=searchCmUser — 메인 사용자 + 전체 USER_ID/EMP_NO 동시. */
/**
 * 사용자 한 명의 모든 칸 (2026-11-29). 목록(search)은 그리드·행 동작이 쓰는 칸만 내므로
 * 상세 폼은 행을 고를 때 이것으로 나머지 칸(SSO ID·사용자분류·전화·모바일·그룹·비밀번호 날짜)을 채운다.
 * 같은 search 액션에 detailUSERID 를 넘긴다(새 버튼 권한 값이 필요 없다). 없는 사용자면 null.
 */
export async function searchCmUserDetail(userId: string): Promise<CommUserMngRow | null> {
  const r = await callAction<SearchCmUserDetailPayload>("search", { detailUSERID: userId });
  return r.ds_detail?.[0] ?? null;
}

export async function searchCmUser(filters: Partial<CommUserMngFilters>): Promise<SearchCmUserPayload> {
  return callAction<SearchCmUserPayload>("search", {
    edtUSERID: filters.edt_USER_ID ?? "",
    // 사용 여부·내부 외부 구분은 상태·관리 구분 칸으로 바뀌었다 — 빈 값(전체)으로 보낸다(types.ts CommUserMngFilters).
    cboUSETP: "",
    cboINOUTEMPTP: "",
    cboUSERST: filters.cbo_USER_ST ?? "",
    cboMANAGETP: filters.cbo_MANAGE_TP ?? "",
    chkPWDTEMP: filters.chk_PWD_TEMP ? "Y" : "",
    chkORPHAN: filters.chk_ORPHAN ? "Y" : "",
  });
}

/** action=saveCmUser — 메인 그리드 수정 (status="updated" 분기만 / 정책 #3 (B)). */
export async function saveCmUser(rows: CommUserMngRow[]): Promise<SaveCountPayload> {
  return callAction<SaveCountPayload>(
    "save",
    {},
    { master: { rows: rows as unknown as Record<string, unknown>[] } },
  );
}

/** action=regCmUser — 계정 생성 (status="inserted" 분기). */
export async function regCmUser(rows: CommUserMngRow[]): Promise<SaveCountPayload> {
  return callAction<SaveCountPayload>(
    "regCmUser",
    {},
    { master: { rows: rows as unknown as Record<string, unknown>[] } },
  );
}

/**
 * action=reRegCmUser — 계정 재생성 (단건 ds_main.get(0)).
 * 2026-11-28 (D7) — 역할그룹 없이 활성, 임시 비밀번호(7일 뒤 23:59까지), 유효 기간은 오늘부터 다시 시작한다.
 */
export async function reRegCmUser(rows: CommUserMngRow[]): Promise<SaveCountPayload> {
  return callAction<SaveCountPayload>(
    "reRegCmUser",
    {},
    { master: { rows: rows as unknown as Record<string, unknown>[] } },
  );
}

/** action=searchUserRoleGrp — 선택 사용자 보유 역할그룹 (ds_userRolegrp). */
export async function searchUserRoleGrp(userId: string): Promise<SearchUserRoleGrpPayload> {
  return callAction<SearchUserRoleGrpPayload>("searchUserRoleGrp", { USER_ID: userId });
}

/** action=saveUserRoleGrp — 역할그룹 추가/삭제 + ROLL_HIS 이력. */
export async function saveUserRoleGrp(rows: CommUserMngRoleGrpRow[]): Promise<SaveRoleGrpPayload> {
  return callAction<SaveRoleGrpPayload>(
    "saveUserRoleGrp",
    {},
    { master: { rows: rows as unknown as Record<string, unknown>[] } },
  );
}

/** action=searchRoleGrp — 추가 가능 역할그룹 (NOT EXISTS / ds_rolegrpList). */
export async function searchRoleGrp(userId: string): Promise<SearchRoleGrpPayload> {
  return callAction<SearchRoleGrpPayload>("searchRoleGrp", { USER_ID: userId });
}

/** action=pwdinit — 비밀번호 / SSO 비밀번호 초기화. */
export async function pwdinit(
  userId: string,
  userEmpNo: string,
  ssoResetFlag: "Y" | "N",
  ssoMaster?: CommUserMngRow[],
): Promise<PwdInitPayload> {
  return callAction<PwdInitPayload>(
    "pwdinit",
    {
      USER_ID: userId,
      USER_EMP_NO: userEmpNo,
      SSO_RESET_FLAG: ssoResetFlag,
    },
    // 2026-09-04 fix — BE pwdinit(request, master) 는 2-arg 이고 OASIS StrictMethodInvoker 는
    // 전 파라미터 필수다. grids 를 생략하면 context 에 `master` 키가 없어 메서드 해석이 실패하고
    // (MethodResolutionException) HTTP 200 + meta.success=false 로 떨어져 "비밀번호 초기화가
    // 아무 것도 안 된다" 가 된다. 비-SSO 경로에서도 빈 배열을 항상 실어 보낸다.
    { master: { rows: (ssoMaster ?? []) as unknown as Record<string, unknown>[] } },
  );
}

/** action=saveUserRoleGrpCopy — 역할그룹 복사 (USER_ID_COPY → USER_ID, 비보유분만). */
export async function saveUserRoleGrpCopy(
  userId: string,
  userIdCopy: string,
  infReqNo?: string | null,
  description?: string | null,
): Promise<SaveCountPayload> {
  return callAction<SaveCountPayload>("saveUserRoleGrpCopy", {
    USER_ID: userId,
    USER_ID_COPY: userIdCopy,
    INF_REQ_NO: infReqNo ?? "",
    DESCRIPTION: description ?? "",
  });
}

/** action=commonUserDept — 부서 팝업 조회 (To-Be TB_MCM_DEPT_INFO). */
export async function commonUserDept(deptKey: string): Promise<CommonUserDeptPayload> {
  return callAction<CommonUserDeptPayload>("commonUserDept", { edt_DEPT_CD: deptKey });
}

/**
 * action=searchDeptLov — Detail 부서 LoV 모달 조회 (2026-06-04 신설 / 사용자 결정).
 *
 * Detail 영역 부서코드 직접 타이핑 ✗ → 검색 버튼 + LoV 모달 (DEPT_CD/DEPT_NM)
 * → 선택 시 DEPT_CD + DEPT_NM 자동 세트. keyword 빈 값 = 전체 USE_TP='Y' 부서.
 */
export async function searchDeptLov(keyword: string): Promise<SearchDeptLovPayload> {
  return callAction<SearchDeptLovPayload>("searchDeptLov", { keyword });
}

// ────────────────────────────────────────────────────────────────
// 2026-11-28 — 계정 상태 action (시안 「사용자 비활성화·퇴직 처리」)
// ────────────────────────────────────────────────────────────────

/** action=unlock — 잠금 해제. 비밀번호는 그대로, 실패 횟수 0. */
export async function unlockUser(userId: string): Promise<SaveCountPayload> {
  return callAction<SaveCountPayload>("unlock", { USER_ID: userId });
}

/** action=suspend — 관리자 비활성. 사유 필수. 역할·담당 데이터는 그대로, 쓰던 세션은 끊는다. */
export async function suspendUser(userId: string, reason: string): Promise<SaveCountPayload> {
  return callAction<SaveCountPayload>("suspend", { USER_ID: userId, REASON: reason });
}

/** action=resume 응답 — ERP 인사 휴직이 남아 있으면 HR_LEAVE_REMAINS=Y. */
export interface ResumePayload extends SaveCountPayload {
  HR_LEAVE_REMAINS?: "Y" | "N" | string;
}

/** action=resume — 다시 사용. 관리자 비활성만 푼다. */
export async function resumeUser(userId: string): Promise<ResumePayload> {
  return callAction<ResumePayload>("resume", { USER_ID: userId });
}

/** action=retire — 퇴직 처리. 사유 필수. 받을 사람을 비우면 「나중에 인계」(D4). */
export async function retireUser(userId: string, reason: string, toUserId?: string | null): Promise<RetireResult> {
  return callAction<RetireResult>("retire", {
    USER_ID: userId,
    REASON: reason,
    ...(toUserId ? { TO_USER_ID: toUserId } : {}),
  });
}

/** action=handover — 퇴직자의 담당 데이터를 받을 사람에게 넘긴다(나중에 인계). */
export async function handoverUser(userId: string, toUserId: string): Promise<HandoverResult> {
  return callAction<HandoverResult>("handover", { USER_ID: userId, TO_USER_ID: toUserId });
}

/** action=searchOwned 응답. MDM 에 닿지 못하면 빈 목록과 OWNED_ERROR. */
export interface SearchOwnedPayload {
  ds_owned?: OwnedRow[];
  OWNED_ERROR?: string;
}

/** action=searchOwned — 한 사람의 담당 데이터(MDM) 종류별 건수. */
export async function searchOwned(userId: string): Promise<SearchOwnedPayload> {
  return callAction<SearchOwnedPayload>("searchOwned", { USER_ID: userId });
}

/** action=searchRetirePreview — 퇴직 처리 팝업 미리 보기(역할그룹·사용자 쿼리 배정·MDM 담당 건수). 바꾸지 않는다. */
export async function searchRetirePreview(userId: string): Promise<RetirePreview> {
  return callAction<RetirePreview>("searchRetirePreview", { USER_ID: userId });
}

/** action=searchActiveUserLov — 받을 사람 찾기. 상태 활성·잠금 사용자만, ID·사번·이름 앞부분 일치, 상한 200. */
export async function searchActiveUserLov(keyword: string): Promise<ActiveUserLovPayload> {
  return callAction<ActiveUserLovPayload>("searchActiveUserLov", { keyword });
}

/** action=searchHrEvt — ERP 인사 정보. procSt 는 쉼표 목록(빈 값 = FAIL·HOLD·WAIT). */
export async function searchHrEvt(procSt: string): Promise<{ ds_hrEvt?: HrEvtRow[] }> {
  return callAction<{ ds_hrEvt?: HrEvtRow[] }>("searchHrEvt", procSt ? { PROC_ST: procSt } : {});
}

/** action=retryHrEvt — 실패한 인사 정보를 다시 처리한다. */
export async function retryHrEvt(evtIds: (string | number)[]): Promise<{ ds_hrResult?: HrResultRow[]; cnt_save?: number }> {
  return callAction<{ ds_hrResult?: HrResultRow[]; cnt_save?: number }>("retryHrEvt", { EVT_ID: evtIds.join(",") });
}

/** action=regHrEvtUser 응답 — 만든 계정과 임시 비밀번호. */
export interface RegHrEvtUserPayload extends SaveCountPayload {
  USER_ID?: string;
  INIT_PWD?: string;
}

/** action=regHrEvtUser — 계정 생성 대기(HOLD) 입사 정보로 계정을 만든다(D12). */
export async function regHrEvtUser(evtId: string | number, newUserId: string): Promise<RegHrEvtUserPayload> {
  return callAction<RegHrEvtUserPayload>("regHrEvtUser", { EVT_ID: String(evtId), NEW_USER_ID: newUserId });
}

// PwdInitPayload 는 위에서 `export interface` 로 직접 export 한다 (중복 export 금지).
export type {
  SearchCmUserPayload,
  SaveCountPayload,
  SearchUserRoleGrpPayload,
  SearchRoleGrpPayload,
  CommonUserDeptPayload,
  SearchDeptLovPayload,
};
