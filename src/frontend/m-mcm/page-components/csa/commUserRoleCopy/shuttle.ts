/**
 * commUserRoleCopy 셔틀 — 권한 복사 받을 대상자 행과 저장 값.
 *
 * - 셔틀로 넣은 대상자는 아직 저장하지 않은 추가 행이다. 행 상태 `inserted` 를 붙여 두면 AI 도우미 확인 카드가
 *   [저장] 앞에서 대상자를 이름으로 싣는다(공통 그리드의 추가 행 색도 함께 보인다).
 * - 저장 값은 서버가 쓰는 네 칸만 보낸다. 행 키(`__rowId`)·행 상태는 보내지 않는다.
 */
import type { CommUserRoleCopyCopyUserRow, CommUserRoleCopyUserToRow } from "./types";

interface UserCells {
  USER_ID: string;
  USER_EMP_NO: string;
  USER_NM: string;
  DEPT_NM: string | null;
}

/** 대상자 목록의 한 행 — 합성 행 키와 추가 행 상태를 가진다. */
export type TargetRow = UserCells & { __rowId: string; nativeeditor_status: "inserted" } & Record<string, unknown>;

const TARGET_TITLE = "권한 복사 받을 대상자";

/** 앞 대상자(prev) 뒤에 옮긴 사용자를 붙인다. 행 키는 `ut-{순번}-{USER_ID}`. */
export function targetRows(prev: readonly TargetRow[], moved: readonly UserCells[]): TargetRow[] {
  return [
    ...prev,
    ...moved.map((r, i) => ({
      USER_ID: r.USER_ID,
      USER_EMP_NO: r.USER_EMP_NO,
      USER_NM: r.USER_NM,
      DEPT_NM: r.DEPT_NM,
      __rowId: `ut-${prev.length + i}-${String(r.USER_ID ?? "")}`,
      nativeeditor_status: "inserted" as const,
    })),
  ];
}

/** 저장에 보낼 대상자 — 서버는 USER_ID 만 쓴다. */
export function savePayload(rows: readonly UserCells[]): CommUserRoleCopyUserToRow[] {
  return rows.map((r) => ({ USER_ID: r.USER_ID, USER_EMP_NO: r.USER_EMP_NO, USER_NM: r.USER_NM, DEPT_NM: r.DEPT_NM }));
}

/** 대상자 목록 제목 — 조회한 source 사용자가 있으면 「← 이름(ID)」 를 붙여 누구의 권한을 받는지 보인다. */
export function targetTitle(copyUser: readonly CommUserRoleCopyCopyUserRow[]): string {
  const src = copyUser[0];
  if (!src?.USER_ID) return TARGET_TITLE;
  return `${TARGET_TITLE} ← ${src.USER_NM ? `${src.USER_NM}(${src.USER_ID})` : src.USER_ID}`;
}
