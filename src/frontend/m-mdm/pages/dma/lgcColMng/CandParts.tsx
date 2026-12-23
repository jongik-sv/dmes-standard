"use client";

/**
 * 탭 ② 의 작은 부품 — 용어 대상 상태 표지, KURE 점수 글, KURE 행 [별칭으로 등록]·[등록 취소] 칸.
 * KURE 열 정의는 모듈 상수라 처리 함수를 문맥(`KureActionContext`)으로 넘긴다.
 */
import { createContext, memo, useContext } from "react";

import { Badge, Button } from "@dk-oasis/shared/form";

import { CAND_STAT_BADGE, CAND_TAB_LABEL, type CandStatKey } from "./CandTypes";
import { isStatKey } from "./CandHelpers";

export function CandStatBadge({ stat }: { stat: CandStatKey | string | null | undefined }) {
  if (!isStatKey(stat)) return stat ? <Badge label={String(stat)} tone="neutral" /> : null;
  const spec = CAND_STAT_BADGE[stat];
  return <Badge label={CAND_TAB_LABEL[stat]} tone={spec.tone} variant={spec.variant} />;
}

/** 점수 표시 — 소수 셋째 자리. 없으면 빈 글. */
export function kureScoreText(score: number | null | undefined): string {
  return typeof score === "number" && Number.isFinite(score) ? score.toFixed(3) : "";
}

export interface KureActionValue {
  /** [별칭으로 등록] 으로 이미 넣은 용어 ID. 그 행에만 [등록 취소] 가 보인다. */
  aliasTermId: number | null;
  /** [별칭으로 등록] 으로 이미 대표로 둔 확인함 대상 ID(등록 전 용어). 그 행에만 [등록 취소] 가 보인다. */
  aliasCandId?: number | null;
  /** 별칭 등록 권한·상태 — 거짓이면 [별칭으로 등록] 이 막힌다. */
  canAlias: boolean;
  /** 등록 취소 권한. */
  canCancel: boolean;
  busy: boolean;
  onAlias: (termId: number) => void;
  /** 확인함 대상 행 [별칭으로 등록] — 사전은 그대로, 대상만 그 대상의 별칭(확인함)으로. */
  onAliasCand?: (candId: number) => void;
  onCancel: () => void;
}

const NONE: KureActionValue = { aliasTermId: null, canAlias: false, canCancel: false, busy: true, onAlias: () => {}, onCancel: () => {} };

export const KureActionContext = createContext<KureActionValue>(NONE);

/** KURE 행 끝 칸(GB-101·GB-102). 확인함 대상 행은 `candId` 로 받는다(등록 전 용어, 2026-12-22). */
export const KureActCell = memo(function KureActCell({ termId, candId }: { termId: number | null; candId?: number | null }) {
  const ctx = useContext(KureActionContext);
  const linked = ctx.aliasTermId !== null || (ctx.aliasCandId ?? null) !== null;
  if (termId == null && candId != null) {
    if (ctx.aliasCandId === candId) {
      return (
        <Button size="mini" variant="primary" disabled={ctx.busy || !ctx.canCancel} onClick={ctx.onCancel} data-testid={`lgc-cand-alias-cancel-cand-${candId}`}>
          등록 취소
        </Button>
      );
    }
    return (
      <Button
        size="mini"
        aiPress="confirm"
        disabled={ctx.busy || !ctx.canAlias || linked || !ctx.onAliasCand}
        onClick={() => ctx.onAliasCand?.(candId)}
        data-testid={`lgc-cand-alias-cand-${candId}`}
      >
        별칭으로 등록
      </Button>
    );
  }
  if (termId == null) return null;
  if (ctx.aliasTermId === termId) {
    return (
      <Button size="mini" variant="primary" disabled={ctx.busy || !ctx.canCancel} onClick={ctx.onCancel} data-testid={`lgc-cand-alias-cancel-${termId}`}>
        등록 취소
      </Button>
    );
  }
  return (
    <Button
      size="mini"
      aiPress="confirm"
      disabled={ctx.busy || !ctx.canAlias || linked}
      onClick={() => ctx.onAlias(termId)}
      data-testid={`lgc-cand-alias-${termId}`}
    >
      별칭으로 등록
    </Button>
  );
});
