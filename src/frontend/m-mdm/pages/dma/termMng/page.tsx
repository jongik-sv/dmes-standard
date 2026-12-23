"use client";

/**
 * termMng — 용어 관리 화면.
 *
 * 정본: docs/mdm/screens/termMng/termMng_기능설계서.md. mls `noticeMgmt` 패턴 + 새 유사어 추천 패널
 * (A-RECO, 리포에 선례가 없어 새로 만든다 — 순수 `setTimeout`+`AbortController`).
 *
 * 2026-12-17 결정 4·6·8:
 *   - 새 용어 저장 전에 추천을 한 번 더 받아, 같은 이름(1차 정확 일치)이나 2차 점수가 기준(모델마다 다름, KURE-v1 0.85) 이상인 후보가 있으면 한 번 묻는다(공통 확인 창).
 *   - 저장 응답의 동의어 겹침 경고(synonymWarnings)를 저장 뒤 보인다.
 *   - 추천 행 [별칭으로 등록] — 새 용어를 만들지 않고 입력한 표기를 그 후보 용어의 별칭으로 저장한다.
 *
 * D-172 합성어:
 *   - 목록 「구성」 칸에 구성 용어를 「고객 + 업체」로 보인다(동음이의어는 의미 번호를 붙인다).
 *   - 의미를 고르지 않은 동음이의어 구성 용어가 있으면 저장하지 않는다.
 *   - 약어가 바뀌어 이 용어를 쓰는 합성어·컬럼이 있으면 서버가 저장하지 않고 영향 목록을 준다(결정 14) — 확인 창에 보이고 [확인] 이면
 *     같은 내용을 확인 표시와 함께 다시 보낸다. 함께 바뀌었으면 알린다.
 *     이 확인 창은 공통 확인(useConfirm)이 아니라 화면이 직접 띄우는 MessageModal 이다 — 공통 확인은 AI 도우미가 채팅에서 확인받은
 *     [저장] 이면 창 없이 [확인] 으로 답하는데, 영향 목록은 사람이 직접 봐야 한다(2026-12-17 사용자 결정). MessageModal 의 단추는 AI 가
 *     누를 수 있는 단추로 등록되지 않으므로 사람이 답할 때까지 기다린다.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  ContentBody,
  ContentPanel,
  ErrorModal,
  SearchArea,
  SearchField,
  canDoButton,
  useUserButtonRbac,
} from "@dk-oasis/shared/layout";
import { useConfirm, useMessage } from "@dk-oasis/shared/message-provider";
import { MessageModal } from "@dk-oasis/shared/modal";
import { AgDataGrid, GridLimitNotice, GridPanel, type GridColumn } from "@dk-oasis/shared/grid";
import { ProgressBar } from "@dk-oasis/shared/form";
import { useCarryRefetch, useCarryRestored, useCarryState } from "@dk-oasis/shared/portal-shell";
import { FIRST_SEARCH_LIMIT } from "@/oasis-screen";
import { scoreGuideOf } from "@/score-guide";
import { MdmPageLayout, useMdmPageParams } from "@/shell";

import { addAliasTo, deleteTerm, recommend, reencodeBatch, saveTerm, searchTerms } from "./api";
import {
  COLUMNS_RENAMED,
  COLUMNS_RENAMED_MESSAGE,
  COMPOUND_ABBR_CHANGED,
  COMPOUND_ABBR_CHANGED_MESSAGE,
  deriveAbbr,
  firstUnresolved,
  impactConfirmMessage,
  partsText,
  unresolvedMessage,
} from "./compound";
import type { AliasTarget } from "./CompoundParts";
import { findSimilarAlert, saveWarningLines, similarAlertMessage, type SimilarAlert } from "./similar";
import { TermDetailPane, type TermDetailHandle } from "./TermDetailPane";
import {
  emptyFilters,
  emptyTermForm,
  termFormFromRow,
  type TermForm,
  type TermMngFilters,
  type TermRow,
} from "./types";

const SCREEN_ID = "termMng";

/**
 * 새 용어 저장 전 확인할 비슷한 용어 — 추천을 한 번 더 받는다(입력 중 디바운스 결과는 300ms 늦을 수 있다).
 * 추천이 실패하면 묻지 않고 저장한다(추천은 저장을 막지 않는다).
 */
async function similarBeforeSave(form: TermForm): Promise<SimilarAlert | null> {
  try {
    const payload = await recommend(null, form.termName, form.engName);
    return findSimilarAlert(payload.candidates ?? [], scoreGuideOf(payload.scoreGuide));
  } catch {
    return null;
  }
}

