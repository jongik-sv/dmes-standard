"use client";

/**
 * 탭 ② 용어 대상·내용 유추(기능설계서 §4, 설계 §8·§9). 배치는 시안 `TermMatch` 를 따른다.
 * 위에서부터 목표 머리(§4.1 머리, 진행 현황·진행 순서 ①~⑤ 를 한 단추로 함께 접음) → 상태 탭·실행 단추 → [(용어 대상 목록 / 그 밑 추천 합성어(A-COMP)) | 대상 상세]. 현황·순서는 처음에 접혀 있다(목록 자리를 넓힌다).
 *
 * - 목록은 `candSearch` 서버 쪽 나누기(200행). 상태 탭·낱말 찾기로 거른다. 행을 누르면 `candView` 로 상세를 연다.
 * - 유추는 `inferStart` 로 작업만 넣고, 도는 동안 `inferStatus` 를 2초마다 본다(설계 §9.2). 끝나면 목록·상세를 다시 읽는다.
 *   탭을 다시 열면(page.tsx 가 탭을 내렸다 올림) 첫 `inferStatus` 로 도는 작업을 이어 본다.
 * - [다시 분해(전체)] 는 탭 ① 과 같은 `split` 반복, [모르는 낱말 모으기] 는 `candCollect` 반복이다.
 * - 낱말로 찾으면 그 낱말을 새로 등록해야 하는지(이미 용어·용어 대상·등록된 용어로 만들 수 있음·없음)를 목록 위와 빈 목록 안에 알린다(`keywordInfo`).
 * - `focusWord` 가 오면(탭 ① [용어 대상 탭에서 보기]) 그 낱말로 찾아 같은 낱말 행을 연다. 대상이 아니면 [용어 대상에 넣기](`candAdd`)를 보인다.
 * 시안 아래쪽 설계 메모(분해 순서·참고 사전 대조·LLM 입력·출력·상태 설명)는 화면에 두지 않는다.
 */
