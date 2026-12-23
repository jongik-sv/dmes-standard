"use client";

/**
 * 물리명 하나로 컬럼 사전을 찾는 훅 — `dictSearch(물리명)` 결과에서 물리명이 똑같은 행만 쓴다(대소문자 무시).
 * 「선택한 컬럼」 의 등록 판정(추천 이름이 사전에 있는지)과 맵핑 칸(「사전에 같은 물리명 … 있음」)이 쓴다.
 * 입력이 바뀌면 `delayMs` 뒤에 한 번 찾는다. `***` 가 들었거나 빈 값이면 찾지 않는다. 찾다 실패하면 null(화면을 막지 않는다).
 */
import { useEffect, useState } from "react";

import { dictSearch } from "./api";
import { PLACEHOLDER_MARK } from "./helpers";
import type { DictColRow } from "./types";

/** 결과에서 물리명이 똑같은 사전 컬럼. 없으면 null. */
export function exactPhys(rows: readonly DictColRow[], phys: string): DictColRow | null {
  const want = phys.trim().toUpperCase();
  return rows.find((r) => (r.physName ?? "").toUpperCase() === want) ?? null;
}

export function useDictByPhys(phys: string | null | undefined, delayMs = 0): DictColRow | null {
  const key = (phys ?? "").trim();
  const usable = key.length >= 2 && !key.includes(PLACEHOLDER_MARK);
  const [hit, setHit] = useState<{ key: string; row: DictColRow | null } | null>(null);

  useEffect(() => {
    if (!usable) return;
    let alive = true;
    const timer = setTimeout(() => {
      dictSearch(key, 50)
        .then((rows) => alive && setHit({ key, row: exactPhys(rows, key) }))
        .catch(() => alive && setHit({ key, row: null }));
    }, delayMs);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [delayMs, key, usable]);

  return usable && hit?.key === key ? hit.row : null;
}
