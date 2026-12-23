"use client";

/** 받은 결과 — 왼쪽 목록에서 고르면 오른쪽에 보고서와 조회 자료를 연다. 여는 순간 서버가 읽음으로 표시한다. */
import { memo, useCallback, useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";

import { AgDataGrid, GridBadge, GridPanel, type GridColumn } from "@dk-oasis/shared/grid";
import { ContentBody, ContentPanel, PanelFrame, SearchArea, SearchField } from "@dk-oasis/shared/layout";
import { useMessage } from "@dk-oasis/shared/message-provider";

import { listResults, openResult } from "./api";
import { dashDate, errorText, OPEN_RUN_EVENT, RESULT_READ_EVENT, RESULTS_ARRIVED_EVENT, shortDateTime, takePendingRun } from "./model";
import { ResultReport, ResultRows } from "./ResultView";
import { StatusCell } from "./StatusBadge";
import type { ResultDetail, ResultRow } from "./types";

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
  { key: "baseDd", header: "대상일", width: 1, minWidth: 90, align: "center", meta: false, render: (v) => dashDate(String(v ?? "")) },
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
  onBusyChange: (busy: boolean) => void;
}

function ResultPaneImpl({ ref, onBusyChange }: ResultPaneProps) {
  const { showMessage } = useMessage();
  const [unread, setUnread] = useState("");
  const [rows, setRows] = useState<ResultRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [selectedId, setSelectedId] = useState("");
  const [detail, setDetail] = useState<ResultDetail | null>(null);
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
        {detail?.hasReport ? (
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
    </>
  );
}

export const ResultPane = memo(ResultPaneImpl);
