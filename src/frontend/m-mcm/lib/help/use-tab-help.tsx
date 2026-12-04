"use client";

/**
 * 탭 줄 「이 화면 도움말」 단추(PortalShell tabHelp) — 도움말 목록(helpDoc index)에 있는 화면에만 단추를 보이고, 누르면 HelpDocModal 로 연다.
 * 화면별 작업이 없다: help/screen/<모듈>/<화면>/user.md 머리 정보 「화면」(pageId)만 있으면 새 화면도 단추가 생긴다.
 * 사용자 문서는 read, IT 문서는 readIt 권한이 있을 때만 목록을 받는다(막는 것은 서버). 목록은 포털을 열 때 한 번 받는다.
 */
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import type { PortalShellTabHelp } from "@dk-oasis/shared/portal-shell";

import { fetchHelpIndex, useHelpAccess, type HelpIndexItem } from "./help-doc";
import { HelpDocModal, type HelpDocTab } from "./HelpDocModal";

interface ScreenHelp {
  name: string;
  user: HelpIndexItem | null;
  it: HelpIndexItem[];
}

/** pageId 「mdm:dma/termMng」 와 모듈 없는 「dma/termMng」 를 같은 화면으로 본다(서버 HelpLibrary 와 같은 규칙). */
const keysOf = (pageId: string): string[] => {
  const i = pageId.indexOf(":");
  return i < 0 ? [pageId] : [pageId, pageId.slice(i + 1)];
};

/** 목록 → pageId 별 도움말. 화면 도움말만 쓴다. */
export function screenHelpMap(user: readonly HelpIndexItem[], it: readonly HelpIndexItem[]): Map<string, ScreenHelp> {
  const map = new Map<string, ScreenHelp>();
  const entry = (item: HelpIndexItem): ScreenHelp | null => {
    if (item.type !== "screen" || !item.pageId) return null;
    const found = keysOf(item.pageId).map((k) => map.get(k)).find(Boolean);
    const e = found ?? { name: item.name, user: null, it: [] };
    for (const k of keysOf(item.pageId)) if (!map.has(k)) map.set(k, e);
    return e;
  };
  for (const item of user) {
    const e = entry(item);
    if (e) {
      e.user = item;
      e.name = item.name;
    }
  }
  for (const item of it) entry(item)?.it.push(item);
  return map;
}

/** 모달 탭 — 사용자 문서 먼저, 그다음 IT 문서. */
export function tabsOf(help: ScreenHelp): HelpDocTab[] {
  const tabs: HelpDocTab[] = [];
  if (help.user) {
    tabs.push({ key: "user", tab: "사용 방법", title: `${help.name} 사용 방법`, ariaLabel: `${help.name} 사용 방법`, ref: help.user.ref, audience: "user", testId: "tab-help-user-doc" });
  }
  help.it.forEach((d, i) => {
    tabs.push({ key: `it${i + 1}`, tab: d.name, title: d.name, ariaLabel: d.name, ref: d.ref, audience: "it", testId: `tab-help-it${i + 1}-doc` });
  });
  return tabs;
}

export function useTabHelp(): { tabHelp: PortalShellTabHelp | undefined; helpModal: ReactNode } {
  const { ready, read, readIt } = useHelpAccess();
  const [map, setMap] = useState<Map<string, ScreenHelp> | null>(null);
  const [openHelp, setOpenHelp] = useState<ScreenHelp | null>(null);

  useEffect(() => {
    if (!ready || (!read && !readIt)) return;
    const ctl = new AbortController();
    // 한쪽이 실패해도 다른 쪽은 쓴다. 둘 다 실패하면 단추를 보이지 않는다.
    Promise.all([
      read ? fetchHelpIndex("user", ctl.signal).catch(() => []) : Promise.resolve([]),
      readIt ? fetchHelpIndex("it", ctl.signal).catch(() => []) : Promise.resolve([]),
    ]).then(([user, it]) => {
      if (!ctl.signal.aborted) setMap(screenHelpMap(user, it));
    });
    return () => ctl.abort();
  }, [ready, read, readIt]);

  const find = useCallback((pageId: string) => keysOf(pageId).map((k) => map?.get(k)).find(Boolean) ?? null, [map]);

  const tabHelp = useMemo<PortalShellTabHelp | undefined>(
    () =>
      map && map.size > 0
        ? {
            has: (pageId) => !!find(pageId),
            open: ({ pageId }) => setOpenHelp(find(pageId)),
          }
        : undefined,
    [map, find]
  );

  const docs = useMemo(() => (openHelp ? tabsOf(openHelp) : []), [openHelp]);
  const helpModal = openHelp ? (
    <HelpDocModal key={docs.map((d) => d.ref).join("|")} open onClose={() => setOpenHelp(null)} docs={docs} className="cm-tab-help-modal" testIdPrefix="tab-help" />
  ) : null;

  return { tabHelp, helpModal };
}
