"use client";

import { useEffect, useId, useRef } from "react";
import { useTabPage } from "../portal-shell/tab-page-context";
import { screenOpsKey } from "./hooks";
import { screenOpsStore } from "./store";
import type { ScreenCellCheck, ScreenColumn, ScreenGridHandle } from "./types";

export interface UseScreenListOptions {
  /** 한 탭 안의 목록 이름. */
  gridId: string;
  title: string;
  /** 열 이름. 행 객체의 키이기도 하다. */
  columns: readonly string[];
  /** 행마다 `__key` 가 있어야 한다. 목록을 새로 받을 때마다 새 배열을 준다. */
  rows: readonly Record<string, unknown>[];
  loading: boolean;
  /** 행을 누른 것과 같다. 없으면 눌러 여는 목록이 아니다. */
  onOpen?: (rowKey: string) => void;
}

const READ_ONLY = "읽기 전용 목록입니다.";

/**
 * 표가 아닌 목록(그림 목록 등)을 AI 도우미에 읽기 전용 목록으로 올린다. 올리지 않으면 도우미가 조회 결과와 건수를 읽지 못한다.
 * 포털 탭 밖이면 올리지 않고, 렌더를 일으키지 않는다.
 */
export function useScreenList(opts: UseScreenListOptions): void {
  const { tabId, pageId } = useTabPage();
  const owner = useId();
  const key = screenOpsKey(tabId, pageId);
  const ref = useRef(opts);
  ref.current = opts;

  useEffect(() => {
    if (!key) return undefined;
    let version = 0;
    let seen: unknown = ref.current.rows;
    const find = (rowKey: string) => ref.current.rows.find((r) => r.__key === rowKey);
    const handle: ScreenGridHandle = {
      gridId: ref.current.gridId,
      rowKey: "__key",
      title: () => ref.current.title,
      columns: () => ref.current.columns.map((c): ScreenColumn => ({ key: c, label: c, type: "string", editable: false })),
      rows: () => ({ rows: ref.current.rows.map((r) => ({ ...r })), hidden: 0 }),
      rowCount: () => ref.current.rows.length,
      loading: () => ref.current.loading,
      version() {
        if (seen !== ref.current.rows) {
          seen = ref.current.rows;
          version += 1;
        }
        return version;
      },
      editedCount: () => 0,
      acceptsValues: () => false,
      checkCell: (): ScreenCellCheck => ({ ok: false, reason: READ_ONLY }),
      setCell: () => false,
      getCell: (rowKey, column) => find(rowKey)?.[column],
      ...(ref.current.onOpen
        ? {
            openRow: (rowKey: string) => {
              if (!find(rowKey)) return { ok: false as const, reason: `없는 행입니다: ${rowKey}` };
              ref.current.onOpen?.(rowKey);
              return { ok: true as const };
            },
          }
        : {}),
    };
    return screenOpsStore.registerGrid(key, owner, handle);
  }, [key, owner]);
}
