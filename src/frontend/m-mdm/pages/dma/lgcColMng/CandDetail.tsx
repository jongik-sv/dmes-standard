"use client";

/**
 * 용어 대상 상세(A-CDETAIL, 기능설계서 §4.2). 시안 `TermMatch` 오른쪽 상자 순서대로 그린다.
 * 「낱말」 머리 → 항목 표(LLM 유추 / 확정 값(사람), D-101) → KURE 비슷한 용어(D-102) → 참고사항(D-103) → 검사(D-105) → 사람 힌트(D-106) → 근거(D-104) →
 * 단추.
 * 확정 칸 초안·힌트 초안은 이 부품 안에 둔다(입력마다 탭 전체가 다시 그려지지 않게). 고른 대상·상세가 바뀌면 초안을 새로 채운다.
 * 대표 용어는 KURE 후보가 먼저 보이고, 「사전 찾기」 칸에 치면 잠시 뒤 사전 전체(`termLookup`)에서 찾아 선택지에 더한다.
 */
import { Fragment, createContext, memo, useContext, useEffect, useMemo, useRef, useState } from "react";

import { DETAIL_LABEL_CELL, DETAIL_TABLE_STYLE, DETAIL_VALUE_CELL, PanelFrame } from "@dk-oasis/shared/layout";
import { AgDataGrid, type GridColumn } from "@dk-oasis/shared/grid";
import { Badge, Button, InfoTip, Input, LinkButton, NoticeBox, Select, Textarea } from "@dk-oasis/shared/form";
import { openMdmPage } from "@/shell";
import { scoreGuideOf } from "@/score-guide";
import { HIGHLIGHT_MARK_STYLE, HighlightText, MutedText } from "@dk-oasis/shared/card";
import { TokenChipInput } from "@dk-oasis/shared/token-chip-input";
import { uiCols } from "@/ui-meta";

import { termLookup } from "./CandApi";
import { CandStatBadge, KureActCell, KureActionContext, kureScoreText, type KureActionValue } from "./CandParts";
import { CandAlignEditor, type CandAlignSave } from "./CandAlign";
import {
  kureRepValue,
  repCandValue,
  abbrHintLabel,
  abbrHintTitle,
  abbrHintTone,
  actionLabel,
  aiText,
  canDeleteCand,
  columnPieces,
  checksSummary,
  confBadge,
  draftToFix,
  editedKeys,
  evidenceMark,
  evidenceRows,
  evidenceTables,
  inferFixAction,
  initialDraft,
  isFailedCheck,
  isListKey,
  isStrongKure,
  mergeChecks,
  refFillDraft,
  repTermOptions,
  repTermText,
  splitPartsOf,
  sysUseText,
} from "./CandHelpers";
import {
  CAND_ACTION_OPTIONS,
  CAND_FIELD_ROWS,
  CAND_HINT_MAX,
  CAND_HINT_PLACEHOLDER,
  CAND_SURFACES_MAX,
  EVIDENCE_TABLES_SHOWN,
  TERM_LOOKUP_DEBOUNCE_MS,
  TERM_LOOKUP_LIMIT,
  type CandDraft,
  type CandEditKey,
  type CandHintKind,
  type CandFixPayload,
  type CandListKey,
  type RefKureRow,
  type CandTextKey,
  type CandView,
  type KureRow,
  type TermLookupRow,
  type InferFixAction,
} from "./CandTypes";

const EMPTY_TEXT = "—";
/** 용어 관리 화면(componentPath) — KURE 용어명 링크가 연다. */
const TERM_MNG_PAGE = "dma/termMng";

/** D-102 KURE 후보. `strong`(점수가 지금 모델 기준 이상, `isStrongKure`)인 행은 진하게, 행마다 [별칭으로 등록](GB-101)·등록한 행은 [등록 취소](GB-102). */
export const KURE_COLUMNS: GridColumn[] = uiCols([
  {
    key: "termName",
    header: "용어명",
    width: 2,
    minWidth: 100,
    render: (v, row) => {
      const text = String(v ?? "");
      const name = row.strong || row.sameBy ? <strong>{text}</strong> : text;
      if (row.provisional || row.termId == null) return <span title={`확인함 대상 「${String(row.word ?? "")}」 — 등록 전`}>{name}</span>;
      // 등록 용어 — 누르면 용어 관리에서 이 용어를 조회한다(2026-12-22)
      return (
        <LinkButton
          title={`용어 관리에서 「${text}」 조회`}
          data-testid={`lgc-cand-kure-term-${String(row.termId)}`}
          onClick={() => openMdmPage(TERM_MNG_PAGE, { keyword: text, termId: String(row.termId) })}
        >
          {name}
        </LinkButton>
      );
    },
  },
  {
    key: "kind",
    header: "구분",
    width: 1,
    minWidth: 76,
    // 등록 = 용어 관리에 있음, 등록 대상 = 확인함 대상(등록 전 용어)
    render: (_v, row) =>
      row.provisional || row.termId == null ? (
        <Badge tone="primary" label="등록 대상" title="확인함 대상 — 아직 용어 관리에 없음" />
      ) : (
        <Badge tone="success" label="등록" title="용어 관리에 등록된 용어" />
      ),
  },
  { key: "abbr", header: "약어", width: 1, minWidth: 70 },
  { key: "score", header: "점수", width: 1, minWidth: 60, align: "right", render: (v) => kureScoreText(v as number | null) },
  { key: "reason", header: "찾은 근거", width: 1, minWidth: 70 },
  {
    key: "act",
    header: "",
    width: 2,
    minWidth: 120,
    render: (_v, row) => (
      <KureActCell termId={row.termId == null ? null : Number(row.termId)} candId={row.candId == null ? null : Number(row.candId)} />
    ),
  },
], []);

