"use client";

/**
 * 공통코드 그룹 LoV 훅 — 조건 칸(select·multi 의 codeGroup)과 코드 표시 열, 분류 칸이 함께 쓴다.
 * 조회·보관 규칙은 shared `@dk-oasis/shared/master-code` 가 맡는다: 모듈 수준 보관(성공한 비지 않은 결과만), 8초 시간 상한,
 * 실패·빈 결과·시간 초과는 보관하지 않아 다음 마운트에서 다시 조회하고, 실패해도 화면은 멈추지 않는다(코드는 부가 정보).
 * 선택지는 `apiLovMaster("mcm", 그룹)`(권한키 없음, 인증한 사용자 누구나)로 얻는다 — 여기서 「그룹」 은 마스터 코드의 code 자리다.
 * 이 파일은 m-mcm 화면이 쓰던 이름(CodeOption·fetchCodeOptions·useCodeOptions·useCodeLabels)을 그대로 두는 얇은 층이다.
 */
import { useEffect, useMemo, useState } from "react";

import {
  MASTER_CODE_TIMEOUT_MS,
  fetchMasterCode,
  masterCodeLabels,
  resetMasterCodeCache,
  useMasterCode,
  type MasterCodeOption,
} from "@dk-oasis/shared/master-code";

export type CodeOption = MasterCodeOption;

export const CODE_LOOKUP_TIMEOUT_MS = MASTER_CODE_TIMEOUT_MS;

export function fetchCodeOptions(group: string): Promise<CodeOption[]> {
  return fetchMasterCode("mcm", group);
}

/** 시험용 — 보관한 조회를 비운다(shared 보관소 전체). */
export function resetCodeOptionsCache(): void {
  resetMasterCodeCache();
}

/** 그룹의 코드 선택지. 첫 그림에는 빈 배열, 조회가 끝나면 채워진다. group 이 비면 조회하지 않는다. */
export function useCodeOptions(group: string | undefined): CodeOption[] {
  return useMasterCode("mcm", group).options;
}

/** 코드 값 → 이름 표. */
export function codeTitles(options: readonly CodeOption[]): Record<string, string> {
  return masterCodeLabels(options);
}

/** 여러 그룹의 코드 이름 표 — 그룹 → (값 → 이름). 표 열의 코드 표시용. 그룹 목록이 같은 값이면 다시 만들지 않는다. */
export function useCodeLabels(groups: readonly string[]): Record<string, Record<string, string>> {
  const key = [...new Set(groups)].sort().join(",");
  const [labels, setLabels] = useState<{ key: string; value: Record<string, Record<string, string>> }>({ key: "", value: {} });
  useEffect(() => {
    if (key === "") return;
    let alive = true;
    const list = key.split(",");
    void Promise.all(list.map((g) => fetchCodeOptions(g))).then((all) => {
      if (!alive) return;
      const value: Record<string, Record<string, string>> = {};
      list.forEach((g, i) => (value[g] = codeTitles(all[i])));
      setLabels({ key, value });
    });
    return () => {
      alive = false;
    };
  }, [key]);
  return useMemo(() => (key !== "" && labels.key === key ? labels.value : EMPTY_LABELS), [key, labels]);
}

const EMPTY_LABELS: Record<string, Record<string, string>> = {};
