"use client";

/**
 * 역할 비교 탭 — 두 역할을 화면별로 나란히 본다(읽기 전용, 초안 없음).
 * roleB 가 있으면 compareRoles 를 한 번 읽고, 「다른 것만」 스위치는 화면에서만 거른다(다시 읽지 않는다).
 * 합치기·나누기는 부모 콜백으로 넘긴다. 합칠 수 없는 때(mergeDisabledReason)는 버튼 대신 이유를 보인다.
 */
import { memo, useEffect, useMemo, useState } from "react";
import { AgDataGrid, type GridColumn } from "@dk-oasis/shared/grid";
import { Badge, Button, SegmentedControl, Select } from "@dk-oasis/shared/form";
import { benchErrorText } from "../commPermBench/draft";
import { buildCompareLines, itemText, pctText, REPORT_CSS, type CompareItem, type CompareObjectLine, type CompareRolesResult } from "../commPermBench/report";
import { createRoleCleanApi, type RoleCleanApi } from "./clean-api";
import { mergeLabel, mergeOrder, noteText, pctTone, STATUS_LABEL, statusCounts } from "./compare-view";

export interface RoleComparePanelProps {
  roleA: string;
  /** null = 빈 상태(「비교할 역할을 고르세요」). 읽지 않는다. */
  roleB: string | null;
  /** 비교 대상 역할(roleA 는 이 안에서 뺀다). */
  roleOptions: { value: string; label: string }[];
  roleName: (roleId: string) => string;
  userCnt: (roleId: string) => number;
  /** 합칠 수 없는 이유(예: 「저장한 뒤 합칠 수 있습니다.」). 있으면 합치기·나누기 버튼 대신 이 글을 보인다. */
  mergeDisabledReason: string | null;
  onRoleBChange: (roleId: string) => void;
  /** 없앨 역할 먼저, 남길 역할 다음(작업대 CompareModal 과 순서가 반대). */
  onMerge: (retireRoleId: string, keepRoleId: string) => void;
  onSplit: (roleId: string) => void;
  /** 시험용. 안 주면 운영 API 를 한 번만 만들어 쓴다. */
  api?: Pick<RoleCleanApi, "compareRoles">;
}

const EMPTY_TEXT = "다른 화면이 없습니다 — 두 역할 권한이 같습니다.";
const PICK_TEXT = "비교할 역할을 고르세요";

const VIEW_OPTIONS = [
  { value: "all", label: "모두" },
  { value: "diff", label: "다른 것만" },
];

