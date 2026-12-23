"use client";

/**
 * 따라 하기 강조 층 — 업무 도메인과 무관한 범용 부품(Part B §18).
 * 화면 전체를 어둡게 하고 대상 요소 여러 개만 밝게 뚫어 테두리를 그린다. 남길 요소(예: 옆 도우미 칸)는 테두리 없이 밝게 둔다.
 *
 * - `open` 이 false 거나 찾은 대상이 없으면 아무것도 그리지 않는다. 그릴 때는 `document.body` 로 포털한다.
 * - 비모달이다. 층 전체가 `pointer-events: none` 이라 어두운 곳을 포함해 화면을 그대로 조작할 수 있다.
 * - 대상은 `getTargets` 로 받는다. 0.3초마다·스크롤·창 크기가 바뀔 때 다시 불러 늦게 나타나거나 움직인 요소를 따라간다.
 * - 한 장의 SVG 마스크로 그린다. 구멍이 겹쳐도 어두워지지 않는다(그림자로 그리면 구멍끼리 서로를 덮는다).
 * - 처음 둘러보기(말풍선)는 `tour` 부품이다. 이 부품은 말풍선 없이 강조만 한다.
 */
import { useCallback, useEffect, useId, useLayoutEffect, useState } from "react";
import { createPortal } from "react-dom";

import { Button } from "../form";
import { mergeStacked, sameHoles, spotlightHoles, type SpotlightRect, type SpotlightViewport } from "./spotlight-model";

/** 기본 층 높이. 화면 머리·사이드바 위, 처음 둘러보기(9100)와 공용 Modal(9999) 아래. */
export const GUIDE_SPOTLIGHT_Z_INDEX = 9050;
const REFRESH_MS = 300;
const RADIUS = 6;

type MaybeElement = Element | null | undefined;

/** 화면 아래 가운데 진행 막대 — 진행 글과 끝내기 단추. */
export interface GuideSpotlightBar {
  /** 예: 「새 용어 등록」 따라 하기 · 3 / 8단계 */
  text: string;
  /** 끝내기 단추 글(기본 「그만하기」). */
  exitLabel?: string;
  onExit: () => void;
}

export interface GuideSpotlightProps {
  /** 어둡게 하고 강조하는 층을 그린다. 진행 막대(bar)는 이 값과 상관없이 보인다. */
  open: boolean;
  /** 밝게 강조할 요소. 못 찾은 것은 null 로 두면 된다. */
  getTargets: () => readonly MaybeElement[];
  /** 어둡게 하지 않을 요소(테두리 없음). */
  getKeep?: () => readonly MaybeElement[];
  /** 요소 둘레 여백(px, 기본 4). */
  padding?: number;
  zIndex?: number;
  testId?: string;
  /** 진행 막대. 주면 `open` 이 false 일 때도(다른 탭을 보는 동안) 늘 보여 언제든 끝낼 수 있게 한다. */
  bar?: GuideSpotlightBar;
}

const rectOf = (el: MaybeElement): SpotlightRect | null => {
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return { left: r.left, top: r.top, width: r.width, height: r.height };
};

const viewportNow = (): SpotlightViewport => ({ width: window.innerWidth, height: window.innerHeight });

