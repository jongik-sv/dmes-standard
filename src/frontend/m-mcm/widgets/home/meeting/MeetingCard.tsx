"use client";

/**
 * 최근 회의 본문 — 공지사항 위젯(NoticeCard)과 같은 배치: 왼쪽 회의 제목 목록 / 오른쪽 고른 회의의 요약(마크다운).
 * 경계를 끌어 크기를 바꾸고(사용자별 "mcm.home.meeting" 에 저장), 카드가 좁으면 위아래로 쌓는다.
 * 모양은 홈 공지 위젯의 클래스(home-styles.ts 의 .mcm-home-*)를 같이 쓴다.
 *
 * 시험판: 정해 둔 프로젝트의 회의만 보인다. TODO(②안) — 또박또박 협업자로 등록된 사용자만 그 회의를 보게(widget.meta.ts 주석).
 */
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { ContentBody, ContentPanel } from "@dk-oasis/shared/layout";
import { Badge, Button, IconButton } from "@dk-oasis/shared/form";
import { Modal } from "@dk-oasis/shared/modal";
import { WidgetTitleExtra } from "@dk-oasis/shared/widget";
import { MarkdownDocViewer, MarkdownView } from "@dk-oasis/shared/markdown-editor";
import { IconArrowsMaximize } from "@tabler/icons-react";

import { meetingStatusLabel, type MeetingList, type MeetingRow, type MeetingSummary } from "./api";

export const MEETING_SPLIT_STORAGE_KEY = "mcm.home.meeting";
/** 시험판 안내(제목 줄 툴팁). ②안: 또박또박에서 그 회의의 협업자로 등록된 사용자만 그 회의를 본다. */
export const MEETING_TRIAL_NOTE =
  "시험판: 정해 둔 프로젝트의 회의를 모든 사용자에게 똑같이 보입니다. 앞으로 또박또박에서 회의 협업자로 등록된 사용자만 그 회의를 보도록 바꿀 예정입니다.";
const NARROW_WIDTH = 480;
const NARROW_HYSTERESIS = 24;

export type MeetingListState = { status: "loading" } | { status: "error"; message: string } | ({ status: "ok" } & MeetingList);
export type MeetingSummaryState = { status: "loading" } | { status: "error"; message: string } | ({ status: "ok" } & MeetingSummary);

export interface MeetingCardProps {
  state: MeetingListState;
  selectedId: number | null;
  onSelect: (id: number) => void;
  onRetry: () => void;
  /** 고른 회의의 요약 상태. 아직 요청 전이면 undefined — 불러오는 중으로 보인다. */
  summary?: MeetingSummaryState;
  onRetrySummary: () => void;
}

function SummaryBody({ summary, onRetry }: { summary?: MeetingSummaryState; onRetry: () => void }) {
  if (!summary || summary.status === "loading") {
    return <div className="mcm-home-state" data-testid="home-meeting-summary-loading">요약을 불러오는 중입니다.</div>;
  }
  if (summary.status === "error" || summary.unavailable) {
    return (
      <div className="mcm-home-state mcm-home-state--error" role="alert" data-testid="home-meeting-summary-error">
        <span>{summary.status === "error" ? summary.message : "회의 서버에 연결하지 못했습니다."}</span>
        <Button size="sm" onClick={onRetry}>
          다시 시도
        </Button>
      </div>
    );
  }
  if (summary.notFound) return <div className="mcm-home-state">목록에 없는 회의입니다. 목록을 새로 고쳐 주세요.</div>;
  if (summary.empty) return <div className="mcm-home-state" data-testid="home-meeting-summary-empty">아직 요약이 없습니다.</div>;
  // 또박또박 요약에는 ```mermaid 도식(간트 차트·흐름도 등)이 들어 있어 도식으로 그린다(MarkdownView 기본).
  return <MarkdownView value={summary.markdown} testId="home-meeting-summary" />;
}

function MeetingViewer({ row, summary, onRetry }: { row: MeetingRow; summary?: MeetingSummaryState; onRetry: () => void }) {
  const status = meetingStatusLabel(row.status);
  const live = summary?.status === "ok" && summary.summaryType && summary.summaryType !== "final";
  // 크게 보기: 요약이 있을 때만. 모달 안은 목차(##·###)가 붙은 문서 보기로 그린다.
  const markdown = summary?.status === "ok" && !summary.empty && !summary.notFound && !summary.unavailable ? summary.markdown : "";
  const [large, setLarge] = useState(false);
  return (
    <div className="mcm-home-viewer">
      <div className="mcm-home-viewer__head">
        <h4 className="mcm-home-viewer__title" data-testid="home-meeting-viewer-title">
          {row.title || "(제목 없음)"}
        </h4>
        {status && <Badge tone="warning" label={status} />}
        {live && <Badge variant="outline" label="실시간 회의록" />}
        {summary?.status === "ok" && summary.stale && <Badge tone="neutral" label="지난 값" />}
        {row.createdAt && <span className="mcm-home-viewer__meta">{row.createdAt}</span>}
        <span className="mcm-home-viewer__meta">#{row.id}</span>
        {markdown && (
          <IconButton
            className="mcm-home-viewer__large"
            icon={<IconArrowsMaximize size={16} />}
            label="크게 보기"
            onClick={() => setLarge(true)}
            data-testid="home-meeting-large"
          />
        )}
      </div>
      <SummaryBody summary={summary} onRetry={onRetry} />
      {markdown && (
        <Modal
          open={large}
          title={row.title || "(제목 없음)"}
          size="xl"
          resizeStorageKey="mcm.home.meeting.large"
          closeOnClickOutside
          onClose={() => setLarge(false)}
          footer={<Button onClick={() => setLarge(false)}>닫기</Button>}
        >
          {/* 창 본문 바로 안의 문서 보기는 남는 높이를 채운다(크기를 바꾸면 따라 늘고 준다). */}
          <MarkdownDocViewer markdown={markdown} skipTitle ariaLabel="회의 요약" testId="home-meeting-doc" />
        </Modal>
      )}
    </div>
  );
}

