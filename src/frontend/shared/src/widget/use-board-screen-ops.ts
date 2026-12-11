"use client";

/**
 * 보드에 놓인 위젯을 AI 도우미에게 읽기 전용 목록으로 올린다(2026-12-11).
 * 보드는 그리드가 아니라 도우미가 무엇이 놓였는지 읽지 못했다 — 여러 번 놓을 수 있는 위젯은 놓인 뒤에도 서랍 단추가 그대로라
 * 넣었는지 확인하지 못하고 [완료] 를 누르지 않았다. 목록 이름은 「배치한 위젯」, 행은 위에서 아래·왼쪽에서 오른쪽 순서다.
 * 값을 넣거나 행을 고르는 일은 없다(위젯은 「위젯 추가」 단추로 넣는다). 포털 탭 밖이면 올리지 않는다. 렌더를 일으키지 않는다.
 */
import { useEffect, useId, useRef } from "react";

import { useTabPage } from "../portal-shell/tab-page-context";
import { screenOpsKey } from "../screen-ops/hooks";
import { screenOpsStore } from "../screen-ops/store";
import type { ScreenCellCheck, ScreenColumn, ScreenGridHandle } from "../screen-ops/types";
import type { WidgetItem, WidgetRegistry } from "./types";

export interface BoardScreenOpsOptions {
  /** 보이는 탭 이름. 없으면 목록을 올리지 않는다(불러오는 중). */
  tabName: string | null;
  items: readonly WidgetItem[];
  registry: WidgetRegistry;
  el: () => HTMLElement | null;
}

const COLUMNS: ScreenColumn[] = [
  { key: "위젯", label: "위젯", type: "string", editable: false },
  { key: "ID", label: "위젯 ID", type: "string", editable: false },
  { key: "열", label: "왼쪽 칸(0~23)", type: "number", editable: false },
  { key: "행", label: "위쪽 줄", type: "number", editable: false },
  { key: "가로", label: "가로 칸", type: "number", editable: false },
  { key: "세로", label: "세로 줄", type: "number", editable: false },
];

const READ_ONLY = "읽기 전용 목록입니다. 위젯은 「위젯 추가」 자리의 위젯 이름 단추로 넣습니다.";

export function useBoardScreenOps(opts: BoardScreenOpsOptions): void {
  const { tabId, pageId } = useTabPage();
  const owner = useId();
  const key = screenOpsKey(tabId, pageId);
  const ref = useRef(opts);
  ref.current = opts;

  useEffect(() => {
    if (!key) return undefined;
    const rowsNow = (): Record<string, unknown>[] =>
      ref.current.tabName === null
        ? []
        : [...ref.current.items]
            .sort((a, b) => a.y - b.y || a.x - b.x)
            .map((i) => ({
              __key: i.instId,
              위젯: ref.current.registry[i.widgetId]?.meta.title ?? "(없는 위젯)",
              ID: i.widgetId,
              열: i.x,
              행: i.y,
              가로: i.w,
              세로: i.h,
            }));
    let version = 0;
    let seen: unknown;
    const handle: ScreenGridHandle = {
      gridId: "widgetBoard",
      rowKey: "__key",
      title: () => `배치한 위젯 · ${ref.current.tabName ?? ""}`,
      columns: () => COLUMNS,
      rows: () => ({ rows: rowsNow(), hidden: 0 }),
      rowCount: () => (ref.current.tabName === null ? 0 : ref.current.items.length),
      loading: () => ref.current.tabName === null,
      version() {
        if (seen !== ref.current.items) {
          seen = ref.current.items;
          version += 1;
        }
        return version;
      },
      editedCount: () => 0,
      acceptsValues: () => false,
      checkCell: (): ScreenCellCheck => ({ ok: false, reason: READ_ONLY }),
      setCell: () => false,
      getCell: (rowKey, column) => rowsNow().find((r) => r.__key === rowKey)?.[column],
      el: () => ref.current.el(),
    };
    return screenOpsStore.registerGrid(key, owner, handle);
  }, [key, owner]);
}
