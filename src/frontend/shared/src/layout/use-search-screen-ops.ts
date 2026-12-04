"use client";

import { useEffect, useId, useRef, type RefObject } from "react";
import { useTabPage } from "../portal-shell/tab-page-context";
import { screenOpsKey } from "../screen-ops/hooks";
import { screenOpsStore } from "../screen-ops/store";
import type { ScreenSearchHandle, ScreenSearchMenu } from "../screen-ops/types";
import type { SearchDefaultsAreaApi } from "./search-defaults/area";
import { emitSearch } from "./search-history-bus";

/** SearchArea 를 화면 조작 등록소(screen-ops)에 올린다. 포털 탭 밖과 대화 상자 안은 올리지 않는다. 렌더를 일으키지 않는다. */
export function useSearchScreenOps(opts: {
  api: SearchDefaultsAreaApi;
  onSearch?: () => unknown;
  rootRef: RefObject<HTMLElement | null>;
  /** 조회 영역 설정 메뉴. */
  menuRef: RefObject<ScreenSearchMenu | null>;
}): void {
  const { api, rootRef, menuRef } = opts;
  const { tabId, pageId } = useTabPage();
  const owner = useId();
  const key = screenOpsKey(tabId, pageId);
  const onSearchRef = useRef(opts.onSearch);
  onSearchRef.current = opts.onSearch;

  useEffect(() => {
    if (!key || rootRef.current?.closest('[role="dialog"]')) return undefined;
    const handle: ScreenSearchHandle = {
      fields() {
        const values = api.readValues();
        return api.listFields().map((f) => ({
          key: f.storageKey,
          // 기간 끝 칸의 이름은 "~" 뿐이라 뜻을 풀어 준다.
          label: f.label === "~" ? "(앞 칸의) 끝" : f.label,
          valueType: f.valueType as "text" | "select" | "radio" | "date",
          options: f.options,
          dependsOn: f.dependsOn ? (api.scope ? `${api.scope}.${f.dependsOn}` : f.dependsOn) : undefined,
          // 화면이 직접 그린 칸(찾기 팝업 등)은 넣을 수 없다. 날짜 칸은 직접 그려도 날짜 글자를 받으므로 넣는다(setCond 가 날짜를 검사한다).
          settable: !f.disabled && (!f.custom || f.valueType === "date"),
          value: values[f.storageKey] ?? "",
        }));
      },
      getValue: (k) => api.readValues()[k],
      setValue: (k, v) => api.setFieldValue(k, v),
      canSearch: () => !!onSearchRef.current,
      search() {
        // 사람이 Enter 로 조회한 것과 같게 최근 입력값·마지막 조회값도 남긴다.
        emitSearch(pageId);
        return onSearchRef.current?.();
      },
      menu: () => menuRef.current,
    };
    return screenOpsStore.registerSearch(key, owner, handle);
  }, [api, key, owner, pageId, rootRef, menuRef]);
}