import { forwardRef, memo, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";

import { IconChevronDown, IconChevronUp } from "@tabler/icons-react";
import { ContentBody, ContentPanel, PanelFrame, canDoButton, useUserButtonRbac } from "@dk-oasis/shared/layout";
import { AgDataGrid, GridBadge, GridPanel, Pagination, type GridColumn } from "@dk-oasis/shared/grid";
import { Badge, Button, Input, LinkButton, NoticeBox, ProgressBar, Select, useBusy } from "@dk-oasis/shared/form";
import { CardFrame, MutedText } from "@dk-oasis/shared/card";
import { useConfirm, useMessage } from "@dk-oasis/shared/message-provider";
import { Tabs } from "@dk-oasis/shared/tabs";
import { importExcel } from "@dk-oasis/shared/utils";
import { openMdmPage } from "@/shell";
import { uiCols } from "@/ui-meta";

import { splitBatch, splitCands } from "./api";
import { WordCutModal, wordCutDefault } from "./WordCutModal";
import { BATCH_SIZE, JOB_POLL_MS, PAGE_SIZE, UPLOAD_CHUNK, percent, runUntilDone, sendInChunks } from "./helpers";
import { type CandAlignSave } from "./CandAlign";
import {
  candAlign,
  candAdd,
  candAliasCancel,
  candAliasQuick,
  candAliasToCand,
  candCollect,
  candDelete,
  wordUncut,
  candHint,
  candOldAbbr,
  candHold,
  candRegister,
  candReject,
  candRelease,
  candSave,
  candSearch,
  candRename,
  candRenamePreview,
  candSplit,
  candSplitPreview,
  candView,
  compoundAdd,
  compoundSuggest,
  inferStart,
  inferStatus,
  inferStop,
  refUploadChunk,
} from "./CandApi";
import { CandDetail, type CandDetailPerms } from "./CandDetail";
import {
  aliasTermIdOf,
  collectProgressText,
  alignDoneMessage,
  collectUntilDone,
  deleteCheckedConfirmText,
  deleteCheckedLabel,
  deleteConfirmText,
  deleteResultMessage,
  goalLeftText,
  goalText,
  inferDoneText,
  inferProgressText,
  inferStartMessage,
  keywordNotice,
  modelOptions,
  pickModelId,
  isStatKey,
  nextPollDelay,
  registerLines,
  registerTargets,
  registeredPercent,
  repCandValue,
  repTermText,
  resplitLabel,
  statusTabItems,
  toCompoundRow,
  TERM_ROW_STAT,
  termListRows,
  toListRow,
  wordCutMessage,
} from "./CandHelpers";
import {
  CandHoldModal,
  CandRenameModal,
  CandSplitModal,
  CompoundAddModal,
  InferHintModal,
  RefUploadModal,
  RegisterResultModal,
  type RegisterLine,
} from "./CandModals";
import { type KureActionValue } from "./CandParts";
import {
  CAND_PAGE_SIZE_OPTIONS,
  CAND_PROGRESS_LEGEND,
  CAND_STAT_BADGE,
  CAND_STEPS,
  CAND_TAB_LABEL,
  COMPOUND_MIN_RATIO,
  LLM_OFF_TEXT,
  type CandCounts,
  type CandDeleteResult,
  type CandFixPayload,
  type CandProgress,
  type CandRow,
  type CandTabKey,
  type CandView,
  type CompoundSuggest,
  type InferStatus,
  type KeywordInfo,
  type TermLookupRow,
  type WordCutResult,
  type InferFixAction,
} from "./CandTypes";
import { TermReadPane } from "./TermReadPane";

const SCREEN_ID = "lgcColMng";
/** 용어 관리 화면(componentPath). */
const TERM_MNG_PAGE = "dma/termMng";
/** 목록 조회 실패 — 빈 결과와 구분한다. */
const SEARCH_FAILED: CandRow[] = [];

const TONE_COLOR: Record<string, { bg?: string; color?: string }> = {
  neutral: {},
  primary: { bg: "var(--color-primary-soft)", color: "var(--color-primary)" },
  success: { bg: "var(--color-success-soft)", color: "var(--color-success)" },
  warning: { bg: "var(--color-warning-soft)", color: "var(--color-warning)" },
  danger: { bg: "var(--color-danger-soft)", color: "var(--color-danger)" },
};

function renderStat(v: unknown) {
  if (v === TERM_ROW_STAT) {
    const t = TONE_COLOR.success ?? {};
    return <GridBadge label="용어 등록됨" title="이미 용어 관리에 등록된 용어 — 여기서는 수정할 수 없음" bg={t.bg} color={t.color} strong />;
  }
  if (!isStatKey(v)) return v ? String(v) : "";
  const spec = CAND_STAT_BADGE[v];
  const c = TONE_COLOR[spec.tone] ?? {};
  return <GridBadge label={CAND_TAB_LABEL[v]} bg={spec.variant === "outline" ? undefined : c.bg} color={c.color} borderColor={spec.variant === "outline" ? c.color : undefined} strong />;
}

/** 낱말 칸 — 사람 힌트가 있으면 옆에 「힌트」 표지. */
function renderWord(v: unknown, row: Record<string, unknown>) {
  const w = v == null ? "" : String(v);
  if (row.candStat === TERM_ROW_STAT)
    return (
      <LinkButton title={`용어 관리에서 「${w}」 조회`} onClick={() => openMdmPage(TERM_MNG_PAGE, { keyword: w, termId: String(row.termId) })}>
        {w}
      </LinkButton>
    );
  if (row.hasHint !== true) return w;
  const c = TONE_COLOR.warning ?? {};
  return (
    <span style={{ display: "inline-flex", gap: 4, alignItems: "center" }}>
      {w}
      <GridBadge label="힌트" title="사람 힌트가 있어 유추에 넣습니다" bg={c.bg} color={c.color} />
    </span>
  );
}

/** A-CAND 용어 대상 목록(G-101~G-108). 폭 비율은 시안 열 폭을 따른다. 행은 `toListRow` 가 서버 행에서 만든다. */
const CAND_COLUMNS: GridColumn[] = uiCols([
  { key: "word", header: "낱말", width: 9, minWidth: 80, render: renderWord },
  { key: "abbrHint", header: "옛 약어", width: 7, minWidth: 64, tooltip: (_v, row) => (row.abbrHintTip as string | null) ?? null },
  { key: "wordContext", header: "주변 말", width: 9, minWidth: 72, tooltip: true },
  { key: "srcKind", header: "출처", width: 8, minWidth: 70 },
  { key: "srcText", header: "걸린 설명·행", width: 10, minWidth: 90 },
  { key: "candStat", header: "상태", width: 11, minWidth: 80, align: "center", render: renderStat },
  { key: "action", header: "조치", width: 12, minWidth: 80 },
  { key: "aiResult", header: "유추 결과", width: 21, minWidth: 140 },
  { key: "confidence", header: "신뢰도", width: 9, minWidth: 60, align: "center" },
  { key: "checks", header: "검사", width: 20, minWidth: 120 },
], []);

/** A-COMP 추천 합성어(G-201~G-205). 행은 `toCompoundRow` 가 만든다. */
const COMP_COLUMNS: GridColumn[] = uiCols([
  { key: "word", header: "낱말", width: 9, minWidth: 80 },
  { key: "current", header: "지금 분해", width: 17, minWidth: 120 },
  { key: "legacyGroup", header: "기존 컬럼명 묶음", width: 20, minWidth: 140 },
  { key: "suggest", header: "추천 합성어", width: 22, minWidth: 140 },
  { key: "reSplit", header: "등록하면", width: 32, minWidth: 160 },
], []);

const PAD = { padding: "0 10px", display: "flex", flexDirection: "column", gap: "var(--spacing-xs)" } as const;
const ROW = { display: "flex", flexWrap: "wrap", gap: "var(--spacing-sm)", alignItems: "center" } as const;
const STEP_GRID = { display: "grid", gridTemplateColumns: "repeat(5, minmax(0, 1fr))", gap: "var(--spacing-sm)" } as const;
const GOAL_BODY = { display: "flex", flexDirection: "column", gap: "var(--spacing-xs)", padding: "var(--spacing-xs) var(--spacing-sm)" } as const;

const openTerm = (t: TermLookupRow) => openMdmPage(TERM_MNG_PAGE, { keyword: t.termName, termId: String(t.termId) });

/** 용어 대상 행인가 — 등록 용어 행은 체크할 수 없고 상세는 읽기 전용이다. */
const isCandRow = (r: Record<string, unknown>) => r.candStat !== TERM_ROW_STAT;

/** 제안 조각이 없을 때(같은 참조). */
const NO_PARTS: readonly string[] = [];
const LLM_OFF_MESSAGE = "LLM 설정이 없어 유추할 수 없습니다. KURE 후보와 직접 입력으로 진행하세요.";
/** 확인함 전체를 모을 때 한 쪽 크기·최대 쪽 수. */
const CONFIRMED_PAGE = 1000;
const CONFIRMED_MAX_PAGES = 50;
/** 참고 사전 파일에서 읽을 시트(있으면). */
const REF_SHEET = "MDM_Word_Dictionary";

interface Applied {
  stat: CandTabKey;
  keyword: string;
}

interface Progress {
  label: string;
  value?: number;
  stoppable: boolean;
}

function errorText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

export interface CandTabProps {
  /** 탭 ① 에서 넘어온 낱말 — 바뀔 때마다 그 낱말로 찾아 같은 낱말 행을 연다. 비면 전체 목록. */
  focusWord?: string | null;
}

/** 화면 머리 [조회] 를 이을 때 쓴다(page.tsx). */
export interface CandTabHandle {
  search: () => void;
}

export const CandTab = memo(
  forwardRef<CandTabHandle, CandTabProps>(function CandTab({ focusWord = null }, ref) {
    const { showMessage } = useMessage();
    const confirm = useConfirm();
    const { isBusy, run } = useBusy();
    const busy = isBusy();

    const rbac = useUserButtonRbac(true);
    const can = useMemo(() => {
      const c = (a: string) => canDoButton(rbac, SCREEN_ID, a);
      return {
        infer: c("inferStart"),
        stop: c("inferStop"),
        register: c("candRegister"),
        save: c("candSave"),
        hint: c("candHint"),
        chunkSplit: c("candSplit"),
        rename: c("candRename"),
        wordCut: c("wordCut"),
        hold: c("candHold"),
        reject: c("candReject"),
        release: c("candRelease"),
        del: c("candDelete"),
        alias: c("candAliasQuick"),
        aliasCancel: c("candAliasCancel"),
        collect: c("candCollect"),
        split: c("split"),
        refUpload: c("refUpload"),
        compoundSuggest: c("compoundSuggest"),
        compoundAdd: c("compoundAdd"),
        add: c("candAdd"),
      };
    }, [rbac]);

    // ── 목록 ────────────────────────────────────────────────────────────
    const [stat, setStat] = useState<CandTabKey>("ALL");
    const [keyword, setKeyword] = useState(focusWord ?? "");
    const appliedRef = useRef<Applied>({ stat: "ALL", keyword: "" });
    const [page, setPage] = useState(0);
    const pageRef = useRef(0);
    const [rows, setRows] = useState<CandRow[]>([]);
    /** 찾은 말이 든 등록 용어 — 목록 맨 위에 수정 불가 행으로 보인다. */
    const [terms, setTerms] = useState<TermLookupRow[]>([]);
    const termsRef = useRef<TermLookupRow[]>([]);
    /** 오른쪽에 읽기 전용으로 보일 등록 용어 ID. */
    const [termId, setTermId] = useState<number | null>(null);
    const [totalCount, setTotalCount] = useState(0);
    const [counts, setCounts] = useState<CandCounts>({});
    const [goal, setGoal] = useState<CandProgress>({});
    const [listLoading, setListLoading] = useState(false);
    const [checked, setChecked] = useState<number[]>([]);
    const listSeq = useRef(0);

    // ── 상세 ────────────────────────────────────────────────────────────
    const [selectedId, setSelectedId] = useState<number | null>(null);
    const selectedRef = useRef<number | null>(null);
    const [view, setView] = useState<CandView | null>(null);
    const viewSeq = useRef(0);
    /** 탭 ① 에서 넘어왔는데 아직 용어 대상이 아닌 낱말. */
    const [missingWord, setMissingWord] = useState<string | null>(null);
    /** 찾은 낱말의 등록 판정 — 검색어가 없으면 null. */
    const [keywordInfo, setKeywordInfo] = useState<KeywordInfo | null>(null);

    // ── 유추 작업·반복 작업 ──────────────────────────────────────────────
    const [infer, setInfer] = useState<InferStatus | null>(null);
    /** 고른 유추 모델 ID — 화면을 다시 열면 기본 모델로 돌아간다(사용자별 저장 도우미가 없다). */
    const [chosenModel, setChosenModel] = useState<string | null>(null);
    const pollTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const wasRunning = useRef(false);
    const [progress, setProgress] = useState<Progress | null>(null);
    const stopRef = useRef(false);
    const aliveRef = useRef(true);

    // ── 창·추천 합성어 ──────────────────────────────────────────────────
    const [holdOpen, setHoldOpen] = useState(false);
    const [compoundInit, setCompoundInit] = useState<{ termName: string; abbrGroup: string } | null>(null);
    const [compoundOpen, setCompoundOpen] = useState(false);
    /** 진행 현황·진행 순서를 펼쳤는지 — 접힌 채 연다. */
    const [goalOpen, setGoalOpen] = useState(false);
    const [refOpen, setRefOpen] = useState(false);
    const [regResult, setRegResult] = useState<{ lines: RegisterLine[]; ok: number; fail: number } | null>(null);
    const regWordsRef = useRef<ReadonlyMap<number, string>>(new Map());
    const [compounds, setCompounds] = useState<CompoundSuggest[]>([]);

    useEffect(() => {
      aliveRef.current = true;
      return () => {
        aliveRef.current = false;
        stopRef.current = true;
        if (pollTimer.current) clearTimeout(pollTimer.current);
      };
    }, []);

    const fail = useCallback((e: unknown) => showMessage({ title: "오류", message: errorText(e), alertType: "error" }), [showMessage]);

    // 한 쪽 행 수 — 화면 안에서만 기억(바꾸면 1쪽부터 다시 조회)
    const [pageSize, setPageSize] = useState(PAGE_SIZE);
    const pageSizeRef = useRef(PAGE_SIZE);

    const doSearch = useCallback(
      async (p: number, f: Applied): Promise<CandRow[]> => {
        appliedRef.current = f;
        const seq = ++listSeq.current;
        setListLoading(true);
        try {
          const res = await candSearch({
            ...(f.stat !== "ALL" ? { stat: f.stat } : {}),
            ...(f.keyword ? { keyword: f.keyword } : {}),
            page: p + 1,
            pageSize: pageSizeRef.current,
          });
          if (seq !== listSeq.current || !aliveRef.current) return res.rows;
          setRows(res.rows);
          setTotalCount(res.totalCount);
          setCounts(res.counts);
          setGoal(res.progress);
          setKeywordInfo(res.keywordInfo);
          setTerms(res.terms);
          termsRef.current = res.terms;
          setPage(p);
          pageRef.current = p;
          setChecked([]);
          return res.rows;
        } catch (e) {
          fail(e);
          return SEARCH_FAILED;
        } finally {
          if (seq === listSeq.current && aliveRef.current) setListLoading(false);
        }
      },
      [fail],
    );

    const onPageSizeChange = useCallback(
      (size: number) => {
        pageSizeRef.current = size;
        setPageSize(size);
        void doSearch(0, appliedRef.current);
      },
      [doSearch],
    );

    const loadView = useCallback(
      async (candId: number) => {
        const seq = ++viewSeq.current;
        setTermId(null);
        setSelectedId(candId);
        selectedRef.current = candId;
        try {
          const v = await candView(candId);
          if (seq === viewSeq.current && aliveRef.current) setView(v);
        } catch (e) {
          fail(e);
        }
      },
      [fail],
    );

    /** 용어 대상 상세를 닫는다. `nextTermId` 를 주면 그 자리에 등록 용어를 보인다. */
    const clearView = useCallback((nextTermId: number | null = null) => {
      viewSeq.current += 1;
      setTermId(nextTermId);
      setSelectedId(null);
      selectedRef.current = null;
      setView(null);
    }, []);

    /** 처리 뒤 — 지금 쪽 목록과 고른 상세를 다시 읽는다. */
    const refresh = useCallback(async () => {
      await doSearch(pageRef.current, appliedRef.current);
      if (selectedRef.current != null) await loadView(selectedRef.current);
    }, [doSearch, loadView]);
    const refreshRef = useRef(refresh);
    refreshRef.current = refresh;

    const searchNow = useCallback(() => {
      setMissingWord(null);
      void (async () => {
        const f = { stat, keyword: keyword.trim() };
        const got = await doSearch(0, f);
        // 용어 대상에 없으면 앞서 보던 다른 낱말의 상세를 닫고, 등록 용어가 있으면 첫 용어를 보인다
        if (f.keyword && got !== SEARCH_FAILED && got.length === 0 && appliedRef.current === f && aliveRef.current) clearView(termsRef.current[0]?.termId ?? null);
      })();
    }, [clearView, doSearch, keyword, stat]);

    useImperativeHandle(ref, () => ({ search: searchNow }), [searchNow]);

    // 첫 조회와 탭 ① 에서 넘어온 낱말 — 낱말로 찾고 같은 낱말 행을 연다.
    useEffect(() => {
      const w = focusWord?.trim() ?? "";
      setStat("ALL");
      setKeyword(w);
      setMissingWord(null);
      void (async () => {
        const got = await doSearch(0, { stat: "ALL", keyword: w });
        if (!w || !aliveRef.current) return;
        const hit = got.find((r) => r.word === w);
        if (hit) {
          await loadView(hit.candId);
        } else {
          // 이미 등록된 용어면 오른쪽에 그 용어를 보인다
          clearView(termsRef.current[0]?.termId ?? null);
          setMissingWord(w);
        }
      })();
    }, [clearView, doSearch, focusWord, loadView]);

    // ── 유추 상태 2초 조회(설계 §9.2) ────────────────────────────────────
    /** 조회 사슬 번호 — 새 사슬을 시작하면 앞 사슬(아직 응답을 기다리는 호출 포함)은 멈춘다. */
    const pollGen = useRef(0);
    const poll = useCallback(
      async (gen: number) => {
        pollTimer.current = null;
        let s: InferStatus;
        try {
          s = await inferStatus();
        } catch {
          // 도는 중이면 한 번 실패해도 다음 차례에 다시 본다.
          if (gen === pollGen.current && aliveRef.current && wasRunning.current) pollTimer.current = setTimeout(() => void poll(gen), JOB_POLL_MS);
          return;
        }
        if (gen !== pollGen.current || !aliveRef.current) return;
        setInfer(s);
        const delay = nextPollDelay(s, JOB_POLL_MS);
        if (delay != null) {
          wasRunning.current = true;
          pollTimer.current = setTimeout(() => void poll(gen), delay);
        } else if (wasRunning.current) {
          wasRunning.current = false;
          showMessage({ message: inferDoneText(s), alertType: "success", toast: true });
          void refreshRef.current();
        }
      },
      [showMessage],
    );

    /** 앞 사슬을 끊고 지금 상태부터 다시 본다. */
    const restartPoll = useCallback(() => {
      if (pollTimer.current) clearTimeout(pollTimer.current);
      pollTimer.current = null;
      pollGen.current += 1;
      return poll(pollGen.current);
    }, [poll]);

    useEffect(() => {
      void restartPoll();
    }, [restartPoll]);

    const llmOn = infer?.enabled === true;
    const running = infer?.running === true;
    const modelId = pickModelId(chosenModel, infer);
    const modelOpts = useMemo(() => modelOptions(infer?.models ?? []), [infer?.models]);

    const startInfer = useCallback(
      (target: { candIds: number[] } | { all: true }, hint?: string, fixAction?: InferFixAction) =>
        run("infer", async () => {
          try {
            const r = await inferStart(target, modelId, hint, fixAction);
            if (r.enabled === false) {
              showMessage({ message: LLM_OFF_MESSAGE, alertType: "warning" });
              return;
            }
            const m = inferStartMessage(r);
            if (!m.started) {
              showMessage({ message: m.message, alertType: "warning" });
              // 유추 전에 다시 분해했으므로 목록·상세가 바뀌었을 수 있다
              await refreshRef.current();
              return;
            }
            showMessage({ message: m.message, alertType: "success", toast: true });
            wasRunning.current = true;
            await restartPoll();
          } catch (e) {
            fail(e);
          }
        }),
      [fail, modelId, restartPoll, run, showMessage],
    );

    /** [선택 유추 실행] — 힌트 창을 연다. [실행] 에서 고른 낱말 모두에 같은 힌트(넣었으면)를 저장하고 유추한다. */
    const [hintModalOpen, setHintModalOpen] = useState(false);
    const [splitOpen, setSplitOpen] = useState(false);
    const [renameOpen, setRenameOpen] = useState(false);
    const [wordCutOpen, setWordCutOpen] = useState(false);
    const [wordMergeOpen, setWordMergeOpen] = useState(false);
    const inferChecked = useCallback(() => {
      if (checked.length === 0) {
        showMessage({ message: "유추할 낱말을 목록에서 체크하세요.", alertType: "warning" });
        return;
      }
      setHintModalOpen(true);
    }, [checked, showMessage]);
    const onInferHintSubmit = useCallback(
      (hint: string) => {
        setHintModalOpen(false);
        void startInfer({ candIds: checked }, hint);
      },
      [checked, startInfer],
    );

    const inferAll = useCallback(async () => {
      const n = counts.NEW ?? 0;
      if (!(await confirm(`유추 전 낱말 ${n.toLocaleString()}건을 모두 유추합니다. 배치로 돌고, 도는 동안 다른 일을 할 수 있습니다.`))) return;
      void startInfer({ all: true });
    }, [confirm, counts.NEW, startInfer]);

    const stopInfer = useCallback(
      () =>
        run("inferStop", async () => {
          try {
            await inferStop();
            await restartPoll();
          } catch (e) {
            fail(e);
          }
        }),
      [fail, restartPoll, run],
    );

    // ── 다시 분해(전체)·모르는 낱말 모으기 ───────────────────────────────
    const runSplit = useCallback(
      () =>
        run("batch", async () => {
          stopRef.current = false;
          setProgress({ label: "다시 분해 시작", stoppable: true });
          let first = true;
          try {
            const r = await runUntilDone(
              async () => {
                const restart = first;
                first = false;
                return splitBatch(restart);
              },
              (p) =>
                setProgress({
                  label: `다시 분해 — 설명 ${p.processed.toLocaleString()}종 처리 · 남은 ${p.remaining.toLocaleString()}종`,
                  value: percent(p.processed, p.processed + p.remaining),
                  stoppable: true,
                }),
              () => stopRef.current,
            );
            setProgress(null);
            if (!aliveRef.current) return;
            showMessage({
              message: r.stopped
                ? `다시 분해를 멈췄습니다. 설명 ${r.processed.toLocaleString()}종 처리 · 남은 ${r.remaining.toLocaleString()}종`
                : `다시 분해를 마쳤습니다. 설명 ${r.processed.toLocaleString()}종`,
              alertType: "success",
            });
            await refreshRef.current();
          } catch (e) {
            setProgress(null);
            fail(e);
          }
        }),
      [fail, run, showMessage],
    );

    const runCollect = useCallback(
      () =>
        run("batch", async () => {
          stopRef.current = false;
          setProgress({ label: "모르는 낱말 모으기 시작", stoppable: true });
          try {
            const t = await collectUntilDone(
              (restart) => candCollect(restart, BATCH_SIZE),
              (s) =>
                setProgress({
                  label: collectProgressText(s),
                  value: s.remaining != null ? percent(s.processed, s.processed + s.remaining) : undefined,
                  stoppable: true,
                }),
              () => stopRef.current,
            );
            setProgress(null);
            if (!aliveRef.current) return;
            showMessage({
              message: `${t.stopped ? "모르는 낱말 모으기를 멈췄습니다." : "모르는 낱말을 모았습니다."} 처리 ${t.processed.toLocaleString()} · 새 용어 대상 ${t.added.toLocaleString()}`,
              alertType: "success",
            });
            await refreshRef.current();
          } catch (e) {
            setProgress(null);
            fail(e);
          }
        }),
      [fail, run, showMessage],
    );

    // ── 일괄 등록(B-104) ────────────────────────────────────────────────
    const collectConfirmed = useCallback(async (): Promise<CandRow[]> => {
      const out: CandRow[] = [];
      for (let p = 1; p <= CONFIRMED_MAX_PAGES; p += 1) {
        const res = await candSearch({ stat: "CONFIRMED", page: p, pageSize: CONFIRMED_PAGE });
        out.push(...res.rows.filter((r) => r.stat == null || r.stat === "CONFIRMED"));
        if (res.rows.length < CONFIRMED_PAGE || out.length >= res.totalCount) break;
      }
      return out;
    }, []);

    const registerConfirmed = useCallback(
      () =>
        run("register", async () => {
          try {
            const words = new Map(rows.map((r) => [r.candId, r.word]));
            const picked = registerTargets(checked, rows);
            let ids: number[];
            let note = "";
            if (picked) {
              ids = picked.ids;
              if (picked.skipped > 0) note = `\n체크한 행 중 확인함이 아닌 ${picked.skipped.toLocaleString()}건은 뺍니다.`;
            } else {
              const all = await collectConfirmed();
              for (const r of all) words.set(r.candId, r.word);
              ids = all.map((r) => r.candId);
            }
            if (ids.length === 0) {
              showMessage({ message: "등록할 「확인함」 대상이 없습니다.", alertType: "warning" });
              return;
            }
            const scope = picked ? "체크한" : "모든";
            if (!(await confirm(`${scope} 확인함 ${ids.length.toLocaleString()}건을 용어 사전에 등록합니다. 등록하면 걸린 설명을 다시 분해합니다.${note}`))) return;
            const res = await candRegister(ids);
            if (!aliveRef.current) return;
            regWordsRef.current = words;
            setRegResult({ lines: registerLines(res.results, words), ok: res.okCount, fail: res.failCount });
            await refreshRef.current();
          } catch (e) {
            fail(e);
          }
        }),
      [checked, collectConfirmed, confirm, fail, rows, run, showMessage],
    );

    /** 등록 결과 창 [겹쳐도 등록] — 겹침으로 멈춘 대상만 겹침 그대로 다시 등록한다. */
    const onForceRegister = useCallback(
      (ids: number[]) =>
        run("register", async () => {
          try {
            if (!(await confirm(`겹침으로 멈춘 ${ids.length.toLocaleString()}건을 약어·용어명이 겹친 채로 등록합니다. 겹친 약어는 컬럼명이 같아질 수 있습니다.`))) return;
            const res = await candRegister(ids, true);
            if (!aliveRef.current) return;
            setRegResult({ lines: registerLines(res.results, regWordsRef.current), ok: res.okCount, fail: res.failCount });
            await refreshRef.current();
          } catch (e) {
            fail(e);
          }
        }),
      [confirm, fail, run],
    );

    // ── 상세 단추 ───────────────────────────────────────────────────────
    const cand = view?.cand ?? null;
    const candId = cand?.candId ?? null;
    const word = cand?.word ?? "";

    const act = useCallback(
      (key: string, fn: () => Promise<unknown>, done: string) =>
        run(key, async () => {
          try {
            await fn();
            if (!aliveRef.current) return;
            showMessage({ message: done, alertType: "success", toast: true });
            await refreshRef.current();
          } catch (e) {
            fail(e);
          }
        }),
      [fail, run, showMessage],
    );

    const onSave = useCallback(
      (fix: CandFixPayload, accept: boolean) => {
        if (candId == null) return;
        void act("save", () => candSave(candId, fix, accept), accept ? `「${word}」 유추 값을 그대로 확인했습니다.` : `「${word}」 확인 값을 저장했습니다.`);
      },
      [act, candId, word],
    );

    const onReinfer = useCallback((fixAction?: InferFixAction) => {
      if (candId == null) return;
      if (!llmOn) {
        showMessage({ message: LLM_OFF_MESSAGE, alertType: "warning" });
        return;
      }
      void startInfer({ candIds: [candId] }, undefined, fixAction);
    }, [candId, llmOn, showMessage, startInfer]);

    const onSaveHint = useCallback(
      (hint: string) => {
        if (candId == null) return;
        void act("hint", () => candHint([candId], hint), hint === "" ? `「${word}」 힌트를 지웠습니다.` : `「${word}」 힌트를 저장했습니다.`);
      },
      [act, candId, word],
    );

    const onSaveOldAbbr = useCallback(
      (oldAbbr: string) => {
        if (candId == null) return;
        void act(
          "hint",
          () => candOldAbbr([candId], oldAbbr),
          oldAbbr === "" ? `「${word}」 옛 약어를 지웠습니다(계산 값 사용).` : `「${word}」 옛 약어를 ${oldAbbr.toUpperCase()}(으)로 저장했습니다.`,
        );
      },
      [act, candId, word],
    );

    /** [재분해] — 용어 대상에 걸린 행만 지금 용어 사전으로 다시 분해한다(상세·목록 체크 함께 사용). */
    const resplit = useCallback(
      (ids: readonly number[]) =>
        run("resplit", async () => {
          try {
            const r = await splitCands(ids);
            if (!aliveRef.current) return;
            const n = r.processed ?? 0;
            showMessage({
              message: n > 0 ? `근거 ${n.toLocaleString()}행을 다시 분해했습니다.` : "다시 분해할 행이 없습니다.",
              alertType: n > 0 ? "success" : "warning",
              toast: true,
            });
            await refreshRef.current();
          } catch (e) {
            fail(e);
          }
        }),
      [fail, run, showMessage],
    );
    const onResplit = useCallback(() => {
      if (candId != null) void resplit([candId]);
    }, [candId, resplit]);

    /** 직접 맞추기 저장 — 저장 뒤 유추까지 고르면 이 낱말만 다시 유추한다. */
    const onAlign = useCallback(
      (v: CandAlignSave) => {
        if (candId == null) return;
        void run("align", async () => {
          try {
            const r = await candAlign(candId, v.lgcColIds, v.parts, v.sameRows);
            if (!aliveRef.current) return;
            showMessage({ message: alignDoneMessage(word, r, v.parts.length === 0), alertType: "success", toast: true });
            await refreshRef.current();
            if (!v.reinfer || r.left === 0) return;
          } catch (e) {
            fail(e);
            return;
          }
          await startInfer({ candIds: [candId] });
        });
      },
      [candId, fail, run, showMessage, startInfer, word],
    );

    /** [힌트 넣고 유추 다시] — 힌트를 먼저 저장(빈 글이면 지움)하고 이 낱말만 다시 유추한다. */
    const onHintReinfer = useCallback(
      (hint: string, fixAction?: InferFixAction) => {
        if (candId == null) return;
        if (!llmOn) {
          showMessage({ message: LLM_OFF_MESSAGE, alertType: "warning" });
          return;
        }
        void run("hint", async () => {
          try {
            await candHint([candId], hint);
          } catch (e) {
            fail(e);
            return;
          }
          await startInfer({ candIds: [candId] }, undefined, fixAction);
        });
      },
      [candId, fail, llmOn, run, showMessage, startInfer],
    );

    /** [나누기] 창 — 조각 미리 보기(쓰지 않음)와 저장. */
    const onSplitPreview = useCallback((parts: string[]) => (candId == null ? Promise.resolve([]) : candSplitPreview(candId, parts)), [candId]);
    const onSplitSubmit = useCallback(
      (parts: string[]) => {
        if (candId == null) return;
        setSplitOpen(false);
        void act("split", () => candSplit(candId, parts), `「${word}」을 ${parts.join(" / ")} 로 나눴습니다.`);
      },
      [act, candId, word],
    );

    /** [낱말 바꾸기] 창 — 덩어리별 자름 미리 보기(쓰지 않음)와 바꾸기. 바꾼 뒤 새 낱말 대상을 고른다(옛 대상은 지워질 수 있다). */
    const onRenamePreview = useCallback(
      (words: string[]) => (candId == null ? Promise.resolve({ problem: null, newWords: [], chunks: [] }) : candRenamePreview(candId, words)),
      [candId],
    );
    const onRenameSubmit = useCallback(
      (words: string[]) => {
        if (candId == null) return;
        setRenameOpen(false);
        void run("rename", async () => {
          try {
            const r = await candRename(candId, words);
            if (!aliveRef.current) return;
            const next = r.carriedTo ?? r.candIds?.[0];
            if (next != null) selectedRef.current = next;
            // 값 옮기기 안내(서버 글)가 있으면 그 글, 없으면 옛 낱말 지움·남은 행
            const left = r.carryNote
              ? r.carryNote
              : r.oldRemoved
                ? "옛 낱말은 지웠습니다."
                : (r.oldLeft ?? 0) > 0
                  ? `「${word}」 는 남은 ${(r.oldLeft ?? 0).toLocaleString()}행에 남습니다.`
                  : "";
            showMessage({
              message: `「${word}」 을 ${words.join(" / ")} 로 바꿨습니다. 다시 자른 행 ${(r.resplit ?? 0).toLocaleString()}개. ${left}`.trim(),
              alertType: "success",
              toast: true,
            });
            await refreshRef.current();
          } catch (e) {
            fail(e);
          }
        });
      },
      [candId, fail, run, showMessage, word],
    );

    /** [낱말로 자르기] 끝 — 결과를 알리고 목록·상세를 다시 읽는다. */
    const onWordCutDone = useCallback(
      (r: WordCutResult) => {
        setWordCutOpen(false);
        showMessage({ message: wordCutMessage(r), alertType: "success", toast: true });
        void refreshRef.current();
      },
      [showMessage],
    );

    const onHoldSubmit = useCallback(
      (memo: string) => {
        if (candId == null) return;
        setHoldOpen(false);
        void act("hold", () => candHold([candId], memo), `「${word}」 을(를) 보류했습니다.`);
      },
      [act, candId, word],
    );

    const onReject = useCallback(async () => {
      if (candId == null) return;
      if (!(await confirm(`「${word}」 을(를) 반려(용어 아님)합니다. 걸린 설명에서 이 낱말을 빼고 다시 분해합니다.`))) return;
      void act("reject", () => candReject([candId]), `「${word}」 을(를) 반려했습니다.`);
    }, [act, candId, confirm, word]);

    const onRelease = useCallback(() => {
      if (candId == null) return;
      void act("release", () => candRelease([candId]), `「${word}」 을(를) 되돌렸습니다.`);
    }, [act, candId, word]);

    /** 지운 뒤 알림 — 다 지웠으면 짧은 알림, 건너뛴 대상이 있으면 까닭을 남는 창으로. 지운 대상이 상세에 떠 있으면 상세를 비운다. 목록을 다시 읽으면 체크는 풀린다. */
    const afterDelete = useCallback(
      async (r: CandDeleteResult) => {
        const gone = new Set(r.deleted.map((d) => d.candId));
        if (selectedRef.current != null && gone.has(selectedRef.current)) {
          viewSeq.current += 1;
          selectedRef.current = null;
          setSelectedId(null);
          setView(null);
        }
        showMessage({ message: deleteResultMessage(r), alertType: r.skipped.length > 0 ? "warning" : "success", toast: r.skipped.length === 0 });
        await refreshRef.current();
      },
      [showMessage],
    );

    const onDelete = useCallback(async () => {
      if (candId == null) return;
      if (!(await confirm(deleteConfirmText(word)))) return;
      void run("delete", async () => {
        try {
          const r = await candDelete([candId]);
          if (!aliveRef.current) return;
          await afterDelete(r);
        } catch (e) {
          fail(e);
        }
      });
    }, [afterDelete, candId, confirm, fail, run, word]);

    /** [합치기 취소] — 사람이 합치거나 자른 낱말을 빼고 걸린 행을 다시 분해한다. 대상이 없어지면 상세를 비운다. */
    const onUncut = useCallback(async () => {
      if (candId == null) return;
      const n = cand?.srcRowCnt ?? 0;
      if (!(await confirm(`「${word}」 합치기를 취소합니다. 걸린 ${n.toLocaleString()}행을 다시 분해합니다(「${word}」 대신 앞뒤 낱말로 자릅니다).`))) return;
      void run("uncut", async () => {
        try {
          const r = await wordUncut(word);
          if (!aliveRef.current) return;
          if (r.removed && selectedRef.current === candId) {
            viewSeq.current += 1;
            selectedRef.current = null;
            setSelectedId(null);
            setView(null);
          }
          showMessage({ message: `「${r.word}」 합치기를 취소했습니다. ${r.resplit.toLocaleString()}행을 다시 잘랐습니다.`, alertType: "success", toast: true });
          await refreshRef.current();
        } catch (e) {
          fail(e);
        }
      });
    }, [cand?.srcRowCnt, candId, confirm, fail, run, showMessage, word]);

    /** [선택 삭제 n] — 체크한 대상을 서버에 보내고, 지울 수 없는 대상은 서버가 까닭과 함께 건너뛴다. */
    const deleteChecked = useCallback(async () => {
      if (checked.length === 0) return;
      const ids = [...checked];
      if (!(await confirm(deleteCheckedConfirmText(ids.length)))) return;
      void run("delete", async () => {
        try {
          const r = await candDelete(ids);
          if (!aliveRef.current) return;
          await afterDelete(r);
        } catch (e) {
          fail(e);
        }
      });
    }, [afterDelete, checked, confirm, fail, run]);

    const kure = view?.kure;
    const kureAction = useMemo<KureActionValue>(() => {
      const aliasTermId = aliasTermIdOf(cand?.stat, cand?.termId, kure ?? [], view?.fix?.action ?? null);
      // 확인함 대상을 대표로 둔 [별칭으로 등록] — 대상은 확인함(별칭, quick)
      const fix = view?.fix;
      const aliasCandId = cand?.stat === "CONFIRMED" && fix?.quick === true && fix.repCandId != null ? Number(fix.repCandId) : null;
      return {
        aliasTermId,
        aliasCandId,
        canAlias: can.alias && candId != null && cand?.stat !== "REGISTERED",
        canCancel: can.aliasCancel,
        busy,
        onAlias: (termId: number) => {
          if (candId == null) return;
          const name = repTermText(termId, kure ?? []);
          void act("alias", () => candAliasQuick(candId, termId), `「${name}」 별칭에 「${word}」 을(를) 넣었습니다. 걸린 설명을 다시 분해합니다.`);
        },
        onAliasCand: (repCandId: number) => {
          if (candId == null) return;
          const name = repTermText(repCandValue(repCandId), kure ?? []);
          void act(
            "alias",
            () => candAliasToCand(candId, repCandId),
            `「${name}」(확인함)을 대표로 「${word}」 을(를) 별칭으로 두었습니다. 등록 때 대표를 먼저 등록합니다.`,
          );
        },
        onCancel: () => {
          if (candId == null) return;
          void act("aliasCancel", () => candAliasCancel(candId), `「${word}」 별칭 등록을 취소했습니다.`);
        },
      };
    }, [act, busy, can.alias, can.aliasCancel, cand?.stat, cand?.termId, candId, kure, view?.fix, word]);

    const detailPerms = useMemo<CandDetailPerms>(
      () => ({
        save: can.save,
        hint: can.hint,
        split: can.chunkSplit,
        rename: can.rename,
        infer: can.infer && llmOn && !running,
        hold: can.hold,
        reject: can.reject,
        release: can.release,
        del: can.del,
        uncut: can.wordCut,
        resplit: can.split,
      }),
      [can.split, can.chunkSplit, can.del, can.hint, can.hold, can.infer, can.reject, can.release, can.rename, can.save, llmOn, running],
    );

    // ── 찾은 낱말(탭 ① 에서 넘어온 낱말 포함)을 대상에 넣기 ─────────────
    const addWord = useCallback(
      (w: string) =>
        run("add", async () => {
          try {
            await candAdd([w]);
            if (!aliveRef.current) return;
            setMissingWord(null);
            setStat("ALL");
            const got = await doSearch(0, { stat: "ALL", keyword: w });
            const hit = got.find((r) => r.word === w);
            if (hit) await loadView(hit.candId);
            showMessage({ message: `「${w}」 을(를) 용어 대상에 넣었습니다.`, alertType: "success", toast: true });
          } catch (e) {
            fail(e);
          }
        }),
      [doSearch, fail, loadView, run, showMessage],
    );

    // ── 추천 합성어(B-107) ──────────────────────────────────────────────
    const findCompounds = useCallback(
      () =>
        run("compound", async () => {
          try {
            const list = await compoundSuggest(COMPOUND_MIN_RATIO);
            if (!aliveRef.current) return;
            setCompounds(list);
            if (list.length === 0) showMessage({ message: "추천할 합성어가 없습니다.", alertType: "info", toast: true });
          } catch (e) {
            fail(e);
          }
        }),
      [fail, run, showMessage],
    );

    const openCompound = useCallback((init: { termName: string; abbrGroup: string } | null) => {
      setCompoundInit(init);
      setCompoundOpen(true);
    }, []);

    const onCompoundSubmit = useCallback(
      (termName: string, abbrGroup: string) =>
        run("compoundAdd", async () => {
          try {
            await compoundAdd(termName, abbrGroup);
            if (!aliveRef.current) return;
            setCompoundOpen(false);
            setCompounds((prev) => prev.filter((c) => c.word !== termName));
            showMessage({ message: `합성어 「${termName}」(${abbrGroup}) 을(를) 추가했습니다.`, alertType: "success", toast: true });
            await refreshRef.current();
          } catch (e) {
            fail(e);
          }
        }),
      [fail, run, showMessage],
    );

    // ── 참고 사전 올리기(B-106) ─────────────────────────────────────────
    const onRefSubmit = useCallback(
      (srcName: string, file: File) =>
        run("refUpload", async () => {
          setRefOpen(false);
          setProgress({ label: `「${file.name}」 파일을 읽는 중`, stoppable: false });
          try {
            // 제미나이 사전은 단어 시트(MDM_Word_Dictionary)가 첫 시트가 아닐 수 있다 — 있으면 그 시트를 읽는다.
            let sheet = await importExcel(file);
            if (sheet.sheet !== REF_SHEET && sheet.sheetNames.includes(REF_SHEET)) sheet = await importExcel(file, { sheet: REF_SHEET });
            const fileRows = sheet.rows;
            if (fileRows.length === 0) {
              setProgress(null);
              showMessage({ message: "올릴 행이 없습니다.", alertType: "warning" });
              return;
            }
            let loaded = 0;
            await sendInChunks(
              fileRows,
              UPLOAD_CHUNK,
              async (chunk, { seq, last }) => {
                const r = await refUploadChunk({ srcName, rows: chunk, first: seq === 0, last });
                loaded += r.loaded ?? chunk.length;
                return r;
              },
              (sent, total) => setProgress({ label: `참고 사전 올리는 중 ${sent.toLocaleString()} / ${total.toLocaleString()}행`, value: percent(sent, total), stoppable: false }),
            );
            setProgress(null);
            showMessage({ message: `참고 사전 「${srcName}」 ${loaded.toLocaleString()}행을 올렸습니다.`, alertType: "success" });
            if (selectedRef.current != null) await loadView(selectedRef.current);
          } catch (e) {
            setProgress(null);
            fail(e);
          }
        }),
      [fail, loadView, run, showMessage],
    );

    // ── 그리기 ──────────────────────────────────────────────────────────
    const tabs = useMemo(() => statusTabItems(counts), [counts]);
    /** 찾은 말이 등록 용어이고 그 행이 목록에 보인다 — 위쪽 안내는 겹치므로 보이지 않는다. */
    const termShown = keywordInfo?.verdict === "TERM" && terms.length > 0;
    const shownTerm = termId == null ? null : (terms.find((t) => t.termId === termId) ?? null);
    const termRows = useMemo(() => termListRows(terms, rows), [rows, terms]);
    const listRows = useMemo(() => [...termRows, ...rows.map(toListRow)], [rows, termRows]);
    const compoundRows = useMemo(() => compounds.map(toCompoundRow), [compounds]);
    const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
    const inferOff = !llmOn || !can.infer || busy || running;
    const notice = useMemo(() => keywordNotice(keywordInfo, rows.length > 0, counts.ALL ?? 0, missingWord != null), [counts.ALL, keywordInfo, missingWord, rows.length]);

    const onStatChange = useCallback(
      (k: string) => {
        const next = k as CandTabKey;
        setStat(next);
        setMissingWord(null);
        void doSearch(0, { stat: next, keyword: appliedRef.current.keyword });
      },
      [doSearch],
    );

    return (
      <>
        <div style={PAD}>
          {/* 머리(§4.1) — 목표·남은 낱말·막힌 컬럼, 상태별 막대와 진행 순서 ①~⑤. 둘을 함께 접고, 접힌 동안은 남은 낱말 수만 제목에 남긴다 */}
          <PanelFrame
            testId="lgc-cand-goal"
            fill={false}
            title={`목표: 모르는 낱말 0 → 모든 기존 컬럼 등록${goalOpen ? "" : ` · ${goalLeftText(goal, counts)}`}`}
            right={
              <span style={ROW}>
                <Button size="sm" aiPress="direct" aria-expanded={goalOpen} data-testid="lgc-cand-goal-toggle" onClick={() => setGoalOpen((o) => !o)}>
                  {goalOpen ? <IconChevronUp size={14} aria-hidden="true" style={{ marginRight: 4 }} /> : <IconChevronDown size={14} aria-hidden="true" style={{ marginRight: 4 }} />}
                  {goalOpen ? "현황·순서 접기" : "현황·순서 펼치기"}
                </Button>
                <Button size="sm" aiPress="confirm" disabled={busy || !can.collect} onClick={() => void runCollect()}>
                  모르는 낱말 모으기
                </Button>
                <Button size="sm" aiPress="confirm" disabled={busy || !can.split} onClick={() => void runSplit()}>
                  다시 분해(전체)
                </Button>
                <Button size="sm" disabled={busy || !can.wordCut} onClick={() => setWordCutOpen(true)}>
                  낱말로 자르기
                </Button>
                <Button size="sm" disabled={busy || !can.wordCut} title="따로 잘린 낱말(상 + 하차)을 한 낱말로 붙임" onClick={() => setWordMergeOpen(true)}>
                  낱말 합치기
                </Button>
                <Button size="sm" aiPress="never" disabled={busy || !can.refUpload} onClick={() => setRefOpen(true)}>
                  참고 사전 올리기
                </Button>
              </span>
            }
          >
            {goalOpen ? (
              <div style={GOAL_BODY}>
                <span data-testid="lgc-cand-goal-text">{goalText(goal, counts)}</span>
                <ProgressBar status="idle" hideWhenIdle={false} value={registeredPercent(counts)} showPercent={false} label="" />
                <div style={ROW}>
                  {CAND_PROGRESS_LEGEND.map((l) => (
                    <Badge
                      key={l.label}
                      tone={CAND_STAT_BADGE[l.stats[0]].tone}
                      variant={CAND_STAT_BADGE[l.stats[0]].variant}
                      label={`${l.label} ${l.stats.reduce((s, k) => s + (counts[k] ?? 0), 0).toLocaleString()}`}
                    />
                  ))}
                </div>
                <div style={STEP_GRID} data-testid="lgc-cand-steps">
                  {CAND_STEPS.map((s) => (
                    <CardFrame key={s.title} title={s.title}>
                      {s.body}
                    </CardFrame>
                  ))}
                </div>
              </div>
            ) : null}
          </PanelFrame>

          {progress ? (
            <div style={{ display: "flex", gap: "var(--spacing-sm)", alignItems: "center" }} data-testid="lgc-cand-progress">
              <div style={{ flex: 1 }}>
                <ProgressBar status="running" value={progress.value} label={progress.label} />
              </div>
              {progress.stoppable ? (
                <Button size="sm" onClick={() => (stopRef.current = true)}>
                  멈춤
                </Button>
              ) : null}
            </div>
          ) : null}

          {/* 상태 탭 + 낱말 찾기 + 실행 단추(B-101·B-104) */}
          <div style={{ ...ROW, justifyContent: "space-between" }}>
            <span style={ROW}>
              <Tabs title="용어 대상 상태" items={tabs} activeKey={stat} onChange={onStatChange} />
              <span style={{ width: 160 }}>
                <Input value={keyword} onChange={setKeyword} placeholder="낱말·용어명·약어·영문명 찾기" title="옛 약어, 낱말, 용어명·약어·영문명(유추·확정)으로 찾습니다. 예: CNT, 개수" aria-label="낱말 찾기" onKeyDown={(e) => e.key === "Enter" && searchNow()} />
              </span>
              <Button size="sm" aiPress="direct" disabled={listLoading} onClick={searchNow}>
                조회
              </Button>
            </span>
            <div style={ROW} data-testid="lgc-cand-run-buttons">
              <span data-testid="lgc-cand-model" style={ROW}>
                {infer == null || !llmOn ? (
                  <MutedText>{LLM_OFF_TEXT}</MutedText>
                ) : running || modelOpts.length === 0 ? (
                  // 도는 중에는 그 작업의 모델을 보인다. 옛 서버(모델 목록 없음)는 모델 이름만
                  <MutedText>{`모델: ${infer.model ?? "—"}${running ? " (유추 중)" : ""}`}</MutedText>
                ) : (
                  <>
                    <MutedText>모델</MutedText>
                    <span style={{ minWidth: 180 }}>
                      <Select value={modelId ?? ""} options={modelOpts} onChange={setChosenModel} disabled={busy || !can.infer} aria-label="유추 모델" />
                    </span>
                  </>
                )}
              </span>
              <Button aiPress="confirm" disabled={inferOff} onClick={inferChecked}>
                선택 유추 실행
              </Button>
              <Button variant="primary" aiPress="confirm" disabled={inferOff} onClick={() => void inferAll()}>
                유추 전 전체 실행
              </Button>
              {running ? (
                <Button disabled={!can.stop || isBusy("inferStop")} onClick={() => void stopInfer()}>
                  멈춤
                </Button>
              ) : null}
              <Button variant="primary" aiPress="confirm" disabled={busy || !can.register} onClick={() => void registerConfirmed()}>
                확인함 일괄 등록
              </Button>
            </div>
          </div>
          {running && infer ? (
            <div data-testid="lgc-cand-infer-progress">
              <ProgressBar status="running" value={percent(infer.done, infer.done + infer.left)} label={inferProgressText(infer)} />
            </div>
          ) : null}
          {termShown ? null : notice && keywordInfo ? (
            <NoticeBox tone={notice.tone} testId="lgc-cand-keyword">
              <span style={ROW}>
                <strong>{notice.head}</strong>
                <span>{notice.body}</span>
                {notice.term ? (
                  <Button size="sm" aiPress="direct" onClick={() => openMdmPage(TERM_MNG_PAGE, { keyword: notice.term!.termName, termId: String(notice.term!.termId) })}>
                    용어 관리에서 보기
                  </Button>
                ) : null}
                {notice.canAdd ? (
                  <Button size="sm" disabled={busy || !can.add} onClick={() => void addWord(keywordInfo.word)}>
                    용어 대상에 넣기
                  </Button>
                ) : null}
              </span>
            </NoticeBox>
          ) : missingWord ? (
            <NoticeBox tone="warning" testId="lgc-cand-missing">
              <span style={ROW}>
                「{missingWord}」 은(는) 아직 용어 대상이 아닙니다.
                <Button size="sm" disabled={busy || !can.add} onClick={() => void addWord(missingWord)}>
                  용어 대상에 넣기
                </Button>
              </span>
            </NoticeBox>
          ) : null}
        </div>

        <ContentBody root direction="row" resizable storageKey="mdm.dma.lgcColMng.cand.v3">
          {/* 왼쪽: 용어 대상 목록 → 그 밑 추천 합성어, 오른쪽: 대상 상세(전체 높이) */}
          <ContentBody direction="column" resizable storageKey="mdm.dma.lgcColMng.cand.v3.left" flex={1}>
            <ContentPanel>
              <div style={{ display: "flex", flexDirection: "column", height: "100%" }}>
                <div style={{ flex: 1, minHeight: 0 }}>
                  <GridPanel
                    title="용어 대상"
                    count={totalCount + termRows.length}
                    serverPaged
                    headerExtra={
                      <>
                        <Button
                          size="sm"
                          aiPress="confirm"
                          disabled={busy || !can.split || checked.length === 0}
                          title="체크한 낱말에 걸린 행을 지금 용어 사전으로 다시 분해"
                          onClick={() => void resplit(checked)}
                          data-testid="lgc-cand-resplit-checked"
                        >
                          {resplitLabel(checked.length)}
                        </Button>
                        <Button size="sm" aiPress="confirm" disabled={busy || !can.del || checked.length === 0} onClick={() => void deleteChecked()}>
                          {deleteCheckedLabel(checked.length)}
                        </Button>
                      </>
                    }
                  >
                    <AgDataGrid
                      gridId="candList"
                      columnSizing="fit"
                      columns={CAND_COLUMNS}
                      data={listRows}
                      rowKey="candId"
                      selectable
                      multiSelect
                      selectedRows={checked}
                      isRowSelectable={isCandRow}
                      onRowSelect={(ids) => setChecked((ids as Array<string | number>).map(Number).filter((id) => id > 0))}
                      highlightedRowKey={shownTerm ? -shownTerm.termId : selectedId}
                      onRowClick={(r) => (isCandRow(r) ? void loadView(Number(r.candId)) : clearView(Number(r.termId)))}
                      loading={listLoading}
                      emptyMessage={notice?.empty}
                      personalize={{ sort: false }}
                    />
                  </GridPanel>
                </div>
                <Pagination
                  page={page}
                  totalPages={totalPages}
                  totalElements={totalCount}
                  showFirstLast
                  disabled={listLoading}
                  onPageChange={(p) => void doSearch(p, appliedRef.current)}
                  pageSize={pageSize}
                  pageSizeOptions={CAND_PAGE_SIZE_OPTIONS}
                  onPageSizeChange={onPageSizeChange}
                />
              </div>
            </ContentPanel>
            <ContentPanel height="30%">
              <div style={{ display: "flex", flexDirection: "column", height: "100%", gap: "var(--spacing-xs)" }}>
                <div style={{ flex: 1, minHeight: 0 }}>
                  <GridPanel
                    title="추천 합성어"
                    count={compounds.length}
                    titleExtra={<MutedText>분해는 되지만 기존 컬럼명이 다른 약어 묶음을 꾸준히 쓰는 낱말 → 합성어 대상으로 추천. 담당자가 직접 추가도 가능</MutedText>}
                    headerExtra={
                      <span style={ROW}>
                        <Button size="sm" aiPress="direct" disabled={busy || !can.compoundSuggest} onClick={() => void findCompounds()}>
                          추천 찾기 실행
                        </Button>
                        <Button size="sm" disabled={busy || !can.compoundAdd} onClick={() => openCompound(null)}>
                          합성어 직접 추가
                        </Button>
                      </span>
                    }
                  >
                    <AgDataGrid
                      gridId="candCompound"
                      columnSizing="fit"
                      columns={COMP_COLUMNS}
                      data={compoundRows}
                      rowKey="word"
                      onRowDoubleClick={(r) => can.compoundAdd && openCompound({ termName: String(r.word ?? ""), abbrGroup: String(r.abbrGroup ?? "") })}
                      loading={isBusy("compound")}
                    />
                  </GridPanel>
                </div>
                <MutedText>
                  추천 기준(안): 한 낱말이 든 기존 컬럼의 [70]% 이상이 같은 약어 묶음을 쓰고, 그 묶음의 조각이 모두 사전 용어 약어(예: SHT=시트, CNT=수)일 때. 직접 추가는 용어명과
                  약어 묶음(SHT_CNT)만 넣으면 구성 용어를 사전에서 찾아 채움. 추천 행을 두 번 누르면 그 값으로 추가 창이 열림.
                </MutedText>
              </div>
            </ContentPanel>
          </ContentBody>
          <ContentPanel width="40%" scrollY>
            {shownTerm ? <TermReadPane term={shownTerm} onOpen={openTerm} /> : (
            <CandDetail
              view={view}
              focusWord={missingWord ?? focusWord}
              busy={busy}
              perms={detailPerms}
              kureAction={kureAction}
              onReinfer={onReinfer}
              onHold={() => setHoldOpen(true)}
              onReject={() => void onReject()}
              onRelease={onRelease}
              onDelete={() => void onDelete()}
              onSave={onSave}
              onSaveHint={onSaveHint}
              onSaveOldAbbr={onSaveOldAbbr}
              onHintReinfer={onHintReinfer}
              onResplit={onResplit}
              onAlign={onAlign}
              onSplit={() => setSplitOpen(true)}
              onRename={() => setRenameOpen(true)}
              onUncut={() => void onUncut()}
            />
            )}
          </ContentPanel>
        </ContentBody>

        <CandSplitModal
          open={splitOpen}
          word={word}
          initialParts={view?.suggestParts ?? NO_PARTS}
          busy={busy}
          onClose={() => setSplitOpen(false)}
          onPreview={onSplitPreview}
          onSubmit={onSplitSubmit}
        />
        <WordCutModal
          mode="merge"
          open={wordMergeOpen}
          initialWord=""
          canRun={can.wordCut}
          onClose={() => setWordMergeOpen(false)}
          onDone={(r) => {
            setWordMergeOpen(false);
            onWordCutDone(r);
          }}
          onError={fail}
        />
        <WordCutModal
          open={wordCutOpen}
          initialWord={wordCutDefault(keyword)}
          canRun={can.wordCut}
          onClose={() => setWordCutOpen(false)}
          onDone={onWordCutDone}
          onError={fail}
        />
        <CandRenameModal
          open={renameOpen}
          word={word}
          busy={busy}
          onClose={() => setRenameOpen(false)}
          onPreview={onRenamePreview}
          onSubmit={onRenameSubmit}
        />
        <InferHintModal open={hintModalOpen} count={checked.length} busy={busy} onClose={() => setHintModalOpen(false)} onSubmit={onInferHintSubmit} />
        <CandHoldModal open={holdOpen} word={word} busy={busy} onClose={() => setHoldOpen(false)} onSubmit={onHoldSubmit} />
        <CompoundAddModal open={compoundOpen} initial={compoundInit} busy={busy} onClose={() => setCompoundOpen(false)} onSubmit={(t, a) => void onCompoundSubmit(t, a)} />
        <RefUploadModal open={refOpen} busy={busy} onClose={() => setRefOpen(false)} onSubmit={(s, f) => void onRefSubmit(s, f)} />
        <RegisterResultModal
          lines={regResult?.lines ?? null}
          okCount={regResult?.ok ?? 0}
          failCount={regResult?.fail ?? 0}
          busy={busy}
          onForce={can.register ? onForceRegister : undefined}
          onClose={() => setRegResult(null)}
        />
      </>
    );
  }),
);
