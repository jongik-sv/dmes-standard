"use client";

/**
 * 그림 띠와 묶음 목록 — 업무 도메인과 무관하다.
 *
 * - `ImageStrip` 은 그림을 같은 높이로 늘어놓는다. 폭은 원본 비율(`width`·`height`)을 따르므로 세로 사진이 잘리지 않는다.
 * - `ImageGroupList` 는 묶음마다 한 줄이다. 왼쪽에 묶음 이름과 장수, 오른쪽에 그 묶음의 그림을 모두 펼친다.
 *   그림이 많은 묶음은 줄이 높아져 장수의 많고 적음이 한눈에 보인다.
 * - 고른 그림은 부모가 쥔다(제어형). 띠 안에서는 ← → 키로 옮긴다.
 */
import { useEffect, useRef, type KeyboardEvent, type ReactNode } from "react";
import { MediaMark, MEDIA_MARK_CSS } from "./MediaMark";

export interface ImageStripItem {
  id: string;
  /** 축소 이미지 주소. */
  src: string;
  /** 그림 설명(alt). */
  title: string;
  /** 원본 크기(px). 주면 그림이 오기 전에도 자리가 정해져 줄이 흔들리지 않는다. */
  width?: number;
  height?: number;
  /** 그림 아래쪽에 겹쳐 보일 짧은 글. */
  note?: string;
  kind?: "image" | "video";
  /** 동영상 길이(`0:12`). */
  duration?: string;
}

export interface ImageStripProps {
  items: readonly ImageStripItem[];
  selectedId?: string | null;
  onSelect: (id: string) => void;
  /** 그림을 두 번 눌렀을 때. 보통 `ImageViewer` 를 연다. */
  onOpen?: (id: string) => void;
  /** 그림 높이(px). */
  itemHeight?: number;
  /** 거짓이면 한 줄로 두고 옆으로 스크롤한다. */
  wrap?: boolean;
  /** 마지막 그림 뒤에 붙일 것(「더 보기」 단추 등). */
  after?: ReactNode;
  "aria-label"?: string;
  testId?: string;
}

export interface ImageGroup {
  id: string;
  title: string;
  /** 묶음 전체 장수. `items` 보다 많으면 「n장 더」 단추가 붙는다. */
  count: number;
  /** 장수 아래 흐린 글. */
  caption?: ReactNode;
  items: readonly ImageStripItem[];
}

export interface ImageGroupListProps {
  groups: readonly ImageGroup[];
  selectedId?: string | null;
  onSelect: (itemId: string, groupId: string) => void;
  onOpen?: (itemId: string, groupId: string) => void;
  /** 「n장 더」를 눌렀을 때. 부모가 그 묶음의 `items` 를 채운다. */
  onMore?: (groupId: string) => void;
  itemHeight?: number;
  emptyMessage?: ReactNode;
  "aria-label"?: string;
  testId?: string;
}

const MIN_RATIO = 0.56;
const MAX_RATIO = 2;
const DEFAULT_RATIO = 4 / 3;

/** 그림 칸의 가로:세로 비율. 너무 좁거나 넓은 그림은 잘라 보인다. */
export function stripRatio(width?: number, height?: number): number {
  if (!width || !height) return DEFAULT_RATIO;
  return Math.min(MAX_RATIO, Math.max(MIN_RATIO, width / height));
}

const STYLE_HREF = "cm-image-strip";
export const IMAGE_STRIP_CSS = `
.cm-imgs { list-style: none; display: flex; flex-wrap: wrap; gap: 6px; margin: 0; padding: 3px; }
.cm-imgs[data-wrap="false"] { flex-wrap: nowrap; overflow-x: auto; scrollbar-width: thin; }
.cm-imgs > li { flex: none; }
.cm-imgs-item { position: relative; display: block; box-sizing: border-box; height: 100%; padding: 0; overflow: hidden; border: 0; border-radius: var(--radius-sm); background: var(--color-bg-disabled); cursor: pointer; }
.cm-imgs-item img { display: block; width: 100%; height: 100%; object-fit: cover; }
.cm-imgs-item:hover { box-shadow: 0 0 0 1px var(--color-border-hover); }
.cm-imgs-item[aria-pressed="true"] { box-shadow: 0 0 0 1px var(--color-bg), 0 0 0 3px var(--color-primary); }
.cm-imgs-item:focus-visible { outline: 2px solid var(--color-focus); outline-offset: 3px; }
.cm-imgs-note { position: absolute; left: 0; right: 0; bottom: 0; padding: 10px 5px 2px; overflow: hidden; text-align: left; text-overflow: ellipsis; white-space: nowrap; font-size: var(--font-size-xs); line-height: 1.4; color: var(--color-bg); background: linear-gradient(transparent, color-mix(in srgb, var(--color-text) 78%, transparent)); }
.cm-imgs-more { box-sizing: border-box; height: 100%; padding: 0 var(--spacing-md); border: 1px dashed var(--color-border-medium); border-radius: var(--radius-sm); background: none; font: inherit; font-size: var(--font-size-sm); color: var(--color-text-secondary); cursor: pointer; }
.cm-imgs-more:hover { border-color: var(--color-primary); color: var(--color-primary); }
.cm-imgs-more:focus-visible { outline: 2px solid var(--color-focus); outline-offset: 1px; }
.cm-imgr { list-style: none; margin: 0; padding: 0; }
.cm-imgr-row { display: grid; grid-template-columns: 168px minmax(0, 1fr); align-items: start; border-bottom: 1px solid var(--color-border-light); }
.cm-imgr-row[data-selected="true"] { background: var(--color-primary-soft); }
.cm-imgr-head { display: block; box-sizing: border-box; width: 100%; padding: var(--spacing-md) var(--spacing-sm) var(--spacing-md) var(--spacing-lg); border: 0; background: none; font: inherit; text-align: left; color: var(--color-text); cursor: pointer; }
.cm-imgr-head:focus-visible { outline: 2px solid var(--color-focus); outline-offset: -2px; }
.cm-imgr-title { display: block; overflow-wrap: anywhere; font-size: var(--font-size-title); font-weight: 700; line-height: 1.3; font-variant-numeric: tabular-nums; }
.cm-imgr-head:hover .cm-imgr-title { color: var(--color-primary); }
.cm-imgr-count { display: block; margin-top: 2px; font-size: var(--font-size-md); font-variant-numeric: tabular-nums; color: var(--color-text-secondary); }
.cm-imgr-caption { display: block; margin-top: 2px; font-size: var(--font-size-xs); color: var(--color-text-muted); }
.cm-imgr-items { padding: 7px var(--spacing-sm) 7px 0; }
.cm-imgr-empty { padding: 48px var(--spacing-xl); text-align: center; font-size: var(--font-size-md); color: var(--color-text-muted); }
@media (max-width: 720px) {
  .cm-imgr-row { grid-template-columns: minmax(0, 1fr); }
  .cm-imgr-head { padding-bottom: 0; }
  .cm-imgr-items { padding-left: var(--spacing-sm); }
}
`;

