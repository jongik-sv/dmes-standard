"use client";

/**
 * 용어 대상 상세(A-CDETAIL, 기능설계서 §4.2). 시안 `TermMatch` 오른쪽 상자 순서대로 그린다.
 * 「낱말」 머리 → 항목 표(LLM 유추 / 확정 값(사람), D-101) → KURE 비슷한 용어(D-102) → 참고사항(D-103) → 근거(D-104)·검사(D-105) → 단추.
 * 확정 칸 초안은 이 부품 안에 둔다(입력마다 탭 전체가 다시 그려지지 않게). 고른 대상·상세가 바뀌면 초안을 새로 채운다.
 */
import { memo, useEffect, useMemo, useRef, useState } from "react";

import { DETAIL_LABEL_CELL, DETAIL_TABLE_STYLE, DETAIL_VALUE_CELL, PanelFrame } from "@dk-oasis/shared/layout";
import { AgDataGrid, type GridColumn } from "@dk-oasis/shared/grid";
import { Badge, Button, Input, NoticeBox, Select, Textarea } from "@dk-oasis/shared/form";
import { MutedText } from "@dk-oasis/shared/card";
import { TokenChipInput } from "@dk-oasis/shared/token-chip-input";
import { uiCols } from "@/ui-meta";

import { CandStatBadge, KureActCell, KureActionContext, kureScoreText, type KureActionValue } from "./CandParts";
import {
  actionLabel,
  aiText,
  checksSummary,
  confLabel,
  draftToFix,
  editedKeys,
  evidenceText,
  initialDraft,
  isFailedCheck,
  isListKey,
  isStrongKure,
  mergeChecks,
  repTermOptions,
  repTermText,
  sysUseText,
} from "./CandHelpers";
import {
  CAND_ACTION_OPTIONS,
  CAND_FIELD_ROWS,
  CAND_SURFACES_MAX,
  KURE_STRONG_SCORE,
  type CandDraft,
  type CandEditKey,
  type CandFixPayload,
  type CandListKey,
  type CandRef,
  type CandTextKey,
  type CandView,
  type KureRow,
} from "./CandTypes";

const EMPTY_TEXT = "—";

/** D-102 KURE 후보. 점수 0.65 이상(의미 일치)은 진하게, 행마다 [별칭으로 등록](GB-101)·등록한 행은 [등록 취소](GB-102). */
export const KURE_COLUMNS: GridColumn[] = uiCols([
  {
    key: "termName",
    header: "용어명",
    width: 2,
    minWidth: 100,
    render: (v, row) => (isStrongKure(row, KURE_STRONG_SCORE) ? <strong>{String(v ?? "")}</strong> : String(v ?? "")),
  },
  { key: "abbr", header: "약어", width: 1, minWidth: 70 },
  { key: "score", header: "점수", width: 1, minWidth: 60, align: "right", render: (v) => kureScoreText(v as number | null) },
  { key: "reason", header: "찾은 근거", width: 1, minWidth: 70 },
  {
    key: "act",
    header: "",
    width: 2,
    minWidth: 120,
    render: (_v, row) => <KureActCell termId={Number(row.termId)} />,
  },
], []);

const ROW = { display: "flex", flexWrap: "wrap", gap: "var(--spacing-xs)", alignItems: "baseline" } as const;
const CELL_ROW = { display: "flex", flexWrap: "wrap", gap: "var(--spacing-xs)", alignItems: "center" } as const;
const SECTION = { display: "flex", flexDirection: "column", gap: "var(--spacing-xs)" } as const;
const BODY = { display: "flex", flexDirection: "column", gap: "var(--spacing-sm)", padding: "var(--spacing-sm)" } as const;

const NO_KURE: KureRow[] = [];
const EMPTY_DRAFT: CandDraft = {
  action: "",
  termName: "",
  engAbbr: "",
  engName: "",
  definition: "",
  aliases: [],
  synonyms: [],
  repTermId: "",
  partAbbrs: "",
};
/** 별칭·동의어 칸 안내 — 말 하나씩 Enter·쉼표로 칩. */
const LIST_PLACEHOLDER: Record<CandListKey, string> = { aliases: "예: 어닐링 (Enter)", synonyms: "예: ANN, Annealing (Enter)" };

