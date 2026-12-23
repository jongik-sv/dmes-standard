"use client";

/** 받은 결과 — 왼쪽 목록에서 고르면 오른쪽에 보고서와 조회 자료를 연다. 여는 순간 서버가 읽음으로 표시한다. */
import { memo, useCallback, useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";

import { AgDataGrid, GridBadge, GridPanel, type GridColumn } from "@dk-oasis/shared/grid";
import { ContentBody, ContentPanel, PanelFrame, SearchArea, SearchField } from "@dk-oasis/shared/layout";
import { useMessage } from "@dk-oasis/shared/message-provider";

import { listResults, openResult } from "./api";
import { JobFormModal } from "./JobFormModal";
import { errorText, OPEN_RUN_EVENT, RESULT_READ_EVENT, repeatForm, RESULTS_ARRIVED_EVENT, resultDay, shortDateTime, takePendingRun } from "./model";
import { ResultDoc } from "./ResultDoc";
import { ResultReport, ResultRows } from "./ResultView";
import { StatusCell } from "./StatusBadge";
import type { ResultDetail, ResultOrigin, ResultRow } from "./types";

const COLUMNS: GridColumn[] = [
  {
    key: "read",
    header: "읽음",
    width: 1,
    minWidth: 78,
    align: "center",
    meta: false,
    render: (v) => (v === true ? <GridBadge label="읽음" muted /> : <GridBadge label="새 결과" bg="var(--color-primary-soft)" color="var(--color-primary)" />),
  },
  { key: "baseDd", header: "대상일", width: 1, minWidth: 90, align: "center", meta: false, render: (_, row) => resultDay(row as unknown as ResultRow) },
  { key: "title", header: "제목", width: 100, minWidth: 170, align: "left", meta: false },
  { key: "status", header: "상태", width: 1, minWidth: 90, align: "center", meta: false, render: (v) => <StatusCell status={String(v ?? "")} /> },
  { key: "endedAt", header: "완료", width: 1, minWidth: 115, align: "center", meta: false, render: (v) => shortDateTime(String(v ?? "")) },
];

const READ_OPTIONS = [
  { value: "", label: "전체" },
  { value: "Y", label: "읽지 않음" },
];

export interface ResultPaneHandle {
  search: () => void;
}

export interface ResultPaneProps {
  ref?: Ref<ResultPaneHandle>;
  /** 예약을 등록할 수 있는가(동작 권한 save). */
  canSave: boolean;
  onBusyChange: (busy: boolean) => void;
  /** 결과에서 반복 예약을 등록했다. */
  onRegistered: () => void;
}

function ResultPaneImpl({ ref, canSave, onBusyChange, onRegistered }: ResultPaneProps) {
  const { showMessage } = useMessage();
  const [unread, setUnread] = useState("");
  const [rows, setRows] = useState<ResultRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [selectedId, setSelectedId] = useState("");
  const [detail, setDetail] = useState<ResultDetail | null>(null);
  /** 반복 예약으로 등록하려고 연 결과의 구성. */
  const [repeating, setRepeating] = useState<ResultOrigin | null>(null);
  const listSeq = useRef(0);
  const openSeq = useRef(0);

  const search = useCallback(async () => {
    const mine = ++listSeq.current;
    setBusy(true);
    onBusyChange(true);
    try {
      const next = await listResults({ unreadOnly: unread === "Y" });
      if (mine === listSeq.current) setRows(next.rows);
    } catch (e) {
      if (mine === listSeq.current) showMessage({ title: "오류", message: errorText(e), alertType: "error" });
    } finally {
      if (mine === listSeq.current) {
        setBusy(false);
        onBusyChange(false);
      }
    }
  }, [unread, onBusyChange, showMessage]);

  useImperativeHandle(ref, () => ({ search: () => void search() }), [search]);

  const open = useCallback(
    async (runId: string) => {
      const mine = ++openSeq.current;
      setSelectedId(runId);
      try {
        const next = await openResult(runId);
        if (mine !== openSeq.current) return;
        setDetail(next);
        window.dispatchEvent(new CustomEvent(RESULT_READ_EVENT, { detail: runId }));
        setRows((prev) => prev.map((r) => (r.runId === runId && !r.read ? { ...r, read: true } : r)));
      } catch (e) {
        if (mine !== openSeq.current) return;
        setDetail(null);
        showMessage({ title: "오류", message: errorText(e), alertType: "error" });
      }
    },
    [showMessage],
  );

  // 홈 위젯에서 누른 결과. 화면이 닫혀 있었으면 처음 그릴 때, 열려 있었으면 이벤트로 받는다.
  useEffect(() => {
    const take = () => {
      const runId = takePendingRun();
      if (runId) void open(runId);
    };
    take();
    window.addEventListener(OPEN_RUN_EVENT, take);
    return () => window.removeEventListener(OPEN_RUN_EVENT, take);
  }, [open]);

  // 포털 알림이 새 결과를 알리면 목록도 다시 조회한다.
  useEffect(() => {
    const again = () => void search();
    window.addEventListener(RESULTS_ARRIVED_EVENT, again);
    return () => window.removeEventListener(RESULTS_ARRIVED_EVENT, again);
  }, [search]);

  const handleRow = useCallback((row: Record<string, unknown>) => void open(String(row.runId ?? "")), [open]);

  const origin = canSave && detail?.origin && !detail.origin.repeats ? detail.origin : null;
  const handleRepeat = useCallback(() => setRepeating(origin), [origin]);

  return (
    <>
      <SearchArea onSearch={() => void search()} autoSearch>
        <SearchField label="읽음 여부" defaultKey="unread" type="select" options={READ_OPTIONS} value={unread} onChange={setUnread} />
      </SearchArea>
      <ContentBody root resizable storageKey="mcm.cmq.aiAgentJob">
        <ContentPanel width="42%">
          <GridPanel title="받은 결과" count={rows.length}>
            <AgDataGrid
              gridId="results"
              rowKey="runId"
              columns={COLUMNS}
              data={rows as unknown as Record<string, unknown>[]}
              columnSizing="fit"
              highlightedRowKey={selectedId || null}
              onRowClick={handleRow}
              loading={busy}
            />
          </GridPanel>
        </ContentPanel>
        {detail?.doc ? (
          <ContentPanel scrollY>
            <ResultDoc key={detail.runId} detail={detail} doc={detail.doc} onRepeat={origin ? handleRepeat : undefined} />
          </ContentPanel>
        ) : detail?.hasReport ? (
          <ContentBody direction="column" resizable storageKey="mcm.cmq.aiAgentJob.result">
            <ContentPanel height="50%">
              <ResultReport detail={detail} />
            </ContentPanel>
            <ContentPanel>
              <ResultRows detail={detail} />
            </ContentPanel>
          </ContentBody>
        ) : (
          <ContentPanel>{detail ? <ResultReport detail={detail} /> : <PanelFrame title="보고서">{null}</PanelFrame>}</ContentPanel>
        )}
      </ContentBody>
      {repeating ? (
        <JobFormModal
          jobId=""
          initial={repeatForm(repeating)}
          notice={repeating.kept ? undefined : "이 결과를 만든 구성이 남아 있지 않아 예약의 지금 구성을 넣었습니다. 보고서 구성을 확인하고 저장하세요."}
          onClose={() => setRepeating(null)}
          onSaved={onRegistered}
        />
      ) : null}
    </>
  );
}

export const ResultPane = memo(ResultPaneImpl);
