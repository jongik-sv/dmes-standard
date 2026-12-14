"use client";

/**
 * 위젯 분류(WIDGET_CTG) LoV — 위젯 관리 입력칸·목록 칸이 공통코드 이름을 쓴다(2026-10-05 위젯 개선 §6).
 * LayoutTab(widget-tabs 소유) 을 거치지 않고 각 칸이 스스로 불러 온다.
 * 조회·보관은 shared `@dk-oasis/shared/master-code` 가 맡는다: 모듈 수준에서 한 번만 돌고(여러 칸이 같은 약속을 본다),
 * 실패해도 화면이 멈추지 않게 빈 목록으로 남긴다(분류는 부가 정보).
 *
 * 빈 결과·실패·시간 초과는 보관하지 않는다. 시드 전에 한 번 비어 돌아오거나 응답이 멈춘 호출이
 * 화면을 닫을 때까지 「없음」 으로 굳는 일을 막는다(2026-10-05 H2).
 */
import {
  MASTER_CODE_TIMEOUT_MS,
  fetchMasterCode,
  resetMasterCodeCache,
  useMasterCode,
  type MasterCodeOption,
} from "@dk-oasis/shared/master-code";

export type WidgetCategoryOption = MasterCodeOption;

const WIDGET_CATEGORY_CODE = "WIDGET_CTG";

/** 응답이 이 시간 안에 오지 않으면 포기하고 다음 마운트에서 다시 조회한다. */
export const WIDGET_CATEGORY_TIMEOUT_MS = MASTER_CODE_TIMEOUT_MS;

/** 시험용: 보관된 조회 약속을 비운다(shared 보관소 전체). */
export function resetWidgetCategoriesCache(): void {
  resetMasterCodeCache();
}

export function fetchWidgetCategories(): Promise<WidgetCategoryOption[]> {
  return fetchMasterCode("mcm", WIDGET_CATEGORY_CODE);
}

/** 분류 옵션과 코드→이름 변환. 첫 그림에는 빈 값, 조회가 끝나면 채워진다. */
export function useWidgetCategories() {
  const { options, labels } = useMasterCode("mcm", WIDGET_CATEGORY_CODE);
  return { options, titles: labels };
}
