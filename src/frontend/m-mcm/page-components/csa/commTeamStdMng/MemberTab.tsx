/** 「소속」 탭(G4, B-009). 읽기 전용. */
import { memo, useMemo } from "react";
import { AgDataGrid, GridBadge, GridPanel, type GridColumn } from "@dk-oasis/shared/grid";
import { CellChip } from "./chips";
import { TEAM_TP_CHIP, endsSoon, memberChip, mmdd, overlaps, periodOf, personalGroups, sortMembers, stdReceiveText } from "./model";
import type { TeamMemberRow } from "./types";

type ViewRow = TeamMemberRow & { ROW_KEY: string; PERIOD_VIEW: string; LEFT: number | null; RECEIVE_VIEW: string };

const faint = (text: string) => <span className="tsm-faint">{text}</span>;
const asRow = (r: Record<string, unknown>) => r as unknown as ViewRow;

const COLUMNS: GridColumn[] = [
  { key: "USER_ID", header: "사용자 ID", width: 100, align: "left", meta: false, render: (v) => <span className="tsm-mono">{String(v)}</span> },
  { key: "USER_NM", header: "이름", width: 90, align: "left", meta: false },
  { key: "TEAM_TP", header: "구분", width: 80, align: "center", meta: false, render: (_v, r) => <CellChip chip={TEAM_TP_CHIP[asRow(r).TEAM_TP]} /> },
  {
    key: "PERIOD_VIEW", header: "기간", width: 150, align: "left", meta: false,
    render: (v, r) => {
      const row = asRow(r);
      return (
        <span>
          {String(v)}
          {row.LEFT !== null && <span className={endsSoon(row, row.LEFT) ? "tsm-loss" : "tsm-faint"}> ({row.LEFT}일)</span>}
        </span>
      );
    },
  },
  {
    key: "RECEIVE_VIEW", header: "팀 표준으로 받음", width: 170, align: "left", meta: false, tooltip: true,
    render: (v) => (v === "계산 제외" || v === "없음" ? faint(String(v)) : String(v)),
  },
  {
    key: "PERSONAL_GRPS_JSON", header: "개인 추가", width: 240, align: "left", meta: false,
    render: (_v, r) => {
      const list = personalGroups(asRow(r));
      if (!list.length) return faint("-");
      return (
        <span className="tsm-chips">
          {list.map((g) =>
            g.overlapYn === "Y" ? (
              <GridBadge key={g.groupId} label={`${g.groupNm} · 팀 표준과 겹침`} bg="var(--color-warning-soft)" color="var(--color-warning)" />
            ) : (
              <GridBadge key={g.groupId} label={g.endDate ? `${g.groupNm} ~${mmdd(g.endDate)}` : g.groupNm} muted />
            ),
          )}
        </span>
      );
    },
  },
  { key: "SCREEN_CNT", header: "받는 화면", width: 80, align: "right", meta: false },
  { key: "ST_CD", header: "상태", width: 120, align: "center", meta: false, render: (_v, r) => <CellChip chip={memberChip(asRow(r))} /> },
];

const dimLeave = (r: Record<string, unknown>) => (asRow(r).ST_CD === "LEAVE" ? "tsm-dim" : undefined);

export const MemberTab = memo(function MemberTab({ members, today, busy, canClean, onClean }: {
  members: readonly TeamMemberRow[];
  today: string;
  busy: boolean;
  canClean: boolean;
  onClean: () => void;
}) {
  const rows = useMemo(
    () =>
      sortMembers(members).map((m): ViewRow => {
        const period = periodOf(m, today);
        return { ...m, ROW_KEY: `${m.USER_ID}|${m.TEAM_TP}`, PERIOD_VIEW: period.text, LEFT: period.left, RECEIVE_VIEW: stdReceiveText(m) };
      }),
    [members, today],
  );
  const dupCount = useMemo(() => overlaps(members).length, [members]);
  return (
    <GridPanel
      title="소속"
      count={rows.length}
      buttons={[{ id: "btn_dup_clean", label: `겹치는 개인 소속 정리 (${dupCount}건)`, onClick: onClean, disabled: !canClean || !dupCount || busy }]}
    >
      <AgDataGrid
        gridId="members"
        rowKey="ROW_KEY"
        columns={COLUMNS}
        data={rows as unknown as Record<string, unknown>[]}
        columnSizing="fit"
        loading={busy}
        getRowClassExtra={dimLeave}
      />
    </GridPanel>
  );
});
