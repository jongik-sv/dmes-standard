"use client";

/**
 * termMng 상세 폼(A-DETAIL) + 유사어 추천(A-RECO).
 *
 * 입력 state 는 이 컴포넌트에만 둔다(Screen-Performance-Guide R12). 화면 루트가 폼을 들고 있으면 한 글자마다 루트 전체와
 * 추천 그리드 셀이 다시 그려졌다(docs/perf-render/mdm-after-fix.md §3.2). 루트는 `ref` 핸들로 폼을 채우고(`load`)
 * 저장 때 읽는다(`getForm`) — 저장 단추가 루트의 머리 버튼 줄에 있기 때문이다.
 *
 * 추천 행 단추(2026-12-17 결정 8): 새 용어를 쓰는 중이면 [별칭으로 등록](입력한 표기를 그 후보 용어의 별칭으로 더하고 새 용어는 만들지 않음 —
 * 저장이라 루트가 처리), 기존 용어를 고치는 중이면 [동의어로 확정](후보를 이 용어의 동의어 칸에 넣기만 함, 종전 그대로)이다.
 * 2차(의미) 점수가 기준(모델마다 다름, KURE-v1 0.80)보다 낮은 행은 흐리게 보인다(결정 6, 표시만).
 *
 * 합성어(D-172): 「구성 용어」 칩으로 구성 용어를 차례로 고른다. 구성 용어가 있으면 영문 약어는 구성 용어 약어를 `_` 로 이은 값으로 보이고
 * 고칠 수 없다(결정 10 — 서버가 저장 때 다시 만든다). 폼의 engAbbr 는 덮지 않는다 — 옛 약어로 구성 후보를 찾고(결정 16), 구성 용어를
 * 모두 빼면 원래 약어로 돌아간다. 추천(compare)을 부를 때 합성어 확인도 함께 받아 구성 후보·문제·같은 구성 합성어를 보인다 —
 * 구성 용어가 있거나 약어가 비었거나 `_` 가 있을 때만 받는다(평범한 단일어 약어면 받지 않는다).
 *
 * 배치: 화면이 준 오른쪽 카드(ContentPanel, 세로 flex) 하나 안에 상세 폼과 추천 그리드를 위아래로 둔다. 폼은 내용 높이만큼 차지하고
 * 카드보다 길면 폼만 스크롤한다. 추천 그리드는 남은 높이를 모두 쓰되 최소 높이를 지킨다. 높이를 숫자로 나누지 않는다 — 폭에 따라 폼 높이가
 * 바뀌어(줄바꿈) 고정 높이는 좁으면 폼이 잘리고 넓으면 빈칸이 남았다(2026-12-21).
 * 추천 행 차례는 2차(의미)를 먼저, 그 아래 1차(이름)이고 단계마다 점수 높은 순이다(`orderCandidates`, 2026-12-21 사용자 결정).
 */
import { memo, useCallback, useImperativeHandle, useMemo, useState, type Ref } from "react";

import { DETAIL_LABEL_CELL, DETAIL_TABLE_STYLE, DETAIL_VALUE_CELL } from "@dk-oasis/shared/layout";
import { AgDataGrid, GridPanel, type GridColumn } from "@dk-oasis/shared/grid";
import { Button, Input, Textarea } from "@dk-oasis/shared/form";
import { MdmFieldLabel } from "@dk-oasis/shared/mdm-meta";
import { useDebouncedEffect } from "@/hooks/use-debounced-effect";
import { DEFAULT_SCORE_GUIDE, scoreGuideOf } from "@/score-guide";

import { recommend } from "./api";
import {
  DERIVED_ABBR_HINT,
  PARTS_ENG_NAME_HINT,
  SINGLE_ABBR_UNDERSCORE_WARNING,
  deriveAbbr,
  firstUnresolved,
  nextEngName,
  partsCsv,
  partsFromSuggestion,
  singleAbbrHasUnderscore,
  wantsCompoundCheck,
} from "./compound";
import { CompoundCheck, Note, PartsField, SuggestionList, WarnNote, type AliasTarget } from "./CompoundParts";
import { isWeakCandidate, orderCandidates } from "./similar";
import type { CompoundInfo, CompoundSuggestion, RecommendCandidate, TermForm, TermPart } from "./types";

