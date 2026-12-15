"use client";

/**
 * 공지 분류 선택지·이름 — MDM 마스터코드 NOTICE_CTG(mdm V18)를 useMasterCode 로 받는다.
 * 받지 못하면(조회 중·실패·빈 결과) NOTICE_CATEGORY_LABEL 의 이름을 쓴다.
 * 배지 색은 마스터 코드 「배지 색」(ATTR01)이고, 받지 못했거나 neutral·warning·danger 가 아니면 NOTICE_CATEGORY_TONE 이다(noticeCategoryTone).
 */
import { useCallback, useMemo } from "react";
import { useMasterCode, type MasterCodeOption } from "@dk-oasis/shared/master-code";

import {
  NOTICE_ALL_OPTION,
  NOTICE_CATEGORY_CODE,
  NOTICE_CATEGORY_LABEL,
  NOTICE_CATEGORY_TONE_ATTR,
  noticeCategoryTone,
  type NoticeCategoryTone,
} from "./types";

export interface NoticeCategories {
  /** 상세 폼 콤보 선택지 — "전체" 없음. */
  formOptions: MasterCodeOption[];
  /** 조회조건 콤보 선택지 — 맨 앞이 "전체"(빈 값). */
  filterOptions: MasterCodeOption[];
  /** 코드 → 이름. 모르는 코드는 코드 그대로. */
  labelOf: (code: string | null | undefined) => string;
  /** 코드 → 배지 색(마스터 코드 「배지 색」, 없으면 코드 기본 색). */
  toneOf: (code: string) => NoticeCategoryTone;
}

export function useNoticeCategories(): NoticeCategories {
  const { options, labelOf, attrOf } = useMasterCode("mcm", NOTICE_CATEGORY_CODE, { fallback: NOTICE_CATEGORY_LABEL });
  const filterOptions = useMemo(() => [NOTICE_ALL_OPTION, ...options], [options]);
  const toneOf = useCallback((code: string) => noticeCategoryTone(code, attrOf(code, NOTICE_CATEGORY_TONE_ATTR)), [attrOf]);
  return useMemo(
    () => ({ formOptions: options, filterOptions, labelOf, toneOf }),
    [options, filterOptions, labelOf, toneOf],
  );
}
