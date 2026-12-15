"use client";

/*
 * 최근 회의 위젯 — 또박또박 회의 목록·요약(2026-12-15 시험판).
 *
 * TODO(②안 — 원래 안): 지금은 서버의 공용 토큰 하나로 정해 둔 프로젝트의 회의를 모든 사용자에게 똑같이 보인다.
 * 사용자마다 자기 회의를 보도록 바꿔야 한다 — 또박또박에서 그 회의의 협업자로 등록된 사용자만 그 회의를 본다.
 * 서버 쪽 할 일: mcm-core MeetingService 머리 주석. 화면 쪽은 저장소를 사용자 기준으로 비우는 것 외에는 그대로 쓴다.
 */
import { useCallback, useEffect } from "react";
import type { WidgetProps } from "@dk-oasis/shared/widget";

import { MeetingCard } from "./MeetingCard";
import { loadSummary, reloadMeetings, selectMeeting, useMeetingStore } from "./meeting-store";

export default function MeetingWidget({ refreshKey }: WidgetProps) {
  const { list, selectedId, summaries } = useMeetingStore();

  // 처음 그릴 때와 틀의 「새로 고침」(refreshKey 증가) 때 목록을 다시 받는다.
  useEffect(() => {
    void reloadMeetings();
  }, [refreshKey]);

  const onRetry = useCallback(() => void reloadMeetings(), []);
  const onRetrySummary = useCallback(() => loadSummary(selectedId, true), [selectedId]);

  return (
    <MeetingCard
      state={list}
      selectedId={selectedId}
      onSelect={selectMeeting}
      onRetry={onRetry}
      summary={selectedId != null ? summaries[selectedId] : undefined}
      onRetrySummary={onRetrySummary}
    />
  );
}
