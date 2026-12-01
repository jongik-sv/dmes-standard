/**
 * 칸 접기 — 칸 머리 아이콘 단추로 역할 그룹·역할·메뉴 칸을 좁은 띠로 접는다. 미리보기 계산과는 무관한 보기 설정이다.
 * 접은 칸 목록은 이 브라우저에 기억한다(localStorage, 못 쓰면 기억만 안 한다).
 * 칸 폭 저장(ResizableColumns storageKey)은 접은 조합마다 따로 둔다 — 접은 채로 폭을 바꿔도 편 상태의 폭이 지워지지 않는다.
 */
import { useCallback, useMemo, useState } from "react";
import type { ResizableColumnDef } from "@dk-oasis/shared/resizable-columns";
import type { FoldCtx } from "./parts";

/** 접을 수 있는 칸 키(ResizableColumns 칸 키와 같다). */
export const FOLDABLE_KEYS = ["groups", "roles", "menu"] as const;
/** 접은 칸 폭(px). */
export const FOLD_WIDTH = 36;

const STORE_KEY = "commPermBench:fold";

/** 접은 칸은 폭을 FOLD_WIDTH 로 둔다. 나머지는 그대로. */
export function foldColumns(cols: readonly ResizableColumnDef[], folded: ReadonlySet<string>): ResizableColumnDef[] {
  return cols.map((c) => (folded.has(c.key) ? { ...c, width: FOLD_WIDTH, minWidth: FOLD_WIDTH } : c));
}

/** 폭 저장 키 — 이 격자에서 접은 칸이 있으면 그 조합을 뒤에 붙인다. */
export function foldStorageKey(base: string, cols: readonly ResizableColumnDef[], folded: ReadonlySet<string>): string {
  const keys = cols.map((c) => c.key).filter((k) => folded.has(k));
  return keys.length ? `${base}:fold-${keys.join(",")}` : base;
}

/** 저장된 글 → 접은 칸 집합. 모르는 키·깨진 값은 버린다. */
export function parseFolded(raw: string | null): Set<string> {
  if (!raw) return new Set();
  try {
    const v: unknown = JSON.parse(raw);
    if (!Array.isArray(v)) return new Set();
    return new Set(v.filter((k): k is string => typeof k === "string" && (FOLDABLE_KEYS as readonly string[]).includes(k)));
  } catch {
    return new Set();
  }
}

function load(): Set<string> {
  try {
    return parseFolded(window.localStorage.getItem(STORE_KEY));
  } catch {
    return new Set();
  }
}

export function useFold(): FoldCtx {
  const [folded, setFolded] = useState<ReadonlySet<string>>(() => (typeof window === "undefined" ? new Set() : load()));
  const toggle = useCallback((key: string) => {
    setFolded((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      try {
        window.localStorage.setItem(STORE_KEY, JSON.stringify([...next]));
      } catch {
        /* 기억만 못 한다 */
      }
      return next;
    });
  }, []);
  return useMemo(() => ({ folded, toggle }), [folded, toggle]);
}
