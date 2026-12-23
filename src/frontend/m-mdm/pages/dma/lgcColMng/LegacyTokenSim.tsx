"use client";

/**
 * 「선택한 컬럼」 의 「용어 분해 · 낱말별 유사도(KURE)」 칸(시안 1-B, B-011).
 * 칩은 분해 낱말과 점수를 보인다(등록 낱말 = 맞춘 용어 유사도, 미등록 낱말 = 「→ 1위 이름 점수」). 칩을 누르면 아래 표에 비슷한 용어 상위 10개가 나온다(5줄 높이, 나머지는 스크롤).
 * 진하게(「같은 뜻 후보」)·흐리게 기준은 모델마다 달라 응답의 `scoreGuide` 를 쓴다(KURE-v1 0.80·0.65). 인코더가 꺼져 있으면 한 줄 안내만, `tokenSim` 이 실패해도 칩은 그대로 보인다.
 * 미등록 낱말을 고르면 [용어 대상으로](candAdd, 이미 용어 대상이면 없음)·[용어 대상 탭에서 보기] 단추가 나온다.
 */
import { memo, useEffect, useMemo, useState, type CSSProperties } from "react";

import { Badge, Button } from "@dk-oasis/shared/form";
import { scoreGuideOf } from "@/score-guide";

import { candStatLabel, tokenChip } from "./helpers";
import { ENCODER_OFF_MESSAGE, SIM_FAIL_MESSAGE, chipScoreText, isConfirmedCand, isOpenCand, isUnregistered, mergeSim, simHeadText, simRows, simTone, type SimTone } from "./LegacyJudge";
import { UNKNOWN_WORD_COLOR, UNKNOWN_WORD_LINE } from "./LegacyMarks";
import type { SplitToken, TokenSimResult } from "./types";

export interface LegacyTokenSimProps {
  tokens: readonly SplitToken[];
  /** 역분해(설명 없음) 가안이면 표시. */
  reverse: boolean;
  /** 낱말별 유사도 — 받기 전·실패면 null. */
  sim: TokenSimResult | null;
  simFailed: boolean;
  /** 낱말(대문자) → 용어 대상 상태. */
  candStats: ReadonlyMap<string, string>;
  canCandAdd: boolean;
  busy: boolean;
  onCandAdd: (words: string[]) => void;
  onOpenCand: (word: string) => void;
}

const ROW_GAP = { display: "flex", flexWrap: "wrap", gap: "var(--spacing-xs)", alignItems: "center" } as const;
const MUTED: CSSProperties = { color: "var(--color-text-secondary)", fontSize: "var(--font-size-sm)" };
const MONO: CSSProperties = { fontFamily: "var(--font-family-mono)" };
const BOX: CSSProperties = {
  padding: "6px 10px",
  borderRadius: "var(--radius-sm, 6px)",
  background: "var(--color-bg-header)",
  border: "1px solid var(--color-border-light)",
  display: "flex",
  flexDirection: "column",
  gap: 6,
};
const TABLE: CSSProperties = { width: "100%", borderCollapse: "separate", borderSpacing: 0, fontSize: "var(--font-size-sm)" };
const SIM_ROW_HEIGHT = 26;
/** 머리줄 + 5줄 높이. 나머지 줄은 안에서 스크롤한다. */
const SIM_SCROLL: CSSProperties = { maxHeight: 6 * SIM_ROW_HEIGHT, overflowY: "auto" };
const TH: CSSProperties = {
  textAlign: "left",
  height: SIM_ROW_HEIGHT,
  boxSizing: "border-box",
  padding: "3px 6px",
  fontWeight: 600,
  position: "sticky",
  top: 0,
  background: "var(--color-bg-header)",
  boxShadow: "inset 0 -1px 0 var(--color-border)",
};
const TD: CSSProperties = { height: SIM_ROW_HEIGHT, boxSizing: "border-box", padding: "3px 6px", borderBottom: "1px solid var(--color-border-light)" };

const TONE_STYLE: Record<SimTone, CSSProperties> = {
  strong: { fontWeight: 700 },
  normal: {},
  dim: { opacity: 0.55 },
};

/** 칩 모양 — 등록 낱말은 옅은 파랑, 별칭은 테두리 파랑, 미등록 낱말은 주의 색 점선. */
function chipStyle(status: string, unknown: boolean, selected: boolean): CSSProperties {
  const base: CSSProperties = {
    font: "inherit",
    fontSize: "var(--font-size-sm)",
    borderRadius: "var(--radius-sm, 6px)",
    padding: "3px 8px",
    cursor: "pointer",
    display: "inline-flex",
    gap: 4,
    alignItems: "baseline",
    boxShadow: selected ? "0 0 0 2px var(--color-primary)" : undefined,
  };
  if (unknown) return { ...base, background: "var(--color-warning-soft)", color: UNKNOWN_WORD_COLOR, border: `1px dashed ${UNKNOWN_WORD_LINE}` };
  if (status === "SYNONYM") return { ...base, background: "var(--color-bg)", color: "var(--color-primary)", border: "1px solid var(--color-primary)" };
  return { ...base, background: "var(--color-primary-soft)", color: "var(--color-primary)", border: "1px solid transparent" };
}

