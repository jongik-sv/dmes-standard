/**
 * 메뉴 폴더(메뉴 필드) 저장 규칙 — 메뉴 관리 「메뉴 필드 관리」 팝업과 권한 작업대 「폴더 편집」 창이 같이 쓴다.
 * 필수 검사·보낼 칸 모양을 이 파일 한 곳에서 고친다. 저장 action = saveCmMenuFld(commMenuMng).
 */
import type { CommMenuMngFldRow } from "./api";

/**
 * MENU_VIEW_YN 값 정규화 — 'N'(대소문자 무관) 만 미표시, 그 외(NULL / 빈 문자열 / 이상값)는 모두 'Y'(표시).
 * NULL 을 'Y' 로 읽는 것은 현 동작 정합 — BE SecUserService 사이드바 필터는 값이 'N' 일 때만 숨긴다.
 * 빈 문자열 차단 목적도 겸한다 — VARCHAR(1) 코드 컬럼의 '' 는 Hibernate CoercionException 유발 전례.
 */
export function normalizeViewYn(v: unknown): "Y" | "N" {
  return String(v ?? "").trim().toUpperCase() === "N" ? "N" : "Y";
}

/** 폴더 이름 최대 길이(메뉴 관리와 같음). */
export const FOLDER_NM_MAX = 100;

/** 바뀐 폴더 줄의 필수 검사. 지울 줄·안 바뀐 줄은 보지 않는다. 문제 없으면 null. */
export function folderRowError(r: CommMenuMngFldRow): string | null {
  const st = r.nativeeditor_status;
  if (!st || st === "deleted") return null;
  if (!String(r.MENU_ID ?? "").trim()) return "MENU_ID 는 필수입니다.";
  if (!String(r.MENU_SEQ ?? "").trim()) return `MENU_SEQ 는 필수입니다 (MENU_ID=${r.MENU_ID}).`;
  if (!String(r.MENU_NM ?? "").trim()) return `MENU_NM 은 필수입니다 (MENU_ID=${r.MENU_ID}).`;
  return null;
}

/** saveCmMenuFld 로 보낼 한 줄 — 화면 내부 칸(__rowId 등)을 빼고 표시 여부를 'Y'/'N' 로 맞춘다(빈 글이 VARCHAR(1) 에 들어가지 않게). */
export function folderSaveRow(r: CommMenuMngFldRow): CommMenuMngFldRow {
  return {
    MENU_ID: String(r.MENU_ID ?? ""),
    MENU_SEQ: String(r.MENU_SEQ ?? ""),
    MENU_NM: String(r.MENU_NM ?? ""),
    PARENT_MENU_ID: r.PARENT_MENU_ID == null ? "" : String(r.PARENT_MENU_ID),
    MENU_VIEW_YN: normalizeViewYn(r.MENU_VIEW_YN),
    nativeeditor_status: r.nativeeditor_status ?? "",
  };
}