/** 루트가 상세 폼과 대화하는 핸들. */
export type TermDetailHandle = {
  /**
   * 폼을 새로 채운다(행 선택·등록·조회 뒤 비우기). 추천 후보는 `clearCandidates` 일 때만 비운다 — 행 선택은 새 추천이 올 때까지
   * 이전 후보를 그대로 보인다(분리 전 동작).
   */
  load(form: TermForm | null, opts?: { clearCandidates?: boolean }): void;
  /** 지금 입력된 폼 값(저장용). */
  getForm(): TermForm | null;
};

/**
 * A-RECO 유사어 추천 그리드 열. 행 키는 `{stage}-{termId}`(같은 용어가 1차·2차에 함께 나올 수 있다).
 * `fit` 에서 `width` 는 비율이고, `minWidth` 를 안 주면 `width` 가 최소 폭이 된다 — 그러면 최소 폭 합(630)이 좁은 상세 칸(약 450)을
 * 넘어 가로 스크롤이 생겼다. 그래서 열마다 내용 폭만큼의 `minWidth` 를 주고(단추 열까지 합 424 — 카드 450 에서 테두리·세로 스크롤 막대를 빼도 든다) 남는 폭은
 * 표기·영문명이 가져간다(screen-patterns §목록 그리드 「좁은 배치」).
 */
const RECO_COLUMNS_BASE: GridColumn[] = [
  { key: "stageText", header: "구분", meta: false, width: 1, minWidth: 64, align: "center" },
  { key: "termName", header: "표기", width: 3, minWidth: 64, align: "left" },
  { key: "engName", header: "영문명", width: 4, minWidth: 76, align: "left" },
  { key: "systemsText", header: "사용 시스템", meta: "SYS_LIST", width: 2, minWidth: 68, align: "left" },
  { key: "scoreText", header: "유사도", meta: false, width: 1, minWidth: 48, align: "right" },
];

/**
 * 단추 열 최소 폭 — 「별칭으로 등록」·「동의어로 확정」 mini 단추(글자 11px 약 69 + 좌우 안쪽 여백 14 + 테두리 2 ≈ 85)와
 * 칸 좌우 여백 16·칸 줄 1 이 들어간다.
 */
const RECO_ACTION_MIN_WIDTH = 104;

/**
 * 상세 폼 칸 — 카드(세로 flex) 안에서 내용 높이만큼 차지하고, 카드가 모자라면 줄어들어 이 칸만 스크롤한다.
 * flex 상자가 아니라 블록이다(안의 표 배치는 그대로). 추천 그리드는 `.grid-panel` 이 남은 높이를 채운다.
 */
const FORM_AREA_STYLE: React.CSSProperties = { flex: "0 1 auto", minHeight: 0, overflowY: "auto", overflowX: "hidden" };

/** 추천 그리드 칸 — 남은 높이를 모두 쓰고(`.grid-panel` 의 flex 1 1 0), 폼이 길어도 이 높이는 남긴다. 위 폼과 줄로 나눈다. */
const RECO_PANEL_STYLE: React.CSSProperties = { minHeight: 220, borderTop: "1px solid var(--color-border)" };

/** 흐린 추천 행 클래스 — 2차 점수가 기준(scoreGuide.termNear)보다 낮다. 글자색만 흐리게 하고 단추는 그대로 쓸 수 있다. */
const WEAK_ROW_CLASS = "term-reco-weak";
const RECO_STYLE_CSS = `
.cm-data-grid .ag-row.${WEAK_ROW_CLASS} {
  color: var(--color-text-disabled);
}
`;

/** 추천 행 클래스 — 화면 밖 함수라 그리드 props 가 입력마다 바뀌지 않는다(R12). */
function recoRowClass(row: Record<string, unknown>): string | undefined {
  return row.weak ? WEAK_ROW_CLASS : undefined;
}

/** D-002(표기)가 2자 이상이어야 1차 추천을 실행한다(I18). */
const MIN_RECOMMEND_LENGTH = 2;

/** 추천 개수 입력 범위(서버 검사와 같다). 처음 값은 서버 기본값과 같은 5. */
const RECO_COUNT_MIN = 1;
const RECO_COUNT_MAX = 100;
const RECO_COUNT_DEFAULT = "5";

/** 입력 칸 글을 추천 개수로 바꾼다. 범위 밖이거나 정수가 아니면 보내지 않는다(서버 설정을 쓴다). */
export function parseRecoCount(text: string): number | undefined {
  if (!/^\d+$/.test(text.trim())) return undefined;
  const n = Number(text.trim());
  return n >= RECO_COUNT_MIN && n <= RECO_COUNT_MAX ? n : undefined;
}

