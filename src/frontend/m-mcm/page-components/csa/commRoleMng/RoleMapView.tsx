"use client";

/**
 * 「중복 지도」(계약 L2, 시안 view=map) — 역할끼리 권한 일치율을 아래 삼각형 표로 본다.
 * 90% 이상 주황 · 100% 빨강 · 50% 이상 옅은 파랑. 칸을 누르면 두 역할을 아래 「비교」 탭으로 보낸다.
 * 서버가 SAME_PCT > 0 인 칸만 주므로 없는 칸 = 0. 잘리면(CUT_YN) 안내를 보이고 폴더 고르기로 좁힌다.
 */
import { memo, useMemo } from "react";
import { Select, type SelectOption } from "@dk-oasis/shared/form";
import { MatrixTable, type MatrixTableColumn, type MatrixTableRow } from "@dk-oasis/shared/matrix-table";
import { MutedText } from "@dk-oasis/shared/card";
import { mapCellTone, pctText } from "./check";
import type { SearchRoleMapResult } from "./check-types";

export interface RoleMapViewProps {
  data: SearchRoleMapResult | null;
  loading: boolean;
  error: boolean;
  nameOf: (roleId: string) => string;
  folderOptions: SelectOption[];
  folder: string;
  onFolderChange: (folder: string) => void;
  /** 칸 누름 — 아래 삼각형이라 a 가 늦은 순서. */
  onPair: (roleA: string, roleB: string) => void;
}

const BG = { bad: "var(--color-danger-soft)", warn: "var(--color-warning-soft)", acc: "var(--color-primary-soft)", none: "transparent" } as const;

export const RoleMapView = memo(function RoleMapView({ data, loading, error, nameOf, folderOptions, folder, onFolderChange, onPair }: RoleMapViewProps) {
  const roles = useMemo(() => [...(data?.roles ?? [])].sort((a, b) => a.ORD - b.ORD), [data]);
  const cell = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of data?.cells ?? []) m.set(`${c.ROLE_A}|${c.ROLE_B}`, c.SAME_PCT);
    return m;
  }, [data]);
  const sum = data?.summary?.[0];
  const columns = useMemo<MatrixTableColumn[]>(
    () => roles.slice(0, -1).map((r) => ({ key: r.ROLE_ID, header: <span title={`${nameOf(r.ROLE_ID)} (${r.ROLE_ID})`}>{nameOf(r.ROLE_ID)}</span> })),
    [roles, nameOf],
  );
  const rows = useMemo<MatrixTableRow[]>(() => {
    const order = new Map(roles.map((r, i) => [r.ROLE_ID, i]));
    return roles.slice(1).map((a, i) => ({
      key: a.ROLE_ID,
      label: <span title={`${nameOf(a.ROLE_ID)} (${a.ROLE_ID})`}>{nameOf(a.ROLE_ID)}</span>,
      // 아래 삼각형만 — 가로 역할이 세로 역할보다 뒤면 칸을 비운다
      renderCell: (colKey) => {
        if ((order.get(colKey) ?? 0) > i) return null;
        const v = cell.get(`${a.ROLE_ID}|${colKey}`) ?? 0;
        return (
          <span role="button" tabIndex={0} style={{ cursor: "pointer", display: "block" }} title={`${nameOf(a.ROLE_ID)} ↔ ${nameOf(colKey)} ${pctText(v)}`}
            onClick={() => onPair(a.ROLE_ID, colKey)}
            onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") onPair(a.ROLE_ID, colKey); }}>
            {Math.round(v)}
          </span>
        );
      },
      cellStyle: (colKey) => {
        if ((order.get(colKey) ?? 0) > i) return undefined;
        const v = cell.get(`${a.ROLE_ID}|${colKey}`) ?? 0;
        return { background: BG[mapCellTone(v)], textAlign: "center", padding: "2px 6px" };
      },
    }));
  }, [roles, cell, nameOf, onPair]);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6, padding: 8, height: "100%", overflow: "auto" }}>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <span style={{ fontSize: "var(--font-size-xs)", color: "var(--color-text-muted)" }}>
          역할끼리 권한 일치율(%) · 아래 삼각형만 · 칸을 누르면 두 역할을 아래 「비교」로 · 90% 이상 주황 · 100% 빨강
        </span>
        <span style={{ flex: 1 }} />
        <Select value={folder} onChange={onFolderChange} options={folderOptions} aria-label="폴더 고르기" style={{ width: 220 }} />
      </div>
      {sum?.CUT_YN === "Y" ? (
        <div role="status" style={{ fontSize: "var(--font-size-xs)", color: "var(--color-warning)" }}>
          역할 {sum.TOTAL_CNT}개 중 비슷한 상대가 있는 {sum.SHOWN_CNT}개만 보입니다. 폴더를 골라 좁혀 보세요.
        </div>
      ) : null}
      {loading && !data ? (
        <MutedText>불러오는 중…</MutedText>
      ) : error ? (
        <MutedText>중복 지도를 불러오지 못했습니다. 다시 조회하세요.</MutedText>
      ) : roles.length < 2 ? (
        <MutedText>비교할 역할이 2개 이상 있어야 합니다.</MutedText>
      ) : (
        <div style={{ opacity: loading ? 0.6 : 1 }} aria-label="중복 지도">
          <MatrixTable cornerHeader="" align="center" columns={columns} rows={rows} />
        </div>
      )}
    </div>
  );
});
