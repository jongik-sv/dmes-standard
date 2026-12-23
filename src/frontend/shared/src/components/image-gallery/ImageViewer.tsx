"use client";

/**
 * 이미지 크게 보기 창 — 거의 전체 화면 크기의 `Modal` 안에 그림 한 장을 원본 크기로 연다.
 *
 * - 「원본 크기」는 이미지 1픽셀을 화면 1픽셀(CSS px)로 그린다. 창보다 크면 끌거나 스크롤해서 옮겨 본다.
 * - 「화면에 맞춤」은 그림 전체가 보이게 줄인다. 작은 그림을 키우지는 않는다.
 * - 그림을 누르면 두 보기가 바뀐다. 맞춤에서 누르면 누른 곳이 가운데로 온다.
 * - `onPrev`·`onNext` 를 주면 단추와 PageUp·PageDown 키로 앞뒤 그림을 본다. 보기 크기는 이어진다. ← → 키는 큰 그림을 옮긴다.
 * - `video` 를 주면 그림 대신 동영상을 재생한다.
 */
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { IconChevronLeft, IconChevronRight } from "@tabler/icons-react";
import { IconButton } from "../form/IconButton";
import { SegmentedControl } from "../form/SegmentedControl";
import { Modal } from "../modal";

export interface ImageViewerProps {
  open: boolean;
  /** 원본 그림 주소. 축소 이미지가 아니라 원본 주소를 준다. */
  src?: string | null;
  /** 창 제목이자 그림 설명(alt). */
  title?: string;
  onClose: () => void;
  /** 동영상 주소. 주면 `src`(대표 장면) 대신 재생한다. */
  video?: string;
  /** 앞뒤 그림으로 옮긴다. 더 없으면 비운다. */
  onPrev?: () => void;
  onNext?: () => void;
  /** 몇 번째 그림인지(`3 / 9`). */
  position?: string;
  testId?: string;
}

type ViewMode = "full" | "fit";

const MODES = [
  { value: "full", label: "원본 크기" },
  { value: "fit", label: "화면에 맞춤" },
];
/** 이 거리(px)보다 적게 움직이면 끌기가 아니라 누름으로 본다. */
const CLICK_SLOP = 4;
const CENTER = { x: 0.5, y: 0.5 };

const STYLE_HREF = "cm-image-viewer";
export const IMAGE_VIEWER_CSS = `
.cm-modal.cm-imgv { --modal-size: 96vw; height: 92dvh; max-height: 92dvh; }
.cm-modal-body.cm-imgv-body { padding: 0; overflow: hidden; }
.cm-imgv-frame { outline: none; flex: 1; min-height: 0; display: flex; flex-direction: column; }
.cm-imgv-bar { display: flex; align-items: center; gap: var(--spacing-sm); flex-shrink: 0; padding: var(--spacing-xs) var(--spacing-sm); border-bottom: 1px solid var(--color-border-light); background: var(--color-bg-light); font-size: var(--font-size-sm); color: var(--color-text-muted); }
.cm-imgv-nav { display: inline-flex; align-items: center; gap: var(--spacing-xs); margin-left: auto; font-variant-numeric: tabular-nums; }
.cm-imgv-body video { flex: 1; min-height: 0; width: 100%; background: var(--color-text); }
.cm-imgv-scroll { flex: 1; min-height: 0; display: flex; overflow: auto; overscroll-behavior: contain; background: var(--color-bg-light); cursor: grab; touch-action: none; }
.cm-imgv-scroll[data-mode="fit"] { overflow: hidden; cursor: zoom-in; }
.cm-imgv-scroll[data-dragging="true"] { cursor: grabbing; user-select: none; }
.cm-imgv-scroll:focus-visible { outline: 2px solid var(--color-focus); outline-offset: -2px; }
.cm-imgv-scroll img { display: block; flex: none; margin: auto; max-width: none; }
.cm-imgv-scroll[data-mode="fit"] img { max-width: 100%; max-height: 100%; object-fit: contain; }
.cm-imgv-error { margin: auto; font-size: var(--font-size-sm); color: var(--color-text-muted); }
`;

/** 원본 크기로 볼지. 앞뒤 그림으로 옮겨도 이어지도록 창이 쥔다. */
interface ModeState {
  mode: ViewMode;
  setMode: (next: ViewMode) => void;
}