/** 상세 단추를 누를 수 있는가 — 권한·상태는 탭이 정한다. */
export interface CandDetailPerms {
  save: boolean;
  infer: boolean;
  hold: boolean;
  reject: boolean;
  release: boolean;
}

export interface CandDetailProps {
  /** 고른 용어 대상. 없으면 빈 상세. */
  view: CandView | null;
  /** 탭 ① 분해 칩에서 넘어온 낱말 — 대상이 없어도 머리에 보인다. */
  focusWord: string | null;
  busy: boolean;
  perms: CandDetailPerms;
  /** KURE 행 단추 문맥. */
  kureAction: KureActionValue;
  onReinfer: () => void;
  onHold: () => void;
  onReject: () => void;
  onRelease: () => void;
  /** accept=true 면 유추 값 그대로 확인. */
  onSave: (fix: CandFixPayload, accept: boolean) => void;
}

function refLine(r: CandRef): string {
  const head = [r.matchKind, r.word].filter(Boolean).join(" ");
  const rest = [r.engName, r.category, r.synonyms ? `유의어 ${r.synonyms}` : null, r.abbr ? `약어 ${r.abbr}(참고)` : null].filter(Boolean);
  const src = r.srcName ? `[${r.srcName}] ` : "";
  return `${src}${head}${rest.length > 0 ? ` · ${rest.join(" · ")}` : ""}`;
}