export const LegacyTokenSim = memo(function LegacyTokenSim({ tokens, reverse, sim, simFailed, candStats, canCandAdd, busy, onCandAdd, onOpenCand }: LegacyTokenSimProps) {
  const merged = useMemo(() => mergeSim(tokens, sim), [tokens, sim]);
  const firstUnknown = merged.findIndex((t) => isUnregistered(t));
  const [sel, setSel] = useState(Math.max(0, firstUnknown));
  useEffect(() => {
    setSel(Math.max(0, merged.findIndex((t) => isUnregistered(t))));
  }, [merged]);

  const cur = merged[sel] ?? merged[0];
  const encoderOff = sim != null && sim.encoderEnabled === false;
  const guide = useMemo(() => scoreGuideOf(sim?.scoreGuide), [sim]);
  const rows = cur?.sim ? simRows(cur.sim, guide) : [];
  const curUnknown = cur ? isUnregistered(cur) : false;

  return (
    <>
      <div style={ROW_GAP} data-testid="lgc-detail-chips">
        {reverse ? <Badge label="설명 없음 · 기존 물리명 역분해" tone="neutral" /> : null}
        {merged.map((t, i) => {
          const chip = tokenChip(t);
          const unknown = isUnregistered(t);
          const score = t.sim && !encoderOff ? chipScoreText(t.sim) : "";
          const cand = t.sim?.candStat ? candStatLabel(t.sim.candStat) : "";
          return (
            <button
              key={`${t.seq}-${t.surface}`}
              type="button"
              style={chipStyle(t.status, unknown, i === sel)}
              title={unknown ? "용어 사전에 없음" : (t.termName ?? undefined)}
              aria-pressed={i === sel}
              onClick={() => setSel(i)}
            >
              <span>{t.surface}</span>
              {chip.abbr ? <span style={MONO}> {chip.abbr}</span> : null}
              {score ? <span style={{ fontSize: "var(--font-size-xs, 11px)", ...(unknown ? {} : TONE_STYLE[simTone(t.sim?.matchScore, guide)]) }}> {score}</span> : null}
              {cand ? <span style={{ fontSize: "var(--font-size-xs, 11px)" }}> · {cand}</span> : null}
            </button>
          );
        })}
        {tokens.length === 0 && !reverse ? <span style={MUTED}>용어 대조 전입니다.</span> : null}
      </div>

      {cur ? (
        <div style={BOX} data-testid="lgc-detail-sim">
          <div style={MUTED}>
            낱말 <strong style={{ color: "var(--color-text)" }}>「{cur.surface}」</strong> — {simHeadText({ status: cur.status, matchScore: cur.sim?.matchScore ?? null, termName: cur.termName }, isConfirmedCand(candStats, cur.surface))}
          </div>
          {encoderOff ? (
            <div style={MUTED} data-testid="lgc-detail-sim-off">
              {ENCODER_OFF_MESSAGE}
            </div>
          ) : simFailed ? (
            <div style={MUTED}>{SIM_FAIL_MESSAGE}</div>
          ) : rows.length > 0 ? (
            // key — 다른 낱말을 고르면 스크롤을 맨 위로
            <div key={sel} style={SIM_SCROLL} tabIndex={0} role="group" aria-label="비슷한 용어 표" data-testid="lgc-detail-sim-scroll">
              <table style={TABLE} data-testid="lgc-detail-sim-table">
                <thead>
                  <tr>
                    <th style={{ ...TH, width: "10%" }}>순위</th>
                    <th style={{ ...TH, width: "32%" }}>비슷한 용어</th>
                    <th style={{ ...TH, width: "22%" }}>약어</th>
                    <th style={{ ...TH, width: "16%" }}>유사도</th>
                    <th style={{ ...TH, width: "20%" }} aria-label="비고" />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.rank}>
                      <td style={TD}>{r.rank}</td>
                      <td style={{ ...TD, ...TONE_STYLE[r.tone] }}>{r.name}</td>
                      <td style={{ ...TD, ...MONO }}>{r.abbr}</td>
                      <td style={{ ...TD, ...TONE_STYLE[r.tone] }}>{r.score}</td>
                      <td style={{ ...TD, ...MUTED }}>{r.tag}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : sim ? (
            <div style={MUTED}>비슷한 용어가 없습니다.</div>
          ) : null}
          {!encoderOff && rows.length > 0 ? (
            <div style={MUTED}>{`${guide.wordSame.toFixed(2)} 이상 진하게 · ${guide.wordNear.toFixed(2)} 미만 흐리게. `}점수는 용어 관리 「2차 의미」와 같은 계산{sim?.model ? ` · 모델 ${sim.model}` : ""}</div>
          ) : null}
          {curUnknown ? (
            <div style={ROW_GAP}>
              {isOpenCand(candStats, cur.surface) ? null : (
                <Button size="sm" onClick={() => onCandAdd([cur.surface])} disabled={!canCandAdd || busy} aiPress="never">
                  용어 대상으로
                </Button>
              )}
              <Button size="sm" onClick={() => onOpenCand(cur.surface)}>
                용어 대상 탭에서 보기
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}
    </>
  );
});
