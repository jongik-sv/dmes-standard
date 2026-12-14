"use client";

/**
 * 화면 길잡이 — 이동 한계와 「흐름도가 화면 밖에 있습니다」 안내. ReactFlow 의 자식으로 그린다.
 * shared `react-flow` 의 `ViewportGuard` 를 룰 세트 편집기 문구·클래스 접두 `rsf` 로 쓴다(화면 리팩토링 2026-12 R2 — 예전 사본을 걷어 냄).
 * 그룹 틀(`rsfGroup`)은 화면 밖 판정에서 빼고 이동 한계에는 넣는다. 동작·문구·data-testid(`flow-lost`·`flow-lost-fit`)는 예전과 같다.
 */
import { ViewportGuard as SharedViewportGuard } from "@dk-oasis/shared/react-flow";

const IGNORE_TYPES: readonly string[] = ["rsfGroup"];

export interface ViewportGuardProps {
  /** [흐름도로 돌아가기] — 화면 맞춤. */
  onFit: () => void;
  /** 안내에 적을 화면 맞춤 단축키 글(플랫폼별). */
  fitKeyLabel: string;
}

export function ViewportGuard({ onFit, fitKeyLabel }: ViewportGuardProps) {
  return (
    <SharedViewportGuard
      onFit={onFit}
      fitKeyLabel={fitKeyLabel}
      ignoreNodeTypes={IGNORE_TYPES}
      lostText="흐름도가 화면 밖에 있습니다."
      fitText="흐름도로 돌아가기"
      classPrefix="rsf"
    />
  );
}