type TextField = Exclude<keyof TermForm, "termId" | "parts">;

const NO_PARTS: readonly TermPart[] = [];
const NO_PROBLEMS: readonly string[] = [];
const NO_SUGGESTIONS: readonly CompoundSuggestion[] = [];

/**
 * 합성어 확인 결과가 어느 입력에 대한 것인지 — 용어 ID 와 보낸 구성 용어 ID. 디바운스 동안(입력이 바뀌었는데 새 결과가 아직 없음)
 * 지난 결과의 자동 약어·문제·같은 구성 합성어를 지금 구성에 붙여 보이지 않게 견준다.
 */
function compoundKey(termId: number | null, csv: string): string {
  return `${termId ?? ""}|${csv}`;
}

/** 상세 표 한 줄. `name` 은 칸이 바인딩한 폼 키 — 라벨 툴팁이 MDM 컬럼 사전에서 찾는다(`meta={false}` 면 끈다). */
function Row({
  name,
  meta,
  label,
  required,
  children,
}: {
  name: string;
  meta?: false;
  label: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <tr>
      <th style={DETAIL_LABEL_CELL}>
        <MdmFieldLabel name={name} meta={meta} label={label} required={required} />
      </th>
      <td style={DETAIL_VALUE_CELL}>{children}</td>
    </tr>
  );
}