const TERM_COLUMNS: GridColumn[] = [
  { key: "termName", header: "표기", width: 140, align: "left" },
  { key: "engName", header: "영문명", width: 180, align: "left" },
  { key: "engAbbr", header: "영문 약어", width: 100, align: "left" },
  // 구성 용어(D-172) — 「고객 + 업체」. 컬럼 사전에 없는 화면 계산 칸이다.
  { key: "partsText", header: "구성", meta: false, width: 140, align: "left" },
  { key: "context", header: "맥락", width: 120, align: "left" },
  { key: "systemsText", header: "사용 시스템", meta: "SYS_LIST", width: 140, align: "left" },
  { key: "synonymsText", header: "동의어", meta: "SYNONYMOUS_LIST", width: 220, align: "left" },
];

/** 용어 관리 화면 경로(넘김 규약 `openMdmPage`). */
const COMPONENT_PATH = "dma/termMng";

export default function TermMngPage({ tabId }: { tabId?: string } = {}) {
  // 새 창으로 분리할 때 이어받는 상태(useCarryState) — 조회 조건·조회 결과(bulky)·건수·전체 보기 여부·선택 행(selectedTermId).
  // 선택 행의 상세 폼(입력 값은 TermDetailPane 이 가진다)은 이어받지 않는다. 선택 키만 남으면 같은 행을 눌러도 폼이 안 채워지므로
  // (`handleRowClick` 이 같은 행이면 빠져나간다) 새 창에서 이어받은 행으로 폼 적재 함수(`loadForm`)를 직접 한 번 부른다.
  const [filters, setFilters] = useCarryState<TermMngFilters>("filters", emptyFilters);
  const [rows, setRows] = useCarryState<TermRow[]>("rows", [], { bulky: true });
  /** 목록이 상한으로 잘렸을 때의 전체 건수(안 잘렸으면 null). */
  const [rowsTotal, setRowsTotal] = useCarryState<number | null>("rowsTotal", null);
  /** 마지막 조회가 [전체 보기](상한 없음)였는지. */
  const [showAll, setShowAll] = useCarryState("showAll", false);
  const [selectedTermId, setSelectedTermId] = useCarryState<number | null>("selectedTermId", null);
  /** 상세 폼 — 입력 값은 TermDetailPane 이 갖고, 루트는 "폼이 있는지"만 안다(R12: 한 글자마다 루트가 다시 그려지지 않게). */
  const detailRef = useRef<TermDetailHandle>(null);
  const [hasForm, setHasForm] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [warningMessage, setWarningMessage] = useState<string | null>(null);

  const [batchRunning, setBatchRunning] = useState(false);
  const [batchStatus, setBatchStatus] = useState<string | null>(null);

  const confirm = useConfirm();
  const { showMessage } = useMessage();
  /** 약어 변경 영향 확인 창(결정 14)의 문구 — 열려 있을 때만 있다. 사람만 답한다(머리 주석). 답은 ref 의 함수로 돌려준다. */
  const [impactMessage, setImpactMessage] = useState<string | null>(null);
  const impactAnswerRef = useRef<((ok: boolean) => void) | null>(null);
  const askImpact = useCallback(
    (message: string) =>
      new Promise<boolean>((resolve) => {
        impactAnswerRef.current?.(false); // 앞 질문이 남아 있으면 [취소] 로 끝낸다(창은 하나)
        impactAnswerRef.current = resolve;
        setImpactMessage(message);
      }),
    [],
  );
  const answerImpact = useCallback((ok: boolean) => {
    const answer = impactAnswerRef.current;
    impactAnswerRef.current = null;
    setImpactMessage(null);
    answer?.(ok);
  }, []);
  // 추천 행 [별칭으로 등록] 은 머리 버튼이 아니라 PageLayout 이 권한을 보지 않는다 — 저장(save) 권한으로 직접 막는다.
  const rbac = useUserButtonRbac(true);
  const canSave = canDoButton(rbac, SCREEN_ID, "save");

  const gridRows = useMemo(
    () =>
      rows.map((r) => ({
        ...r,
        systemsText: (r.systems ?? []).join(", "),
        synonymsText: (r.synonyms ?? []).join(", "),
        partsText: partsText(r.parts),
      })),
    [rows],
  );

  const loadForm = useCallback((next: TermForm | null, clearCandidates = true) => {
    detailRef.current?.load(next, { clearCandidates });
    setHasForm(next != null);
  }, []);

  // [조회] 는 첫 조회 상한(R1)을 걸고, [전체 보기] 는 상한 없이 받는다. 저장·삭제 뒤 재조회는 지금 모드를 따른다.
  // keepTermId 는 행 없이 복원돼 재조회할 때만 준다 — 받은 목록에 그 행이 있으면 선택을 비우지 않고 폼을 다시 채운다.
  const handleSearch = useCallback(async (all = false, keepTermId: number | null = null, override?: TermMngFilters) => {
    setIsBusy(true);
    try {
      const f = override ?? filters;
      const payload = await searchTerms(f.keyword, f.systems, f.context, all ? undefined : FIRST_SEARCH_LIMIT);
      const list = payload.list ?? [];
      setRows(list);
      setRowsTotal(payload.truncated ? (payload.totalCount ?? null) : null);
      setShowAll(all);
      const kept = keepTermId != null ? list.find((r) => r.termId === keepTermId) : undefined;
      setSelectedTermId(kept ? kept.termId : null);
      loadForm(kept ? termFormFromRow(kept) : null, !kept);
    } catch (e) {
      setErrorMessage(e instanceof Error ? e.message : String(e));
    } finally {
      setIsBusy(false);
    }
  }, [filters, loadForm, setRows, setRowsTotal, setShowAll, setSelectedTermId]);

  // 다른 화면에서 넘겨받은 검색어·용어(예: 기존 컬럼 관리 KURE 용어명 링크, 2026-12-22) — 그 검색어로 조회하고 그 용어를 고른다
  useMdmPageParams(COMPONENT_PATH, tabId, (params) => {
    if (!params.keyword) return;
    const next = { ...emptyFilters(), keyword: params.keyword };
    setFilters(next);
    void handleSearch(false, params.termId ? Number(params.termId) : null, next);
  });

  // 첫 진입 자동 조회 없음 — [조회] 버튼으로만 조회(2026-10-02 사용자 요청)
  // 분리 창이 조회 결과(행)를 못 받았을 때만 이어받은 조건으로 한 번 다시 조회한다(조회 안 한 탭은 재조회하지 않는다).
  useCarryRefetch(() => handleSearch(showAll, selectedTermId));

  // 행이 함께 넘어왔으면(행 없이 복원된 경우는 위 재조회가 같은 일을 한다) 이어받은 선택 행의 폼을 목록 값으로 채운다. 포털 탭은 복원값이 없어 아무것도 하지 않는다.
  const restored = useCarryRestored();
  useEffect(() => {
    if (!restored || selectedTermId == null) return;
    const original = rows.find((r) => r.termId === selectedTermId);
    // 서버 조회 결과를 상태에 담는 호출이라 effect 안 setState 규칙에 걸린다(분리 창 복원 때만 돈다).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (original) loadForm(termFormFromRow(original), false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleFilterChange = useCallback((key: keyof TermMngFilters, value: string) => {
    setFilters((prev) => ({ ...prev, [key]: value }));
  }, [setFilters]);

  /** B-002 등록 — A-DETAIL·A-RECO 초기화. */
  const handleNew = useCallback(() => {
    setSelectedTermId(null);
    loadForm(emptyTermForm());
  }, [loadForm, setSelectedTermId]);

  const handleRowClick = useCallback((row: Record<string, unknown>) => {
    const termId = Number(row.termId);
    // 같은 행을 다시 누르면 폼을 목록 값으로 되돌리지 않는다 — 목록은 [조회]·저장 때만 새로 받고 그때 선택도 비우므로, 다시 채우면
    // 고친 입력만 말없이 사라진다(2026-10-03).
    if (termId === selectedTermId) return;
    setSelectedTermId(termId);
    const original = rows.find((r) => r.termId === termId);
    if (original) {
      loadForm(termFormFromRow(original), false);
    }
  }, [rows, selectedTermId, loadForm, setSelectedTermId]);

  const validate = useCallback((f: TermForm): string | null => {
    if (!f.termName.trim()) return "표기(한글)는 필수입니다."; // V-001
    if (!f.senseNo.trim() || Number.isNaN(Number(f.senseNo))) return "의미 번호는 숫자여야 합니다."; // V-002
    if (!f.definition.trim()) return "정의는 필수입니다."; // V-003
    const unresolved = firstUnresolved(f.parts); // D-172 결정 18 — 동음이의어 구성 용어는 의미를 골라야 한다
    if (unresolved) return unresolvedMessage(unresolved);
    return null;
  }, []);

  /** B-003 저장. */
  const handleSave = useCallback(async () => {
    const form = detailRef.current?.getForm() ?? null;
    if (!form) {
      setErrorMessage("저장할 내용이 없습니다. 행을 선택하거나 [등록] 을 누르세요.");
      return;
    }
    const invalid = validate(form);
    if (invalid) {
      setErrorMessage(invalid);
      return;
    }
    // 결정 6 — 새 용어만 묻는다(고치는 저장은 묻지 않는다). [취소] 면 저장하지 않고 폼을 그대로 둔다.
    if (form.termId == null) {
      const similar = await similarBeforeSave(form);
      if (similar && !(await confirm(similarAlertMessage(similar)))) return;
    }
    setIsBusy(true);
    setWarningMessage(null);
    try {
      let result = await saveTerm(form);
      // 결정 14·D-174 — 용어명·약어가 바뀌어 함께 바뀌는 합성어·컬럼이 있으면 서버는 아무것도 쓰지 않고 목록을 준다. [취소] 면 폼을 그대로 둔다.
      if (result.saved === false) {
        if (!(await askImpact(impactConfirmMessage(result.impact)))) return;
        result = await saveTerm(form, true);
      }
      // 합성어 약어는 서버가 구성 용어 약어로 만든다 — 중복 경고 문구도 그 약어로 보인다.
      const abbr = form.parts.length > 0 ? (deriveAbbr(form.parts) ?? form.engAbbr) : form.engAbbr;
      const lines = saveWarningLines(result.warnings, result.synonymWarnings, abbr);
      if (lines.length > 0) setWarningMessage(lines.join("\n"));
      const changed = [
        (result.warnings ?? []).includes(COMPOUND_ABBR_CHANGED) ? COMPOUND_ABBR_CHANGED_MESSAGE : null,
        (result.warnings ?? []).includes(COLUMNS_RENAMED) ? COLUMNS_RENAMED_MESSAGE : null,
      ].filter((m): m is string => m != null);
      if (changed.length > 0) {
        showMessage({ message: changed.join(" "), alertType: "info", toast: true });
      }
      await handleSearch(showAll);
    } catch (e) {
      setErrorMessage(e instanceof Error ? e.message : String(e));
    } finally {
      setIsBusy(false);
    }
  }, [validate, handleSearch, showAll, confirm, showMessage, askImpact]);

  /**
   * 결정 8 [별칭으로 등록] — 지금 입력한 새 용어의 표기를 후보 용어(추천 행, 또는 구성이 같은 합성어 — D-172 결정 17)의 별칭으로 저장한다.
   * 새 용어는 만들지 않는다. 끝나면 목록을 다시 조회하고(새 폼도 비워진다) 알린다. 폼은 ref 로 읽는다 — 입력 값에 의존하면 추천 열이 매 글자 바뀐다(R12).
   */
  const handleRegisterAlias = useCallback(async (candidate: AliasTarget) => {
    const form = detailRef.current?.getForm() ?? null;
    const word = form?.termName.trim() ?? "";
    if (!form || form.termId != null || !word) return;
    setIsBusy(true);
    setWarningMessage(null);
    try {
      const result = await addAliasTo(candidate.termId, word);
      const exists = (result.warnings ?? []).includes("ALIAS_EXISTS");
      showMessage({
        message: exists
          ? `「${word}」은(는) 이미 용어 「${candidate.termName}」의 별칭입니다`
          : `「${word}」을(를) 용어 「${candidate.termName}」의 별칭으로 추가했습니다`,
        alertType: exists ? "info" : "success",
        toast: true,
      });
      const lines = saveWarningLines(result.warnings, result.synonymWarnings, "");
      if (lines.length > 0) setWarningMessage(lines.join("\n"));
      await handleSearch(showAll);
    } catch (e) {
      setErrorMessage(e instanceof Error ? e.message : String(e));
    } finally {
      setIsBusy(false);
    }
  }, [handleSearch, showAll, showMessage]);

  /** B-004 삭제. */
  const handleDelete = useCallback(async () => {
    if (!selectedTermId) {
      setErrorMessage("삭제할 용어를 선택하세요.");
      return;
    }
    setIsBusy(true);
    try {
      await deleteTerm(selectedTermId);
      await handleSearch(showAll);
    } catch (e) {
      setErrorMessage(e instanceof Error ? e.message : String(e));
    } finally {
      setIsBusy(false);
    }
  }, [selectedTermId, handleSearch, showAll]);

  /** B-006 재인코딩 배치 — 청크 단위 폴링(D6), done=true 까지 반복 호출. */
  const handleReencodeBatch = useCallback(async () => {
    setBatchRunning(true);
    setBatchStatus("실행 중...");
    try {
      let done = false;
      let totalProcessed = 0;
      while (!done) {
        const result = await reencodeBatch(500);
        if (!result.enabled) {
          setBatchStatus("임베딩 인코더가 비활성 상태입니다.");
          break;
        }
        totalProcessed += result.processed ?? 0;
        done = !!result.done;
        setBatchStatus(`처리 ${totalProcessed}건, 남은 ${result.remaining ?? 0}건`);
      }
    } catch (e) {
      setErrorMessage(e instanceof Error ? e.message : String(e));
    } finally {
      setBatchRunning(false);
    }
  }, []);

  return (
    <MdmPageLayout
      group="dma"
      screenId={SCREEN_ID}
      title="용어 관리"
      buttons={[
        { id: "btn_search", label: "조회", onClick: () => void handleSearch(), type: "primary" as const, disabled: isBusy, action: "search" },
        { id: "btn_new", label: "등록", onClick: handleNew, disabled: isBusy, action: "save" },
        { id: "btn_save", label: "저장", onClick: () => void handleSave(), type: "save" as const, disabled: isBusy || !hasForm, action: "save" },
        { id: "btn_delete", label: "삭제", onClick: () => void handleDelete(), disabled: isBusy || !selectedTermId, action: "delete" },
        { id: "btn_reencode", label: "재인코딩 배치 실행", onClick: () => void handleReencodeBatch(), disabled: isBusy || batchRunning, action: "execute", aiPress: "never" },
      ]}
    >
      <SearchArea onSearch={() => void handleSearch()}>
        <SearchField label="검색어" name="keyword" meta={false} value={filters.keyword} onChange={(v) => handleFilterChange("keyword", v)} />
        <SearchField label="사용 시스템" name="systems" value={filters.systems} onChange={(v) => handleFilterChange("systems", v)} />
        <SearchField label="맥락" name="context" value={filters.context} onChange={(v) => handleFilterChange("context", v)} />
      </SearchArea>

      {batchStatus && (
        <div style={{ padding: "0 var(--spacing-md)" }}>
          <ProgressBar status={batchRunning ? "running" : "idle"} label={batchStatus} hideWhenIdle={false} />
        </div>
      )}

      <ContentBody root resizable storageKey="mdm.dma.termMng">
        <ContentPanel>
          <GridPanel
            title="용어 목록"
            count={rows.length}
            titleExtra={
              <GridLimitNotice
                shownCount={rows.length}
                totalCount={rowsTotal}
                onShowAll={() => void handleSearch(true)}
                disabled={isBusy}
                testId="term-list-limit"
              />
            }
          >
            <AgDataGrid gridId="termList"
              columnSizing="fit"
              columns={TERM_COLUMNS}
              data={gridRows}
              rowKey="termId"
              sortable
              highlightedRowKey={selectedTermId ?? ""}
              onRowClick={(row) => handleRowClick(row as Record<string, unknown>)}
              loading={isBusy}
              loadingMessage="조회 중..."
              emptyMessage="조회된 용어가 없습니다."
            />
          </GridPanel>
        </ContentPanel>

        {/*
          오른쪽 상세는 카드 하나다 — 위 상세 폼은 내용 높이만큼, 아래 「유사어 추천」 은 남은 높이를 쓴다(TermDetailPane 머리 주석).
          분할 골격(ContentPanel)은 이 자리의 직접 자식이어야 크기 규칙을 받는다(Part B §4-3) — 상세 컴포넌트 안에 패널을 두지 않는다.
        */}
        <ContentPanel width={560}>
          <TermDetailPane
            ref={detailRef}
            busy={isBusy}
            canRegisterAlias={canSave}
            onRegisterAlias={handleRegisterAlias}
          />
        </ContentPanel>
      </ContentBody>

      {warningMessage && (
        <div role="alert" style={{ padding: "var(--spacing-sm) var(--spacing-md)", color: "var(--color-warning, #b45309)", whiteSpace: "pre-line" }}>
          {warningMessage}
        </div>
      )}
      {errorMessage && <ErrorModal message={errorMessage} onClose={() => setErrorMessage(null)} />}
      {impactMessage != null && (
        <MessageModal
          open
          alertType="confirm"
          message={impactMessage}
          onClose={() => answerImpact(false)}
          onConfirm={() => answerImpact(true)}
        />
      )}
    </MdmPageLayout>
  );
}
