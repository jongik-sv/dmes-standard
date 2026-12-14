"use client";

/**
 * 부서 고르기 팝업(m-mcm 공용) — shared LookupModal(검색 칸 + 결과 목록 + 확인)에 화면이 준 부서 찾기(search)를 붙인다.
 * 부서 원장은 MDM 마루 코드 DEPT 다. 쓰는 화면: 사용자 관리(searchDeptLov) · 위젯 관리 기본 배치(searchDepts) ·
 * 공용 쿼리 관리 담당 부서(searchDepts) · 화면 사용 통계 조회 조건(마스터코드 콤보).
 * 화면마다 자기 action 을 넘긴다 — 권한이 그 화면 OBJECT 로 판정된다.
 */
import { useCallback } from "react";

import { LookupModal, type LookupFetchFn, type LookupRow } from "@dk-oasis/shared/lookup";
import { useMessage } from "@dk-oasis/shared/message-provider";

import { pageDeptRows, type DeptOption, type DeptSearchFn } from "./dept-picker";

export interface DeptPickerProps {
  open: boolean;
  /** 검색어 → 부서 목록. 페이지 나누기는 팝업이 한다. */
  search: DeptSearchFn;
  /** 부서를 확정했을 때(이어서 onClose 도 불린다). */
  onPick: (dept: DeptOption) => void;
  onClose: () => void;
  /** 팝업 그리드 ID — 화면마다 다르게 둔다. */
  gridId?: string;
}

export function DeptPicker({ open, search, onPick, onClose, gridId = "modal-deptPicker" }: DeptPickerProps) {
  const { showMessage } = useMessage();

  // LookupModal 은 fetchFn 의 오류를 console.warn 으로만 남기므로 여기서 사용자에게 알린다(MDM 장애 문구 포함).
  const fetchDepts = useCallback<LookupFetchFn>(
    async ({ keyword, page, size }) => {
      try {
        return pageDeptRows(await search(keyword ?? ""), page, size);
      } catch (e) {
        showMessage({ title: "오류", message: e instanceof Error ? e.message : String(e), alertType: "error" });
        return { rows: [], totalElements: 0 };
      }
    },
    [search, showMessage]
  );

  const handleSelect = useCallback((row: LookupRow) => onPick({ deptCd: row.code, deptNm: row.name }), [onPick]);

  return (
    <LookupModal
      gridId={gridId}
      open={open}
      title="부서 검색"
      placeholder="부서코드 또는 부서명 입력"
      fetchFn={fetchDepts}
      onSelect={handleSelect}
      onClose={onClose}
      searchOnOpen
    />
  );
}
