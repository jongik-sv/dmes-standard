import { useMemo } from "react";
import { AgDataGrid, GridPanel, type GridColumn } from "@dk-oasis/shared/grid";
import { Badge, ProgressBar } from "@dk-oasis/shared/form";
import { ToneBadge } from "../screens/m30/m30-common";
import type { Column, Grid, Row } from "./spec";

const ALIGN = { text: "left", number: "right", date: "center", badge: "center", progress: "left" } as const;
// pinned 열은 flex 를 받지 않아 지정 폭이 무시된다(200px). 열 폭 합이 넘쳐 가로 스크롤이 생길 때만 고정한다.
const PIN_WHEN_WIDER_THAN = 1000;
const totalWidth = (columns: Column[]): number =>
  columns.reduce((sum, c) => sum + (c.children ? totalWidth(c.children) : (c.width ?? 120)), 0);
const CHANGED_HEADER = { background: "var(--color-warning-soft)", fontWeight: 700 } as const;

function renderer(column: Column): GridColumn["render"] {
  if (column.kind === "badge") return (value) => <ToneBadge value={value} tones={column.tones} />;
  if (column.kind === "number") {
    return (value) =>
      value == null || value === "" || Number.isNaN(Number(value))
        ? String(value ?? "")
        : Number(value).toLocaleString();
  }
  if (column.kind === "progress") {
    return (value) => {
      const label = String(value ?? "");
      const match = /^\s*(\d+)\s*\/\s*(\d+)\s*$/.exec(label);
      const done = Number(match?.[1]);
      const total = Number(match?.[2]);
      if (!match || !total) return label;
      return (
        <ProgressBar
          status={done >= total ? "completed" : "running"}
          value={(done / total) * 100}
          label={label}
          showPercent={false}
          style={{ height: "100%" }}
        />
      );
    };
  }
  return undefined;
}

function toGridColumn(
  column: Column,
  gridId: string,
  changed: Set<string>,
  canPin: boolean,
  scale: number,
  parentChanged = false,
): GridColumn {
  const isChanged = parentChanged || changed.has(`${gridId}.${column.key}`);
  return {
    key: column.key,
    header: column.header,
    meta: false,
    width: Math.floor((column.width ?? 120) * scale),
    pinned: canPin && column.pinned ? "left" : undefined,
    align: ALIGN[column.kind],
    type: column.kind === "number" ? "number" : undefined,
    editable: column.editable,
    cellEditor: column.kind === "number" ? "number" : undefined,
    render: renderer(column),
    headerStyle: isChanged ? CHANGED_HEADER : undefined,
    cellClass: isChanged ? "mk-changed-cell" : undefined,
    children: column.children?.map((child) => toGridColumn(child, gridId, changed, canPin, scale, isChanged)),
  };
}

export function SpecGrid({
  grid,
  rows,
  changed,
  selectedKey,
  onSelect,
  onButton,
  emptyMessage,
  fitWidth,
}: {
  grid: Grid;
  rows: Row[];
  changed: Set<string>;
  selectedKey?: string | null;
  onSelect?: (key: string) => void;
  onButton: (id: string) => void;
  emptyMessage: string;
  /** 캡처용: 열 폭 합이 이보다 크면 비례로 줄이고 고정하지 않는다. */
  fitWidth?: number;
}) {
  // 열 구성·강조가 바뀌면 그리드만 다시 만든다(열 이동·셀 클래스가 확실히 반영된다). 행만 바뀌면 그대로 둔다.
  const columnSignature = JSON.stringify([grid.columns, [...changed].filter((c) => c.startsWith(`${grid.id}.`))]);
  const columns = useMemo(
    () => {
      const total = totalWidth(grid.columns);
      const canPin = !fitWidth && total > PIN_WHEN_WIDER_THAN;
      const scale = fitWidth && total > fitWidth ? fitWidth / total : 1;
      return grid.columns.map((column) => toGridColumn(column, grid.id, changed, canPin, scale));
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [columnSignature],
  );
  const tone = grid.rowTone;

  return (
    <GridPanel
      title={grid.title}
      count={rows.length}
      titleExtra={
        changed.has(`rowTone.${grid.id}`) ? <Badge tone="warning" label="행 강조 변경" /> : undefined
      }
      buttons={grid.buttons.map((button) => ({
        id: button.id,
        label: button.label,
        className: changed.has(`button.${button.id}`) ? "mk-changed-box" : undefined,
        onClick: () => onButton(button.id),
      }))}
    >
      <AgDataGrid
        key={columnSignature}
        columns={columns}
        data={rows}
        rowKey={grid.rowKey}
        columnSizing="fit"
        personalize={false}
        emptyMessage={emptyMessage}
        highlightedRowKey={selectedKey}
        onRowClick={onSelect ? (row) => onSelect(String(row[grid.rowKey])) : undefined}
        getRowClassExtra={(row) =>
          tone && String(row[tone.field] ?? "") === tone.equals ? `mk-tone mk-tone--${tone.tone}` : undefined
        }
        rowClassRefreshToken={JSON.stringify([tone, rows])}
      />
    </GridPanel>
  );
}