const ROW = { display: "flex", flexWrap: "wrap", gap: "var(--spacing-xs)", alignItems: "baseline" } as const;
const CELL_ROW = { display: "flex", flexWrap: "wrap", gap: "var(--spacing-xs)", alignItems: "center" } as const;
const SECTION = { display: "flex", flexDirection: "column", gap: "var(--spacing-xs)" } as const;
const BODY = { display: "flex", flexDirection: "column", gap: "var(--spacing-sm)", padding: "0 var(--spacing-sm) var(--spacing-sm)" } as const;
/** 단추 줄 — 상세 본문이 스크롤돼도 위에 붙어 있다. 확인 저장(주 단추)은 오른쪽 끝. */
const ACTION_BAR = {
  position: "sticky",
  top: 0,
  zIndex: 2,
  display: "flex",
  flexWrap: "wrap",
  gap: "var(--spacing-xs)",
  alignItems: "center",
  padding: "var(--spacing-xs) 0",
  background: "var(--color-bg-surface, var(--mantine-color-body, #fff))",
  borderBottom: "1px solid var(--color-border, #e5e7eb)",
} as const;
const EVIDENCE_TABLE = { ...DETAIL_TABLE_STYLE, tableLayout: "fixed" } as const;
const MONO = { fontFamily: "var(--font-mono, ui-monospace, monospace)", wordBreak: "break-all" } as const;
/** 사용 테이블 앞 소유자(스키마) — 흐리게. */
const MUTED_OWNER = { color: "var(--color-text-muted, #868e96)" } as const;
const CHIPS = { display: "flex", flexWrap: "wrap", gap: 4, alignItems: "center" } as const;
const CHECK_LIST = { margin: "4px 0 0", paddingLeft: 18 } as const;
/** 근거 표 처음 보이는 행 수. */
const EVIDENCE_ROWS = 5;

/** 근거 표 기존 컬럼명 칸 — 첫째 옛 약어 단서를 강조하고, 그 행에서 아는 약어로 안 풀린 다른 조각은 굵게. */
/** 그 행 낱말 단서 조각 — 자리 맞춤·등록 약어와 같음은 바탕 강조, 자리 불확실은 굵게(툴팁). */
function ColumnMarked({ name, at, kind }: { name: string; at: readonly number[]; kind: CandHintKind | null }) {
  if (!name) return <>{EMPTY_TEXT}</>;
  return (
    <>
      {columnPieces(name, at, kind).map((p, i) =>
        p.kind === "hint" ? (
          <mark key={i} style={HIGHLIGHT_MARK_STYLE}>
            {p.text}
          </mark>
        ) : p.kind === "unsure" ? (
          <strong key={i} title="자리 불확실 — 다른 낱말 조각일 수 있음">
            {p.text}
          </strong>
        ) : (
          <span key={i}>{p.text}</span>
        ),
      )}
    </>
  );
}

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
  parts: "",
};
/** 별칭·동의어 칸 안내 — 말 하나씩 Enter·쉼표로 칩. */
const LIST_PLACEHOLDER: Record<CandListKey, string> = { aliases: "예: 어닐링 (Enter)", synonyms: "예: ANN, Annealing (Enter)" };

