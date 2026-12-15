"use client";

/**
 * 홈 공지사항 본문 — 제목 줄은 위젯 틀(WidgetFrame)이 그린다. 안에서 왼쪽 목록 / 오른쪽 본문 뷰어로 나누고 경계를 끌어 크기를 바꾼다
 * (ContentBody resizable, 크기는 사용자별로 "mcm.home.notice" 에 저장). 목록·본문은 각자 스크롤하므로
 * 고른 공지의 본문 길이가 홈 전체 배치를 움직이지 않는다.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { ContentBody, ContentPanel } from "@dk-oasis/shared/layout";
import { Badge, Button } from "@dk-oasis/shared/form";
import { WidgetHeaderActions, WidgetTitleExtra } from "@dk-oasis/shared/widget";
import { NoticeBodyView } from "@dk-oasis/shared/notice-body-view";
import { useMasterCode } from "@dk-oasis/shared/master-code";

import {
  NOTICE_CATEGORY_CODE,
  NOTICE_CATEGORY_LABEL,
  NOTICE_CATEGORY_TONE_ATTR,
  NOTICE_FORMAT_LABEL,
  NOTICE_LOAD_ERROR,
  NOTICE_MGMT_PAGE_ID,
  NOTICE_NARROW_HYSTERESIS,
  NOTICE_NARROW_WIDTH,
  NOTICE_SPLIT_STORAGE_KEY,
  noticeAuthor,
  noticeCategory,
  noticeCategoryTone,
  noticeFormat,
  noticeKey,
  openPortalTab,
  toDate,
  toLocalDate,
  toLocalDateTime,
  type NoticeBoardRow,
  type NoticeDetailState,
  type NoticeLoadState,
} from "./types";

export interface NoticeCardProps {
  state: NoticeLoadState;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onRetry: () => void;
  /** 고른 공지의 본문 조회 상태(목록은 본문 없이 온다). 아직 요청 전이면 undefined — 불러오는 중으로 보인다. */
  detail?: NoticeDetailState;
  onRetryDetail?: () => void;
  /** 공지사항 관리 메뉴 권한이 있으면 true — 그때만 "공지 관리 ›" 를 보인다. */
  canManage: boolean;
}

/** 분류 코드 → 이름(MDM 마스터코드 NOTICE_CTG). */
type CategoryLabelOf = (code: string) => string;
/** 분류 코드 → 「배지 색」 속성 값(MDM 마스터코드 NOTICE_CTG ATTR01). 받지 못하면 undefined. */
type CategoryToneAttrOf = (code: string) => string | undefined;

function CategoryBadge({ row, labelOf, toneAttrOf }: { row: NoticeBoardRow; labelOf: CategoryLabelOf; toneAttrOf: CategoryToneAttrOf }) {
  const cat = noticeCategory(row.NOTICE_CATEGORY);
  return <Badge tone={noticeCategoryTone(cat, toneAttrOf(cat))} label={labelOf(cat)} />;
}

function FormatBadge({ row }: { row: NoticeBoardRow }) {
  return (
    <Badge variant="outline" mono label={NOTICE_FORMAT_LABEL[noticeFormat(row.CONTENT_FORMAT)]} />
  );
}