function ImageBody({ src, title, testId, mode, setMode, nav }: { src: string; title: string; testId: string; nav: ReactNode } & ModeState) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; left: number; top: number; moved: boolean } | null>(null);
  /** 원본 크기로 바꿀 때 가운데에 둘 곳(그림 안 비율). */
  const focus = useRef(CENTER);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [failed, setFailed] = useState(false);
  const [dragging, setDragging] = useState(false);
  // 앞뒤 그림으로 옮길 때 칸을 새로 만들지 않는다. 새로 만들면 키보드 초점이 사라져 다음 PageDown 이 듣지 않는다.
  const [shownSrc, setShownSrc] = useState(src);
  if (src !== shownSrc) {
    setShownSrc(src);
    setSize(null);
    setFailed(false);
    focus.current = CENTER;
  }

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el || !size || mode !== "full") return;
    el.scrollLeft = focus.current.x * size.w - el.clientWidth / 2;
    el.scrollTop = focus.current.y * size.h - el.clientHeight / 2;
  }, [mode, size]);

  const changeMode = (next: ViewMode, at = CENTER) => {
    focus.current = at;
    setMode(next);
  };

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    const el = scrollRef.current;
    if (!el || e.button !== 0) return;
    // 스크롤바를 누른 것은 끌기로 다루지 않는다(스크롤바는 clientWidth·clientHeight 바깥).
    const r = el.getBoundingClientRect();
    if (e.clientX - r.left >= el.clientWidth || e.clientY - r.top >= el.clientHeight) return;
    drag.current = { x: e.clientX, y: e.clientY, left: el.scrollLeft, top: el.scrollTop, moved: false };
    el.setPointerCapture?.(e.pointerId);
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    const el = scrollRef.current;
    if (!d || !el) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.moved && Math.hypot(dx, dy) < CLICK_SLOP) return;
    if (!d.moved) {
      d.moved = true;
      setDragging(true);
    }
    el.scrollLeft = d.left - dx;
    el.scrollTop = d.top - dy;
  };
  const endDrag = () => {
    drag.current = null;
    setDragging(false);
  };
  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    const pressed = drag.current !== null && !drag.current.moved;
    endDrag();
    const img = scrollRef.current?.querySelector("img");
    if (!pressed || !img) return;
    const r = img.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width;
    const y = (e.clientY - r.top) / r.height;
    if (!(x >= 0 && x <= 1 && y >= 0 && y <= 1)) return;
    if (mode === "fit") changeMode("full", { x, y });
    else changeMode("fit");
  };

  return (
    <>
      <div className="cm-imgv-bar">
        <SegmentedControl value={mode} onChange={(v) => changeMode(v as ViewMode)} options={MODES} ariaLabel="보기 크기" />
        <span aria-live="polite" data-testid={`${testId}-size`}>{size ? `원본 ${size.w.toLocaleString()} × ${size.h.toLocaleString()}` : ""}</span>
        {nav}
      </div>
      <div
        ref={scrollRef}
        className="cm-imgv-scroll"
        data-mode={mode}
        data-dragging={dragging}
        data-testid={testId}
        tabIndex={0}
        // 창을 열면 닫기 단추가 아니라 여기서 시작한다. PageDown 과 화살표 키가 바로 듣는다.
        data-autofocus
        role="group"
        aria-label="이미지. 끌거나 화살표 키로 옮깁니다."
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={endDrag}
      >
        {failed ? (
          <p className="cm-imgv-error">이미지를 불러오지 못했습니다.</p>
        ) : (
          <img
            key={src}
            src={src}
            alt={title}
            draggable={false}
            onLoad={(e) => setSize({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
            onError={() => setFailed(true)}
          />
        )}
      </div>
    </>
  );
}

export function ImageViewer({
  open, src, title = "이미지 크게 보기", onClose, video, onPrev, onNext, position, testId = "image-viewer",
}: ImageViewerProps) {
  const [mode, setMode] = useState<ViewMode>("full");
  // 창을 다시 열면 늘 원본 크기에서 시작한다.
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setMode("full");
  }

  // 사진과 동영상 사이를 옮기면 보던 칸이 사라지고, 끝 그림에서는 누른 단추가 꺼진다. 키가 계속 듣도록 틀이 초점을 받는다.
  const frameRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const at = document.activeElement;
    if (open && (at === document.body || at?.matches(":disabled"))) frameRef.current?.focus();
  }, [open, src]);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const go = e.key === "PageDown" ? onNext : e.key === "PageUp" ? onPrev : undefined;
    if (!go) return;
    e.preventDefault();
    go();
  };
  const nav =
    onPrev || onNext || position ? (
      <span className="cm-imgv-nav">
        <IconButton icon={<IconChevronLeft size={16} />} label="이전 이미지(PageUp)" disabled={!onPrev} onClick={() => onPrev?.()} data-testid={`${testId}-prev`} />
        <span data-testid={`${testId}-position`}>{position}</span>
        <IconButton icon={<IconChevronRight size={16} />} label="다음 이미지(PageDown)" disabled={!onNext} onClick={() => onNext?.()} data-testid={`${testId}-next`} />
      </span>
    ) : null;
  return (
    <>
      <style href={STYLE_HREF} precedence="default">
        {IMAGE_VIEWER_CSS}
      </style>
      <Modal
        open={open && Boolean(src)}
        title={title}
        size="xl"
        className="cm-imgv"
        bodyClassName="cm-imgv-body"
        resizeStorageKey="cm-modal-box:image-viewer"
        closeOnClickOutside
        onClose={onClose}
      >
        {src ? (
          <div ref={frameRef} className="cm-imgv-frame" tabIndex={-1} data-autofocus={video ? true : undefined} onKeyDown={onKeyDown}>
            {video ? (
              <>
                {nav ? <div className="cm-imgv-bar">{nav}</div> : null}
                <video key={video} src={video} poster={src} controls autoPlay aria-label={title} data-testid={`${testId}-video`} />
              </>
            ) : (
              <ImageBody src={src} title={title} testId={testId} mode={mode} setMode={setMode} nav={nav} />
            )}
          </div>
        ) : null}
      </Modal>
    </>
  );
}
