"use client";

/**
 * jobSchedMng — 예약 작업 관리(공통관리 > 시스템관리, SYSADMIN). 설계 docs/superpowers/specs/2026-10-08-job-scheduler-design.md §7.
 * 조회 조건 → 왼쪽 「작업 목록」과 아래 「실행 이력」 → 오른쪽 상세(공통 칸·일정·유형별 입력·변수·고급).
 * 상세 폼 state 는 JobDetailForm 안에 있고 이 루트는 ref 핸들로 대화한다(화면 성능 가이드 R12).
 * 단추는 메뉴 RBAC action(save·setUse·runNow·delete)으로 막는다. 서버도 같은 권한으로 막는다.
 */
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  canDoButton,
  ContentBody,
  ContentPanel,
  PageLayout,
  SearchArea,
  SearchField,
  useUserButtonRbac,
  type PageButton,
} from "@dk-oasis/shared/layout";
import { useMessage } from "@dk-oasis/shared/message-provider";
import { USE_YN_HEADER, moduleOptions } from "@/page-components/_common/code-labels";
import { useModuleNames } from "@/page-components/_common/use-module-names";
import { useUseYnOptions } from "@/page-components/_common/use-yn";

import { jobSchedApi } from "./api";
import { copyForm, emptyForm, formatTimestamp, isJobListTruncated, JOB_LIST_MAX, toForm, toJobGridRow, toRunGridRow, toSaveRequest, type JobForm } from "./form-model";
import { isCollectStored } from "./collect-data";
import { HistoryArea } from "./HistoryArea";
import { JobListPanel } from "./JobListPanel";
import { JobDetailForm, checkForm, type JobDetailAction, type JobDetailHandle, type LastFailure } from "./JobDetailForm";
import { kindLabel } from "./kind-label";
import { RUN_STATUS_RUNNING, watchRunUntilDone } from "./run-watch";
import { KindPickerModal } from "./KindPickerModal";
import {
  EMPTY_FILTERS,
  JOB_KINDS,
  JOB_MODULES,
  RUN_STATUS_LABEL,
  SCREEN_ID,
  type HandlerRow,
  type JobDef,
  type JobGridRow,
  type JobKind,
  type JobListFilters,
  type JobRunGridRow,
  type RunStatus,
} from "./types";

/** 도움말 모달(문서 보기)은 열 때만 내려받는다 — 예약 작업 관리 첫 화면 번들에 싣지 않는다. 글은 서버(helpDoc)가 준다. */
const JobSchedHelpModal = dynamic(() => import("./help/JobSchedHelpModal").then((m) => m.JobSchedHelpModal), { ssr: false });

const ALL = { value: "", label: "전체" };
/** AI 예약(AGENT)은 이 화면에 나오지 않는다 — 「AI 예약」 화면에서만 본다. */
const KIND_FILTER_OPTIONS = [ALL, ...JOB_KINDS.filter((k) => k !== "AGENT").map((k) => ({ value: k, label: kindLabel(k) }))];
const STATUS_FILTER_OPTIONS = [
  ALL,
  ...(["OK", "FAIL", "RUN", "SKIP", "TIMEOUT"] as RunStatus[]).map((s) => ({ value: s, label: RUN_STATUS_LABEL[s] })),
];

const errorText = (e: unknown): string => (e instanceof Error && e.message ? e.message : "요청을 처리하지 못했습니다.");

