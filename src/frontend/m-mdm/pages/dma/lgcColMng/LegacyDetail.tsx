"use client";

/**
 * 기존 컬럼 상세(A-DETAIL, 기능설계서 §3.4). 다듬은 설명 입력 값은 이 컴포넌트만 갖는다(가이드 R12).
 * 칩을 누르면 용어 대상 탭으로 옮긴다(D-003). 저장(`editClean`)은 부모가 한다.
 */
import { memo, useEffect, useState } from "react";

import { DETAIL_LABEL_CELL, DETAIL_TABLE_STYLE, DETAIL_VALUE_CELL } from "@dk-oasis/shared/layout";
import { Badge, Button, Input, LinkButton, NoticeBox } from "@dk-oasis/shared/form";

import { tokenChip } from "./helpers";
import type { ViewResult } from "./types";

export interface LegacyDetailProps {
  view: ViewResult | null;
  /** 다듬은 설명 고치기 권한(`editClean`). */
  canEditClean: boolean;
  busy: boolean;
  onSaveClean: (cleanCmt: string) => void;
  /** 용어 분해 칩을 눌렀을 때(낱말). */
  onOpenCand: (word: string) => void;
}

const ROW_GAP = { display: "flex", flexWrap: "wrap", gap: "var(--spacing-xs)", alignItems: "center" } as const;

export const LegacyDetail = memo(function LegacyDetail({ view, canEditClean, busy, onSaveClean, onOpenCand }: LegacyDetailProps) {
  const [draft, setDraft] = useState("");
  useEffect(() => {
    setDraft(view?.cleanCmt ?? "");
  }, [view]);

  const disabled = view == null;
  const changed = view != null && draft.trim() !== (view.cleanCmt ?? "").trim();
  const tokens = view?.tokens ?? [];
  const refs = view?.refs ?? [];

  return (
    <table style={DETAIL_TABLE_STYLE} data-testid="lgc-detail">
      <tbody>
        <tr>
          <th style={DETAIL_LABEL_CELL}>컬럼</th>
          <td style={DETAIL_VALUE_CELL}>{view?.columnName ?? ""}</td>
        </tr>
        <tr>
          <th style={DETAIL_LABEL_CELL}>설명 원문</th>
          <td style={DETAIL_VALUE_CELL}>
            <div style={ROW_GAP}>
              <span>{view?.comments ?? ""}</span>
              {(view?.cmtCnt ?? 0) > 1 ? <Badge label={`설명 ${view?.cmtCnt}개`} tone="warning" /> : null}
            </div>
          </td>
        </tr>
        <tr>
          <th style={DETAIL_LABEL_CELL}>다듬은 설명</th>
          <td style={DETAIL_VALUE_CELL}>
            <div style={ROW_GAP}>
              <div style={{ flex: 1, minWidth: 160 }}>
                <Input
                  data-testid="lgc-detail-clean"
                  value={draft}
                  onChange={setDraft}
                  disabled={disabled || !canEditClean}
                />
              </div>
              {view?.cleanEdited ? <Badge label="사람 수정" tone="primary" /> : null}
              <Button
                size="sm"
                onClick={() => onSaveClean(draft.trim())}
                disabled={disabled || !canEditClean || busy || !changed || draft.trim() === ""}
              >
                고친 설명 저장
              </Button>
            </div>
          </td>
        </tr>
        <tr>
          <th style={DETAIL_LABEL_CELL}>용어 분해</th>
          <td style={DETAIL_VALUE_CELL}>
            <div style={ROW_GAP} data-testid="lgc-detail-chips">
              {tokens.map((t, i) => {
                const chip = tokenChip(t);
                const label = chip.abbr ? `${chip.label} ${chip.abbr}` : chip.label;
                return t.kind === "CAND" ? (
                  <LinkButton key={`${i}-${t.text}`} title="용어 대상 탭에서 열기" onClick={() => onOpenCand(t.text)}>
                    <Badge label={label} tone={chip.tone} />
                  </LinkButton>
                ) : (
                  <Badge key={`${i}-${t.text}`} label={label} tone={chip.tone} />
                );
              })}
            </div>
          </td>
        </tr>
        <tr>
          <th style={DETAIL_LABEL_CELL}>새 논리명</th>
          <td style={DETAIL_VALUE_CELL}>{view?.propLogical ?? ""}</td>
        </tr>
        <tr>
          <th style={DETAIL_LABEL_CELL}>새 물리명</th>
          <td style={DETAIL_VALUE_CELL}>
            <div style={ROW_GAP}>
              <span>{view?.propPhys ?? ""}</span>
              {view?.placeholder ? <Badge label="가안" tone="warning" /> : null}
            </div>
          </td>
        </tr>
        <tr>
          <th style={DETAIL_LABEL_CELL}>참고사항</th>
          <td style={DETAIL_VALUE_CELL}>
            {refs.length > 0 ? (
              <>
                <ul style={{ margin: 0, paddingLeft: "var(--spacing-md)" }}>
                  {refs.map((r, i) => (
                    <li key={`${i}-${r.word}`}>
                      {[r.word, r.engName, r.abbr ? `약어 ${r.abbr}(참고)` : null, r.category, r.synonyms ? `유의어 ${r.synonyms}` : null]
                        .filter(Boolean)
                        .join(" · ")}
                      {r.srcName ? ` (출처: ${r.srcName})` : ""}
                    </li>
                  ))}
                </ul>
                <NoticeBox>참고 자료입니다. 기준은 DMES 용어 사전입니다.</NoticeBox>
              </>
            ) : null}
          </td>
        </tr>
        <tr>
          <th style={DETAIL_LABEL_CELL}>다음 할 일</th>
          <td style={DETAIL_VALUE_CELL} data-testid="lgc-detail-next">
            {view?.nextStep ?? ""}
          </td>
        </tr>
      </tbody>
    </table>
  );
});
