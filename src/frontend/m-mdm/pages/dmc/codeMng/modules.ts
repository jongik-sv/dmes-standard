"use client";

/**
 * 마스터 코드의 사용 모듈(`TB_MDM_CODE.MODULE_CDS`, V21) — 콤마로 이은 모듈 코드 글자와 선택 값 배열 사이를 바꾸고, 모듈 이름을 받는다.
 * 목록을 모듈로 묶어 조회하는 참조용 값이다(2026-12-15 사용자 결정). 선택지는 마스터 코드 MODULE 이고 포털(mcm)의 LOV 로 조회한다.
 */
import { useCallback, useMemo } from "react";

import { useMasterCode, type MasterCodeOption } from "@dk-oasis/shared/master-code";

const MODULE_CODE = "MODULE";

/** 조회 중·실패·빈 결과일 때 쓸 이름. */
const MODULE_FALLBACK: Readonly<Record<string, string>> = {
  MCM: "공통",
  MDM: "기준정보",
  MPP: "생산",
  MLS: "물류",
  MQC: "품질",
  MPN: "APS",
};

export function splitModules(moduleCds: string | null | undefined): string[] {
  return (moduleCds ?? "").split(",").map((s) => s.trim()).filter(Boolean);
}

export function joinModules(codes: readonly string[]): string {
  return codes.join(",");
}

export interface CodeModulesState {
  /** 모듈 선택지(입력 칸용). */
  options: MasterCodeOption[];
  /** 맨 앞에 「전체」 가 있는 선택지(조회 조건용). */
  searchOptions: { value: string; label: string }[];
  /** 「MCM,MPP」 → 「공통, 생산」. 모르는 코드는 코드 그대로. */
  namesOf: (moduleCds: string | null | undefined) => string;
}

export function useCodeModules(): CodeModulesState {
  const { options, labelOf } = useMasterCode("mcm", MODULE_CODE, { fallback: MODULE_FALLBACK });
  const searchOptions = useMemo(
    () => [{ value: "", label: "전체" }, ...options.map((o) => ({ value: o.value, label: o.label }))],
    [options],
  );
  const namesOf = useCallback((moduleCds: string | null | undefined) => splitModules(moduleCds).map(labelOf).join(", "), [labelOf]);
  return useMemo(() => ({ options, searchOptions, namesOf }), [options, searchOptions, namesOf]);
}
