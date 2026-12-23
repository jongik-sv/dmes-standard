"use client";

/**
 * 예약 목록 — 「내 예약」 과 「전체 예약」 이 함께 쓴다.
 * 내 예약은 등록·변경·재개·삭제·담당자 변경까지, 전체 예약은 중지·지금 실행·담당자 변경·전체 정지만 한다. 남의 예약을 고치거나 다시 켜는 단추는 없다(서버도 거절한다).
 */
import { memo, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from "react";

import { NoticeBox } from "@dk-oasis/shared/form";
import { AgDataGrid, GridBadge, GridPanel, type GridButton, type GridColumn } from "@dk-oasis/shared/grid";
import { ContentBody, ContentPanel, SearchArea, SearchField } from "@dk-oasis/shared/layout";
import { useMessage } from "@dk-oasis/shared/message-provider";

import { USE_YN_HEADER } from "../../_common/code-labels";
import { useUseYnOptions } from "../../_common/use-yn";
import { deleteJob, listJobs, runJobNow, setJobUse, setStopAll } from "./api";
import { JobFormModal } from "./JobFormModal";
import { OwnerModal } from "./OwnerModal";
import { errorText, JOBS_CHANGED_EVENT, shortDateTime } from "./model";
import { StatusCell } from "./StatusBadge";
import type { JobFilter, JobList, JobRow } from "./types";

export interface JobPermissions {
  save: boolean;
  setUse: boolean;
  delete: boolean;
  runNow: boolean;
  stopAll: boolean;
  changeOwner: boolean;
}

export interface JobPaneHandle {
  search: () => void;
  create: () => void;
}

const EMPTY: JobList = { rows: [], enabled: true, stopped: false, maxJobs: 0 };

const jobColumns = (all: boolean, ynLabelOf: (v: string) => string): GridColumn[] => [
  { key: "jobNm", header: "예약 이름", width: 100, minWidth: 180, align: "left", meta: false },
  { key: "rptNm", header: "보고서 양식", width: 60, minWidth: 170, align: "left", meta: false },
  { key: "scheduleDesc", header: "주기", width: 40, minWidth: 130, align: "left", meta: false },
  ...(all
    ? [
        { key: "ownerNm", header: "담당자", width: 1, minWidth: 80, align: "center", meta: false } as GridColumn,
        { key: "ownerDeptCd", header: "부서", width: 1, minWidth: 80, align: "center", meta: false } as GridColumn,
      ]
    : []),
  {
    key: "useYn",
    header: USE_YN_HEADER,
    width: 1,
    minWidth: 76,
    align: "center",
    meta: false,
    render: (v) =>
      v === "Y" ? (
        <GridBadge label={ynLabelOf("Y")} bg="var(--color-success-soft)" color="var(--color-success)" />
      ) : (
        <GridBadge label={ynLabelOf("N")} muted />
      ),
  },
  { key: "nextRunAt", header: "다음 실행", width: 1, minWidth: 120, align: "center", meta: false, render: (v) => shortDateTime(String(v ?? "")) },
  { key: "lastStatus", header: "최근 결과", width: 1, minWidth: 130, align: "center", meta: false, render: (v) => <StatusCell status={String(v ?? "")} /> },
  { key: "lastSchedAt", header: "최근 실행", width: 1, minWidth: 120, align: "center", meta: false, render: (v) => shortDateTime(String(v ?? "")) },
  { key: "lastMsg", header: "안내", width: 80, minWidth: 160, align: "left", meta: false },
  { key: "recvCnt", header: "받는 사람", width: 1, minWidth: 76, align: "right", type: "number", meta: false },
];

export interface JobPaneProps {
  ref?: Ref<JobPaneHandle>;
  scope: "mine" | "all";
  permissions: JobPermissions;
  onBusyChange: (busy: boolean) => void;
}

function JobPaneImpl({ ref, scope, permissions, onBusyChange }: JobPaneProps) {
  const all = scope === "all";
  const { showMessage } = useMessage();
  const useYn = useUseYnOptions();
  const [filter, setFilter] = useState<JobFilter>({ keyword: "", useYn: "" });
  const [list, setList] = useState<JobList>(EMPTY);
  const [selectedId, setSelectedId] = useState("");
  const [busy, setBusyState] = useState(false);
  /** 열린 등록·변경 창의 예약 ID. 새 예약이면 "", 닫혀 있으면 null. */
  const [editing, setEditing] = useState<string | null>(null);
  /** 담당자를 바꾸려고 연 예약. */
  const [handing, setHanding] = useState<JobRow | null>(null);
  const seq = useRef(0);

  const setBusy = useCallback(
    (b: boolean) => {
      setBusyState(b);
      onBusyChange(b);
    },
    [onBusyChange],
  );

  const search = useCallback(async () => {
    const mine = ++seq.current;
    setBusy(true);
    try {
      const next = await listJobs(scope, filter);
      if (mine !== seq.current) return;
      setList(next);
      setSelectedId((id) => (next.rows.some((r) => r.jobId === id) ? id : ""));
    } catch (e) {
      if (mine === seq.current) showMessage({ title: "오류", message: errorText(e), alertType: "error" });
    } finally {
      if (mine === seq.current) setBusy(false);
    }
  }, [scope, filter, setBusy, showMessage]);

  useImperativeHandle(ref, () => ({ search: () => void search(), create: () => setEditing("") }), [search]);

  useEffect(() => {
    const onChanged = () => void search();
    window.addEventListener(JOBS_CHANGED_EVENT, onChanged);
    return () => window.removeEventListener(JOBS_CHANGED_EVENT, onChanged);
  }, [search]);

  const selected: JobRow | undefined = list.rows.find((r) => r.jobId === selectedId);

  /** 처리한 뒤 목록을 다시 조회한다. */
  const act = useCallback(
    async (work: () => Promise<string>) => {
      setBusy(true);
      try {
        showMessage({ message: await work(), alertType: "success", toast: true });
      } catch (e) {
        showMessage({ title: "오류", message: errorText(e), alertType: "error" });
      }
      await search();
    },
    [search, setBusy, showMessage],
  );

  const confirm = useCallback(
    (message: string, work: () => Promise<string>) => showMessage({ title: "확인", message, alertType: "confirm", onConfirm: () => void act(work) }),
    [act, showMessage],
  );

  const stopJob = () =>
    selected &&
    confirm(`「${selected.jobNm}」을 중지합니다. ${all ? "다시 켜는 것은 담당자만 할 수 있습니다. " : ""}중지할까요?`, async () => {
      await setJobUse(selected.jobId, "N");
      return "중지했습니다.";
    });
  const resumeJob = () =>
    selected &&
    void act(async () => {
      await setJobUse(selected.jobId, "Y");
      return "재개했습니다.";
    });
  const runJob = () =>
    selected &&
    confirm(`「${selected.jobNm}」을 지금 한 번 실행합니다. 주기는 바뀌지 않습니다. 실행할까요?`, async () => {
      const r = await runJobNow(selected.jobId);
      if (!r.accepted) throw new Error(r.message || "실행하지 못했습니다.");
      return r.message;
    });
  const removeJob = () =>
    selected &&
    confirm(`「${selected.jobNm}」을 삭제합니다. 이미 받은 결과는 남습니다. 삭제할까요?`, async () => {
      await deleteJob(selected.jobId);
      return "삭제되었습니다.";
    });
  const toggleStopAll = () =>
    confirm(
      list.stopped
        ? "전체 정지를 해제합니다. 사용 중인 예약이 다음 시각부터 다시 실행됩니다. 해제할까요?"
        : "모든 사용자의 AI 예약을 정지합니다. 대기 중인 실행도 취소됩니다. 정지할까요?",
      async () => {
        await setStopAll(!list.stopped);
        return list.stopped ? "전체 정지를 해제했습니다." : "전체 정지했습니다.";
      },
    );

  const canStop = selected?.useYn === "Y";
  const idle = !busy && !!selected;
  const useButton: GridButton =
    canStop || all
      ? { id: "ai_job_stop", label: "중지", aiTarget: "selected", disabled: !idle || !canStop || !permissions.setUse, onClick: stopJob }
      : { id: "ai_job_resume", label: "재개", aiTarget: "selected", disabled: !idle || !permissions.setUse, onClick: resumeJob };
  const runButton: GridButton = {
    id: "ai_job_run",
    label: "지금 실행",
    aiTarget: "selected",
    disabled: !idle || !permissions.runNow || list.stopped || !list.enabled,
    onClick: runJob,
  };
  const ownerButton: GridButton = {
    id: "ai_job_owner",
    label: "담당자 변경",
    aiTarget: "selected",
    disabled: !idle || !permissions.changeOwner,
    onClick: () => setHanding(selected ?? null),
  };
  const buttons: GridButton[] = all
    ? [
        useButton,
        runButton,
        ownerButton,
        { id: "ai_job_stop_all", label: list.stopped ? "전체 정지 해제" : "전체 정지", aiPress: "never", disabled: busy || !permissions.stopAll, onClick: toggleStopAll },
      ]
    : [
        useButton,
        runButton,
        { id: "ai_job_edit", label: "변경", aiTarget: "selected", disabled: !idle || !permissions.save, onClick: () => setEditing(selectedId) },
        ownerButton,
        { id: "ai_job_delete", label: "삭제", aiTarget: "selected", disabled: !idle || !permissions.delete, onClick: removeJob },
      ];

  const columns = useMemo(() => jobColumns(all, useYn.labelOf), [all, useYn.labelOf]);
  const handleRow = useCallback((row: Record<string, unknown>) => setSelectedId(String(row.jobId ?? "")), []);
  const notice = !list.enabled
    ? "서버에서 AI 예약 실행이 꺼져 있습니다. 등록은 할 수 있지만 실행되지 않습니다."
    : list.stopped
      ? "AI 예약이 전체 정지되었습니다. 해제할 때까지 실행되지 않습니다."
      : "";

  return (
    <>
      <SearchArea onSearch={() => void search()} autoSearch>
        <SearchField
          label={all ? "이름/담당자" : "예약 이름"}
          defaultKey="keyword"
          value={filter.keyword}
          onChange={(v) => setFilter((p) => ({ ...p, keyword: v }))}
        />
        <SearchField
          label={USE_YN_HEADER}
          name="useYn"
          type="select"
          options={useYn.filterOptions}
          value={filter.useYn}
          onChange={(v) => setFilter((p) => ({ ...p, useYn: v }))}
        />
      </SearchArea>
      {notice ? (
        <NoticeBox tone="warning" testId="ai-job-notice">
          {notice}
        </NoticeBox>
      ) : null}
      <ContentBody root>
        <ContentPanel>
          <GridPanel
            title={all ? "전체 예약" : `내 예약${list.maxJobs > 0 ? ` (최대 ${list.maxJobs}개)` : ""}`}
            count={list.rows.length}
            buttons={buttons}
            data={list.rows as unknown as Record<string, unknown>[]}
            rowKey="jobId"
            selectedRowKey={selectedId || null}
          >
            <AgDataGrid
              gridId={all ? "jobs-all" : "jobs-mine"}
              rowKey="jobId"
              columns={columns}
              data={list.rows as unknown as Record<string, unknown>[]}
              columnSizing="fit"
              highlightedRowKey={selectedId || null}
              onRowClick={handleRow}
              loading={busy}
            />
          </GridPanel>
        </ContentPanel>
      </ContentBody>
      {editing !== null ? <JobFormModal jobId={editing} onClose={() => setEditing(null)} onSaved={() => void search()} /> : null}
      {handing ? <OwnerModal job={handing} onClose={() => setHanding(null)} onChanged={() => void search()} /> : null}
    </>
  );
}

export const JobPane = memo(JobPaneImpl);
