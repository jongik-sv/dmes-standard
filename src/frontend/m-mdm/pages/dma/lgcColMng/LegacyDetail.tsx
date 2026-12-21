"use client";

/**
 * 기존 컬럼 상세(A-DETAIL, 기능설계서 §3.4). 대표 설명 묶음(`view.rep`, 행 수가 가장 많은 설명)을 보인다.
 * 다듬은 설명 입력 값은 이 컴포넌트만 갖는다(가이드 R12). 저장(`editClean`)은 부모가 한다.
 * 모르는 낱말·용어 대상 칩을 누르면 용어 대상 탭으로 옮긴다(D-003).
 */
import { memo, useEffect, useState } from "react";

import { DETAIL_LABEL_CELL, DETAIL_TABLE_STYLE, DETAIL_VALUE_CELL } from "@dk-oasis/shared/layout";
import { Badge, Button, Input, LinkButton, NoticeBox } from "@dk-oasis/shared/form";

import { dictStatBadge, procStatBadge, tokenChip } from "./helpers";
import type { ViewResult } from "./types";

export interface LegacyDetailProps {
  view: ViewResult | null;
  /** 다듬은 설명 고치기 권한(`editClean`). */
  canEditClean: boolean;
  busy: boolean;
  /** revert=true 면 사람 수정을 풀고 자동 다듬기 값으로 되돌린다. */
  onSaveClean: (cleanCmt: string, revert: boolean) => void;
  /** 용어 분해 칩을 눌렀을 때(낱말). */
  onOpenCand: (word: string) => void;
}

const ROW_GAP = { display: "flex", flexWrap: "wrap", gap: "var(--spacing-xs)", alignItems: "center" } as const;

export const LegacyDetail = memo(function LegacyDetail({ view, canEditClean, busy, onSaveClean, onOpenCand }: LegacyDetailProps) {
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

  return (
    <table style={DETAIL_TABLE_STYLE} data-testid="lgc-detail">
      <tbody>
        <tr>
          <th style={DETAIL_LABEL_CELL}>컬럼</th>
          <td style={DETAIL_VALUE_CELL}>
            <div style={ROW_GAP}>
              <span>{view?.columnName ?? ""}</span>
              {view?.found ? <span>테이블 {view.tableCnt ?? 0}개</span> : null}
              {stat ? <Badge label={stat.label} tone={stat.tone} /> : null}
              {view?.mixed ? <Badge label="상태 섞임" tone="warning" /> : null}
              {view && !view.found ? <span>기존 컬럼에 없습니다.</span> : null}
            </div>
          </td>
        </tr>
        <tr>
          <th style={DETAIL_LABEL_CELL}>설명 원문</th>
          <td style={DETAIL_VALUE_CELL}>
            <div style={ROW_GAP}>
              <span>{rep?.comments ?? ""}</span>
              {(view?.descCnt ?? 0) > 1 ? <Badge label={`설명 ${view?.descCnt}개`} tone="warning" /> : null}
            </div>
          </td>
        </tr>
        <tr>
          <th style={DETAIL_LABEL_CELL}>다듬은 설명</th>
          <td style={DETAIL_VALUE_CELL}>
            <div style={ROW_GAP}>
              <div style={{ flex: 1, minWidth: 160 }}>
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
          <th style={DETAIL_LABEL_CELL}>용어 분해</th>
          <td style={DETAIL_VALUE_CELL}>
            <div style={ROW_GAP} data-testid="lgc-detail-chips">
              {rep?.split?.mode === "REVERSE" ? <Badge label="설명 없음 · 기존 물리명 역분해" tone="neutral" /> : null}
              {tokens.map((t) => {
                const chip = tokenChip(t);
                const label = chip.abbr ? `${chip.label} ${chip.abbr}` : chip.label;
                const key = `${t.seq}-${t.surface}`;
                return chip.toCand ? (
                  <LinkButton key={key} title="용어 대상 탭에서 열기" onClick={() => onOpenCand(t.surface)}>
                    <Badge label={label} tone={chip.tone} />
                  </LinkButton>
                ) : (
                  <Badge key={key} label={label} tone={chip.tone} title={t.termName ?? undefined} />
                );
              })}
            </div>
          </td>
        </tr>
        <tr>
          <th style={DETAIL_LABEL_CELL}>새 논리명</th>
          <td style={DETAIL_VALUE_CELL}>{rep?.propLogical ?? ""}</td>
        </tr>
        <tr>
          <th style={DETAIL_LABEL_CELL}>새 물리명</th>
          <td style={DETAIL_VALUE_CELL}>
            <div style={ROW_GAP}>
              <span>{rep?.propPhys ?? ""}</span>
              {rep?.placeholder ? <Badge label="가안" tone="warning" /> : null}
              {dict ? <Badge label={`사전 ${dict.label}`} tone={dict.tone} /> : null}
            </div>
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
        <tr>
          <th style={DETAIL_LABEL_CELL}>참고사항</th>
          <td style={DETAIL_VALUE_CELL}>
            {refs.length > 0 ? (
              <>
                <ul style={{ margin: 0, paddingLeft: "var(--spacing-md)" }}>
                  {refs.map((r) => (
                    <li key={r.refId}>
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
            {view?.nextAction ?? ""}
          </td>
        </tr>
      </tbody>
    </table>
  );
});
