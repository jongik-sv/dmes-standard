"use client";

/**
 * 공지 분류 선택지·이름 — MDM 마스터코드 NOTICE_CTG(mdm V18)를 useMasterCode 로 받는다.
 * 받지 못하면(조회 중·실패·빈 결과) NOTICE_CATEGORY_LABEL 의 이름을 쓴다. 배지 색은 코드로 정한다(noticeCategoryTone).
 */
import { useMemo } from "react";
import { useMasterCode, type MasterCodeOption } from "@dk-oasis/shared/master-code";

import { NOTICE_ALL_OPTION, NOTICE_CATEGORY_CODE, NOTICE_CATEGORY_LABEL } from "./types";

export interface NoticeCategories {
  /** 상세 폼 콤보 선택지 — "전체" 없음. */
  formOptions: MasterCodeOption[];
  /** 조회조건 콤보 선택지 — 맨 앞이 "전체"(빈 값). */
  filterOptions: MasterCodeOption[];
  /** 코드 → 이름. 모르는 코드는 코드 그대로. */
  labelOf: (code: string | null | undefined) => string;
}

export function useNoticeCategories(): NoticeCategories {
  const { options, labelOf } = useMasterCode("mcm", NOTICE_CATEGORY_CODE, { fallback: NOTICE_CATEGORY_LABEL });
  const filterOptions = useMemo(() => [NOTICE_ALL_OPTION, ...options], [options]);
  return useMemo(() => ({ formOptions: options, filterOptions, labelOf }), [options, filterOptions, labelOf]);
}
