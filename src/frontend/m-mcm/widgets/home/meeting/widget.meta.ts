import type { WidgetMeta } from "@dk-oasis/shared/widget";

/*
 * 최근 회의(또박또박) — 시험판(2026-12-15). 서버의 공용 토큰 하나로 정해 둔 프로젝트의 회의를 모두에게 똑같이 보인다.
 * TODO(②안): 사용자마다 자기 회의를 보게 바꾼다 — 또박또박에서 그 회의의 협업자로 등록된 사용자만 보이게.
 * 서버 쪽 할 일은 mcm-core MeetingService 머리 주석에 있다.
 */
export const meta: WidgetMeta = {
  id: "home.meeting",
  title: "최근 회의",
  description: "또박또박 최근 회의 목록과 요약 — 시험판: 정해 둔 프로젝트의 회의만(협업자 기준 ②안으로 바꿀 예정)",
  category: "COMMON",
  defaultSize: { w: 10, h: 16 },
  minSize: { w: 6, h: 10 },
  multiple: false,
};
