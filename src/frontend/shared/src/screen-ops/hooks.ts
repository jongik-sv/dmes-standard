"use client";

import { useEffect, useId } from "react";
import { useTabPage } from "../portal-shell/tab-page-context";
import { screenOpsStore } from "./store";

/** 저장소 키 — 탭 id, 없으면 pageId. 포털 밖이면 빈 글(등록하지 않는다). */
export function screenOpsKey(tabId: string | undefined, pageId: string): string {
  return tabId || pageId;
}

/** 화면이 목록을 일부만 조회했음을 알린다(GridLimitNotice 를 쓰지 않고 안내를 직접 그리는 화면용). */
export function useScreenLimited(on: boolean): void {
  const { tabId, pageId } = useTabPage();
  const owner = useId();
  const key = screenOpsKey(tabId, pageId);
  useEffect(() => {
    screenOpsStore.setLimited(key, owner, on);
    return () => screenOpsStore.setLimited(key, owner, false);
  }, [key, owner, on]);
}
