/**
 * 메뉴 관리 [행추가]·[행복사] 새 메뉴 행 — 기본값과 그리드가 보낸 행을 합치는 규칙.
 * 기본값(emptyRow)은 GridPanel defaultRowValues 로도 넘긴다. 그래야 그리드가 보낸 새 행에 기본값이 들어 있다.
 */
import { today as todayLocal } from "@dk-oasis/shared/utils";

import type { CommMenuMngRow, RowStatus } from "./types";

/** 메뉴 셋 기본값 — 조회 조건이 비었을 때 쓴다. */
export const DEFAULT_MENU_SET = "WEB";

/**
 * 행추가 default — As-Is V-A01~V-A07 (xfdl:679~696 fn_rowAdd + xfdl:711~731 fn_rowInsert):
 *  - MENU_ID = ds_menuTreeList.MENU_ID (선택된 트리 노드)
 *  - MENU_TP = 'WEB'
 *  - USE_TP  = 'Y'
 *  - START_ACTIVE_DATE = gfn_today() 8자
 *  - END_ACTIVE_DATE   = "99991231" (To-Be BE 정정 9999-12-31 00:00:00)
 *  - MENU_VIEW_YN = 'Y'
 */
export function emptyRow(menuIdFromTree: string, menuSet: string = DEFAULT_MENU_SET): CommMenuMngRow {
  // 오늘은 브라우저 기준 날짜(yyyyMMdd). toISOString(UTC)은 KST 0~9시에 어제가 된다.
  const today = todayLocal();
  return {
    // 2026-09-04 (TE-006) — MENU_ID 를 트리 노드로 채우지 않는다.
    //   주석은 "PK 사용자 입력 강제" 라면서 값을 미리 넣어 두어 서로 모순이었고,
    //   MENU_ID 와 PARENT_MENU_ID 가 같은 값으로 시작하는 탓에 사용자가 MENU_ID 만 고치면
    //   그대로 자기참조가 됐다. 트리 노드는 상위 폴더(PARENT_MENU_ID)에만 쓴다.
    MENU_ID: "",
    MENU_SEQ: "",
    MENU_NM: "",
    MENU_DESC: "",
    MENU_TP: menuSet, // V-A02 — 2026-11-26: 조회 조건의 메뉴 셋
    OBJECT_ID: "",
    USE_TP: "Y", // V-A03
    START_ACTIVE_DATE: today, // V-A04
    END_ACTIVE_DATE: "99991231", // V-A05 — BE 가 9999-12-31 00:00:00 정정
    MENU_VIEW_YN: "Y", // V-A06
    PARENT_MENU_ID: menuIdFromTree,
    MENU_PARAM1: "",
    MENU_PARAM2: "",
    MENU_PARAM3: "",
  };
}

/**
 * GridPanel defaultRowValues 로 넘길 새 행 기본값 — emptyRow 에서 유효개시일만 비운다.
 * 화면이 오래 열려 있어도 날짜가 묵지 않게, 유효개시일은 [행추가]를 누른 때 newMenuRow 가 정한다.
 */
export function menuRowDefaults(menuIdFromTree: string, menuSet: string): CommMenuMngRow {
  return { ...emptyRow(menuIdFromTree, menuSet), START_ACTIVE_DATE: "" };
}

/**
 * GridPanel 이 [행추가]·[행복사] 로 보낸 행(sourceRow)을 신규 메뉴 행으로 만든다.
 *  - 행추가: GridPanel 이 defaultRowValues(= menuRowDefaults)를 넣어 보내므로 사용 구분·메뉴 셋·표시 여부·유효 기간이 그대로 남는다.
 *  - 행복사: 원본 값을 이어받는다.
 *  - 유효개시일이 비어 있으면 지금(행추가한 때) 브라우저 기준 오늘로 채운다. 행복사는 원본 날짜를 지킨다.
 *  - MENU_ID·MENU_SEQ 는 PK 충돌을 막으려고 늘 비운다. PARENT_MENU_ID 는 선택된 트리 폴더(미선택이면 빈 값 → 상세 폼에서 고른다).
 */
export function newMenuRow(
  sourceRow: Partial<CommMenuMngRow> | undefined,
  selectedTreeMenuId: string,
  menuSet: string,
  tempId: string,
): CommMenuMngRow & { __gridTempId: string; nativeeditor_status: RowStatus } {
  return {
    ...emptyRow(selectedTreeMenuId, menuSet),
    ...(sourceRow ?? {}),
    START_ACTIVE_DATE: sourceRow?.START_ACTIVE_DATE || todayLocal(),
    MENU_ID: "",
    PARENT_MENU_ID: selectedTreeMenuId,
    MENU_SEQ: "",
    __gridTempId: tempId,
    nativeeditor_status: "inserted",
  };
}
