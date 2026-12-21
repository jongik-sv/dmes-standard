"use client";

/**
 * 「선택한 컬럼」 상세(A-DETAIL, 기능설계서 §3.4 · 시안 1 아래 상자). 대표 설명 묶음(`view.rep`, 행 수가 가장 많은 설명)을 보인다.
 * 세 칸: ① 설명(원문·용어별로 띄운 설명·다듬은 설명 고치기·타입) ② 용어 분해(칩·새 물리명·범례·등록 가능 여부·참고사항) ③ 다음 할 일·다른 탭으로.
 * 다듬은 설명 입력 값은 이 컴포넌트만 갖는다(가이드 R12). 저장(`editClean`)은 부모가 한다.
 * 모르는 낱말·용어 대상 칩을 누르면 용어 대상 탭으로 옮긴다(D-003).
 */
import { memo, useEffect, useState, type CSSProperties, type ReactNode } from "react";

import { DETAIL_LABEL_CELL, DETAIL_TABLE_STYLE, DETAIL_VALUE_CELL, PanelFrame } from "@dk-oasis/shared/layout";
import { Badge, Button, Input, LinkButton, NoticeBox } from "@dk-oasis/shared/form";

import { dictStatBadge, firstCandWord, procStatBadge, registerGate, tokenChip } from "./helpers";
import type { ViewResult } from "./types";

export interface LegacyDetailProps {
  view: ViewResult | null;
  /** 다듬은 설명 고치기 권한(`editClean`). */
  canEditClean: boolean;
  busy: boolean;
  /** revert=true 면 사람 수정을 풀고 자동 다듬기 값으로 되돌린다. */
  onSaveClean: (cleanCmt: string, revert: boolean) => void;
  /** 용어 분해 칩·「용어 대상·내용 유추로」 를 눌렀을 때(낱말, 없으면 빈 글). */
  onOpenCand: (word: string) => void;
  /** 「컬럼 사전 대응으로」 를 눌렀을 때. */
  onOpenMap: () => void;
}

const ROW_GAP = { display: "flex", flexWrap: "wrap", gap: "var(--spacing-xs)", alignItems: "center" } as const;
const SECTIONS: CSSProperties = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
  gap: "var(--spacing-md)",
  alignItems: "start",
};
const SECTION: CSSProperties = { display: "flex", flexDirection: "column", gap: "var(--spacing-sm)", minWidth: 0 };
const HEADING: CSSProperties = { fontWeight: 600 };
const MUTED: CSSProperties = { color: "var(--color-text-secondary)", fontSize: "var(--font-size-sm)" };
const MONO: CSSProperties = { fontFamily: "var(--font-family-mono)" };

function Section({ title, children, testId }: { title: string; children: ReactNode; testId?: string }) {
  return (
    <section style={SECTION} data-testid={testId}>
      <div style={HEADING}>{title}</div>
      {children}
    </section>
  );
}