export const TermDetailPane = memo(function TermDetailPane({
  ref,
  busy,
  canRegisterAlias,
  onRegisterAlias,
}: {
  ref: Ref<TermDetailHandle>;
  busy: boolean;
  /** [별칭으로 등록] 을 누를 수 있는가 — 저장(save) 권한. */
  canRegisterAlias: boolean;
  /**
   * [별칭으로 등록] — 루트가 지금 입력한 표기를 그 용어(추천 후보 또는 같은 구성 합성어)의 별칭으로 저장한다.
   * 루트가 useCallback 으로 고정해 넘긴다(R12).
   */
  onRegisterAlias: (target: AliasTarget) => void;
}) {
  const [form, setForm] = useState<TermForm | null>(null);
  const [candidates, setCandidates] = useState<RecommendCandidate[]>([]);
  /** 합성어 확인 결과(compare 의 compound)와 그것을 받은 입력 키. 폼을 새로 채우면 비운다(다른 용어의 구성 후보를 쓰지 않게). */
  const [compound, setCompound] = useState<{ key: string; termId: number | null; info: CompoundInfo } | null>(null);
  const [stage2Enabled, setStage2Enabled] = useState(false);
  /** 2차(의미) 행을 흐리게 볼 기준 — 서버가 지금 모델 기준으로 준다. */
  const [guide, setGuide] = useState(DEFAULT_SCORE_GUIDE);
  // 추천 개수 입력 칸 글. 고른 행이 바뀌어도 그대로 둔다.
  const [stage1Count, setStage1Count] = useState(RECO_COUNT_DEFAULT);
  const [stage2Count, setStage2Count] = useState(RECO_COUNT_DEFAULT);
  const stage1TopN = parseRecoCount(stage1Count);
  const stage2TopN = parseRecoCount(stage2Count);

  useImperativeHandle(
    ref,
    () => ({
      load: (next, opts) => {
        setForm(next);
        setCompound(null);
        // 이미 비어 있으면 그대로 둔다 — 새 빈 배열은 같은 내용으로 한 번 더 그리게 한다(R7).
        if (opts?.clearCandidates) setCandidates((prev) => (prev.length === 0 ? prev : []));
      },
      getForm: () => form,
    }),
    [form],
  );

  const change = useCallback((key: TextField, value: string) => {
    setForm((prev) => (prev ? { ...prev, [key]: value } : prev));
  }, []);

  /** 구성 용어를 바꾼다. 영문명이 비었거나 이전 구성으로 채운 값이면 구성 용어 영문명으로 다시 채운다(사람이 고친 값은 둔다). */
  const changeParts = useCallback((next: TermPart[]) => {
    setForm((prev) => (prev ? { ...prev, parts: next, engName: nextEngName(prev.engName, prev.parts, next) } : prev));
  }, []);

  /** [이 구성 사용] — 구성 후보를 구성 용어로 넣는다(결정 16, 사람이 확인해 고른다). */
  const applySuggestion = useCallback((s: CompoundSuggestion) => changeParts(partsFromSuggestion(s)), [changeParts]);

  const parts = form?.parts ?? NO_PARTS;
  // 의미를 고르지 않은 동음이의어가 있으면 구성 확인을 보내지 않는다 — 고른 조각만 보내면 「2개 이상」 같은 엉뚱한 문제가 나온다.
  const compoundCsv = firstUnresolved(parts) ? "" : partsCsv(parts);
  const currentKey = compoundKey(form?.termId ?? null, compoundCsv);
  // 합성어 확인은 구성 용어가 있거나, 약어가 비었거나, 약어에 _ 가 있을 때만 묻는다(서버가 사전 전체를 읽는 무거운 확인이다).
  // 평범한 단일어 약어(예 CUS)면 묻지 않고 구성 후보도 숨긴다. 그때 약어를 더 고쳐도 다시 묻지 않게 의존 값은 null 로 둔다.
  const wantCompound = form != null && wantsCompoundCheck(parts, form.engAbbr);
  const compoundAbbr = wantCompound ? form.engAbbr : null;

  /**
   * A-RECO — D-002(표기)·D-007(영문명)·영문 약어·구성 용어 중 하나라도 바뀌고 표기가 2자 이상이면 디바운스 후 compare 1회.
   * 합성어 확인(D-172)을 함께 받는다 — 약어는 옛 약어로 구성 후보를 찾는 데(결정 16), 구성 용어는 자동 약어·문제를 받는 데 쓴다.
   * 정의는 추천에 쓰지 않으므로(결정 7) 정의를 고쳐도 다시 묻지 않는다.
   */
  useDebouncedEffect(
    async (signal) => {
      if (!form || form.termName.trim().length < MIN_RECOMMEND_LENGTH) {
        setCandidates((prev) => (prev.length === 0 ? prev : []));
        setStage2Enabled(false);
        setCompound((prev) => (prev == null ? prev : null));
        return;
      }
      try {
        const payload = await recommend(
          form.termId,
          form.termName,
          form.engName,
          signal,
          { stage1TopN, stage2TopN },
          compoundAbbr != null ? { engAbbr: compoundAbbr, partIds: compoundCsv } : undefined,
        );
        setCandidates(payload.candidates ?? []);
        setStage2Enabled(!!payload.stage2Enabled);
        setGuide(scoreGuideOf(payload.scoreGuide));
        setCompound(payload.compound ? { key: currentKey, termId: form.termId, info: payload.compound } : null);
      } catch (e) {
        if (e instanceof Error && e.name === "AbortError") return;
        // 추천 실패는 조용히 무시한다 — 화면 핵심 흐름(저장)을 막지 않는다.
      }
    },
    [form?.termName, form?.engName, form?.termId, compoundAbbr, compoundCsv, stage1TopN, stage2TopN],
    300,
  );

  /** B-005/GB-001 동의어로 확정 — D12(a): 후보의 termName+후보의 systems 를 "{name}({systems})" 로 붙인다. */
  const handleConfirmSynonym = useCallback((candidate: RecommendCandidate) => {
    const systemsPart = candidate.systems && candidate.systems.length > 0 ? `(${candidate.systems.join(",")})` : "";
    const entry = `${candidate.termName}${systemsPart}`;
    setForm((prev) => {
      if (!prev) return prev;
      const existing = prev.synonyms.split(",").map((s) => s.trim()).filter(Boolean);
      if (existing.includes(entry)) return prev;
      return { ...prev, synonyms: [...existing, entry].join(",") };
    });
  }, []);

  const recoRows = useMemo(
    () =>
      orderCandidates(candidates.filter((c) => c.stage === "1" || stage2Enabled)).map((c) => ({
        ...c,
        recoKey: `${c.stage}-${c.termId}`,
        stageText: c.stage === "1" ? "1차 이름" : "2차 의미",
        systemsText: (c.systems ?? []).join(", "),
        scoreText: c.score.toFixed(2),
        weak: isWeakCandidate(c, guide),
      })),
    [candidates, stage2Enabled, guide],
  );
  // 열 정의는 폼 값이 아니라 "폼이 있는지"·"새 용어인지"에만 의존한다 — 폼 객체에 의존하면 한 글자마다 추천 그리드 셀이 다시 그려진다(R12).
  const hasForm = form != null;
  const isNew = form != null && form.termId == null;
  const recoColumns = useMemo<GridColumn[]>(
    () => [
      ...RECO_COLUMNS_BASE.map((col) =>
        col.key === "termName"
          ? {
              ...col,
              render: (v: unknown, r: Record<string, unknown>) => (
                <span data-testid={`reco-candidate-${String(r.recoKey)}`}>{String(v ?? "")}</span>
              ),
            }
          : col,
      ),
      {
        key: "confirm",
        header: "",
        meta: false,
        width: 1,
        minWidth: RECO_ACTION_MIN_WIDTH,
        align: "center",
        sortable: false,
        tooltip: false,
        render: (_v: unknown, r: Record<string, unknown>) =>
          isNew ? (
            // 저장이라 AI 도우미는 채팅 확인 뒤 누른다.
            <Button
              size="mini"
              data-testid={`reco-register-${String(r.recoKey)}`}
              aiPress="confirm"
              disabled={!canRegisterAlias || busy}
              onClick={() => onRegisterAlias(r as unknown as RecommendCandidate)}
            >
              별칭으로 등록
            </Button>
          ) : (
            <Button size="mini" data-testid={`reco-confirm-${String(r.recoKey)}`} aiPress="direct" disabled={!hasForm} onClick={() => handleConfirmSynonym(r as unknown as RecommendCandidate)}>
              동의어로 확정
            </Button>
          ),
      },
    ],
    [hasForm, isNew, busy, canRegisterAlias, onRegisterAlias, handleConfirmSynonym],
  );

  const disabled = !form || busy;

  // 합성어 확인 — 자동 약어·문제·같은 구성 합성어는 지금 구성으로 받은 결과만 쓴다. 구성 후보는 같은 용어면 새 결과가 올 때까지 둔다.
  const isCompound = parts.length > 0;
  const fresh = compound && compound.key === currentKey ? compound.info : null;
  const suggestions =
    wantCompound && compound && compound.termId === form.termId ? (compound.info.suggestions ?? NO_SUGGESTIONS) : NO_SUGGESTIONS;
  const derivedAbbr = fresh?.derivedAbbr ?? deriveAbbr(parts) ?? "";
  const engAbbr = form?.engAbbr ?? "";
  const field = (key: TextField, placeholder?: string) => (
    <Input value={form?.[key] ?? ""} placeholder={placeholder} disabled={disabled} onChange={(v) => change(key, v)} />
  );
  const area = (key: TextField, rows: number) => (
    <Textarea value={form?.[key] ?? ""} rows={rows} disabled={disabled} onChange={(v) => change(key, v)} />
  );

  return (
    <>
      <div style={FORM_AREA_STYLE} data-testid="term-detail-form">
        <table style={DETAIL_TABLE_STYLE}>
          <tbody>
            <Row name="termName" label="표기" required>{field("termName")}</Row>
            <Row name="senseNo" label="의미 번호" required>{field("senseNo")}</Row>
            <Row name="definition" label="정의" required>{area("definition", 3)}</Row>
            <Row name="context" label="맥락">{field("context")}</Row>
            <Row name="systems" label="사용 시스템">{field("systems", "MES,ERP")}</Row>
            <Row name="parts" meta={false} label="구성 용어">
              {/* 용어가 바뀌면 [찾기] 입력·결과를 비운다(다른 용어에서 찾던 결과를 넣지 않게). */}
              <PartsField
                key={form?.termId ?? "new"}
                parts={parts}
                selfTermId={form?.termId ?? null}
                disabled={disabled}
                onChange={changeParts}
              />
              <CompoundCheck
                problems={isCompound ? (fresh?.problems ?? NO_PROBLEMS) : NO_PROBLEMS}
                sameCompound={isCompound ? (fresh?.sameCompound ?? null) : null}
                isNew={isNew}
                canRegisterAlias={canRegisterAlias}
                busy={busy}
                onRegisterAlias={onRegisterAlias}
              />
            </Row>
            {suggestions.length > 0 && (
              <Row name="compoundSuggestions" meta={false} label="구성 후보">
                <SuggestionList suggestions={suggestions} parts={parts} disabled={disabled} onUse={applySuggestion} />
              </Row>
            )}
            <Row name="engName" label="영문명">
              {field("engName")}
              {isCompound && <Note>{PARTS_ENG_NAME_HINT}</Note>}
            </Row>
            <Row name="engAbbr" label="영문 약어">
              {isCompound ? (
                <>
                  <Input value={derivedAbbr} readOnly disabled={disabled} data-testid="term-derived-abbr" />
                  <Note testId="term-derived-abbr-hint">{DERIVED_ABBR_HINT}</Note>
                </>
              ) : (
                <>
                  {field("engAbbr")}
                  {singleAbbrHasUnderscore(parts, engAbbr) && (
                    <WarnNote testId="term-single-abbr-warning">{SINGLE_ABBR_UNDERSCORE_WARNING}</WarnNote>
                  )}
                </>
              )}
            </Row>
            <Row name="synonyms" label="동의어">{field("synonyms", "배치(ERP)")}</Row>
            <Row name="aliases" label="별칭">{field("aliases", "날짜,년월일")}</Row>
            <Row name="stdBasis" label="표준 결정 근거">{area("stdBasis", 2)}</Row>
          </tbody>
        </table>
        {!form && (
          <p style={{ padding: "var(--spacing-md)", color: "var(--color-text-muted)" }}>
            목록에서 행을 선택하거나 [등록] 을 눌러 작성하세요.
          </p>
        )}
      </div>

      <RecoPanel
        rows={recoRows}
        columns={recoColumns}
        stage2Enabled={stage2Enabled}
        stage1Count={stage1Count}
        stage2Count={stage2Count}
        onStage1CountChange={setStage1Count}
        onStage2CountChange={setStage2Count}
      />
    </>
  );
});