function SpotlightLayer({ getTargets, getKeep, padding = 4, zIndex = GUIDE_SPOTLIGHT_Z_INDEX, testId = "guide-spotlight" }: Omit<GuideSpotlightProps, "open">) {
  const maskId = `cm-spot-${useId().replace(/[^A-Za-z0-9_-]/g, "")}`;
  const [viewport, setViewport] = useState<SpotlightViewport>(viewportNow);
  const [targets, setTargets] = useState<SpotlightRect[]>([]);
  const [keep, setKeep] = useState<SpotlightRect[]>([]);

  const refresh = useCallback(() => {
    const vp = viewportNow();
    setViewport((p) => (p.width === vp.width && p.height === vp.height ? p : vp));
    const read = (list: readonly MaybeElement[]) =>
      spotlightHoles(
        list.map(rectOf).filter((r): r is SpotlightRect => !!r),
        padding,
        vp,
      );
    const t = mergeStacked(read(getTargets()));
    const k = getKeep ? spotlightHoles(getKeep().map(rectOf).filter((r): r is SpotlightRect => !!r), 0, vp) : [];
    setTargets((p) => (sameHoles(p, t) ? p : t));
    setKeep((p) => (sameHoles(p, k) ? p : k));
  }, [getTargets, getKeep, padding]);

  useLayoutEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => {
    const timer = setInterval(refresh, REFRESH_MS);
    window.addEventListener("resize", refresh);
    window.addEventListener("scroll", refresh, true);
    return () => {
      clearInterval(timer);
      window.removeEventListener("resize", refresh);
      window.removeEventListener("scroll", refresh, true);
    };
  }, [refresh]);

  if (targets.length === 0) return null;
  const { width, height } = viewport;
  return createPortal(
    <div data-testid={testId} aria-hidden="true" style={{ position: "fixed", inset: 0, zIndex, pointerEvents: "none" }}>
      <svg width={width} height={height} style={{ position: "absolute", inset: 0, display: "block" }}>
        <defs>
          <mask id={maskId}>
            <rect x={0} y={0} width={width} height={height} fill="white" />
            {[...targets, ...keep].map((h, i) => (
              <rect key={i} x={h.left} y={h.top} width={h.width} height={h.height} rx={RADIUS} fill="black" />
            ))}
          </mask>
        </defs>
        <rect x={0} y={0} width={width} height={height} fill="rgba(0,0,0,0.45)" mask={`url(#${maskId})`} />
        {targets.map((h, i) => (
          <g key={i} data-spot="ring">
            <rect x={h.left - 3} y={h.top - 3} width={h.width + 6} height={h.height + 6} rx={RADIUS + 3} fill="none" stroke="var(--color-primary, #228be6)" strokeOpacity={0.3} strokeWidth={6} />
            <rect x={h.left} y={h.top} width={h.width} height={h.height} rx={RADIUS} fill="none" stroke="var(--color-primary, #228be6)" strokeWidth={2.5} />
          </g>
        ))}
      </svg>
    </div>,
    document.body,
  );
}

function SpotlightBar({ bar, zIndex, testId }: { bar: GuideSpotlightBar; zIndex: number; testId: string }) {
  return createPortal(
    <div
      role="status"
      data-testid={`${testId}-bar`}
      style={{
        position: "fixed",
        left: "50%",
        bottom: 24,
        transform: "translateX(-50%)",
        zIndex,
        display: "flex",
        alignItems: "center",
        gap: 12,
        maxWidth: "calc(100vw - 48px)",
        padding: "6px 6px 6px 16px",
        background: "var(--color-bg)",
        border: "1px solid var(--color-border)",
        borderRadius: 999,
        boxShadow: "var(--shadow-dropdown)",
        fontSize: "var(--font-size-sm)",
        color: "var(--color-text)",
      }}
    >
      <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{bar.text}</span>
      <Button size="sm" onClick={bar.onExit} data-testid={`${testId}-exit`} aiPress="never">
        {bar.exitLabel ?? "그만하기"}
      </Button>
    </div>,
    document.body,
  );
}

/** 열려 있는 동안만 층을 마운트한다. 진행 막대는 주면 늘 그린다. */
export function GuideSpotlight({ open, bar, ...rest }: GuideSpotlightProps) {
  if (typeof document === "undefined") return null;
  return (
    <>
      {open ? <SpotlightLayer {...rest} /> : null}
      {bar ? <SpotlightBar bar={bar} zIndex={(rest.zIndex ?? GUIDE_SPOTLIGHT_Z_INDEX) + 1} testId={rest.testId ?? "guide-spotlight"} /> : null}
    </>
  );
}