function NoticeViewer({
  row,
  detail,
  onRetryDetail,
  categoryLabel,
  categoryToneAttr,
}: {
  row: NoticeBoardRow;
  detail?: NoticeDetailState;
  onRetryDetail?: () => void;
  categoryLabel: CategoryLabelOf;
  categoryToneAttr: CategoryToneAttrOf;
}) {
  const author = noticeAuthor(row);
  const createdAt = toLocalDateTime(row.C_AT);
  const period = [toDate(row.POST_START_DT), toDate(row.POST_END_DT)].filter(Boolean).join(" ~ ");
  return (
    <div className="mcm-home-viewer">
      <div className="mcm-home-viewer__head">
        <h4 className="mcm-home-viewer__title" data-testid="home-notice-viewer-title">
          {row.TITLE || "(제목 없음)"}
        </h4>
        <CategoryBadge row={row} labelOf={categoryLabel} toneAttrOf={categoryToneAttr} />
        <FormatBadge row={row} />
        {(author || createdAt) && (
          <span className="mcm-home-viewer__meta">
            {[author, createdAt].filter(Boolean).join(" · ")}
          </span>
        )}
        {period && <span className="mcm-home-viewer__meta">게시 {period}</span>}
      </div>
      {detail?.status === "error" ? (
        <div className="mcm-home-state mcm-home-state--error" role="alert" data-testid="home-notice-body-error">
          <span>{NOTICE_LOAD_ERROR}</span>
          {onRetryDetail && (
            <Button size="sm" onClick={onRetryDetail}>
              다시 시도
            </Button>
          )}
        </div>
      ) : detail?.status === "ok" ? (
        <NoticeBodyView
          value={detail.content ?? ""}
          format={noticeFormat(detail.format ?? row.CONTENT_FORMAT)}
          emptyText="내용이 없습니다."
          testId="home-notice-body"
        />
      ) : (
        <div className="mcm-home-state" data-testid="home-notice-body-loading">
          본문을 불러오는 중입니다.
        </div>
      )}
    </div>
  );
}