/**
 * 추천 개수 입력 칸 하나(라벨 + 숫자 칸). 범위 밖 값이면 칸을 오류 모양으로 보이고 서버 설정을 쓴다.
 * 그리드 머리줄은 한 줄(높이 고정)이라 좁은 상세 칸(약 450)에서도 빠른 검색 칸이 남도록 라벨은 짧게(`short`, 예 「1차」), 칸은 3자리 폭으로 둔다.
 * 온전한 이름은 aria-label·툴팁에 둔다.
 */
function RecoCountField({
  label,
  short,
  value,
  disabled,
  testId,
  onChange,
}: {
  label: string;
  short: string;
  value: string;
  disabled?: boolean;
  testId: string;
  onChange: (v: string) => void;
}) {
  const hint = `${label} 추천 개수 — ${RECO_COUNT_MIN}~${RECO_COUNT_MAX}. 비우면 서버 설정(5)을 씁니다.`;
  const invalid = value.trim() !== "" && parseRecoCount(value) === undefined;
  return (
    <label title={hint} style={{ display: "inline-flex", alignItems: "center", gap: "var(--spacing-xs)", whiteSpace: "nowrap" }}>
      <span>{short}</span>
      <Input
        type="number"
        data-testid={testId}
        aria-label={`${label} 추천 개수`}
        aria-invalid={invalid}
        title={hint}
        className={invalid ? "form-error" : undefined}
        min={RECO_COUNT_MIN}
        max={RECO_COUNT_MAX}
        step={1}
        value={value}
        disabled={disabled}
        style={{ width: 48 }}
        onChange={onChange}
      />
    </label>
  );
}

