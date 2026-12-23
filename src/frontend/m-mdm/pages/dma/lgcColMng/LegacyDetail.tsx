"use client";

/**
 * 「선택한 컬럼」 카드(A-DETAIL, 시안 1-B) — 화면 오른쪽 위. 대표 설명 묶음(`view.rep`, 행 수가 가장 많은 설명)을 보인다.
 * 차례: 머리 줄(테이블 수·대표 설명·타입·등록 대상) → 용어 분해 · 낱말별 유사도(KURE) → 등록 판정 → 맵핑(`mapPart`) → 설명 고치기.
 * 등록 판정은 화면이 `view`·`tokenSim`·`view.maps`·사전 찾기 결과로 만든 안내다(LegacyJudge `registerJudgement`). 이유 줄 단추는 부모가 처리한다.
 * 다듬은 설명 칸은 낱말을 한 칸씩 띄운 글로 시작한다(사람이 고친 설명이면 그 글, LegacyJudge `cleanDefault`). 저장(`editClean`)은 부모가 한다.
 */
import { memo, useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";

import { DETAIL_LABEL_CELL, DETAIL_TABLE_STYLE, DETAIL_VALUE_CELL, PanelFrame } from "@dk-oasis/shared/layout";
import { Badge, Button, Input, NoticeBox } from "@dk-oasis/shared/form";
import { scoreGuideOf } from "@/score-guide";

import { procStatBadge } from "./helpers";
import { useDictByPhys } from "./LegacyDictHook";
import {
  candStatMap,
  cleanDefault,
  embeddingFill,
  markWords,
  markedWordsOf,
  mergeSim,
  regTargetCell,
  regTargetHeadText,
  registerJudgement,
  type JudgeAction,
} from "./LegacyJudge";
import { MarkedText } from "./LegacyMarks";
import { LegacyCleanSuggest } from "./LegacyCleanSuggest";
import { LegacyTokenSim } from "./LegacyTokenSim";
import type { RegTarget, TokenSimResult, ViewResult } from "./types";

export interface LegacyDetailProps {
  view: ViewResult | null;
  /** 목록에서 고른 행의 등록 대상 표시(view 에는 없다). */
  regTarget?: RegTarget | null;
  /** 낱말별 유사도 — 받기 전·실패면 null. */
  sim: TokenSimResult | null;
  simFailed: boolean;
  /** 다듬은 설명 고치기 권한(`editClean`). */
  canEditClean: boolean;
  /** [LLM 띄어쓰기 제안](cleanSuggest, 조회 권한). 없으면 false. */
  canCleanSuggest?: boolean;
  /** 용어 대상으로 올리기 권한(`candAdd`). */
  canCandAdd: boolean;
  busy: boolean;
  /** revert=true 면 사람 수정을 풀고 자동 다듬기 값으로 되돌린다. */
  onSaveClean: (cleanCmt: string, revert: boolean) => void;
  /** [용어 대상으로] — 낱말을 용어 대상으로 올린다. */
  onCandAdd: (words: string[]) => void;
  /** [용어 대상 탭에서 보기] — 그 낱말을 고른 채 용어 대상 탭으로. */
  onOpenCand: (word: string) => void;
  /** 등록 판정 이유 줄 단추(추천으로 이름 고치기·이 사전 컬럼에 맵핑·사전 컬럼 찾기). */
  onJudgeAction: (action: JudgeAction) => void;
  /** 「맵핑」 칸 내용(LegacyMapPart). 기존 컬럼에 있는 컬럼명일 때만 준다. */
  mapPart?: ReactNode;
}

const ROW_GAP = { display: "flex", flexWrap: "wrap", gap: "var(--spacing-xs)", alignItems: "center" } as const;
const SECTIONS: CSSProperties = { display: "flex", flexDirection: "column", gap: "var(--spacing-md)" };
const SECTION: CSSProperties = { display: "flex", flexDirection: "column", gap: "var(--spacing-xs)", minWidth: 0 };
const RULED: CSSProperties = { ...SECTION, borderTop: "1px solid var(--color-border-light)", paddingTop: "var(--spacing-sm)" };
const HEADING: CSSProperties = { fontWeight: 700, fontSize: "var(--font-size-sm)", color: "var(--color-text-secondary)" };
const MUTED: CSSProperties = { color: "var(--color-text-secondary)", fontSize: "var(--font-size-sm)" };
const MONO: CSSProperties = { fontFamily: "var(--font-family-mono)" };

function Section({ title, children, testId, ruled }: { title: string; children: ReactNode; testId?: string; ruled?: boolean }) {
  return (
    <section style={ruled ? RULED : SECTION} data-testid={testId}>
      <div style={HEADING}>{title}</div>
      {children}
    </section>
  );
}

export const LegacyDetail = memo(function LegacyDetail({
  view,
  regTarget,
  sim,
  simFailed,
  canEditClean,
  canCleanSuggest = false,
  canCandAdd,
  busy,
  onSaveClean,
  onCandAdd,
  onOpenCand,
  onJudgeAction,
  mapPart,
}: LegacyDetailProps) {
  const rep = view?.found ? view.rep : undefined;
  const defaultClean = useMemo(() => cleanDefault(rep), [rep]);
  const [draft, setDraft] = useState("");
  useEffect(() => {
    setDraft(defaultClean);
  }, [defaultClean, rep]);

  const tokens = useMemo(() => rep?.split?.tokens ?? [], [rep]);
  const reverse = rep?.split?.mode === "REVERSE";
  const refs = view?.refs ?? [];
  const descs = view?.descs ?? [];
  const stat = view?.groupStat ? procStatBadge(view.groupStat) : null;
  const refSrc = refs.find((r) => r.srcName)?.srcName ?? "참고 사전";
  const title = view ? `선택한 컬럼 · ${view.columnName}` : "선택한 컬럼";

  // 등록 판정 재료 — 추천 이름(*** 를 1위 후보로)과, 그 이름·제안 이름이 사전에 있는지.
  const merged = useMemo(() => mergeSim(tokens, sim), [tokens, sim]);
  const fill = useMemo(() => (sim && sim.encoderEnabled ? embeddingFill(view?.suggest, merged, scoreGuideOf(sim.scoreGuide)) : null), [merged, sim, view?.suggest]);
  const fillDict = useDictByPhys(fill?.phys);
  const suggestDict = useDictByPhys(view?.suggest?.dictColId != null ? view.suggest.phys : null);
  const judge = useMemo(
    () =>
      view?.found
        ? registerJudgement({
            columnName: view.columnName,
            tokens: reverse ? [] : tokens,
            candWords: view.candWords,
            dictStat: view.dictStat,
            suggest: view.suggest,
            suggestDict,
            descs,
            maps: view.maps,
            sim,
            fill,
            fillDict,
          })
        : null,
    [descs, fill, fillDict, reverse, sim, suggestDict, tokens, view],
  );

  const candStats = useMemo(() => candStatMap(view?.candWords), [view?.candWords]);
  const unknownWords = useMemo(() => markedWordsOf(tokens), [tokens]);
  const target = regTargetCell(regTarget);
  const trimmed = draft.trim();
  // 기본값(낱말을 띄운 글)이 저장된 설명과 같아도 저장할 수 있다 — 그대로 저장하면 띄운 글이 사람 수정으로 남는다.
  const canSave = rep != null && canEditClean && !busy && trimmed !== "" && (trimmed !== (rep.cleanCmt ?? "").trim() || trimmed === defaultClean.trim());

  return (
    <PanelFrame title={title} testId="lgc-detail">
      {view == null ? (
        <div style={MUTED}>왼쪽 「컬럼」 목록에서 행을 누르면 용어 분해·등록 판정·맵핑이 보입니다.</div>
      ) : !view.found ? (
        <div style={MUTED}>기존 컬럼에 없습니다.</div>
      ) : (
        <div style={SECTIONS}>
          <div style={ROW_GAP} data-testid="lgc-detail-head">
            <span>테이블 {(view.tableCnt ?? 0).toLocaleString()}개</span>
            <span style={MUTED}>·</span>
            <span>
              설명(대표) 「<MarkedText parts={markWords(rep?.comments ?? "", unknownWords)} testId="lgc-detail-desc" />」
            </span>
            {view.typeText ? (
              <>
                <span style={MUTED}>·</span>
                <span style={MONO}>{view.typeText}</span>
              </>
            ) : null}
            {stat ? <Badge label={stat.label} tone={stat.tone} /> : null}
            {view.mixed ? <Badge label="상태 섞임" tone="warning" /> : null}
            <span style={{ marginLeft: "auto" }}>
              <Badge label={regTargetHeadText(regTarget)} tone={target.tone} variant={target.muted ? "outline" : undefined} />
            </span>
          </div>

          <Section title="용어 분해 · 낱말별 유사도(KURE)">
            <LegacyTokenSim
              tokens={tokens}
              reverse={reverse}
              sim={sim}
              simFailed={simFailed}
              candStats={candStats}
              canCandAdd={canCandAdd}
              busy={busy}
              onCandAdd={onCandAdd}
              onOpenCand={onOpenCand}
            />
            {refs.length > 0 ? (
              <NoticeBox tone="primary" testId="lgc-detail-refs">
                {/* 기본은 접힘 — key 로 다른 컬럼을 고르면 다시 접는다 */}
                <details key={view.columnName}>
                  <summary style={{ fontWeight: 600, cursor: "pointer" }}>
                    참고사항 — {refSrc} ({refs.length})
                  </summary>
                  <ul style={{ margin: 0, paddingLeft: "var(--spacing-md)" }}>
                    {refs.map((r) => (
                      <li key={r.refId}>
                        {[r.word, r.engName, r.abbr ? `약어 ${r.abbr}(참고)` : null, r.category, r.synonyms ? `유의어 ${r.synonyms}` : null]
                          .filter(Boolean)
                          .join(" · ")}
                      </li>
                    ))}
                  </ul>
                  <div style={MUTED}>참고 자료일 뿐입니다. 기준은 DMES 용어 사전이고, 약어·등록은 DMES 규칙으로 정합니다.</div>
                </details>
              </NoticeBox>
            ) : null}
          </Section>

          {judge ? (
            <Section title="등록 판정" testId="lgc-detail-judge">
              <NoticeBox tone={judge.ok ? "success" : judge.pending ? "primary" : "warning"} testId="lgc-detail-gate">
                <strong>{judge.label}</strong>
              </NoticeBox>
              {judge.reasons.map((r, i) => (
                <div key={i} style={{ ...ROW_GAP, lineHeight: 1.5 }} data-testid="lgc-detail-reason">
                  <span style={{ flex: "1 1 260px", minWidth: 0 }}>· {r.text}</span>
                  {r.action?.kind === "cand" ? (
                    <>
                      {r.action.addWords.length > 0 ? (
                        <Button size="sm" onClick={() => onCandAdd((r.action as { addWords: string[] }).addWords)} disabled={!canCandAdd || busy} aiPress="never">
                          용어 대상으로
                        </Button>
                      ) : null}
                      <Button size="sm" onClick={() => onOpenCand((r.action as { words: string[] }).words[0] ?? "")}>
                        {r.btn}
                      </Button>
                    </>
                  ) : r.action && r.btn ? (
                    <Button size="sm" onClick={() => onJudgeAction(r.action!)} disabled={busy}>
                      {r.btn}
                    </Button>
                  ) : null}
                </div>
              ))}
            </Section>
          ) : null}

          {mapPart ? (
            <Section title="맵핑 — 사전 컬럼에 연결" testId="lgc-detail-map" ruled>
              {mapPart}
            </Section>
          ) : null}

          <Section title="설명 고치기" testId="lgc-detail-clean-sec" ruled>
            <table style={DETAIL_TABLE_STYLE}>
              <tbody>
                <tr>
                  <th style={DETAIL_LABEL_CELL}>다듬은 설명</th>
                  <td style={DETAIL_VALUE_CELL}>
                    <div style={ROW_GAP}>
                      <div style={{ flex: 1, minWidth: 140 }}>
                        <Input data-testid="lgc-detail-clean" aria-label="다듬은 설명" value={draft} onChange={setDraft} maxLength={1300} disabled={rep == null || !canEditClean} />
                      </div>
                      {rep?.cleanEdited ? <Badge label="사람 수정" tone="primary" /> : null}
                      <Button size="sm" onClick={() => onSaveClean(trimmed, false)} disabled={!canSave}>
                        고친 설명 저장
                      </Button>
                      {rep?.cleanEdited ? (
                        <Button size="sm" onClick={() => onSaveClean("", true)} disabled={!canEditClean || busy}>
                          자동 값으로 되돌리기
                        </Button>
                      ) : null}
                    </div>
                  </td>
                </tr>
                {canCleanSuggest ? (
                  <tr>
                    <th style={DETAIL_LABEL_CELL}>띄어쓰기 제안</th>
                    <td style={DETAIL_VALUE_CELL}>
                      <LegacyCleanSuggest text={draft} disabled={rep == null || busy} onApply={setDraft} />
                    </td>
                  </tr>
                ) : null}
                <tr>
                  <th style={DETAIL_LABEL_CELL}>저장된 다듬은 설명</th>
                  <td style={DETAIL_VALUE_CELL} data-testid="lgc-detail-clean-saved">
                    {rep?.cleanCmt ?? ""}
                  </td>
                </tr>
                {descs.length > 1 ? (
                  <tr>
                    <th style={DETAIL_LABEL_CELL}>설명 묶음</th>
                    <td style={DETAIL_VALUE_CELL} data-testid="lgc-detail-descs">
                      <ul style={{ margin: 0, paddingLeft: "var(--spacing-md)" }}>
                        {descs.map((d, i) => (
                          <li key={`${i}-${d.cleanCmt ?? ""}`} title={d.tables.join(", ")}>
                            {[d.cleanCmt ?? "(설명 없음)", `${d.rowCnt}행`, procStatBadge(d.procStat).label, d.propPhys].filter(Boolean).join(" · ")}
                          </li>
                        ))}
                      </ul>
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </Section>
        </div>
      )}
    </PanelFrame>
  );
});
