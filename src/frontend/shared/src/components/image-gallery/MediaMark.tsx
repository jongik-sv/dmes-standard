"use client";

/** 동영상의 대표 장면 위에 겹치는 표시(재생 그림과 길이). 사진과 구별하는 데만 쓴다. */
import { IconPlayerPlayFilled } from "@tabler/icons-react";

export const MEDIA_MARK_CSS = `
.cm-media-mark { position: absolute; top: 4px; right: 4px; display: inline-flex; align-items: center; gap: 3px; padding: 1px 5px; border-radius: var(--radius-sm); font-size: var(--font-size-xs); line-height: 1.5; font-variant-numeric: tabular-nums; color: var(--color-bg); background: color-mix(in srgb, var(--color-text) 78%, transparent); }
`;

export function MediaMark({ duration }: { duration?: string }) {
  return (
    <span className="cm-media-mark">
      <IconPlayerPlayFilled size={10} aria-hidden="true" />
      {duration ?? "동영상"}
    </span>
  );
}