export const CandDetail = memo(function CandDetail({
  view,
  focusWord,
  busy,
  perms,
  kureAction,
  onReinfer,
  onHold,
  onReject,
  onRelease,
  onSave,
}: CandDetailProps) {
  const cand = view?.cand ?? null;
  const ai = view?.ai ?? null;
  const kure = view?.kure ?? NO_KURE;
  const stat = cand?.stat ?? null;
  const word = cand?.word ?? focusWord;

  const [draft, setDraft] = useState<CandDraft>(EMPTY_DRAFT);
  /** 사람이 칸을 고친 뒤 아직 단추를 누르지 않았는가. 같은 대상의 상세를 다시 읽어도(유추 끝 등) 고치던 값을 지우지 않는다. */
  const dirtyRef = useRef(false);
  const shownIdRef = useRef<number | null>(null);
  useEffect(() => {
    const id = view?.cand.candId ?? null;
    if (id !== shownIdRef.current || !dirtyRef.current) {
      setDraft(view ? initialDraft(view.ai, view.fix) : EMPTY_DRAFT);
      dirtyRef.current = false;
    }
    shownIdRef.current = id;
  }, [view]);
  /** 단추를 누르면 고치던 값은 처리된다 — 다음에 다시 읽은 상세로 채운다. */
  const settle = <A extends unknown[]>(fn: (...a: A) => void) => (...a: A) => {
    dirtyRef.current = false;
    fn(...a);
  };

  const edited = useMemo(() => (view ? editedKeys(draft, ai) : new Set<CandEditKey>()), [ai, draft, view]);
  const repOptions = useMemo(() => repTermOptions(kure, draft.repTermId, view?.fix?.repTermName ?? ai?.repTermName), [ai, draft.repTermId, kure, view]);
  const set = (k: CandTextKey, v: string) => {
    dirtyRef.current = true;
    setDraft((p) => ({ ...p, [k]: v }));
  };
  const setList = (k: CandListKey, v: string[]) => {
    dirtyRef.current = true;
    setDraft((p) => ({ ...p, [k]: v.slice(0, CAND_SURFACES_MAX) }));
  };

  const registered = stat === "REGISTERED";
  const parked = stat === "HOLD" || stat === "REJECTED";
  const locked = !view || busy || registered;
  const inputOff = locked || !perms.save;
  const inferredAt = cand?.inferredAt ?? ai?.at ?? ai?.inferredAt ?? null;
  const model = ai?.model ?? cand?.model ?? null;
  const metaText = `설명 ${view?.descCount ?? EMPTY_TEXT}종 · ${cand?.srcRowCnt ?? EMPTY_TEXT}행 · 유추 ${inferredAt ?? (ai ? EMPTY_TEXT : "전")}`;
  const sysUse = sysUseText(view?.sources);
  const checks = useMemo(() => mergeChecks(view?.checks, ai?.checks), [ai?.checks, view?.checks]);
  const checkSummary = checksSummary(checks);
  const aliasName = kureAction.aliasTermId != null ? repTermText(kureAction.aliasTermId, kure) : null;

  const aiCell = (k: CandEditKey | "sysUse"): string => {
    if (k === "sysUse") return ai ? sysUse || EMPTY_TEXT : EMPTY_TEXT;
    if (!view) return EMPTY_TEXT;
    if (!ai) return "유추 전";
    if (k === "action") return ai.action ? actionLabel(ai.action) : EMPTY_TEXT;
    if (k === "repTermId") return repTermText(ai.repTermId ?? null, kure, ai.repTermName) || EMPTY_TEXT;
    return aiText(ai, k) || EMPTY_TEXT;
  };

  const editor = (k: CandEditKey, label: string) => {
    const aria = `${label} 확정 값`;
    if (isListKey(k))
      // 한글 말도 받게 모양 검사를 끈다(pattern=null). 이 부품은 빈칸도 나눔 글자로 본다 — 띄어 쓴 말은 칩 둘이 된다.
      return (
        <TokenChipInput
          value={draft[k]}
          onChange={(v) => setList(k, v)}
          pattern={null}
          disabled={inputOff}
          aria-label={aria}
          placeholder={LIST_PLACEHOLDER[k]}
          testId={`lgc-cand-fix-${k}`}
        />
      );
    if (k === "action")
      return <Select value={draft.action} onChange={(v) => set("action", v)} options={CAND_ACTION_OPTIONS as { value: string; label: string }[]} placeholder="고르지 않음" disabled={inputOff} aria-label={aria} />;
    if (k === "repTermId")
      return <Select value={draft.repTermId} onChange={(v) => set("repTermId", v)} options={repOptions} placeholder="없음" disabled={inputOff} aria-label={aria} />;
    if (k === "definition") return <Textarea value={draft.definition} onChange={(v) => set("definition", v)} rows={2} disabled={inputOff} aria-label={aria} />;
    return (
      <Input
        value={draft[k]}
        onChange={(v) => set(k, v)}
        disabled={inputOff}
        aria-label={aria}
        placeholder={k === "partAbbrs" ? "SHT + CNT" : undefined}
      />
    );
  };

  return (
    <KureActionContext.Provider value={kureAction}>
      <PanelFrame
        testId="lgc-cand-detail-panel"
        title={
          <span style={ROW}>
            <span data-testid="lgc-cand-word">{word ? `「${word}」` : "「낱말」"}</span>
            <CandStatBadge stat={stat} />
            <MutedText>{metaText}</MutedText>
          </span>
        }
      >
        <div style={BODY}>
          {word ? null : <MutedText>왼쪽 목록에서 낱말을 고르면 상세가 보입니다.</MutedText>}
          {cand?.inferErr ? <NoticeBox tone="warning">마지막 유추 실패: {cand.inferErr}</NoticeBox> : null}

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
              {CAND_FIELD_ROWS.map((f) => (
                <tr key={f.key}>
                  <th scope="row" style={DETAIL_LABEL_CELL}>{f.label}</th>
                  <td style={DETAIL_VALUE_CELL} data-testid={`lgc-cand-ai-${f.key}`}>{aiCell(f.key)}</td>
                  <td style={DETAIL_VALUE_CELL}>
                    {f.key === "sysUse" ? (
                      <span data-testid="lgc-cand-sysuse">{sysUse || EMPTY_TEXT}</span>
                    ) : (
                      <div style={CELL_ROW}>
                        <div style={{ flex: 1, minWidth: 120 }}>{editor(f.key, f.label)}</div>
                        {edited.has(f.key) ? <Badge label="사람 수정" tone="warning" /> : null}
                      </div>
                    )}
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
            <AgDataGrid gridId="candKure" height="auto" columnSizing="fit" columns={KURE_COLUMNS} data={kure as unknown as Record<string, unknown>[]} rowKey="termId" acceptScreenApply={false} />
            {aliasName ? (
              <NoticeBox tone="primary" testId="lgc-cand-alias-done">
                등록함: 「{aliasName}」 별칭에 「{word}」 추가 → 이 대상은 「등록 끝(별칭)」. 걸린 설명은 다시 분해합니다. 되돌리려면 [등록 취소]
              </NoticeBox>
            ) : null}
          </section>

          {/* D-103 참고사항 — 참고만 */}
          <section style={SECTION} data-testid="lgc-cand-ref">
            <div style={ROW}>
              <strong>참고사항 — 냉연 표준 단어 사전(제미나이)</strong>
              <MutedText>참고만 — 등록·분해·약어 판단에 쓰지 않음 · 약어는 가져오지 않음</MutedText>
            </div>
            <NoticeBox>
              {(view?.refs ?? []).length > 0 ? (
                <div style={SECTION}>
                  {(view?.refs ?? []).map((r, i) => (
                    <span key={i}>{refLine(r)}</span>
                  ))}
                </div>
              ) : (
                "없음"
              )}
            </NoticeBox>
          </section>

          {/* D-104 근거 · D-105 검사 */}
          <section style={SECTION} data-testid="lgc-cand-evidence">
            <strong>근거(유추 입력)</strong>
            <div>
              예시 설명·기존 컬럼명: <code>{evidenceText(view?.sources) || EMPTY_TEXT}</code>
            </div>
            {ai?.reason ? (
              <div data-testid="lgc-cand-reason">
                LLM 근거: {ai.reason}
                {ai.confidence ? ` (신뢰도 ${confLabel(ai.confidence)})` : ""}
              </div>
            ) : null}
            <MutedText>
              비슷한 용어(임베딩) · llm-wiki 후보 · 약어 규칙도 함께 넣음{model ? ` · 모델 ${model}` : ""}
            </MutedText>
            <NoticeBox testId="lgc-cand-checks" tone={checks.length === 0 ? undefined : checkSummary === "통과" ? "success" : "warning"}>
              <strong>검사</strong> {checkSummary}
              {checks.some(isFailedCheck) ? (
                <div style={SECTION}>
                  {checks
                    .filter(isFailedCheck)
                    .map((c, i) => (
                      <span key={i}>
                        {c.code ? `${c.code} ` : ""}
                        {c.message}
                      </span>
                    ))}
                </div>
              ) : null}
            </NoticeBox>
          </section>

          <div style={{ ...ROW, justifyContent: "flex-end" }} data-testid="lgc-cand-detail-buttons">
            <Button aiPress="confirm" disabled={locked || !perms.infer} onClick={settle(onReinfer)}>
              유추 다시
            </Button>
            {parked ? (
              <Button disabled={locked || !perms.release} onClick={settle(onRelease)}>
                되돌리기
              </Button>
            ) : null}
            <Button disabled={locked || stat === "HOLD" || !perms.hold} onClick={settle(onHold)}>
              보류
            </Button>
            <Button disabled={locked || stat === "REJECTED" || !perms.reject} onClick={settle(onReject)}>
              반려(용어 아님)
            </Button>
            <Button aiPress="confirm" disabled={locked || !ai || !perms.save} onClick={settle(() => onSave(draftToFix(initialDraft(ai, null)), true))}>
              유추 값 그대로 확인
            </Button>
            <Button variant="primary" aiPress="confirm" disabled={locked || !perms.save} onClick={settle(() => onSave(draftToFix(draft), false))}>
              확인 저장
            </Button>
          </div>
        </div>
      </PanelFrame>
    </KureActionContext.Provider>
  );
});