/** 상세 단추를 누를 수 있는가 — 권한·상태는 탭이 정한다. */
export interface CandDetailPerms {
  save: boolean;
  /** 사람 힌트 저장(`candHint`). */
  hint: boolean;
  /** 덩어리 나누기(`candSplit`). */
  split: boolean;
  /** 낱말 바꾸기(`candRename`). */
  rename: boolean;
  infer: boolean;
  hold: boolean;
  reject: boolean;
  release: boolean;
  /** 용어 대상 삭제(`candDelete`, 표준 관리자). */
  del: boolean;
  /** 합치기 취소(`wordCut` undo — 낱말 합치기와 같은 권한). */
  uncut: boolean;
  /** 근거 다시 분해(`split`, 표준 관리자). */
  resplit: boolean;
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
  /** `fixAction` = 사람이 정한 조치(합성어). 없으면 LLM 이 고른다. */
  onReinfer: (fixAction?: InferFixAction) => void;
  onHold: () => void;
  onReject: () => void;
  onRelease: () => void;
  /** [삭제] — 걸린 행이 없고 등록 끝·나눔이 아닌 대상을 지운다(확인 창은 탭이 띄운다). */
  onDelete: () => void;
  /** accept=true 면 유추 값 그대로 확인. */
  onSave: (fix: CandFixPayload, accept: boolean) => void;
  /** [힌트 저장] — 빈 글이면 지운다. */
  onSaveHint: (hint: string) => void;
  /** 사람 옛 약어 저장 — 빈 글이면 지운다(계산 값으로). */
  onSaveOldAbbr: (oldAbbr: string) => void;
  /** [힌트 넣고 유추 다시] — 힌트를 저장한 뒤 이 낱말을 다시 유추한다. */
  onHintReinfer: (hint: string, fixAction?: InferFixAction) => void;
  /** [재분해] — 이 낱말에 걸린 행을 지금 용어 사전으로 다시 분해한다(표준 관리자). */
  onResplit: () => void;
  /** 직접 맞추기 저장·되돌리기. */
  onAlign: (v: CandAlignSave) => void;
  /** [나누기] — 붙여 쓴 덩어리를 조각으로 나누는 창을 연다. */
  onSplit: () => void;
  /** [낱말 바꾸기] — 잘못 자른 낱말을 바른 낱말로 바꾸는 창을 연다. */
  onRename: () => void;
  /** [합치기 취소] — 사람이 합치거나 자른 낱말을 빼고 다시 분해한다(확인 창은 탭이 띄운다). */
  onUncut: () => void;
}

/** 참고 용어집 [채우기] 문맥 — 열 정의가 모듈 상수라 처리 함수를 문맥으로 넘긴다. */
const RefFillContext = createContext<{ disabled: boolean; onFill: (r: RefKureRow) => void }>({ disabled: true, onFill: () => {} });

const RefFillCell = memo(function RefFillCell({ row }: { row: RefKureRow }) {
  const ctx = useContext(RefFillContext);
  return (
    <Button size="mini" disabled={ctx.disabled} onClick={() => ctx.onFill(row)} title="용어명·약어·영문명을 확정 값(사람)에 채웁니다." data-testid={`lgc-cand-ref-fill-${row.refId}`}>
      채우기
    </Button>
  );
});

/** 참고 사전 KURE 행(참고만) — 단어·영문명·약어·점수, [채우기]. */
const REF_KURE_COLUMNS: GridColumn[] = uiCols([
  { key: "srcName", header: "용어집", width: 2, minWidth: 100 },
  { key: "category", header: "구분", width: 1, minWidth: 70 },
  { key: "termName", header: "단어", width: 2, minWidth: 100 },
  { key: "engName", header: "영문명", width: 2, minWidth: 100 },
  { key: "abbr", header: "약어(참고)", width: 1, minWidth: 70 },
  { key: "score", header: "점수", width: 1, minWidth: 60, align: "right", render: (v) => kureScoreText(v as number | null) },
  { key: "fill", header: "", width: 1, minWidth: 70, render: (_v, row) => <RefFillCell row={row as unknown as RefKureRow} /> },
], []);

