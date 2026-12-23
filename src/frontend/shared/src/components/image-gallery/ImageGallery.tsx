"use client";

/**
 * 이미지 목록(축소 그림 격자)과 큰 그림 한 장 — 업무 도메인과 무관하다.
 *
 * - `ImageGallery` 는 제어형이다. 고른 항목(`selectedId`)을 부모가 쥐고, 누르면 `onSelect(id)` 를 부른다.
 * - 칸 수는 놓인 폭과 `minItemWidth` 로 정해진다. 높이는 내용만큼이므로 스크롤은 바깥 틀(`PanelFrame` 등)이 맡는다.
 * - 스타일은 컴포넌트가 직접 넣는다(Part B §18-3). 색·간격은 공통 토큰만 쓴다.
 */
import type { ReactNode } from "react";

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
}

export interface ImageGalleryProps {
  items: readonly ImageGalleryItem[];
  selectedId?: string | null;
  onSelect: (id: string) => void;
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
  testId?: string;
}

const STYLE_HREF = "cm-image-gallery";
export const IMAGE_GALLERY_CSS = `
.cm-imgg { list-style: none; margin: 0; padding: var(--spacing-sm); display: grid; gap: var(--spacing-sm); }
.cm-imgg-item { box-sizing: border-box; display: flex; flex-direction: column; width: 100%; height: 100%; padding: 0; overflow: hidden; border: 1px solid var(--color-border-light); border-radius: var(--radius-md); background: var(--color-bg); color: var(--color-text); font: inherit; text-align: left; cursor: pointer; }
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
.cm-imgp { box-sizing: border-box; display: flex; align-items: center; justify-content: center; flex-shrink: 0; width: 100%; border: 1px solid var(--color-border-light); background: var(--color-bg-light); }
.cm-imgp img { display: block; max-width: 100%; max-height: 100%; object-fit: contain; }
`;

function ImageGalleryStyle() {
  return (
    <style href={STYLE_HREF} precedence="default">
      {IMAGE_GALLERY_CSS}
    </style>
  );
}

export function ImageGallery({
  items, selectedId = null, onSelect, minItemWidth = 160, emptyMessage = "이미지가 없습니다.", "aria-label": ariaLabel, testId = "image-gallery",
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
                data-testid={`${testId}-item-${item.id}`}
                onClick={() => onSelect(item.id)}
              >
                <span className="cm-imgg-pic">
                  <img src={item.src} alt={item.title} loading="lazy" draggable={false} />
                  {item.badge ? <span className="cm-imgg-badge">{item.badge}</span> : null}
                </span>
                <span className="cm-imgg-text">
                  <span className="cm-imgg-title" title={item.title}>{item.title}</span>
                  {item.caption ? <span className="cm-imgg-caption">{item.caption}</span> : null}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/** 큰 그림 한 장. 비율을 지키며 상자 안에 맞춘다. */
export function ImagePreview({
  src, alt = "", height = 320, emptyMessage = "이미지를 선택하세요.", testId = "image-preview",
}: ImagePreviewProps) {
  return (
    <>
      <ImageGalleryStyle />
      <div className="cm-imgp" style={{ height }} data-testid={testId}>
        {src ? <img src={src} alt={alt} /> : <p className="cm-imgg-empty">{emptyMessage}</p>}
      </div>
    </>
  );
}
