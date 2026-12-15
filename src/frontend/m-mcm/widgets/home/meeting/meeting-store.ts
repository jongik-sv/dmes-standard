/**
 * 최근 회의 위젯 저장소 — 공지 위젯(notice-store.ts)과 같은 구독형(useSyncExternalStore). 위젯은 한 칸만 둔다(multiple: false).
 * 요청 순번으로 늦게 온 이전 응답을 버린다. 요약은 회의 번호별로 받아 두고 다시 고르면 요청하지 않는다.
 * TODO(②안): 사용자별 회의로 바뀌면 로그인 사용자가 바뀔 때 저장소를 비운다(지금은 모두 같은 목록).
 */
import { useSyncExternalStore } from "react";

import { fetchMeetingSummary, fetchMeetings } from "./api";
import type { MeetingListState, MeetingSummaryState } from "./MeetingCard";

export interface MeetingStoreState {
  list: MeetingListState;
  selectedId: number | null;
  summaries: Record<number, MeetingSummaryState>;
}

let state: MeetingStoreState = { list: { status: "loading" }, selectedId: null, summaries: {} };
let seq = 0;
const listeners = new Set<() => void>();

const errorText = (e: unknown) => (e instanceof Error && e.message ? e.message : "회의 정보를 불러오지 못했습니다.");

function set(next: Partial<MeetingStoreState>) {
  state = { ...state, ...next };
  for (const l of listeners) l();
}

export function reloadMeetings(): Promise<void> {
  const mine = ++seq;
  set({ list: state.list.status === "ok" ? state.list : { status: "loading" }, summaries: {} });
  return fetchMeetings().then(
    (r) => {
      if (mine !== seq) return;
      const keep = r.rows.some((x) => x.id === state.selectedId) ? state.selectedId : (r.rows[0]?.id ?? null);
      set({ list: { status: "ok", ...r }, selectedId: keep });
      loadSummary(keep);
    },
    (e) => {
      if (mine !== seq) return;
      set({ list: { status: "error", message: errorText(e) } });
    },
  );
}

/** 고른 회의의 요약. 이미 받았거나 받는 중이면 하지 않는다(실패했거나 force 면 다시). */
export function loadSummary(id: number | null, force = false): void {
  if (id == null) return;
  const cur = state.summaries[id];
  if (!force && cur && cur.status !== "error") return;
  set({ summaries: { ...state.summaries, [id]: { status: "loading" } } });
  const mine = seq;
  fetchMeetingSummary(id).then(
    (s) => {
      if (mine !== seq) return;
      set({ summaries: { ...state.summaries, [id]: { status: "ok", ...s } } });
    },
    (e) => {
      if (mine !== seq) return;
      set({ summaries: { ...state.summaries, [id]: { status: "error", message: errorText(e) } } });
    },
  );
}

export function selectMeeting(id: number): void {
  set({ selectedId: id });
  loadSummary(id);
}

/** 시험용 — 저장소를 처음 상태로. */
export function resetMeetingStore(): void {
  seq++;
  state = { list: { status: "loading" }, selectedId: null, summaries: {} };
}

function subscribe(l: () => void): () => void {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

const getState = () => state;

export function useMeetingStore(): MeetingStoreState {
  return useSyncExternalStore(subscribe, getState, getState);
}