export default function JobSchedMngPage() {
  const { showMessage } = useMessage();
  // 사용 여부 이름(마스터 코드 USE_YN) — 조회 조건 선택지.
  const useYn = useUseYnOptions();
  // 모듈 이름(마스터 코드 MODULE). 값 목록(JOB_MODULES)은 그대로 — 값이 처리기 경로를 정한다.
  const { nameOf: moduleNameOf } = useModuleNames();
  const moduleFilterOptions = useMemo(() => [ALL, ...moduleOptions(JOB_MODULES, moduleNameOf)], [moduleNameOf]);
  const rbac = useUserButtonRbac();
  const permissions = useMemo(
    () => ({
      save: canDoButton(rbac, SCREEN_ID, "save"),
      setUse: canDoButton(rbac, SCREEN_ID, "setUse"),
      runNow: canDoButton(rbac, SCREEN_ID, "runNow"),
      delete: canDoButton(rbac, SCREEN_ID, "delete"),
    }),
    [rbac],
  );

  const detailRef = useRef<JobDetailHandle>(null);
  const [filters, setFilters] = useState<JobListFilters>(EMPTY_FILTERS);
  const filtersRef = useRef(filters);
  filtersRef.current = filters;

  const [jobs, setJobs] = useState<JobGridRow[]>([]);
  const jobsRef = useRef<JobGridRow[]>([]);
  jobsRef.current = jobs;
  const [handlers, setHandlers] = useState<HandlerRow[]>([]);
  /** 고른 작업의 ID. 새 작업(저장 전)이거나 선택이 없으면 "". */
  const [selectedId, setSelectedId] = useState("");
  const selectedIdRef = useRef("");
  selectedIdRef.current = selectedId;
  /** 선택을 바꾼다 — ref 도 바로 맞춰, 늦게 끝난 요청이 바뀐 선택을 알아본다(렌더를 기다리지 않는다). */
  const select = useCallback((id: string) => {
    selectedIdRef.current = id;
    setSelectedId(id);
  }, []);
  const [runs, setRuns] = useState<JobRunGridRow[]>([]);
  const [lastFailure, setLastFailure] = useState<LastFailure | null>(null);
  const [historyTitle, setHistoryTitle] = useState("실행 이력");
  const [listBusy, setListBusy] = useState(false);
  const [historyBusy, setHistoryBusy] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  /** 수집 값 탭을 보일 작업(저장한 수집 작업이고 값을 표에 저장하는 것)의 ID·이름. 보일 대상이 아니면 "". */
  const [collectJob, setCollectJob] = useState({ id: "", name: "" });
  /** 「도움말」 모달 — 열 때만 마운트해 문서를 닫혀 있는 동안 그리지 않는다. */
  const [helpOpen, setHelpOpen] = useState(false);
  const loadSeq = useRef(0);
  const historySeq = useRef(0);
  /** 이력 패널에 실제로 올라온 작업 ID — 병렬로 부른 이력이 밀려 버려졌는지 openJob 이 알아본다. */
  const historyJobRef = useRef("");

  /** 상세 폼을 열고, 그 작업이 수집 값 탭 대상인지 함께 맞춘다(같으면 새 객체를 만들지 않아 다시 그리지 않는다). */
  const loadForm = useCallback((form: JobForm | null) => {
    detailRef.current?.load(form);
    const id = form && isCollectStored(form) ? form.jobId : "";
    const name = id && form ? form.jobNm : "";
    setCollectJob((prev) => (prev.id === id && prev.name === name ? prev : { id, name }));
  }, []);

  const fail = useCallback((e: unknown) => showMessage({ title: "오류", message: errorText(e), alertType: "error" }), [showMessage]);

  const loadList = useCallback(async (): Promise<JobGridRow[]> => {
    const seq = ++loadSeq.current;
    setListBusy(true);
    try {
      const rows = (await jobSchedApi.list(filtersRef.current)).map(toJobGridRow);
      if (seq === loadSeq.current) setJobs(rows);
      return rows;
    } finally {
      if (seq === loadSeq.current) setListBusy(false);
    }
  }, []);

  /** name 은 글자 또는 함수 — 선택 직후에는 get 응답이 오기 전의 목록 이름을 쓰고, 응답이 먼저 오면 그 이름으로 맞춘다. */
  const loadHistory = useCallback(async (jobId: string, name: string | (() => string), quiet = false) => {
    const seq = ++historySeq.current;
    setHistoryBusy(true);
    try {
      const raw = await jobSchedApi.history(jobId);
      if (seq !== historySeq.current) return;
      setRuns(raw.map(toRunGridRow));
      historyJobRef.current = jobId;
      setHistoryTitle(`실행 이력 · ${typeof name === "function" ? name() : name}`);
      const last = raw[0];
      setLastFailure(last && (last.status === "FAIL" || last.status === "TIMEOUT") ? { status: last.status, schedAt: formatTimestamp(last.schedAt), serverNm: last.serverNm, msg: last.msg } : null);
    } catch (e) {
      if (seq === historySeq.current && !quiet) fail(e);
    } finally {
      if (seq === historySeq.current) setHistoryBusy(false);
    }
  }, [fail]);

  const clearHistory = useCallback(() => {
    historySeq.current++;
    historyJobRef.current = "";
    setRuns([]);
    setLastFailure(null);
    setHistoryTitle("실행 이력");
    setHistoryBusy(false);
  }, []);

  // 진입 조회는 SearchArea autoSearch 가 맡는다. 처리기 목록은 한 번만 받는다(코드 실행 유형의 선택지).
  useEffect(() => {
    let alive = true;
    jobSchedApi
      .handlers()
      .then((hs) => {
        if (alive) setHandlers(hs);
      })
      .catch(() => {
        // 처리기 목록을 못 받으면 코드 실행 유형의 선택지만 비어 보인다. 다른 유형은 쓸 수 있다.
      });
    return () => {
      alive = false;
    };
  }, []);

  const guard = useCallback(
    (message: string, action: () => void) => {
      if (!detailRef.current?.isDirty()) {
        action();
        return;
      }
      showMessage({ title: "확인", message, alertType: "confirm", onConfirm: action });
    },
    [showMessage],
  );

  const openJob = useCallback(
    async (jobId: string, listName: string, codeMissing: boolean) => {
      const previous = selectedIdRef.current;
      select(jobId);
      clearHistory();
      setActionBusy(true);
      // 상세와 이력은 서로 기다리지 않는다 — 이력은 get 응답의 이름이 필요 없으므로 목록의 이름으로 바로 부른다.
      let shownName = listName;
      const history = loadHistory(jobId, () => shownName, true);
      try {
        const def = await jobSchedApi.get(jobId);
        if (selectedIdRef.current !== jobId) return;
        shownName = def.jobNm;
        if (def.jobNm !== listName) setHistoryTitle(`실행 이력 · ${def.jobNm}`);
        loadForm(toForm(def, codeMissing));
        // 병렬로 부른 이력이 다른 호출에 밀렸거나 실패했으면 상세가 열린 뒤 다시 받는다(그때는 오류도 보인다).
        void history.then(() => {
          if (selectedIdRef.current === jobId && historyJobRef.current !== jobId) void loadHistory(jobId, def.jobNm);
        });
      } catch (e) {
        // 못 열었으면 폼에 남은 이전 작업으로 선택을 되돌린다(강조·저장 대상이 어긋나지 않게, 같은 행을 다시 눌러 열 수 있게).
        if (selectedIdRef.current === jobId) {
          select(previous);
          const shown = detailRef.current?.getForm();
          if (previous && shown && !shown.isNew) void loadHistory(previous, shown.jobNm);
          else clearHistory();
        }
        fail(e);
      } finally {
        setActionBusy(false);
      }
    },
    [fail, loadHistory, clearHistory, select, loadForm],
  );

  const handleSearch = useCallback(async () => {
    try {
      const rows = await loadList();
      // 서버가 500건까지만 돌려주고 총건수를 주지 않는다 — 상한에 닿으면 건수만으로는 전체인지 알 수 없다.
      if (isJobListTruncated(rows.length)) {
        showMessage({ message: `작업이 ${JOB_LIST_MAX}건까지만 표시됩니다. 모듈·유형 같은 조건으로 좁혀 조회하세요.`, alertType: "warning" });
      }
    } catch (e) {
      fail(e);
    }
  }, [loadList, fail, showMessage]);

  const handleRowClick = useCallback(
    (row: Record<string, unknown>) => {
      const id = String(row.jobId);
      const current = detailRef.current?.getForm();
      if (id === selectedIdRef.current && current && !current.isNew) return;
      guard("저장하지 않은 변경을 버릴까요?", () => void openJob(id, String(row.jobNm ?? ""), row.codeMissing === true));
    },
    [guard, openJob],
  );

  const handleNew = useCallback(() => guard("저장하지 않은 변경을 버릴까요?", () => setPickerOpen(true)), [guard]);

  const handlePickKind = useCallback(
    (kind: JobKind) => {
      setPickerOpen(false);
      const moduleCd = filtersRef.current.moduleCd || "MCM";
      select("");
      clearHistory();
      loadForm(emptyForm(kind, moduleCd));
    },
    [clearHistory, select, loadForm],
  );

  /**
   * 저장·사용 변경 같은 뒤처리: 폼은 쓰기 응답으로 이미 맞췄으므로 목록과 이력만 다시 받는다(둘은 서로 기다리지 않는다).
   * 기다리는 동안 사용자가 다른 작업을 열었으면 이력은 openJob 의 순번이 버린다.
   */
  const refreshAfterWrite = useCallback(
    async (def: JobDef) => {
      const [rows] = await Promise.all([loadList(), selectedIdRef.current === def.jobId ? loadHistory(def.jobId, def.jobNm) : Promise.resolve()]);
      // 쓰기 응답에는 codeMissing 이 없어 목록 행의 값을 따른다(열어 둔 사이 처리기가 다시 등록됐을 수 있다). 고친 내용이 없을 때만 폼을 다시 연다.
      const codeMissing = rows.find((r) => r.jobId === def.jobId)?.codeMissing === true;
      const shown = detailRef.current?.getForm();
      if (selectedIdRef.current === def.jobId && shown && !shown.isNew && shown.codeMissing !== codeMissing && !detailRef.current?.isDirty()) {
        loadForm(toForm(def, codeMissing));
      }
    },
    [loadList, loadHistory, loadForm],
  );

  const doSave = useCallback(async () => {
    const form = detailRef.current?.getForm();
    if (!form) return;
    const error = checkForm(form);
    if (error) {
      showMessage({ message: error, alertType: "warning" });
      return;
    }
    setActionBusy(true);
    try {
      const expected = selectedIdRef.current;
      const def = await jobSchedApi.save(toSaveRequest(form));
      // 저장은 끝났다 — 응답으로 먼저 폼을 맞춰 두면, 뒤따르는 재조회가 실패해도 옛 ver·새 작업 상태로 남지 않는다.
      const stillHere = selectedIdRef.current === expected;
      if (stillHere) {
        select(def.jobId);
        loadForm(toForm(def, form.codeMissing));
      }
      showMessage({ message: "저장되었습니다. 다음 분부터 새 설정으로 실행합니다.", alertType: "success", toast: true });
      // 목록·이력은 저장 뒤에 다시 받는다. 실패해도 저장은 끝났고 폼은 응답으로 맞춰져 있다.
      if (stillHere) await refreshAfterWrite(def);
      else await loadList();
    } catch (e) {
      fail(e);
    } finally {
      setActionBusy(false);
    }
  }, [showMessage, refreshAfterWrite, loadList, select, fail, loadForm]);

  const doCopy = useCallback(() => {
    const form = detailRef.current?.getForm();
    if (!form || form.isNew) return;
    select("");
    clearHistory();
    loadForm(copyForm(form));
  }, [clearHistory, select, loadForm]);

  const doToggleUse = useCallback(async () => {
    const form = detailRef.current?.getForm();
    if (!form || form.isNew) return;
    if (detailRef.current?.isDirty()) {
      showMessage({ message: "저장하지 않은 변경이 있습니다. 저장한 뒤 바꾸세요.", alertType: "warning" });
      return;
    }
    const next = form.useYn === "N" ? "Y" : "N";
    setActionBusy(true);
    try {
      const def = await jobSchedApi.setUse(form.jobId, next);
      if (selectedIdRef.current === form.jobId) loadForm(toForm(def, form.codeMissing));
      await refreshAfterWrite(def);
      showMessage({
        message: next === "Y" ? "사용으로 바꿨습니다." : "사용을 중지했습니다. 일정에 따른 실행이 멈춥니다.",
        alertType: "success",
        toast: true,
      });
    } catch (e) {
      fail(e);
    } finally {
      setActionBusy(false);
    }
  }, [showMessage, refreshAfterWrite, fail, loadForm]);

  /** 「지금 실행」 감시 순번 — 새 감시가 시작되거나 화면이 닫히면 앞선 감시가 멈춘다. */
  const runWatchSeq = useRef(0);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      runWatchSeq.current++;
    };
  }, []);

  /**
   * 실행 요청은 접수만 기다리고 돌아오므로, 요청 직후 조회에서는 그 작업이 아직 RUN 이다. 끝날 때까지(상한 있게) 목록과 이력을 다시 받는다.
   * 그사이 다른 작업을 열었으면 이력은 건드리지 않고 목록만 갱신한다.
   */
  const watchRun = useCallback(
    (jobId: string, jobNm: string, rows: JobGridRow[]) => {
      const running = (list: JobGridRow[]) => list.find((r) => r.jobId === jobId)?.lastStatus === RUN_STATUS_RUNNING;
      if (!running(rows)) return;
      const seq = ++runWatchSeq.current;
      void watchRunUntilDone({
        sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
        isActive: () => mountedRef.current && seq === runWatchSeq.current,
        poll: async () => {
          const [next] = await Promise.all([loadList(), selectedIdRef.current === jobId ? loadHistory(jobId, jobNm, true) : Promise.resolve()]);
          return running(next);
        },
      });
    },
    [loadList, loadHistory],
  );

  const doRunNow = useCallback(() => {
    const form = detailRef.current?.getForm();
    if (!form || form.isNew) return;
    if (detailRef.current?.isDirty()) {
      showMessage({ message: "저장하지 않은 변경이 있습니다. 저장한 뒤 실행하세요.", alertType: "warning" });
      return;
    }
    showMessage({
      title: "확인",
      message: `「${form.jobNm}」을 지금 한 번 실행합니다. 일정은 바뀌지 않습니다. 실행할까요?`,
      alertType: "confirm",
      onConfirm: () => {
        void (async () => {
          setActionBusy(true);
          try {
            const result = await jobSchedApi.runNow(form.jobId);
            if (result.accepted) {
              showMessage({ message: result.message || "실행을 요청했습니다.", alertType: "success", toast: true });
            } else {
              showMessage({ message: result.message || "실행하지 못했습니다.", alertType: "warning" });
            }
            // 접수를 기다리는 동안 다른 작업을 열었으면 그 작업의 이력을 덮어쓰지 않는다.
            const [rows] = await Promise.all([loadList(), selectedIdRef.current === form.jobId ? loadHistory(form.jobId, form.jobNm) : Promise.resolve()]);
            watchRun(form.jobId, form.jobNm, rows);
          } catch (e) {
            fail(e);
          } finally {
            setActionBusy(false);
          }
        })();
      },
    });
  }, [showMessage, loadList, loadHistory, watchRun, fail]);

  const doDelete = useCallback(() => {
    const form = detailRef.current?.getForm();
    if (!form || form.isNew) return;
    showMessage({
      title: "확인",
      message: `「${form.jobNm}」과 실행 이력을 함께 삭제합니다. 삭제할까요?`,
      alertType: "confirm",
      onConfirm: () => {
        void (async () => {
          setActionBusy(true);
          try {
            await jobSchedApi.remove(form.jobId);
            select("");
            loadForm(null);
            clearHistory();
            await loadList();
            showMessage({ message: "삭제되었습니다.", alertType: "success", toast: true });
          } catch (e) {
            fail(e);
          } finally {
            setActionBusy(false);
          }
        })();
      },
    });
  }, [showMessage, clearHistory, loadList, fail, select, loadForm]);

  const handleAction = useCallback(
    (action: JobDetailAction) => {
      if (action === "save") void doSave();
      else if (action === "copy") doCopy();
      else if (action === "toggleUse") void doToggleUse();
      else if (action === "runNow") doRunNow();
      else doDelete();
    },
    [doSave, doCopy, doToggleUse, doRunNow, doDelete],
  );

  const setFilter = useCallback(<K extends keyof JobListFilters>(key: K, value: JobListFilters[K]) => {
    setFilters((prev) => ({ ...prev, [key]: value }));
  }, []);

  const isBusy = listBusy || actionBusy;

  const handleSearchClick = useCallback(() => void handleSearch(), [handleSearch]);
  const closePicker = useCallback(() => setPickerOpen(false), []);
  const openHelp = useCallback(() => setHelpOpen(true), []);
  const closeHelp = useCallback(() => setHelpOpen(false), []);

  const pageButtons = useMemo<PageButton[]>(
    () => [{ id: "btn_search", label: "조회", onClick: handleSearchClick, type: "primary", action: "search", disabled: isBusy }],
    [handleSearchClick, isBusy],
  );

  const listButtons = useMemo(
    () => [{ id: "job_new", label: "새 작업", onClick: handleNew, disabled: !permissions.save || actionBusy }],
    [handleNew, permissions.save, actionBusy],
  );

  return (
    <PageLayout title="예약 작업 관리" breadcrumb="공통관리 > 시스템관리 > 예약 작업 관리" screenId={SCREEN_ID} objId={SCREEN_ID} buttons={pageButtons}>
      <SearchArea onSearch={handleSearchClick} autoSearch>
        <SearchField label="모듈" name="moduleCd" type="select" options={moduleFilterOptions} value={filters.moduleCd} onChange={(v) => setFilter("moduleCd", v)} />
        <SearchField label="유형" name="jobKind" type="select" options={KIND_FILTER_OPTIONS} value={filters.jobKind} onChange={(v) => setFilter("jobKind", v)} />
        <SearchField label={USE_YN_HEADER} name="useYn" type="select" options={useYn.filterOptions} value={filters.useYn} onChange={(v) => setFilter("useYn", v)} />
        <SearchField label="최근 결과" defaultKey="lastStatus" type="select" options={STATUS_FILTER_OPTIONS} value={filters.lastStatus} onChange={(v) => setFilter("lastStatus", v)} />
        <SearchField label="이름/ID" defaultKey="keyword" placeholder="작업명·작업 ID" value={filters.keyword} onChange={(v) => setFilter("keyword", v)} />
      </SearchArea>

      <div data-testid="job-sched-page" style={{ display: "contents" }}>
        <ContentBody root resizable storageKey="mcm.csa.jobSchedMng">
          <ContentBody direction="column" resizable storageKey="mcm.csa.jobSchedMng.left" flex="1 1 0">
            <ContentPanel panelId="job-list">
              <JobListPanel jobs={jobs} selectedId={selectedId} loading={listBusy} buttons={listButtons} onRowClick={handleRowClick} onHelp={openHelp} />
            </ContentPanel>
            <ContentPanel height="40%">
              <HistoryArea
                historyTitle={historyTitle}
                runs={runs}
                historyLoading={historyBusy}
                collectJobId={collectJob.id}
                collectJobNm={collectJob.name}
                onError={fail}
              />
            </ContentPanel>
          </ContentBody>
          <ContentPanel width={560}>
            <JobDetailForm ref={detailRef} handlers={handlers} busy={actionBusy} permissions={permissions} lastFailure={lastFailure} onAction={handleAction} />
          </ContentPanel>
        </ContentBody>
      </div>

      {helpOpen ? <JobSchedHelpModal open onClose={closeHelp} /> : null}
      <KindPickerModal open={pickerOpen} onClose={closePicker} onPick={handlePickKind} />
    </PageLayout>
  );
}

export type { JobForm };
