"use client";

/**
 * 로그 분석 (anl/logViewer) — 본문 하단 문서 탭 바 (LOG / JSON / Binder / Tree).
 * 원본: analog-express-ui-plate LogViewer.js 의 DocTypeTab(reversed tabs) 이식.
 * 탭 머리는 shared `Tabs`(머리줄만 그린다)가 맡는다. 각 pane 은 언마운트하지 않고 화면이 display 토글한다
 * (Monaco 마운트 유지 — 재배치는 automaticLayout 이 담당).
 */

import { memo } from "react";
import { Tabs, type TabItem } from "@dk-oasis/shared/tabs";
import type { DocTabKey } from "./types";

const DOC_TABS: TabItem[] = [
  { key: "text", label: "LOG" },
  { key: "json", label: "JSON" },
  { key: "binder", label: "Binder" },
  { key: "tree", label: "Tree" },
];

interface DocTabBarProps {
  active: DocTabKey;
  onSelect: (tab: DocTabKey) => void;
}

function DocTabBarComponent({ active, onSelect }: DocTabBarProps) {
  return (
    <div className="anl-doc-tab-bar">
      <Tabs
        items={DOC_TABS}
        activeKey={active}
        onChange={(key) => onSelect(key as DocTabKey)}
        title="문서 탭"
      />
    </div>
  );
}

export const DocTabBar = memo(DocTabBarComponent);
