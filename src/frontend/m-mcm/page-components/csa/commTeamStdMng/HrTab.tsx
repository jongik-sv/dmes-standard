/** 「인사 발령 반영 내역」 탭(G5, S-006). 읽기 전용 — 알림은 표시만 한다(D47). */
import { memo, useMemo } from "react";
import { SegmentedControl } from "@dk-oasis/shared/form";
import { AgDataGrid, GridPanel, type GridColumn } from "@dk-oasis/shared/grid";
import { CellChip } from "./chips";
import { HR_EVT_LABEL, hrAlertChip, mmdd, sortHr } from "./model";
import type { HrApplyRow } from "./types";

export type HrScope = "all" | "team";

const SCOPES = [
  { value: "all", label: "전체" },
  { value: "team", label: "이 팀 관련" },
];

const asRow = (r: Record<string, unknown>) => r as unknown as HrApplyRow;
const faint = (text: string) => <span className="tsm-faint">{text}</span>;

const COLUMNS: GridColumn[] = [
  { key: "EVT_DT", header: "발령일", width: 70, align: "left", meta: false, render: (v) => mmdd(String(v)) },
  { key: "EVT_TP", header: "종류", width: 80, align: "center", meta: false, render: (_v, r) => <CellChip chip={{ tone: "line", label: HR_EVT_LABEL[asRow(r).EVT_TP] ?? asRow(r).EVT_TP }} /> },
  { key: "ORDER_NO", header: "발령 번호", width: 110, align: "left", meta: false, render: (v) => <span className="tsm-mono">{v ? String(v) : "-"}</span> },
  {
    key: "USER_NM", header: "이름", width: 140, align: "left", meta: false,
    render: (v, r) => (
      <span>
        {String(v)} <span className="tsm-mono tsm-faint">{asRow(r).USER_ID}</span>
      </span>
    ),
  },
  { key: "APPLY_DESC", header: "사용자-팀 소속 반영", width: 280, align: "left", meta: false, tooltip: true },
  {
    key: "ALERT_CD", header: "알림", width: 280, align: "left", meta: false,
    render: (_v, r) => {
      const chip = hrAlertChip(asRow(r));
      return chip ? <CellChip chip={chip} /> : faint("-");
    },
  },
];

export const HrTab = memo(function HrTab({ rows, scope, busy, onScope }: {
  rows: readonly HrApplyRow[];
  scope: HrScope;
  busy: boolean;
  onScope: (s: HrScope) => void;
}) {
  const data = useMemo(() => sortHr(rows).map((h, i) => ({ ...h, ROW_KEY: `${h.ORDER_NO ?? ""}|${h.USER_ID}|${h.EVT_TP}|${i}` })), [rows]);
  return (
    <GridPanel
      title="인사 발령 반영 내역"
      count={data.length}
      headerExtra={<SegmentedControl ariaLabel="인사 반영 범위" options={SCOPES} value={scope} onChange={(v) => onScope(v as HrScope)} />}
    >
      <AgDataGrid gridId="hr" rowKey="ROW_KEY" columns={COLUMNS} data={data as unknown as Record<string, unknown>[]} columnSizing="fit" loading={busy} />
    </GridPanel>
  );
});