export const LegacyDetail = memo(function LegacyDetail({ view, canEditClean, busy, onSaveClean, onOpenCand, onOpenMap }: LegacyDetailProps) {
  const rep = view?.found ? view.rep : undefined;
  const [draft, setDraft] = useState("");
  useEffect(() => {
    setDraft(rep?.cleanCmt ?? "");
  }, [rep]);

  const disabled = rep == null;
  const changed = rep != null && draft.trim() !== (rep.cleanCmt ?? "").trim();
  const tokens = rep?.split?.tokens ?? [];
  const refs = view?.refs ?? [];
  const descs = view?.descs ?? [];
  const stat = view?.groupStat ? procStatBadge(view.groupStat) : null;
  const dict = dictStatBadge(view?.dictStat);
  const gate = registerGate(rep?.split?.tokens, view?.dictStat);
  const refSrc = refs.find((r) => r.srcName)?.srcName ?? "참고 사전";
  const title = view ? `선택한 컬럼 · ${view.columnName}` : "선택한 컬럼";

  return (
    <PanelFrame title={title} testId="lgc-detail">
      {view == null ? (
        <div style={MUTED}>왼쪽 「컬럼」 목록에서 행을 누르면 설명·용어 분해·다음 할 일이 보입니다.</div>
      ) : (
        <div style={SECTIONS}>
          <Section title="설명">
            <div style={ROW_GAP}>
              {view.found ? <span>테이블 {(view.tableCnt ?? 0).toLocaleString()}개</span> : <span>기존 컬럼에 없습니다.</span>}
              {stat ? <Badge label={stat.label} tone={stat.tone} /> : null}
              {view.mixed ? <Badge label="상태 섞임" tone="warning" /> : null}
            </div>
            <table style={DETAIL_TABLE_STYLE}>
              <tbody>
                <tr>
                  <th style={DETAIL_LABEL_CELL}>설명 원문(대표)</th>
                  <td style={DETAIL_VALUE_CELL}>
                    <div style={ROW_GAP}>
                      <strong>{rep?.comments ?? ""}</strong>
                      {(view.descCnt ?? 0) > 1 ? <Badge label={`설명 ${view.descCnt}종`} tone="warning" /> : null}
                    </div>
                  </td>
                </tr>
                <tr>
                  <th style={DETAIL_LABEL_CELL}>용어별로 띄운 설명</th>
                  <td style={DETAIL_VALUE_CELL} data-testid="lgc-detail-logical">
                    <strong>{rep?.propLogical ?? ""}</strong>
                  </td>
                </tr>
                <tr>
                  <th style={DETAIL_LABEL_CELL}>다듬은 설명</th>
                  <td style={DETAIL_VALUE_CELL}>
                    <div style={ROW_GAP}>
                      <div style={{ flex: 1, minWidth: 140 }}>
                        <Input data-testid="lgc-detail-clean" value={draft} onChange={setDraft} maxLength={1300} disabled={disabled || !canEditClean} />
                      </div>
                      {rep?.cleanEdited ? <Badge label="사람 수정" tone="primary" /> : null}
                      <Button size="sm" onClick={() => onSaveClean(draft.trim(), false)} disabled={disabled || !canEditClean || busy || !changed}>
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
                <tr>
                  <th style={DETAIL_LABEL_CELL}>타입(최빈)</th>
                  <td style={{ ...DETAIL_VALUE_CELL, ...MONO }}>{view.typeText ?? ""}</td>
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

          <Section title="용어 분해">
            <div style={ROW_GAP} data-testid="lgc-detail-chips">
              {rep?.split?.mode === "REVERSE" ? <Badge label="설명 없음 · 기존 물리명 역분해" tone="neutral" /> : null}
              {tokens.map((t) => {
                const chip = tokenChip(t);
                const label = chip.abbr ? `${chip.label} ${chip.abbr}` : chip.label;
                const key = `${t.seq}-${t.surface}`;
                // 등록 용어는 옅은 배경, 용어 대상·유추 전은 테두리(시안 1 의 점선 칩).
                const variant = chip.tone === "primary" ? "soft" : "outline";
                return chip.toCand ? (
                  <LinkButton key={key} title="용어 대상 탭에서 열기" onClick={() => onOpenCand(t.surface)}>
                    <Badge label={label} tone={chip.tone} variant={variant} mono />
                  </LinkButton>
                ) : (
                  <Badge key={key} label={label} tone={chip.tone} variant={variant} mono title={t.termName ?? undefined} />
                );
              })}
              {rep && tokens.length === 0 && rep.split?.mode !== "REVERSE" ? <span style={MUTED}>용어 대조 전입니다.</span> : null}
            </div>
            <div style={ROW_GAP} data-testid="lgc-detail-phys">
              <span>새 물리명</span>
              {rep?.placeholder ? <Badge label="가안" tone="warning" /> : null}
              <strong style={MONO}>{rep?.propPhys ?? ""}</strong>
              {dict ? <Badge label={`사전 ${dict.label}`} tone={dict.tone} /> : null}
            </div>
            <div style={{ ...ROW_GAP, ...MUTED }} data-testid="lgc-detail-legend">
              <Badge label="등록된 용어" tone="primary" />
              <Badge label="용어 대상(유추·확인 값, 미등록)" tone="warning" variant="outline" />
              <Badge label="유추 전 ***" tone="neutral" variant="outline" />
            </div>
            {gate ? (
              <NoticeBox tone={gate.tone} testId="lgc-detail-gate">
                <strong>{gate.label}</strong>
              </NoticeBox>
            ) : null}
            {refs.length > 0 ? (
              <NoticeBox tone="primary" testId="lgc-detail-refs">
                <div style={HEADING}>참고사항 — {refSrc}</div>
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
              </NoticeBox>
            ) : null}
          </Section>

          <Section title="다음 할 일">
            <div data-testid="lgc-detail-next">{view.nextAction ?? ""}</div>
            <div style={ROW_GAP}>
              <Button size="sm" onClick={() => onOpenCand(firstCandWord(tokens))}>
                용어 대상·내용 유추로
              </Button>
              <Button size="sm" onClick={onOpenMap}>
                컬럼 사전 대응으로
              </Button>
            </div>
          </Section>
        </div>
      )}
    </PanelFrame>
  );
});