export function MeetingCard({ state, selectedId, onSelect, onRetry, summary, onRetrySummary }: MeetingCardProps) {
  const viewerRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const [narrow, setNarrow] = useState(false);
  const rows = state.status === "ok" ? state.rows : [];
  const selected = rows.find((r) => r.id === selectedId) ?? null;

  useLayoutEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth;
      if (w <= 0) return;
      setNarrow((prev) => (w < NARROW_WIDTH ? true : w >= NARROW_WIDTH + NARROW_HYSTERESIS ? false : prev));
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (viewerRef.current) viewerRef.current.scrollTop = 0;
  }, [selectedId]);

  const onListKeyDown = (e: KeyboardEvent<HTMLUListElement>) => {
    const idx = rows.findIndex((r) => r.id === selectedId);
    let next = -1;
    if (e.key === "ArrowDown") next = Math.min(rows.length - 1, idx + 1);
    else if (e.key === "ArrowUp") next = Math.max(0, idx - 1);
    else if (e.key === "Enter" || e.key === " ") {
      const li = (e.target as HTMLElement).closest<HTMLElement>("[data-meeting-id]");
      if (li?.dataset.meetingId) {
        e.preventDefault();
        onSelect(Number(li.dataset.meetingId));
      }
      return;
    } else return;
    e.preventDefault();
    if (next < 0 || !rows[next]) return;
    const id = rows[next].id;
    onSelect(id);
    listRef.current?.querySelector<HTMLElement>(`[data-meeting-id="${id}"]`)?.focus();
  };

  const subtitle =
    state.status === "ok" && !state.disabled ? `최근 ${rows.length}건${state.stale ? " · 지난 값" : ""}` : state.status === "loading" ? "불러오는 중…" : undefined;

  let body;
  if (state.status === "error" || (state.status === "ok" && state.unavailable)) {
    body = (
      <div className="mcm-home-state mcm-home-state--error mcm-home-scroll" role="alert" data-testid="home-meeting-error">
        <span>{state.status === "error" ? state.message : "회의 서버에 연결하지 못했습니다."}</span>
        <Button size="sm" onClick={onRetry}>
          다시 시도
        </Button>
      </div>
    );
  } else if (state.status === "loading") {
    body = <div className="mcm-home-state mcm-home-scroll">회의 목록을 불러오는 중입니다.</div>;
  } else if (state.disabled) {
    body = (
      <div className="mcm-home-state mcm-home-scroll" data-testid="home-meeting-disabled">
        회의 서버 연결이 설정되지 않았습니다. IT 담당자에게 문의하세요.
      </div>
    );
  } else if (rows.length === 0) {
    body = <div className="mcm-home-state mcm-home-scroll">최근 회의가 없습니다.</div>;
  } else {
    body = (
      <ContentBody
        key={narrow ? "column" : "row"}
        resizable
        direction={narrow ? "column" : "row"}
        storageKey={narrow ? `${MEETING_SPLIT_STORAGE_KEY}.column` : MEETING_SPLIT_STORAGE_KEY}
      >
        <ContentPanel key="list" flex={5} minSize={narrow ? 80 : 200}>
          <div className="mcm-home-scroll">
            <ul
              ref={listRef}
              className="mcm-home-nlist"
              role="listbox"
              aria-label="회의 목록"
              onKeyDown={onListKeyDown}
              data-testid="home-meeting-list"
            >
              {rows.map((row) => {
                const isSelected = row.id === selectedId;
                const status = meetingStatusLabel(row.status);
                return (
                  <li
                    key={row.id}
                    className="mcm-home-nlist__item mcm-home-mlist__item"
                    role="option"
                    aria-selected={isSelected}
                    tabIndex={isSelected ? 0 : -1}
                    data-meeting-id={row.id}
                    onClick={() => onSelect(row.id)}
                  >
                    <span className="mcm-home-nlist__title" title={row.title}>
                      {row.title || "(제목 없음)"}
                    </span>
                    {status ? <Badge tone="warning" label={status} /> : null}
                    <span className="mcm-home-nlist__meta">
                      <span>{row.createdAt}</span>
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        </ContentPanel>
        <ContentPanel key="viewer" flex={7} minSize={narrow ? 100 : 240}>
          <div className="mcm-home-scroll" ref={viewerRef} data-testid="home-meeting-viewer">
            {selected ? (
              <MeetingViewer row={selected} summary={summary} onRetry={onRetrySummary} />
            ) : (
              <div className="mcm-home-state">선택한 회의가 없습니다.</div>
            )}
          </div>
        </ContentPanel>
      </ContentBody>
    );
  }

  return (
    <div className="mcm-home-notice mcm-home-meeting" data-testid="home-meeting-card" ref={rootRef}>
      <WidgetTitleExtra>
        {subtitle && <span className="mcm-home-sub">{subtitle}</span>}
        {/* TODO(②안) — 시험판 표시. 협업자 기준으로 바꾸면 이 줄을 없앤다(widget.meta.ts 주석). */}
        <span className="mcm-home-sub" title={MEETING_TRIAL_NOTE} data-testid="home-meeting-trial">
          · 시험판(협업자 기준으로 바꿀 예정)
        </span>
      </WidgetTitleExtra>
      {body}
    </div>
  );
}
