"use client";

/**
 * 용어 대상 상세(A-CDETAIL, 기능설계서 §4.2). 시안 `TermMatch` 오른쪽 상자 순서대로 그린다.
 * 「낱말」 머리 → 항목 표(LLM 유추 / 확정 값(사람), D-101) → KURE 비슷한 용어(D-102) → 참고사항(D-103) → 근거(D-104)·검사(D-105) → 단추.
 * 서버(P2)가 없어 값은 비어 있고 단추는 모두 막혀 있다.
 */
import { memo } from "react";

import { DETAIL_LABEL_CELL, DETAIL_TABLE_STYLE, DETAIL_VALUE_CELL, PanelFrame } from "@dk-oasis/shared/layout";
import { AgDataGrid, type GridColumn } from "@dk-oasis/shared/grid";
import { Badge, Input, NoticeBox } from "@dk-oasis/shared/form";
import { MutedText } from "@dk-oasis/shared/card";
import { uiCols } from "@/ui-meta";

import { CandStatBadge, NextPhaseButton, kureScoreText } from "./CandParts";
import { CAND_FIELDS, KURE_STRONG_SCORE, type CandDetailView, type KureRow } from "./CandTypes";

const EMPTY_TEXT = "—";

const isStrong = (row: Record<string, unknown>) =>
  typeof row.score === "number" && row.score >= KURE_STRONG_SCORE && row.reason === "의미";

/** D-102 KURE 후보. 점수 0.65 이상(의미 일치)은 진하게, 행마다 [별칭으로 등록](GB-101). */
export const KURE_COLUMNS: GridColumn[] = uiCols([
  {
    key: "termName",
    header: "용어명",
    width: 2,
    minWidth: 100,
    render: (v, row) => (isStrong(row) ? <strong>{String(v ?? "")}</strong> : String(v ?? "")),
  },
  { key: "abbr", header: "약어", width: 1, minWidth: 70 },
  { key: "score", header: "점수", width: 1, minWidth: 60, align: "right", render: (v) => kureScoreText(v as number | null) },
  { key: "reason", header: "찾은 근거", width: 1, minWidth: 70 },
  {
    key: "act",
    header: "",
    width: 2,
    minWidth: 120,
    render: () => <NextPhaseButton label="별칭으로 등록" size="mini" />,
  },
], []);

const ROW = { display: "flex", flexWrap: "wrap", gap: "var(--spacing-xs)", alignItems: "baseline" } as const;
const SECTION = { display: "flex", flexDirection: "column", gap: "var(--spacing-xs)" } as const;
const BODY = { display: "flex", flexDirection: "column", gap: "var(--spacing-sm)", padding: "var(--spacing-sm)" } as const;

export interface CandDetailProps {
  /** 고른 용어 대상. 없으면 빈 상세. */
  view: CandDetailView | null;
  /** 탭 ① 분해 칩에서 넘어온 낱말 — 대상이 없어도 머리에 보인다. */
  focusWord: string | null;
  kure: KureRow[];
}

export const CandDetail = memo(function CandDetail({ view, focusWord, kure }: CandDetailProps) {
  const word = view?.word ?? focusWord;
  const edited = new Set(view?.edited ?? []);
  const metaText = `설명 ${view?.cmtCnt ?? EMPTY_TEXT}종 · ${view?.rowCnt ?? EMPTY_TEXT}행 · 유추 ${view?.inferredAt ?? EMPTY_TEXT}`;

  return (
    <PanelFrame
      testId="lgc-cand-detail-panel"
      title={
        <span style={ROW}>
          <span data-testid="lgc-cand-word">{word ? `「${word}」` : "「낱말」"}</span>
          <CandStatBadge stat={view?.candStat} />
          <MutedText>{metaText}</MutedText>
        </span>
      }
    >
      <div style={BODY}>
        {word ? null : <MutedText>왼쪽 목록에서 낱말을 고르면 상세가 보입니다.</MutedText>}

        {/* D-101 항목 표 */}
        <table style={DETAIL_TABLE_STYLE} data-testid="lgc-cand-detail">
          <thead>
            <tr>
              <th scope="col" style={DETAIL_LABEL_CELL}>항목</th>
              <th scope="col" style={DETAIL_LABEL_CELL}>LLM 유추</th>
              <th scope="col" style={DETAIL_LABEL_CELL}>확정 값(사람)</th>
            </tr>
          </thead>
          <tbody>
            {CAND_FIELDS.map((f) => (
              <tr key={f}>
                <th scope="row" style={DETAIL_LABEL_CELL}>{f}</th>
                <td style={DETAIL_VALUE_CELL}>{view?.ai?.[f] || EMPTY_TEXT}</td>
                <td style={DETAIL_VALUE_CELL}>
                  <div style={ROW}>
                    <div style={{ flex: 1, minWidth: 120 }}>
                      <Input value={view?.fixed?.[f] ?? ""} disabled aria-label={`${f} 확정 값`} />
                    </div>
                    {edited.has(f) ? <Badge label="사람 수정" tone="warning" /> : null}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        {/* D-102 KURE 후보 */}
        <section style={SECTION} data-testid="lgc-cand-kure">
          <div style={ROW}>
            <strong>KURE 비슷한 용어 → 바로 별칭 등록</strong>
            <MutedText>진하게 = 의미 점수 0.65 이상(기준 [0.65] 안) · 누르면 곧바로 그 용어의 별칭(ALIASES)에 저장</MutedText>
          </div>
          <AgDataGrid gridId="candKure" height="auto" columnSizing="fit" columns={KURE_COLUMNS} data={kure as unknown as Record<string, unknown>[]} rowKey="termId" />
        </section>

        {/* D-103 참고사항 */}
        <section style={SECTION} data-testid="lgc-cand-ref">
          <div style={ROW}>
            <strong>참고사항 — 냉연 표준 단어 사전(제미나이)</strong>
            <MutedText>약어는 가져오지 않음</MutedText>
          </div>
          <NoticeBox>{view?.refNote || "없음"}</NoticeBox>
        </section>

        {/* D-104 근거 · D-105 검사 */}
        <section style={SECTION} data-testid="lgc-cand-evidence">
          <strong>근거(유추 입력)</strong>
          <div>
            예시 설명·기존 컬럼명: <code>{view?.evidence || EMPTY_TEXT}</code>
          </div>
          <MutedText>비슷한 용어(임베딩) · llm-wiki 후보 · 약어 규칙도 함께 넣음</MutedText>
          <NoticeBox testId="lgc-cand-checks">
            <strong>검사</strong> {view?.checks || EMPTY_TEXT}
          </NoticeBox>
        </section>

        <div style={{ ...ROW, justifyContent: "flex-end" }} data-testid="lgc-cand-detail-buttons">
          <NextPhaseButton label="유추 다시" />
          <NextPhaseButton label="보류" />
          <NextPhaseButton label="반려(용어 아님)" />
          <NextPhaseButton label="유추 값 그대로 확인" />
          <NextPhaseButton label="확인 저장" variant="primary" />
        </div>
      </div>
    </PanelFrame>
  );
});
