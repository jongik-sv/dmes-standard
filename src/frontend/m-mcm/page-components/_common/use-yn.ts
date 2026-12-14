"use client";

/**
 * 사용 여부(USE_YN) 공용 도우미 — 공통관리 화면의 Y/N 표시·선택지를 MDM 마스터 코드 USE_YN 이름 하나로 맞춘다(2026-12-15 마스터코드 전환 5단계).
 *
 * - 조회·보관은 shared `useMasterCode("mcm", "USE_YN")` 가 맡는다. 페이지가 살아 있는 동안 한 번만 조회하고 여러 칸이 결과를 함께 쓴다.
 * - 조회 중·실패·빈 결과일 때는 `USE_YN_FALLBACK`(사용 · 미사용)을 보인다.
 * - 그리드 열은 칸마다 이 훅을 부르지 않는다. 화면(또는 패널) 한 곳에서 부르고 `labelOf` 를 열 정의(`useMemo([labelOf])`)에 넘긴다.
 * - 값(Y/N)·서버 검사는 그대로다. 이름만 바뀐다.
 */
import { useMemo } from "react";

import { useMasterCode, type MasterCodeOption } from "@dk-oasis/shared/master-code";

import { USE_YN_FALLBACK } from "./code-labels";

/** MDM 마스터 코드 — 사용 여부(Y 사용, N 미사용, 고정 값). */
export const USE_YN_CODE = "USE_YN";

const ALL_OPTION: MasterCodeOption = { value: "", label: "전체" };

export interface UseYnState {
  /** 입력 칸 선택지(Y·N). */
  options: MasterCodeOption[];
  /** 조회 조건 선택지 — 맨 앞에 「전체」(빈 값). */
  filterOptions: MasterCodeOption[];
  /** `{ Y: 이름, N: 이름 }`. */
  labels: Record<string, string>;
  /** 코드 → 이름. 모르는 값은 그대로, 빈 값은 빈 문자열. */
  labelOf: (value: string | null | undefined) => string;
}

/** 사용 여부 선택지·이름. 첫 그림은 기본 이름, 조회가 끝나면 마스터 코드 이름으로 바뀐다. */
export function useUseYnOptions(): UseYnState {
  const { options, labels, labelOf } = useMasterCode("mcm", USE_YN_CODE, { fallback: USE_YN_FALLBACK });
  return useMemo(() => ({ options, filterOptions: [ALL_OPTION, ...options], labels, labelOf }), [options, labels, labelOf]);
}
