"use client";

/**
 * 탭 ③ 등록 대상 그리드의 칸 부품 — 설명(모르는 낱말 표시)·사전 컬럼·등록 판정(추천 [적용])·결과. 값과 동작은 MapTab 이 넘긴다.
 */
import type { CSSProperties } from "react";

import { GridBadge } from "@dk-oasis/shared/grid";
import { Button } from "@dk-oasis/shared/form";

import { dictRefText, mapStatText, type DescSegment, type DictRef } from "./MapHelpers";

import type { Gate, GateKind, MapSuggestion, RowResult, TargetRow } from "./MapTypes";

/** 「새 논리명」 칸 — 탭 ① 에서 사람이 정해 담은 이름이면 「사람 지정 이름」 배지를 붙인다. */
export function MapNameCell({ logical, regName }: { logical: string; regName: boolean }) {
  return (
    <span style={{ display: "inline-flex", gap: 4, alignItems: "center" }}>
      <span>{logical}</span>
      {regName ? <GridBadge label="사람 지정 이름" bg="var(--color-primary-soft)" color="var(--color-primary)" /> : null}
    </span>
  );
}

const ROW: CSSProperties = { display: "flex", flexWrap: "wrap", gap: 4, alignItems: "center", lineHeight: 1.4 };
const COL: CSSProperties = { display: "flex", flexDirection: "column", gap: 2, alignItems: "flex-start", lineHeight: 1.4, padding: "2px 0" };
const MUTED: CSSProperties = { fontSize: "var(--font-size-sm)", color: "var(--color-text-secondary)" };

/** 용어 사전에 없는 낱말 — 사용자 요청(12-21) 색: 주황 글자·주황 점선 밑줄. */
export const UNKNOWN_WORD_STYLE: CSSProperties = {
  color: "#a63c06",
  borderBottom: "1px dashed #e8590c",
  paddingBottom: 1,
};

export const UNKNOWN_WORD_TIP = "용어 사전에 없음";

/** 설명(다듬음) — 용어 사전에 없는 낱말을 표시한다. */
export function MapDescCell({ segments }: { segments: readonly DescSegment[] }) {
  return (
    <span data-testid="lgc-target-desc">
      {segments.map((s, i) =>
        s.unknown ? (
          <span key={i} style={UNKNOWN_WORD_STYLE} title={UNKNOWN_WORD_TIP} data-unknown="true">
            {s.text}
          </span>
        ) : (
          <span key={i}>{s.text}</span>
        ),
      )}
    </span>
  );
}

/** 사전 컬럼 칸 — 고른 컬럼(「사람 지정」 + [X]) · 같은 물리명 컬럼(「같은 물리명」) · 없으면 [찾기]. */
export function MapDictCell({
  dict,
  by,
  canClear,
  canFind,
  onClear,
  onFind,
}: {
  dict: DictRef | null;
  by: "pick" | "same" | null;
  canClear: boolean;
  canFind: boolean;
  onClear: () => void;
  onFind: () => void;
}) {
  if (dict && by) {
    return (
      <span style={ROW} data-testid="lgc-target-dict">
        <GridBadge label={dictRefText(dict)} bg="var(--color-primary-soft)" color="var(--color-primary)" />
        <span style={MUTED}>{by === "pick" ? "사람 지정" : "같은 물리명"}</span>
        {by === "pick" && canClear ? (
          <Button size="mini" onClick={onClear} aria-label="고른 사전 컬럼 지우기" aiPress="never">
            X
          </Button>
        ) : null}
      </span>
    );
  }
  return (
    <Button size="mini" onClick={onFind} disabled={!canFind} data-testid="lgc-target-find">
      찾기
    </Button>
  );
}

const GATE_TONE: Record<GateKind, { bg: string; color: string }> = {
  lock: { bg: "var(--color-success-soft)", color: "var(--color-success)" },
  pick: { bg: "var(--color-primary-soft)", color: "var(--color-primary)" },
  dict: { bg: "var(--color-primary-soft)", color: "var(--color-primary)" },
  unk: { bg: "var(--color-warning-soft)", color: "var(--color-warning)" },
  new: { bg: "var(--color-bg-subtle, #f1f3f5)", color: "var(--color-text)" },
};

/** 등록 판정 칸 — 판정 배지, 미등록이면 아래에 「추천 …」 [적용]. */
export function MapGateCell({
  gate,
  suggestion,
  canApply,
  onApply,
}: {
  gate: Gate;
  suggestion: MapSuggestion | null;
  canApply: boolean;
  onApply: () => void;
}) {
  const tone = GATE_TONE[gate.kind];
  return (
    <span style={COL} data-testid="lgc-target-gate">
      <GridBadge label={gate.label} bg={tone.bg} color={tone.color} strong />
      {suggestion ? (
        <span style={{ ...ROW, ...MUTED }} data-testid="lgc-target-sug">
          추천 {suggestion.text}
          <Button size="mini" onClick={onApply} disabled={!canApply} aiPress="never">
            적용
          </Button>
        </span>
      ) : null}
    </span>
  );
}

/** 결과 칸 — 마지막 일괄 등록 결과, 없으면 지금 맵핑 상태(맵핑한 사전 컬럼 이름을 곁에). */
export function MapResultCell({ result, row }: { result: RowResult | undefined; row: TargetRow }) {
  const target = row.mapColName || row.mapColPhys ? dictRefText({ columnName: row.mapColName, physName: row.mapColPhys ?? "" }) : "";
  if (result) {
    return (
      <span style={COL} data-testid="lgc-target-result" title={result.text}>
        <span style={{ fontSize: "var(--font-size-sm)", fontWeight: 700, color: result.ok ? "var(--color-success)" : "var(--color-danger)", whiteSpace: "normal" }}>
          {result.text}
        </span>
        {result.ok && target ? <span style={MUTED}>{target}</span> : null}
      </span>
    );
  }
  const stat = mapStatText(row.mapStat);
  if (!stat) return null;
  return (
    <span style={COL} data-testid="lgc-target-result">
      <span style={MUTED}>{stat}</span>
      {target ? <span style={MUTED}>{target}</span> : null}
    </span>
  );
}
