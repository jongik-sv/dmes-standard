"use client";

/**
 * 이미지 목록(축소 그림 격자)과 큰 그림 한 장 — 업무 도메인과 무관하다.
 *
 * - `ImageGallery` 는 제어형이다. 고른 항목(`selectedId`)을 부모가 쥐고, 누르면 `onSelect(id)` 를 부른다.
 * - 칸 수는 놓인 폭과 `minItemWidth` 로 정해진다. 높이는 내용만큼이므로 스크롤은 바깥 틀(`PanelFrame` 등)이 맡는다.
 * - 스타일은 컴포넌트가 직접 넣는다(Part B §18-3). 색·간격은 공통 토큰만 쓴다.
 */
import type { ReactNode } from "react";
import { IconChevronLeft, IconChevronRight, IconMaximize } from "@tabler/icons-react";
import { MEDIA_MARK_CSS, MediaMark } from "./MediaMark";

export interface ImageGalleryItem {
  id: string;
  /** 그림 주소. 목록에서는 축소 이미지 주소를 준다. */
  src: string;
  /** 그림 아래 굵은 글이자 그림 설명(alt). */
  title: string;
  /** 제목 아래 흐린 글. */
  caption?: ReactNode;
  /** 그림 왼쪽 위에 겹쳐 보일 표시(`Badge` 등). */
  badge?: ReactNode;
  /** `video` 면 재생 표시가 겹친다. `src` 는 대표 장면 그림이다. */
  kind?: "image" | "video";
  /** 동영상 길이(`0:12`). */
  duration?: string;
}

export interface ImageGalleryProps {
  items: readonly ImageGalleryItem[];
  selectedId?: string | null;
  onSelect: (id: string) => void;
  /** 칸을 두 번 눌렀을 때. 보통 `ImageViewer` 를 연다. */
  onOpen?: (id: string) => void;
  /** 주면 칸마다 체크 상자가 붙어 여러 장을 고를 수 있다. 칸을 누르는 것(`onSelect`)과 따로 움직인다. */
  checkedIds?: ReadonlySet<string>;
  onCheck?: (id: string, checked: boolean) => void;
  /** 한 칸의 최소 폭(px). */
  minItemWidth?: number;
  emptyMessage?: string;
  "aria-label"?: string;
  testId?: string;
}

export interface ImagePreviewProps {
  /** 그림 주소. 비면 `emptyMessage` 를 보인다. */
  src?: string | null;
  alt?: string;
  height?: number;
  emptyMessage?: string;
  /** 주면 그림이 단추가 된다. 보통 `ImageViewer` 를 연다. */
  onOpen?: () => void;
  /** 동영상 주소. 주면 그림 대신 재생 칸을 보이고 `src` 는 재생 전 장면이 된다. */
  video?: string;
  /** 주면 양옆에 이전·다음 단추가 붙는다. 더 없으면 비운다. */
  onPrev?: () => void;
  onNext?: () => void;
  testId?: string;
}

const STYLE_HREF = "cm-image-gallery";
export const IMAGE_GALLERY_CSS = `
.cm-imgg { list-style: none; margin: 0; padding: var(--spacing-sm); display: grid; gap: var(--spacing-sm); }
.cm-imgg-item { box-sizing: border-box; display: flex; flex-direction: column; width: 100%; height: 100%; padding: 0; overflow: hidden; border: 1px solid var(--color-border-light); border-radius: var(--radius-md); background: var(--color-bg); color: var(--color-text); font: inherit; text-align: left; cursor: pointer; }
.cm-imgg > li { position: relative; }
.cm-imgg-check { position: absolute; top: 0; right: 0; display: flex; padding: var(--spacing-xs); cursor: pointer; }
.cm-imgg-check input { width: 18px; height: 18px; margin: 0; accent-color: var(--color-primary); cursor: pointer; }
.cm-imgg-item[data-checked="true"] { border-color: var(--color-primary); background: var(--color-primary-soft); }
.cm-imgg-item:hover { border-color: var(--color-border-hover); background: var(--color-bg-hover); }
.cm-imgg-item:focus-visible { outline: 2px solid var(--color-focus); outline-offset: 1px; }
.cm-imgg-item[aria-pressed="true"] { border-color: var(--color-primary); background: var(--color-primary-soft); }
.cm-imgg-pic { position: relative; display: block; aspect-ratio: 4 / 3; overflow: hidden; background: var(--color-bg-light); }
.cm-imgg-pic img { display: block; width: 100%; height: 100%; object-fit: cover; }
.cm-imgg-badge { position: absolute; top: var(--spacing-xs); left: var(--spacing-xs); }
.cm-imgg-text { display: block; min-width: 0; padding: var(--spacing-xs) var(--spacing-sm); }
.cm-imgg-title, .cm-imgg-caption { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cm-imgg-title { font-size: var(--font-size-sm); font-weight: 600; }
.cm-imgg-caption { font-size: var(--font-size-xs); color: var(--color-text-muted); }
.cm-imgg-empty { margin: 0; padding: var(--spacing-xl); text-align: center; font-size: var(--font-size-sm); color: var(--color-text-muted); }
.cm-imgp { position: relative; box-sizing: border-box; display: flex; align-items: center; justify-content: center; flex-shrink: 0; width: 100%; border: 1px solid var(--color-border-light); background: var(--color-bg-light); }
.cm-imgp video { display: block; width: 100%; height: 100%; }
.cm-imgp-nav { position: absolute; top: 50%; display: inline-flex; align-items: center; justify-content: center; width: 32px; height: 44px; margin-top: -22px; padding: 0; border: 0; border-radius: var(--radius-sm); color: var(--color-bg); background: color-mix(in srgb, var(--color-text) 55%, transparent); cursor: pointer; }
.cm-imgp-nav:hover { background: color-mix(in srgb, var(--color-text) 80%, transparent); }
.cm-imgp-nav:focus-visible { outline: 2px solid var(--color-focus); outline-offset: 1px; }
.cm-imgp-nav[data-side="prev"] { left: var(--spacing-xs); }
.cm-imgp-nav[data-side="next"] { right: var(--spacing-xs); }
.cm-imgp img { display: block; max-width: 100%; max-height: 100%; object-fit: contain; }
.cm-imgp-open { position: relative; display: flex; align-items: center; justify-content: center; width: 100%; height: 100%; padding: 0; border: 0; background: none; color: var(--color-text); font: inherit; cursor: zoom-in; }
.cm-imgp-open:focus-visible { outline: 2px solid var(--color-focus); outline-offset: -2px; }
.cm-imgp-hint { position: absolute; top: var(--spacing-xs); right: var(--spacing-xs); display: inline-flex; align-items: center; gap: 4px; padding: 2px var(--spacing-xs); border: 1px solid var(--color-border-light); border-radius: var(--radius-md); background: var(--color-bg); font-size: var(--font-size-xs); }
`;

