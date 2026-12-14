"use client";

/**
 * 모듈(MODULE) 이름 공용 도우미 — 예약 작업·맞춤 레포트·위젯·MDM 캐시 관리가 모듈 이름을 MDM 마스터 코드 MODULE 에서 받는다(2026-12-15 마스터코드 전환 5단계).
 *
 * - 값 목록(JOB_MODULES·USRQ_MODULES·MDM_CACHE_MODULES·위젯 실행 모듈)과 서버 검사는 그대로 둔다. 값이 작업 경로·URL 을 정한다.
 * - 이름만 마스터 코드에서 받는다. 값이 소문자(mcm)여도 대문자로 맞춰 찾는다.
 * - 조회 중·실패·빈 결과일 때는 `MODULE_NAME_FALLBACK`(공통·기준정보·생산·물류·품질·APS)을 보인다.
 */
import { useCallback, useMemo } from "react";

import { useMasterCode } from "@dk-oasis/shared/master-code";

import { MODULE_NAME_FALLBACK, moduleNameOf } from "./code-labels";

/** MDM 마스터 코드 — 모듈(MCM·MDM·MPP·MLS·MQC·MPN, 고정 값). */
export const MODULE_CODE = "MODULE";

export interface ModuleNamesState {
  /** `{ 대문자 코드: 이름 }`. */
  labels: Record<string, string>;
  /** 모듈 코드(대소문자 무관) → 이름. 모르는 코드는 그대로. */
  nameOf: (code: string | null | undefined) => string;
}

/** 모듈 이름. 첫 그림은 기본 이름, 조회가 끝나면 마스터 코드 이름으로 바뀐다. */
export function useModuleNames(): ModuleNamesState {
  const { labels } = useMasterCode("mcm", MODULE_CODE, { fallback: MODULE_NAME_FALLBACK });
  const nameOf = useCallback((code: string | null | undefined) => moduleNameOf(labels, code), [labels]);
  return useMemo(() => ({ labels, nameOf }), [labels, nameOf]);
}