const NO_REF_KURE: RefKureRow[] = [];
/** KURE 비슷한 용어·참고 용어집 표 높이 — 머리줄 + 5행(행 26px). 나머지 행은 표 안에서 스크롤한다. */
const KURE_ROWS = 5;
const KURE_HEIGHT = 32 + KURE_ROWS * 26 + 2;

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
  onDelete,
  onSave,
  onSaveHint,
  onSaveOldAbbr,
  onHintReinfer,
  onResplit,
  onAlign,
  onSplit,
  onRename,
  onUncut,
}: CandDetailProps) {
  const cand = view?.cand ?? null;
  const ai = view?.ai ?? null;
  const kure = view?.kure ?? NO_KURE;
  const refKure = view?.refKure ?? NO_REF_KURE;
  const refKureData = useMemo(() => refKure as unknown as Record<string, unknown>[], [refKure]);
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

  // ── 사람 힌트 초안 — 확정 칸과 따로 「고치는 중」을 지킨다(유추가 끝나 상세를 다시 읽어도 치던 글을 지우지 않는다) ──
  const [hintDraft, setHintDraft] = useState("");
  const hintDirtyRef = useRef(false);
  const hintShownIdRef = useRef<number | null>(null);
  useEffect(() => {
    const id = view?.cand.candId ?? null;
    if (id !== hintShownIdRef.current || !hintDirtyRef.current) {
      setHintDraft(view?.cand.hint ?? "");
      hintDirtyRef.current = false;
    }
    hintShownIdRef.current = id;
  }, [view]);

  // ── 사람 옛 약어 초안 — 힌트와 같은 방식 ──
  const [oldAbbrDraft, setOldAbbrDraft] = useState("");
  const oldAbbrDirtyRef = useRef(false);
  const oldAbbrShownIdRef = useRef<number | null>(null);
  useEffect(() => {
    const id = view?.cand.candId ?? null;
    if (id !== oldAbbrShownIdRef.current || !oldAbbrDirtyRef.current) {
      setOldAbbrDraft(view?.cand.oldAbbr ?? "");
      oldAbbrDirtyRef.current = false;
    }
    oldAbbrShownIdRef.current = id;
  }, [view]);
  const oldAbbrBad = oldAbbrDraft.trim() !== "" && !/^[A-Za-z0-9_]{1,60}$/.test(oldAbbrDraft.trim());

  // ── 대표 용어 사전 찾기 — 치고 잠시 뒤 서버에서 찾는다. 고른 적 있는 결과는 이름을 기억해 선택지에 남긴다 ──
  const [lookupText, setLookupText] = useState("");
  const [found, setFound] = useState<TermLookupRow[]>([]);
  const [lookupBusy, setLookupBusy] = useState(false);
  const [lookupNote, setLookupNote] = useState<string | null>(null);
  const draftRepRef = useRef("");
  draftRepRef.current = draft.repTermId;
  useEffect(() => {
    setLookupText("");
    setFound([]);
    setLookupNote(null);
  }, [view?.cand.candId]);
  useEffect(() => {
    const k = lookupText.trim();
    if (k === "") {
      setLookupNote(null);
      return;
    }
    let alive = true;
    const timer = setTimeout(() => {
      setLookupBusy(true);
      termLookup(k, TERM_LOOKUP_LIMIT)
        .then((rows) => {
          if (!alive) return;
          // 새 결과 + 지금 고른 값(전 결과에 있으면) — 고른 용어 이름이 사라지지 않게
          setFound((prev) => [...rows, ...prev.filter((p) => String(p.termId) === draftRepRef.current && !rows.some((r) => r.termId === p.termId))]);
          setLookupNote(rows.length === 0 ? "사전에 맞는 용어가 없습니다" : `사전에서 ${rows.length}건 찾음`);
        })
        .catch(() => {
          if (alive) setLookupNote("사전 찾기에 실패했습니다");
        })
        .finally(() => {
          if (alive) setLookupBusy(false);
        });
    }, TERM_LOOKUP_DEBOUNCE_MS);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [lookupText]);
  const edited = useMemo(() => (view ? editedKeys(draft, ai) : new Set<CandEditKey>()), [ai, draft, view]);
  const repOptions = useMemo(
    () => repTermOptions(kure, draft.repTermId, view?.fix?.repTermName ?? view?.fix?.repCandName ?? ai?.repTermName, found),
    [ai, draft.repTermId, found, kure, view],
  );
  const set = (k: CandTextKey, v: string) => {
    dirtyRef.current = true;
    setDraft((p) => ({ ...p, [k]: v }));
  };
  const setList = (k: CandListKey, v: string[]) => {
    dirtyRef.current = true;
    setDraft((p) => ({ ...p, [k]: v.slice(0, CAND_SURFACES_MAX) }));
  };

  const fixAction = inferFixAction(draft, ai);
  const registered = stat === "REGISTERED";
  const splitDone = stat === "SPLIT";
  const parked = stat === "HOLD" || stat === "REJECTED" || splitDone;
  /** 나눔은 되돌리기 전까지 다른 단추를 막는다(분해 규칙이라 값을 고칠 일이 없다). */
  const locked = !view || busy || registered || splitDone;
  const refFillOff = locked || !perms.save;
  const refFill = useMemo(
    () => ({
      disabled: refFillOff,
      onFill: (r: RefKureRow) => {
        dirtyRef.current = true;
        setDraft((p) => refFillDraft(p, r));
      },
    }),
    [refFillOff],
  );
  const splittable = stat === "NEW" || stat === "INFERRED" || stat === "CONFIRMED" || stat === "HOLD";
  const splitParts = splitDone ? (view?.suggestParts ?? []) : [];
  /** LLM 나누기 제안 조각 — 조치가 SPLIT 이고 조각이 2개 이상일 때. */
  const aiSplit = ai?.action === "SPLIT" ? splitPartsOf(ai.parts) : [];
  const aiSplitNote = (p: string, i: number): string => {
    const n = ai?.partNotes?.[i];
    return n && n.word === p && n.termName && n.termName !== p ? `${p} (${n.termName}${n.engAbbr ? ` ${n.engAbbr}` : ""})` : p;
  };
  const inputOff = locked || !perms.save;
  const hintOff = locked || !perms.hint;
  const hintTooLong = hintDraft.trim().length > CAND_HINT_MAX;
  const settleHint = (fn: (h: string) => void) => () => {
    hintDirtyRef.current = false;
    fn(hintDraft.trim());
  };
  const inferredAt = cand?.inferredAt ?? ai?.at ?? ai?.inferredAt ?? null;
  const model = ai?.model ?? cand?.model ?? null;
  const metaText = `설명 ${view?.descCount ?? EMPTY_TEXT}종 · ${cand?.srcRowCnt ?? EMPTY_TEXT}행 · 유추 ${inferredAt ?? (ai ? EMPTY_TEXT : "전")}`;
  const sysUse = sysUseText(view?.sources);
  const checks = useMemo(() => mergeChecks(view?.checks, ai?.checks), [ai?.checks, view?.checks]);
  const evidence = useMemo(() => evidenceRows(view?.sources, view?.sourceGroups), [view?.sourceGroups, view?.sources]);
  const [evidenceAll, setEvidenceAll] = useState(false);
  useEffect(() => setEvidenceAll(false), [view?.cand.candId]);
  /** 직접 맞추기를 연 근거 행. 저장하면 행의 맞춤 상태가 바뀌어 저절로 닫힌다. */
  const [alignKey, setAlignKey] = useState<string | null>(null);
  useEffect(() => setAlignKey(null), [view?.cand.candId]);
  // 등록 끝 용어도 근거는 다시 맞출 수 있다(등록된 약어는 그대로)
  const evidenceOff = !view || busy;
  const shownEvidence = evidenceAll ? evidence : evidence.slice(0, EVIDENCE_ROWS);
  const abbrHints = view?.abbrHints ?? [];
  // 자리 맞춘 단서가 없을 때만 남은 조각이 온다 — 그때는 「남은 조각(자리 불확실)」 로 부른다
  const leftoverOnly = abbrHints.length > 0 && abbrHints.every((h) => h.kind === "LEFTOVER");
  const conf = confBadge(ai?.confidence);
  const failedChecks = checks.filter(isFailedCheck);
  const checkSummary = checksSummary(checks);
  const aliasName = kureAction.aliasTermId != null ? repTermText(kureAction.aliasTermId, kure) : null;
  const aliasCandName =
    kureAction.aliasCandId != null ? (view?.fix?.repCandName ?? repTermText(repCandValue(kureAction.aliasCandId), kure)) : null;
  // 확인함 대상 행은 용어 ID 가 없다 — 행 열쇠는 대표 칸 값(용어 ID 또는 「cand:ID」)
  const kureNear = scoreGuideOf(view?.kureGuide).wordNear;
  const kureData = useMemo(
    () => kure.map((k) => ({ ...k, kureKey: kureRepValue(k), strong: isStrongKure(k, kureNear) })) as unknown as Record<string, unknown>[],
    [kure, kureNear],
  );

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
      return (
        <div style={SECTION}>
          <Select value={draft.repTermId} onChange={(v) => set("repTermId", v)} options={repOptions} placeholder="없음" disabled={inputOff} aria-label={aria} />
          <Input
            value={lookupText}
            onChange={setLookupText}
            disabled={inputOff}
            aria-label="대표 용어 사전 찾기"
            placeholder="사전 찾기: 용어명·약어·별칭·동의어 (예: 발주, PORD)"
          />
          {lookupBusy ? <MutedText>사전 찾는 중…</MutedText> : lookupNote ? <MutedText>{lookupNote} · 위 목록에서 고르세요(KURE 후보 먼저)</MutedText> : null}
        </div>
      );
    if (k === "definition") return <Textarea value={draft.definition} onChange={(v) => set("definition", v)} rows={2} disabled={inputOff} aria-label={aria} />;
    return (
      <Input
        value={draft[k]}
        onChange={(v) => set(k, v)}
        disabled={inputOff}
        aria-label={aria}
        placeholder={k === "partAbbrs" ? "SHT + CNT" : k === "parts" ? "전주문 / 칼라 / 후처리 (조치 「나누기」)" : undefined}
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
          <div style={ACTION_BAR} data-testid="lgc-cand-detail-buttons">
            <Button aiPress="confirm" disabled={locked || !perms.infer} onClick={settle(() => onReinfer(fixAction))}>
              유추 다시
            </Button>
            {parked ? (
              <Button disabled={!view || busy || !perms.release} onClick={settle(onRelease)}>
                되돌리기
              </Button>
            ) : null}
            <Button disabled={locked || stat === "HOLD" || !perms.hold} onClick={settle(onHold)}>
              보류
            </Button>
            <Button disabled={locked || stat === "REJECTED" || !perms.reject} onClick={settle(onReject)}>
              반려(용어 아님)
            </Button>
            <Button disabled={locked || !splittable || !perms.split} onClick={onSplit}>
              나누기
            </Button>
            <Button disabled={locked || !splittable || !perms.rename} onClick={onRename}>
              낱말 바꾸기
            </Button>
            {cand?.manual ? (
              <Button
                aiPress="confirm"
                disabled={!view || busy || registered || !perms.uncut}
                title="낱말 합치기·낱말로 자르기로 만든 낱말을 빼고 걸린 설명을 다시 분해합니다. 나눔 상태여도 바로 풉니다."
                onClick={settle(onUncut)}
                data-testid="lgc-cand-uncut"
              >
                합치기 취소
              </Button>
            ) : null}
            <Button
              aiPress="confirm"
              disabled={!view || busy || !perms.del || !canDeleteCand(stat, cand?.srcRowCnt)}
              title={view && (cand?.srcRowCnt ?? 0) > 0 ? "걸린 행이 있어 지울 수 없습니다." : undefined}
              onClick={settle(onDelete)}
            >
              삭제
            </Button>
            <span style={{ flex: 1 }} />
            <Button aiPress="confirm" disabled={locked || !ai || !perms.save} onClick={settle(() => onSave(draftToFix(initialDraft(ai, null)), true))}>
              유추 값 그대로 확인
            </Button>
            <Button variant="primary" aiPress="confirm" disabled={locked || !perms.save} onClick={settle(() => onSave(draftToFix(draft), false))}>
              확인 저장
            </Button>
          </div>
          {word ? null : <MutedText>왼쪽 목록에서 낱말을 고르면 상세가 보입니다.</MutedText>}
          {cand?.inferErr ? <NoticeBox tone="warning">마지막 유추 실패: {cand.inferErr}</NoticeBox> : null}
          {aiSplit.length > 1 && splittable ? (
            <NoticeBox testId="lgc-cand-ai-split">
              <div style={ROW}>
                <strong>LLM 나누기 제안</strong>
                {aiSplit.map((p, i) => (
                  <Badge key={`${p}-${i}`} label={aiSplitNote(p, i)} tone="primary" variant="soft" />
                ))}
                <Button size="sm" disabled={locked || !perms.split} onClick={onSplit}>
                  제안대로 나누기
                </Button>
              </div>
            </NoticeBox>
          ) : null}
          {splitDone ? (
            <NoticeBox testId="lgc-cand-split-parts">
              <strong>나눔</strong> {splitParts.join(" / ")} — 분해할 때 이 조각으로 나눕니다. 풀려면 [되돌리기]를 누르세요.
            </NoticeBox>
          ) : null}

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
              <InfoTip
                label="KURE 비슷한 용어 설명"
                testId="lgc-cand-kure-tip"
                text={[
                  "점수가 높은 용어 10개(5개씩 보이고 스크롤)",
                  `진하게 = 의미 점수 ${kureNear.toFixed(2)} 이상(기준은 임베딩 모델마다 다름)`,
                  "[별칭으로 등록]을 누르면 곧바로 그 용어의 별칭(ALIASES)에 저장",
                  "구분 「등록」 = 용어 관리에 있는 용어, 「등록 대상」 = 확인함 대상(등록 전, 별칭은 등록 때 함께 들어감)",
                  "낱말과 용어명·약어·별칭·동의어가 같은 등록 용어는 점수와 상관없이 맨 위(찾은 근거: 같은 용어명·같은 약어·별칭·동의어)",
                  "등록 용어 이름을 누르면 용어 관리에서 그 용어를 조회",
                ]}
              />
            </div>
            <AgDataGrid gridId="candKure" height={kure.length > KURE_ROWS ? KURE_HEIGHT : "auto"} columnSizing="fit" columns={KURE_COLUMNS} data={kureData} rowKey="kureKey" acceptScreenApply={false} />
            {aliasName ? (
              <NoticeBox tone="primary" testId="lgc-cand-alias-done">
                등록함: 「{aliasName}」 별칭에 「{word}」 추가 → 이 대상은 「등록 끝(별칭)」. 걸린 설명은 다시 분해합니다. 되돌리려면 [등록 취소]
              </NoticeBox>
            ) : null}
            {aliasCandName ? (
              <NoticeBox tone="primary" testId="lgc-cand-alias-cand-done">
                확인함: 「{aliasCandName}」(등록 전)을 대표로 「{word}」 를 별칭으로 둠 → 이 대상은 「확인함」. 등록하면 대표를 먼저 등록하고 별칭으로 넣습니다. 되돌리려면 [등록 취소]
              </NoticeBox>
            ) : null}
          </section>

          {/* D-103 참고사항 — 참고만 */}
          <section style={SECTION} data-testid="lgc-cand-ref">
            <div style={ROW}>
              <strong>참고 용어집</strong>
              <InfoTip
                label="참고 용어집 설명"
                testId="lgc-cand-ref-tip"
                text={[
                  "참고만 — 등록·분해·약어 판단에 쓰지 않음, 약어는 가져오지 않음",
                  "KURE 점수가 높은 단어 10개(5개씩 보이고 스크롤)",
                  "용어집 = 올린 출처, 구분 = 용어집 안 분류(유니업 = MES·ERP)",
                ]}
              />
            </div>
            <div style={ROW}>
              {view?.refKureTotal != null && view.refKureReady != null && view.refKureReady < view.refKureTotal ? (
                <MutedText>
                  준비 중 {view.refKureReady.toLocaleString()} / {view.refKureTotal.toLocaleString()} — 다시 열면 더 많이 비교합니다
                </MutedText>
              ) : null}
            </div>
            {refKure.length > 0 ? (
              <RefFillContext.Provider value={refFill}>
              <AgDataGrid gridId="candRefKure" height={KURE_HEIGHT} columnSizing="fit" columns={REF_KURE_COLUMNS} data={refKureData} rowKey="refId" acceptScreenApply={false} />
              </RefFillContext.Provider>
            ) : (
              <NoticeBox>없음</NoticeBox>
            )}
          </section>

          {/* D-105 검사 — 근거보다 위(2026-12-22) */}
          <NoticeBox testId="lgc-cand-checks" tone={checks.length === 0 ? undefined : checkSummary === "통과" ? "success" : "warning"}>
            <strong>검사</strong> {checkSummary}
            {failedChecks.length > 0 ? (
              <ul style={CHECK_LIST}>
                {failedChecks.map((c, i) => (
                  <li key={i}>
                    {c.code ? <code>{c.code}</code> : null} {c.message}
                  </li>
                ))}
              </ul>
            ) : null}
          </NoticeBox>

          {/* D-106 사람 힌트 — 다음 유추에 「담당자 힌트」로 넣는다 */}
          <section style={SECTION} data-testid="lgc-cand-hint">
            <div style={ROW}>
              <strong>힌트(유추에 넣음)</strong>
              <InfoTip label="힌트 설명" text="낱말을 아는 사람의 설명 — LLM 이 자기 추측보다 앞세움" />
            </div>
            <div style={ROW} data-testid="lgc-cand-old-abbr">
              <MutedText>옛 약어</MutedText>
              <InfoTip
                label="옛 약어 설명"
                text={[
                  "기존 컬럼명에서 이 낱말 자리에 쓰던 약어(예: 개수 → CNT).",
                  "비워 두면 계산 값(행이 가장 많은 조각)을 사용합니다. 정해 두면 목록 「옛 약어」(✎)와 유추 입력 약어 단서 첫째로 들어갑니다.",
                ]}
              />
              <div style={{ width: 160 }}>
                <Input
                  value={oldAbbrDraft}
                  onChange={(v) => {
                    oldAbbrDirtyRef.current = true;
                    setOldAbbrDraft(v.toUpperCase());
                  }}
                  disabled={hintOff}
                  aria-label="옛 약어"
                  placeholder={abbrHints[0]?.abbr ?? "예: CNT"}
                />
              </div>
              <Button
                size="sm"
                disabled={hintOff || oldAbbrBad || oldAbbrDraft.trim() === (view?.cand.oldAbbr ?? "")}
                onClick={() => {
                  oldAbbrDirtyRef.current = false;
                  onSaveOldAbbr(oldAbbrDraft.trim());
                }}
                data-testid="lgc-cand-old-abbr-save"
              >
                옛 약어 저장
              </Button>
              {oldAbbrBad ? <MutedText>영문·숫자·_ 만</MutedText> : null}
            </div>
            <Textarea
              value={hintDraft}
              onChange={(v) => {
                hintDirtyRef.current = true;
                setHintDraft(v);
              }}
              rows={2}
              disabled={hintOff}
              placeholder={CAND_HINT_PLACEHOLDER}
              aria-label="힌트(유추에 넣음)"
            />
            {hintTooLong ? <NoticeBox tone="warning">힌트는 {CAND_HINT_MAX.toLocaleString()}자까지 넣을 수 있습니다.</NoticeBox> : null}
            <div style={{ ...ROW, justifyContent: "flex-end" }}>
              <Button size="sm" disabled={hintOff || hintTooLong} onClick={settleHint(onSaveHint)}>
                힌트 저장
              </Button>
              <Button size="sm" aiPress="confirm" disabled={hintOff || hintTooLong || !perms.infer} onClick={settleHint((h) => {
                // 정한 조치로 유추하면 확정 칸을 새 유추 값으로 채운다
                if (fixAction) dirtyRef.current = false;
                onHintReinfer(h, fixAction);
              })}>
                힌트 넣고 유추 다시
              </Button>
            </div>
          </section>

          {/* D-104 근거 */}
          <section style={SECTION} data-testid="lgc-cand-evidence">
            <div style={CELL_ROW}>
              <strong>근거(유추 입력)</strong>
              <Button
                size="sm"
                aiPress="confirm"
                disabled={evidenceOff || !perms.resplit || evidence.length === 0}
                title="걸린 행을 지금 용어 사전으로 다시 분해하고 옛 약어를 다시 계산"
                onClick={onResplit}
                data-testid="lgc-cand-resplit"
              >
                재분해
              </Button>
            </div>
            <div style={CHIPS} data-testid="lgc-cand-abbr-hints">
              <MutedText>{leftoverOnly ? "옛 약어 단서 · 남은 조각(자리 불확실)" : "옛 약어 단서"}</MutedText>
              {abbrHints.length > 0 ? (
                abbrHints.map((h) => (
                  <Badge key={`${h.kind ?? ""}:${h.abbr}`} label={abbrHintLabel(h)} {...abbrHintTone(h)} mono title={abbrHintTitle(h) || undefined} />
                ))
              ) : (
                <span>없음</span>
              )}
              {view?.wordContext ? (
                <>
                  <MutedText>· 주변 말</MutedText>
                  <span data-testid="lgc-cand-word-context">「{view.wordContext}」</span>
                </>
              ) : null}
            </div>
            {evidence.length > 0 ? (
              <table style={EVIDENCE_TABLE} data-testid="lgc-cand-evidence-table">
                <thead>
                  <tr>
                    <th scope="col" style={DETAIL_LABEL_CELL}>설명</th>
                    <th scope="col" style={DETAIL_LABEL_CELL}>기존 컬럼명</th>
                    <th scope="col" style={DETAIL_LABEL_CELL}>사용 테이블</th>
                  </tr>
                </thead>
                <tbody>
                  {shownEvidence.map((r, i) => {
                    const t = evidenceTables(r, EVIDENCE_TABLES_SHOWN);
                    const key = `${r.desc}\u0000${r.columnName}\u0000${r.aligned}`;
                    const mark = evidenceMark(r);
                    const open = alignKey === key;
                    return (
                      <Fragment key={i}>
                      <tr>
                        <td style={DETAIL_VALUE_CELL} data-testid="lgc-cand-evidence-desc">
                          {/* 설명 안 낱말 — 서버 자리(wordAt), 없으면 처음 나온 자리 */}
                          <HighlightText text={r.desc} range={r.wordAt} query={word} empty={EMPTY_TEXT} />
                        </td>
                        <td style={{ ...DETAIL_VALUE_CELL, ...MONO }} data-testid="lgc-cand-evidence-col">
                          <ColumnMarked name={r.columnName} at={r.hintAt} kind={r.hintKind} />
                          <div style={{ ...CHIPS, marginTop: 4 }}>
                            {mark ? <Badge label={mark.label} tone={mark.tone} variant="outline" /> : null}
                            {r.parts.length > 0 && r.columnName !== "" ? (
                              <Button size="mini" aria-expanded={open} disabled={evidenceOff || !perms.hint} onClick={() => setAlignKey(open ? null : key)}>
                                직접 맞추기
                              </Button>
                            ) : null}
                          </div>
                        </td>
                        <td style={DETAIL_VALUE_CELL} data-testid="lgc-cand-evidence-tables" title={t.title || undefined}>
                          {r.srcSys.map((sys) => (
                            <Badge key={sys} label={sys} variant="outline" />
                          ))}{" "}
                          {t.shown.length === 0
                            ? EMPTY_TEXT
                            : t.shown.map((x, j) => (
                                <span key={j} style={MONO}>
                                  {j > 0 ? ", " : null}
                                  {x.owner ? <span style={MUTED_OWNER}>{x.owner}.</span> : null}
                                  {x.tableName}
                                </span>
                              ))}
                          {t.rest > 0 ? <MutedText>{` 외 ${t.rest}`}</MutedText> : null}
                        </td>
                      </tr>
                      {open ? (
                        <tr>
                          <td colSpan={3} style={DETAIL_VALUE_CELL}>
                            <CandAlignEditor
                              key={JSON.stringify(r.parts)}
                              row={r}
                              word={word ?? ""}
                              busy={busy}
                              canInfer={perms.infer && !registered && !splitDone}
                              onSave={onAlign}
                              onClose={() => setAlignKey(null)}
                            />
                          </td>
                        </tr>
                      ) : null}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            ) : (
              <MutedText>예시 설명 없음</MutedText>
            )}
            {evidence.length > EVIDENCE_ROWS ? (
              <div>
                <Button size="sm" onClick={() => setEvidenceAll((v) => !v)}>
                  {evidenceAll ? "접기" : `더 보기 (${evidence.length - EVIDENCE_ROWS})`}
                </Button>
              </div>
            ) : null}
            {ai?.reason ? (
              <div style={CELL_ROW} data-testid="lgc-cand-reason">
                <strong>LLM 근거</strong>
                <span>{ai.reason}</span>
                {conf ? <Badge label={`신뢰도 ${conf.label}`} tone={conf.tone} /> : null}
              </div>
            ) : null}
            {ai?.hint ? (
              <div style={CELL_ROW} data-testid="lgc-cand-ai-hint">
                <strong>넣은 힌트</strong>
                <span>「{ai.hint}」</span>
              </div>
            ) : null}
            <div style={CHIPS} data-testid="lgc-cand-inputs">
              <MutedText>입력 항목</MutedText>
              {/* 실제 유추 입력(LgcInferPrompt)과 같은 이름 — 없는 자료를 보이지 않는다 */}
              <Badge label="비슷한 용어(임베딩)" variant="outline" />
              <Badge label="참고 사전" variant="outline" />
              <Badge label="약어 단서(기존 컬럼명)" variant="outline" />
              <Badge label="같은 약어 용어" variant="outline" />
              <Badge label="약어 규칙" variant="outline" />
              {model ? <Badge label={`모델 ${model}`} variant="outline" mono /> : null}
            </div>
          </section>


        </div>
      </PanelFrame>
    </KureActionContext.Provider>
  );
});