function ImageGalleryStyle() {
  return (
    <>
      <style href="cm-media-mark" precedence="default">{MEDIA_MARK_CSS}</style>
      <style href={STYLE_HREF} precedence="default">{IMAGE_GALLERY_CSS}</style>
    </>
  );
}

export function ImageGallery({
  items, selectedId = null, onSelect, onOpen, checkedIds, onCheck, minItemWidth = 160, emptyMessage = "이미지가 없습니다.", "aria-label": ariaLabel, testId = "image-gallery",
}: ImageGalleryProps) {
  return (
    <>
      <ImageGalleryStyle />
      {items.length === 0 ? (
        <p className="cm-imgg-empty" data-testid={`${testId}-empty`}>{emptyMessage}</p>
      ) : (
        <ul
          className="cm-imgg"
          aria-label={ariaLabel}
          data-testid={testId}
          style={{ gridTemplateColumns: `repeat(auto-fill, minmax(${minItemWidth}px, 1fr))` }}
        >
          {items.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                className="cm-imgg-item"
                aria-pressed={item.id === selectedId}
                data-checked={checkedIds?.has(item.id) || undefined}
                data-testid={`${testId}-item-${item.id}`}
                onClick={() => onSelect(item.id)}
                onDoubleClick={onOpen ? () => onOpen(item.id) : undefined}
              >
                <span className="cm-imgg-pic">
                  <img src={item.src} alt={item.title} loading="lazy" draggable={false} />
                  {item.badge ? <span className="cm-imgg-badge">{item.badge}</span> : null}
                  {item.kind === "video" ? <MediaMark duration={item.duration} /> : null}
                </span>
                <span className="cm-imgg-text">
                  <span className="cm-imgg-title" title={item.title}>{item.title}</span>
                  {item.caption ? <span className="cm-imgg-caption">{item.caption}</span> : null}
                </span>
              </button>
              {onCheck ? (
                <label className="cm-imgg-check">
                  <input
                    type="checkbox"
                    aria-label={`${item.title} 고르기`}
                    checked={checkedIds?.has(item.id) ?? false}
                    data-testid={`${testId}-check-${item.id}`}
                    onChange={(e) => onCheck(item.id, e.target.checked)}
                  />
                </label>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/** 큰 그림 한 장. 비율을 지키며 상자 안에 맞춘다. */
export function ImagePreview({
  src, alt = "", height = 320, emptyMessage = "이미지를 선택하세요.", onOpen, video, onPrev, onNext, testId = "image-preview",
}: ImagePreviewProps) {
  return (
    <>
      <ImageGalleryStyle />
      <div className="cm-imgp" style={{ height }} data-testid={testId}>
        {!src ? (
          <p className="cm-imgg-empty">{emptyMessage}</p>
        ) : video ? (
          // 다른 동영상을 고르면 재생하던 것이 멈추도록 새로 만든다.
          <video key={video} src={video} poster={src} controls preload="metadata" aria-label={alt} data-testid={`${testId}-video`} />
        ) : onOpen ? (
          <button type="button" className="cm-imgp-open" aria-label={`${alt} 원본 크기로 보기`.trim()} data-testid={`${testId}-open`} onClick={onOpen}>
            <img src={src} alt={alt} />
            <span className="cm-imgp-hint" aria-hidden="true">
              <IconMaximize size={14} /> 원본 크기
            </span>
          </button>
        ) : (
          <img src={src} alt={alt} />
        )}
        {onPrev ? (
          <button type="button" className="cm-imgp-nav" data-side="prev" aria-label="이전 이미지" data-testid={`${testId}-prev`} onClick={onPrev}>
            <IconChevronLeft size={20} />
          </button>
        ) : null}
        {onNext ? (
          <button type="button" className="cm-imgp-nav" data-side="next" aria-label="다음 이미지" data-testid={`${testId}-next`} onClick={onNext}>
            <IconChevronRight size={20} />
          </button>
        ) : null}
      </div>
    </>
  );
}
