/**
 * 화면(pageId) ↔ 도움말 목록 맞추기 — 탭 줄 도움말 단추(use-tab-help)와 AI 도우미 「이 화면 할 일」 이 같이 쓴다.
 * 무거운 부품(도움말 모달)을 끌어오지 않게 따로 둔다.
 */
import type { HelpIndexItem } from "./help-doc";

export interface ScreenHelp {
  name: string;
  user: HelpIndexItem | null;
  it: HelpIndexItem[];
}

/** pageId 「mdm:dma/termMng」 와 모듈 없는 「dma/termMng」 를 같은 화면으로 본다(서버 HelpLibrary 와 같은 규칙). */
const keysOf = (pageId: string): string[] => {
  const i = pageId.indexOf(":");
  return i < 0 ? [pageId] : [pageId, pageId.slice(i + 1)];
};

/** 탭 화면(pageId)의 도움말 — 모듈 없는 주소도 같은 화면으로 본다. */
export function findScreenHelp(map: ReadonlyMap<string, ScreenHelp>, pageId: string): ScreenHelp | null {
  return keysOf(pageId).map((k) => map.get(k)).find(Boolean) ?? null;
}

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