/** 비교 탭 바깥 상자 — 탭 높이를 채우는 세로 flex. 표가 남는 높이를 차지한다. */
const ROOT_STYLE = { display: "flex", flexDirection: "column", height: "100%", minHeight: 0, minWidth: 0 } as const;
const GRID_AREA_STYLE = { flex: "1 1 0", minHeight: 120, minWidth: 0, display: "flex", flexDirection: "column" } as const;
const HEAD_STYLE = { display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" } as const;
const SELECT_STYLE = { minWidth: 200 } as const;
const GROW_STYLE = { flex: 1 } as const;
const ACTS_STYLE = { display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 } as const;
const NOTE_STYLE = { marginTop: 8 } as const;

let defaultApi: RoleCleanApi | null = null;
/** 운영 API — 처음 쓸 때 한 번만 만든다. */
const getDefaultApi = (): RoleCleanApi => (defaultApi ??= createRoleCleanApi());

const tokClass = (i: CompareItem) => (i.side === "A" ? "pbr-tok a" : i.side === "B" ? "pbr-tok b" : "pbr-tok");

export const RoleComparePanel = memo(function RoleComparePanel({
  roleA,
  roleB,
  roleOptions,
  roleName,
  userCnt,
  mergeDisabledReason,
  onRoleBChange,
  onMerge,
  onSplit,
  api,
}: RoleComparePanelProps) {
  const useApi = api ?? getDefaultApi();
  const [data, setData] = useState<CompareRolesResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [diffOnly, setDiffOnly] = useState(false);

  useEffect(() => {
    setData(null);
    setError(null);
    if (!roleB) {
      setLoading(false);
      return;
    }
    let live = true;
    setLoading(true);
    useApi.compareRoles({ roleA, roleB }).then(
      (r) => {
        if (!live) return;
        setData(r);
        setLoading(false);
      },
      (e: unknown) => {
        if (!live) return;
        setError(benchErrorText(e, "compareRoles").message);
        setLoading(false);
      },
    );
    return () => {
      live = false;
    };
  }, [useApi, roleA, roleB]);

  const nameA = roleName(roleA);
  const nameB = roleB ? roleName(roleB) : "";
  const allLines = useMemo(() => buildCompareLines(data?.rows, false), [data]);
  const counts = useMemo(() => statusCounts(allLines), [allLines]);
  const lines = useMemo(() => (diffOnly ? allLines.filter((l: CompareObjectLine) => l.status !== "SAME") : allLines), [allLines, diffOnly]);
  const rows = useMemo(() => lines as unknown as Record<string, unknown>[], [lines]);
  const options = useMemo(() => roleOptions.filter((o) => o.value !== roleA), [roleOptions, roleA]);
  const s = data?.summary[0];

  const columns = useMemo<GridColumn[]>(() => {
    const side = (w: "A" | "B") =>
      function SideCell(_v: unknown, r: Record<string, unknown>) {
        const mine = (r.items as CompareItem[]).filter((i) => i.side === "BOTH" || i.side === w);
        return mine.length ? mine.map((i) => <span key={i.kind + i.value} className={tokClass(i)}>{itemText(i)}</span>) : <span className="pbr-note">화면 없음</span>;
      };
    return [
      { key: "objectName", header: "화면", meta: false, minWidth: 220, render: (v, r) => <>{String(v)} <span className="pbr-note">{String(r.objectId)}</span></> },
      { key: "sideA", header: nameA, meta: false, minWidth: 240, render: side("A") },
      { key: "sideB", header: nameB, meta: false, minWidth: 240, render: side("B") },
      { key: "status", header: "차이", meta: false, width: 110, render: (v) => STATUS_LABEL[v as keyof typeof STATUS_LABEL] },
    ];
  }, [nameA, nameB]);

  const merge = roleB ? mergeOrder(roleA, roleB, userCnt(roleA), userCnt(roleB)) : null;

  return (
    <div style={ROOT_STYLE}>
      <style href="mcm-perm-bench-report" precedence="default">
        {REPORT_CSS}
      </style>
      <div style={HEAD_STYLE}>
        <b>{nameA}</b>
        <span className="pbr-note">↔</span>
        <Select value={roleB ?? ""} onChange={(v) => v && onRoleBChange(v)} options={options} placeholder="비교할 역할" aria-label="비교할 역할" style={SELECT_STYLE} />
        {s && <Badge tone={pctTone(s.SAME_PCT)} label={`권한 일치율 ${pctText(s.SAME_PCT)}`} />}
        {s && <span className="pbr-note">{noteText(counts, s.USER_CNT_A, s.USER_CNT_B, s.BOTH_USER_CNT)}</span>}
        <span style={GROW_STYLE} />
        <SegmentedControl value={diffOnly ? "diff" : "all"} onChange={(v) => setDiffOnly(v === "diff")} options={VIEW_OPTIONS} ariaLabel="보기" />
      </div>
      {error && (
        <span className="pbr-err" role="alert">
          {error}
        </span>
      )}
      {data && !s && <div className="pbr-empty">비교할 수 없는 역할입니다.</div>}
      <div style={GRID_AREA_STYLE}>
      <AgDataGrid
        gridId="roleCompare"
        title="화면별 비교"
        ariaLabel="역할 비교"
        columns={columns}
        data={rows}
        rowKey="objectId"
        columnSizing="fit"
        sortable={false}
        personalize={false}
        publishScreenContext={false}
        loading={loading}
        emptyMessage={roleB ? EMPTY_TEXT : PICK_TEXT}
      />
      </div>
      <div className="pbr-note" style={NOTE_STYLE}>
        <span className="pbr-tok">권한</span> 양쪽 모두 · <span className="pbr-tok a">권한</span> 「{nameA}」에만
        {roleB && (
          <>
            {" "}· <span className="pbr-tok b">권한</span> 「{nameB}」에만
          </>
        )}
      </div>
      {roleB && merge && (
        mergeDisabledReason ? (
          <div className="pbr-note" style={NOTE_STYLE}>
            {mergeDisabledReason}
          </div>
        ) : (
          <div style={ACTS_STYLE}>
            <Button variant="primary" onClick={() => onMerge(merge.primary.retire, merge.primary.keep)}>
              {mergeLabel(roleName(merge.primary.retire), roleName(merge.primary.keep), true)}
            </Button>
            <Button onClick={() => onMerge(merge.secondary.retire, merge.secondary.keep)}>
              {mergeLabel(roleName(merge.secondary.retire), roleName(merge.secondary.keep), false)}
            </Button>
            <Button onClick={() => onSplit(roleA)}>{`「${nameA}」 나누기`}</Button>
          </div>
        )
      )}
    </div>
  );
});