function ImageStripStyle() {
  return (
    <>
      <style href="cm-media-mark" precedence="default">{MEDIA_MARK_CSS}</style>
      <style href={STYLE_HREF} precedence="default">{IMAGE_STRIP_CSS}</style>
    </>
  );
}

export function ImageStrip({
  items, selectedId = null, onSelect, onOpen, itemHeight = 88, wrap = true, after, "aria-label": ariaLabel, testId = "image-strip",
}: ImageStripProps) {
  const listRef = useRef<HTMLUListElement>(null);
  // 골라 둔 그림이 없으면 첫 그림만 Tab 으로 들어온다. 그림마다 Tab 을 누르지 않게 한다.
  const tabStop = items.some((i) => i.id === selectedId) ? selectedId : items[0]?.id;

  // 다른 곳(이전·다음 단추)에서 고른 그림도 띠 안에서 보이게 한다.
  useEffect(() => {
    if (wrap) return;
    listRef.current?.querySelector<HTMLElement>('[aria-pressed="true"]')?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [selectedId, wrap]);

  const move = (e: KeyboardEvent<HTMLUListElement>) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    const buttons = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>(".cm-imgs-item"));
    const next = buttons[buttons.indexOf(e.target as HTMLButtonElement) + step];
    if (!next) return;
    e.preventDefault();
    next.focus();
    next.click();
  };

  return (
    <>
      <ImageStripStyle />
      <ul ref={listRef} className="cm-imgs" data-wrap={wrap} aria-label={ariaLabel} data-testid={testId} onKeyDown={move}>
        {items.map((item) => (
          <li key={item.id} style={{ height: itemHeight }}>
            <button
              type="button"
              className="cm-imgs-item"
              style={{ width: Math.round(itemHeight * stripRatio(item.width, item.height)) }}
              aria-pressed={item.id === selectedId}
              tabIndex={item.id === tabStop ? 0 : -1}
              data-testid={`${testId}-item-${item.id}`}
              onClick={() => onSelect(item.id)}
              onDoubleClick={onOpen ? () => onOpen(item.id) : undefined}
            >
              <img src={item.src} alt={item.title} loading="lazy" draggable={false} />
              {item.kind === "video" ? <MediaMark duration={item.duration} /> : null}
              {item.note ? <span className="cm-imgs-note">{item.note}</span> : null}
            </button>
          </li>
        ))}
        {after ? <li style={{ height: itemHeight }}>{after}</li> : null}
      </ul>
    </>
  );
}

export function ImageGroupList({
  groups, selectedId = null, onSelect, onOpen, onMore, itemHeight = 88, emptyMessage = "이미지가 없습니다.", "aria-label": ariaLabel, testId = "image-group-list",
}: ImageGroupListProps) {
  if (groups.length === 0) {
    return (
      <>
        <ImageStripStyle />
        <div className="cm-imgr-empty" data-testid={`${testId}-empty`}>{emptyMessage}</div>
      </>
    );
  }
  return (
    <>
      <ImageStripStyle />
      <ul className="cm-imgr" aria-label={ariaLabel} data-testid={testId}>
        {groups.map((group) => {
          const rest = group.count - group.items.length;
          return (
            <li
              key={group.id}
              className="cm-imgr-row"
              data-selected={group.items.some((i) => i.id === selectedId)}
              data-testid={`${testId}-group-${group.id}`}
            >
              <button type="button" className="cm-imgr-head" onClick={() => group.items[0] && onSelect(group.items[0].id, group.id)}>
                <span className="cm-imgr-title">{group.title}</span>
                <span className="cm-imgr-count">{group.count.toLocaleString()}장</span>
                {group.caption ? <span className="cm-imgr-caption">{group.caption}</span> : null}
              </button>
              <div className="cm-imgr-items">
                <ImageStrip
                  aria-label={`${group.title} 이미지`}
                  items={group.items}
                  selectedId={selectedId}
                  itemHeight={itemHeight}
                  onSelect={(id) => onSelect(id, group.id)}
                  onOpen={onOpen ? (id) => onOpen(id, group.id) : undefined}
                  testId={`${testId}-strip-${group.id}`}
                  after={
                    rest > 0 && onMore ? (
                      <button type="button" className="cm-imgs-more" data-testid={`${testId}-more-${group.id}`} onClick={() => onMore(group.id)}>
                        {rest.toLocaleString()}장 더
                      </button>
                    ) : null
                  }
                />
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}