/** 유사어 추천 그리드 — 상세 칸 입력 중에는 props 가 그대로라 다시 그리지 않는다(R12). */
const RecoPanel = memo(function RecoPanel({
  rows,
  columns,
  stage2Enabled,
  stage1Count,
  stage2Count,
  onStage1CountChange,
  onStage2CountChange,
}: {
  rows: Record<string, unknown>[];
  columns: GridColumn[];
  stage2Enabled: boolean;
  stage1Count: string;
  stage2Count: string;
  onStage1CountChange: (v: string) => void;
  onStage2CountChange: (v: string) => void;
}) {
  return (
    <GridPanel
      title={`유사어 추천${stage2Enabled ? "" : " (1차 이름 비교만, 임베딩 인코더 꺼짐)"}`}
      count={rows.length}
      style={RECO_PANEL_STYLE}
      headerExtra={
        <>
          <RecoCountField label="1차 이름" short="1차" value={stage1Count} testId="reco-count-stage1" onChange={onStage1CountChange} />
          <RecoCountField
            label="2차 의미"
            short="2차"
            value={stage2Count}
            disabled={!stage2Enabled}
            testId="reco-count-stage2"
            onChange={onStage2CountChange}
          />
        </>
      }
    >
      <style href="mdm-term-reco-style" precedence="default">
        {RECO_STYLE_CSS}
      </style>
      <AgDataGrid gridId="similarReco"
        ariaLabel="유사어 추천"
        columnSizing="fit"
        columns={columns}
        data={rows}
        rowKey="recoKey"
        getRowClassExtra={recoRowClass}
        rowClassRefreshToken={rows}
        emptyMessage="표기를 2자 이상 입력하면 비슷한 용어를 보여 줍니다."
      />
    </GridPanel>
  );
});
