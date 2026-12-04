"use client";

/**
 * ruleSetEdit — 룰 세트 편집(TSK-08-06). 정본: docs/mdm/screens/ruleSetEdit/ruleSetEdit_기능설계서.md.
 * 화면은 세트 탭 틀(`RuleSetTabs`, 하위 세트 spec §10)이고 탭마다 편집기(`RuleSetEditor`)가 하나씩 뜬다(최대 8).
 */
import { ScreenFillOff } from "@dk-oasis/shared/screen-ops";
import { RuleSetTabs } from "./RuleSetTabs";

export default function RuleSetEditPage({ tabId }: { tabId?: string }) {
  // 자동 저장을 켤 수 있는 화면이라 AI 도우미가 값을 넣지 못하게 한다.
  return (
    <ScreenFillOff>
      <RuleSetTabs tabId={tabId} />
    </ScreenFillOff>
  );
}
