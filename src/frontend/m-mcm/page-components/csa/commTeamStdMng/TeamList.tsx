/** 팀 목록(G1). 열 정의는 모듈 상수, 바뀌는 표시(고침·상태)는 행 값에 담아 셀이 다시 그려지게 한다. */
import { memo, useMemo } from "react";
import { AgDataGrid, GridBadge, GridPanel, type GridColumn } from "@dk-oasis/shared/grid";
import { CellChip } from "./chips";
import { namesText, subPrevText, teamChip, type PendingChanges } from "./model";
import type { TeamRow } from "./types";

type ViewRow = TeamRow & { NM_VIEW: string; SUBPREV_VIEW: string; SCREEN_VIEW: string; ST_VIEW: string };

const faint = (text: string) => <span className="tsm-faint">{text}</span>;
const asRow = (r: Record<string, unknown>) => r as unknown as ViewRow;

const COLUMNS: GridColumn[] = [
  { key: "DEPT_CD", header: "팀 코드", width: 90, align: "left", meta: false, render: (v) => <span className="tsm-mono">{String(v)}</span> },
  {
    key: "NM_VIEW", header: "팀", width: 140, align: "left", meta: false,
    render: (_v, r) => {
      const row = asRow(r);
      return (
        <span className="tsm-chips" title={row.LEAVE_CNT ? `휴직 ${row.LEAVE_CNT}명` : undefined}>
          {row.DEPT_NM ?? faint("-")}
          {row.NM_VIEW.endsWith("|1") && <GridBadge label="고침" bg="var(--color-primary-soft)" color="var(--color-primary)" />}
        </span>
      );
    },
  },
  { key: "MAIN_CNT", header: "주 팀", width: 60, align: "right", meta: false },
  { key: "SUBPREV_VIEW", header: "보조 · 이전", width: 80, align: "right", meta: false },
  { key: "STD_GRP_NMS", header: "팀 표준 그룹", width: 180, align: "left", meta: false, tooltip: true, render: (v) => (v ? namesText(String(v)) : faint("없음")) },
  { key: "SCREEN_VIEW", header: "받는 화면", width: 70, align: "right", meta: false },
  { key: "DUP_CNT", header: "겹치는 개인 소속", width: 100, align: "right", meta: false, render: (v) => (Number(v) ? String(v) : faint("0")) },
  { key: "ST_VIEW", header: "상태", width: 150, align: "center", meta: false, render: (_v, r) => <CellChip chip={teamChip(asRow(r))} /> },
];

export const TeamList = memo(function TeamList({ teams, pending, selected, busy, onSelect }: {
  teams: readonly TeamRow[];
  pending: PendingChanges;
  selected: string;
  busy: boolean;
  onSelect: (deptCd: string) => void;
}) {
  const rows = useMemo(
    () =>
      teams.map((t): ViewRow => ({
        ...t,
        NM_VIEW: `${t.DEPT_NM ?? ""}|${pending.has(t.DEPT_CD) ? 1 : 0}`,
        SUBPREV_VIEW: subPrevText(t),
        SCREEN_VIEW: t.STD_GRP_CNT ? String(t.SCREEN_CNT ?? 0) : "-",
        ST_VIEW: teamChip(t).label,
      })),
    [teams, pending],
  );
  const click = useMemo(() => (r: Record<string, unknown>) => onSelect(String(r.DEPT_CD)), [onSelect]);
  return (
    <GridPanel title="팀 목록" count={rows.length}>
      <AgDataGrid
        gridId="teams"
        rowKey="DEPT_CD"
        columns={COLUMNS}
        data={rows as unknown as Record<string, unknown>[]}
        columnSizing="fit"
        highlightedRowKey={selected}
        onRowClick={click}
        loading={busy}
      />
    </GridPanel>
  );
});
