/**
 * 사용자 저장 규칙 — 사용자 관리(commUserMng) [저장]과 권한 작업대 「사용자 편집·추가」 창이 같이 쓴다.
 * 새 행 기본값·필수 검사·본인 잠금 막기·보낼 칸 모양을 이 파일 한 곳에서 고친다. 저장 action = save(saveCmUser, commUserMng).
 * 서버는 rowStatus 로 계정 생성(inserted)·수정(updated)을 가른다.
 */
import { SELF_LOCKOUT_MSG, locksSelf } from "./detailUtils";
import type { CommUserMngRow } from "./types";

/**
 * 새 사용자 행 기본값.
 *   - START_ACTIVE_DATE = 오늘(yyyyMMdd)
 *   - END_ACTIVE_DATE = "99991231" → BE 가 9999-12-31 정정
 */
export function emptyUserRow(): CommUserMngRow {
  const today = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  return {
    USER_ID: "",
    USER_EMP_NO: "",
    SSO_ID: "",
    USER_NM: "",
    START_ACTIVE_DATE: today,
    END_ACTIVE_DATE: "99991231",
    DEPT_CD: "",
    DEPT_NM: "",
    USER_CATEGORY_CD: "",
    USE_TP: "Y",
    EMAIL: "",
    TEL_NO: "",
    MOBILE_TEL_NO: "",
    IN_OUT_EMP_TP: "I",
    GROUP_ID1: "",
    GROUP_ID2: "",
    GROUP_ID3: "",
    PWD_EXPIRY_EXEMPT_YN: "N",
  };
}

/** V-002 필수 칸 — inserted / updated 사용자 입력값. */
export const USER_REQUIRED: ReadonlyArray<keyof CommUserMngRow> = ["USER_ID", "USER_EMP_NO", "USER_NM", "IN_OUT_EMP_TP", "EMAIL"];

type SaveRow = CommUserMngRow & { nativeeditor_status?: string };

/** 빈 필수 칸 글. 없으면 null. */
export function requiredError(row: CommUserMngRow, fields: ReadonlyArray<keyof CommUserMngRow> = USER_REQUIRED): string | null {
  for (const f of fields) {
    const v = row[f];
    if (v === undefined || v === null || String(v).trim().length === 0) return `${String(f)} 는 필수 입력 항목 입니다.`;
  }
  return null;
}

/** 저장 전 검사 — 본인 계정을 기간 밖으로 고치기 막기(c5 a, 서버도 SELF_LOCKOUT 으로 거절) 다음 필수 칸. 문제 없으면 null. */
export function userSaveError(changed: readonly SaveRow[], me: string, today: string): string | null {
  if (changed.some((r) => locksSelf(r, me, today))) return SELF_LOCKOUT_MSG;
  for (const r of changed) {
    const msg = requiredError(r);
    if (msg) return msg;
  }
  return null;
}

/** saveCmUser 로 보낼 줄 — 화면 내부 칸(__rowId 등)을 빼고 rowStatus 를 붙인다. */
export function userSavePayload(changed: readonly SaveRow[]): CommUserMngRow[] {
  return changed.map((r) => {
    const { __gridTempId: _t, __rowId: _r, nativeeditor_status: st, ...rest } = r as Record<string, unknown>;
    return { ...rest, rowStatus: st } as unknown as CommUserMngRow;
  });
}

/** 저장 결과 안내 글. 새 계정이 있으면 임시 비밀번호 안내를 붙인다. */
export function userSaveMessage(cnt: number | undefined, created: boolean): string {
  return (
    `${cnt ?? 0}건 저장 되었습니다.` +
    (created ? "\n새 계정은 역할그룹 없이 임시 비밀번호로 만들었습니다. 본인에게 로그인해 비밀번호를 바꾸라고 알려 주세요." : "")
  );
}
