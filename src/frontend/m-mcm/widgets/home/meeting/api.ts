/**
 * 최근 회의 위젯 호출 — POST /api/mcm/oasis/widgetExt/{meetings|meetingSummary}(로그인만 되면 누구나, 서버가 또박또박을 대신 부른다).
 * 토큰·프로젝트는 서버 설정이 정한다. 화면은 회의 번호만 보낸다.
 */
import { createJsonApiClient } from "@/lib/http/json-api-client";
import { unwrapPayload } from "@/widget-types/_ext/api";

const api = createJsonApiClient();
const OASIS_BASE = "/api/mcm/oasis/widgetExt";
const MENU_ID = "HOME";

export const MEETING_NETWORK_ERROR = "회의 정보를 불러오지 못했습니다. 잠시 뒤 다시 시도해 주세요.";

export interface MeetingRow {
  id: number;
  title: string;
  /** 또박또박 상태(completed·recording·transcribing 등). */
  status: string;
  /** yyyy-MM-dd HH:mm(서울). */
  createdAt: string;
}

export interface MeetingList {
  rows: MeetingRow[];
  /** 서버에 회의 연결 설정이 없다. */
  disabled?: boolean;
  /** 회의 서버를 부르지 못했고 지난 목록도 없다. */
  unavailable?: boolean;
  /** 회의 서버를 부르지 못해 지난 목록을 보인다. */
  stale?: boolean;
}

export interface MeetingSummary {
  id: number;
  markdown: string;
  summaryType?: string | null;
  empty?: boolean;
  notFound?: boolean;
  unavailable?: boolean;
  stale?: boolean;
  disabled?: boolean;
}

async function call(action: "meetings" | "meetingSummary", params: Record<string, unknown>): Promise<Record<string, unknown>> {
  let res: unknown;
  try {
    res = await api.request<unknown>(`${OASIS_BASE}/${action}`, { method: "POST", body: { meta: { menuId: MENU_ID }, params } });
  } catch (e) {
    if (e instanceof TypeError) throw new Error(MEETING_NETWORK_ERROR, { cause: e });
    throw e;
  }
  return unwrapPayload(res);
}

function toRow(v: unknown): MeetingRow | null {
  if (!v || typeof v !== "object") return null;
  const r = v as Record<string, unknown>;
  const id = Number(r.id);
  if (!Number.isFinite(id) || id <= 0) return null;
  return { id, title: String(r.title ?? ""), status: String(r.status ?? ""), createdAt: String(r.createdAt ?? "") };
}

export async function fetchMeetings(): Promise<MeetingList> {
  const r = await call("meetings", {});
  const rows = (Array.isArray(r.list) ? r.list : []).map(toRow).filter((x): x is MeetingRow => x !== null);
  return { rows, disabled: r.disabled === true, unavailable: r.unavailable === true, stale: r.stale === true };
}

export async function fetchMeetingSummary(id: number): Promise<MeetingSummary> {
  const r = await call("meetingSummary", { meetingId: id });
  return {
    id,
    markdown: typeof r.markdown === "string" ? r.markdown : "",
    summaryType: typeof r.summaryType === "string" ? r.summaryType : null,
    empty: r.empty === true,
    notFound: r.notFound === true,
    unavailable: r.unavailable === true,
    stale: r.stale === true,
    disabled: r.disabled === true,
  };
}

/** 또박또박 상태 → 목록에 붙일 짧은 이름. 완료는 붙이지 않는다. */
export function meetingStatusLabel(status: string): string | null {
  switch (status) {
    case "completed":
      return null;
    case "recording":
      return "녹음 중";
    case "transcribing":
      return "전사 중";
    case "summarizing":
      return "요약 중";
    case "failed":
      return "실패";
    default:
      return status ? status : null;
  }
}