export function NoticeCard({
  state,
  selectedId,
  onSelect,
  onRetry,
  detail,
  onRetryDetail,
  canManage,
}: NoticeCardProps) {
  const viewerRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  // 카드 폭이 좁으면 목록·본문을 위아래로 쌓는다(가로 분할의 두 판 minSize 합이 폭보다 크면 본문이 잘린다).
  const [narrow, setNarrow] = useState(false);
  const rows = state.status === "ok" ? state.rows : [];
  const selected = rows.find((r) => noticeKey(r) === selectedId) ?? null;
  // 분류 이름·배지 색 — MDM 마스터코드 NOTICE_CTG 이름·ATTR01(받지 못하면 일반·점검·긴급, 색은 NOTICE_CATEGORY_TONE).
  const { labelOf: categoryLabel, attrOf } = useMasterCode("mcm", NOTICE_CATEGORY_CODE, { fallback: NOTICE_CATEGORY_LABEL });
  const categoryToneAttr = useCallback((code: string) => attrOf(code, NOTICE_CATEGORY_TONE_ATTR), [attrOf]);

  // 폭 0(아직 배치 전·숨김)은 알 수 없음으로 보고 가로를 유지한다. ResizeObserver 가 없는 환경은 처음 잰 폭만 쓴다.
  useLayoutEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth;
      if (w <= 0) return;
      // 경계 근처에서 방향이 오락가락하지 않게 돌아오는 폭에 여유를 둔다.
      setNarrow((prev) => (w < NOTICE_NARROW_WIDTH ? true : w >= NOTICE_NARROW_WIDTH + NOTICE_NARROW_HYSTERESIS ? false : prev));
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // 다른 공지를 고르면 본문을 맨 위부터 보인다.
  useEffect(() => {
    if (viewerRef.current) viewerRef.current.scrollTop = 0;
  }, [selectedId]);

  const onListKeyDown = (e: KeyboardEvent<HTMLUListElement>) => {
    const idx = rows.findIndex((r) => noticeKey(r) === selectedId);
    let next = -1;
    if (e.key === "ArrowDown") next = Math.min(rows.length - 1, idx + 1);
    else if (e.key === "ArrowUp") next = Math.max(0, idx - 1);
    else if (e.key === "Enter" || e.key === " ") {
      const li = (e.target as HTMLElement).closest<HTMLElement>("[data-notice-id]");
      if (li?.dataset.noticeId) {
        e.preventDefault();
        onSelect(li.dataset.noticeId);
      }
      return;
    } else return;
    e.preventDefault();
    if (next < 0 || !rows[next]) return;
    const id = noticeKey(rows[next]);
    onSelect(id);
    listRef.current?.querySelector<HTMLElement>(`[data-notice-id="${CSS.escape(id)}"]`)?.focus();
  };

  const subtitle =
    state.status === "ok"
      ? `게시 중 ${rows.length}건`
      : state.status === "loading"
        ? "불러오는 중…"
        : undefined;

  let body;
  if (state.status === "error") {
    body = (
      <div
        className="mcm-home-state mcm-home-state--error mcm-home-scroll"
        role="alert"
        data-testid="home-notice-error"
      >
        <span>{NOTICE_LOAD_ERROR}</span>
        <Button size="sm" onClick={onRetry}>
          다시 시도
        </Button>
      </div>
    );
  } else if (state.status === "loading") {
    body = <div className="mcm-home-state mcm-home-scroll">공지사항을 불러오는 중입니다.</div>;
  } else if (rows.length === 0) {
    body = <div className="mcm-home-state mcm-home-scroll">게시 중인 공지가 없습니다.</div>;
  } else {
    body = (
      <ContentBody
        key={narrow ? "column" : "row"}
        resizable
        direction={narrow ? "column" : "row"}
        storageKey={narrow ? `${NOTICE_SPLIT_STORAGE_KEY}.column` : NOTICE_SPLIT_STORAGE_KEY}
      >
        <ContentPanel key="list" flex={5} minSize={narrow ? 80 : 200}>
          <div className="mcm-home-scroll">
            <ul
              ref={listRef}
              className="mcm-home-nlist"
              role="listbox"
              aria-label="공지 목록"
              onKeyDown={onListKeyDown}
              data-testid="home-notice-list"
            >
              {rows.map((row) => {
                const id = noticeKey(row);
                const isSelected = id === selectedId;
                return (
                  <li
                    key={id}
                    className="mcm-home-nlist__item"
                    role="option"
                    aria-selected={isSelected}
                    tabIndex={isSelected ? 0 : -1}
                    data-notice-id={id}
                    onClick={() => onSelect(id)}
                  >
                    <CategoryBadge row={row} labelOf={categoryLabel} toneAttrOf={categoryToneAttr} />
                    <span className="mcm-home-nlist__title" title={row.TITLE}>
                      {row.TITLE}
                    </span>
                    <FormatBadge row={row} />
                    <span className="mcm-home-nlist__meta">
                      {row.PIN_YN === "Y" && <span className="mcm-home-nlist__pin">고정</span>}
                      {noticeAuthor(row) && <span>{noticeAuthor(row)}</span>}
                      <span>{toLocalDate(row.C_AT)}</span>
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        </ContentPanel>
        <ContentPanel key="viewer" flex={7} minSize={narrow ? 100 : 240}>
          <div className="mcm-home-scroll" ref={viewerRef} data-testid="home-notice-viewer">
            {selected ? (
              <NoticeViewer row={selected} detail={detail} onRetryDetail={onRetryDetail} categoryLabel={categoryLabel} categoryToneAttr={categoryToneAttr} />
            ) : (
              <div className="mcm-home-state">선택한 공지가 없습니다.</div>
            )}
          </div>
        </ContentPanel>
      </ContentBody>
    );
  }

  return (
    <div className="mcm-home-notice" data-testid="home-notice-card" ref={rootRef}>
      {subtitle && (
        <WidgetTitleExtra>
          <span className="mcm-home-sub">{subtitle}</span>
        </WidgetTitleExtra>
      )}
      {canManage && (
        <WidgetHeaderActions>
          <Button size="mini" onClick={() => openPortalTab(NOTICE_MGMT_PAGE_ID)}>
            공지 관리 ›
          </Button>
        </WidgetHeaderActions>
      )}
      {body}
    </div>
  );
}
