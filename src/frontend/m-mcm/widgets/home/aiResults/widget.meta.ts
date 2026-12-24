import type { WidgetMeta } from "@dk-oasis/shared/widget";

export const meta: WidgetMeta = {
  id: "home.aiResults",
  title: "AI 예약 결과",
  description: "AI 예약이 만든 보고서 중 아직 읽지 않은 결과와 최근 1시간 안에 읽은 결과. 누르면 「AI 예약」 화면에서 연다",
  category: "COMMON",
  defaultSize: { w: 7, h: 10 },
  minSize: { w: 5, h: 6 },
  multiple: false,
  bodyPadding: false,
  linkPageId: "mcm:cmq/aiAgentJob",
  refreshSec: 300,
};
