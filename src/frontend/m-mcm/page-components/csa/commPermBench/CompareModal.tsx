"use client";

/**
 * 역할 비교 창(⑥) — 두 역할을 화면별로 나란히 본다. roleB 가 비면 서버가 roleA 와 가장 비슷한 역할을 고른다.
 * 열릴 때(또는 roleA·roleB 가 바뀔 때) compareRoles 를 한 번 읽는다. 「다른 것만」 스위치는 화면에서만 거른다(다시 읽지 않는다).
 */
import { memo, useEffect, useMemo, useState } from "react";
import { Modal } from "@dk-oasis/shared/modal";
import { Button, Checkbox } from "@dk-oasis/shared/form";
import { AgDataGrid, type GridColumn } from "@dk-oasis/shared/grid";
import { benchErrorText } from "./draft";
import { ROLE_CLEAN_LABEL } from "./nav";
import { Why } from "./parts";
import { buildCompareLines, buildCompareView, COMPARE_STATUS_TEXT, itemText, REPORT_CSS, roleLabel, type CompareItem, type CompareStatus, type CompareRolesResult, type SimApi } from "./report";

export interface CompareModalProps {
  api: SimApi;
  roleA: string;
  roleB?: string;
  opened: boolean;
  onClose: () => void;
  /** 역할 ID → 이름(bench 역할 목록). 없으면 ID 만 보인다. */
  roleName?: (roleId: string) => string | undefined;
  /** 「역할 관리에서 정리」 — 그 역할로 역할 관리를 연다(W5 — 합치기 · 나누기는 역할 관리에서). 없으면 버튼 없음. */
  onClean?: (roleId: string) => void;
  /** 바로 가기를 못 쓰는 이유(링크는 3단계부터). 있으면 버튼을 흐리게 + 이유(D35). */
  cleanBlocked?: string | null;
}

const tokClass = (i: CompareItem) => (i.side === "A" ? "pbr-tok a" : i.side === "B" ? "pbr-tok b" : "pbr-tok");

export const CompareModal = memo(function CompareModal({ api, roleA, roleB, opened, onClose, roleName, onClean, cleanBlocked = null }: CompareModalProps) {
  const [data, setData] = useState<CompareRolesResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [diffOnly, setDiffOnly] = useState(false);

  useEffect(() => {
    if (!opened || !roleA) return;
    let live = true;
    setLoading(true);
    setError(null);
    setData(null);
    api.compareRoles(roleB ? { roleA, roleB } : { roleA }).then(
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
  }, [api, opened, roleA, roleB]);

  const view = useMemo(() => (data ? buildCompareView(data) : null), [data]);
  const lines = useMemo(() => buildCompareLines(data?.rows, diffOnly), [data, diffOnly]);
  const s = data?.summary[0];
  const rows = useMemo(() => lines as unknown as Record<string, unknown>[], [lines]);
  const columns = useMemo<GridColumn[]>(() => {
    const side = (w: "A" | "B") => function SideCell(_v: unknown, r: Record<string, unknown>) {
      const mine = (r.items as CompareItem[]).filter((i) => i.side === "BOTH" || i.side === w);
      return mine.length ? mine.map((i) => <span key={i.kind + i.value} className={tokClass(i)}>{itemText(i)}</span>) : <span className="pbr-note">없음</span>;
    };
    return [
      { key: "objectName", header: "화면", meta: false, minWidth: 220, render: (v, r) => <>{String(v)} <span className="pbr-note">{String(r.objectId)}</span></> },
      { key: "sideA", header: `A ${s ? roleLabel(s.ROLE_A, roleName) : ""}`, meta: false, minWidth: 260, render: side("A") },
      { key: "sideB", header: `B ${s ? roleLabel(s.ROLE_B, roleName) : ""}`, meta: false, minWidth: 260, render: side("B") },
      { key: "status", header: "차이", meta: false, width: 120, render: (v) => COMPARE_STATUS_TEXT[v as CompareStatus] },
    ];
  }, [s, roleName]);

  return (
    <Modal open={opened} title="역할 비교" size="xl" onClose={onClose} closeOnClickOutside footer={
        <>
          {s &&
            onClean &&
            ([["A", s.ROLE_A], ["B", s.ROLE_B]] as const).map(([side, id]) => (
              <Why key={side} tip={cleanBlocked}>
                <Button
                  className="pb-go"
                  title={cleanBlocked ? undefined : `${side} 「${roleLabel(id, roleName)}」 — 역할 관리에서 점검 · 합치기 · 나누기 · 사용 안 함 ↗`}
                  disabled={!!cleanBlocked}
                  onClick={() => onClean(id)}
                >
                  {side} {ROLE_CLEAN_LABEL}
                </Button>
              </Why>
            ))}
          <Button onClick={onClose}>닫기</Button>
        </>
      }
    >
      <style href="mcm-perm-bench-report" precedence="default">
        {REPORT_CSS}
      </style>
      <div className="pbr-h">
        <h3>
          {s ? `A ${roleLabel(s.ROLE_A, roleName)} · B ${roleLabel(s.ROLE_B, roleName)}` : roleB ? `A ${roleLabel(roleA, roleName)} · B ${roleLabel(roleB, roleName)}` : `A ${roleLabel(roleA, roleName)}`}
        </h3>
        <span style={{ flex: 1 }} />
        <Checkbox checked={diffOnly} onChange={setDiffOnly} label="다른 것만" />
      </div>
      {loading && (
        <div className="pbr-empty" role="status">
          비교하는 중입니다.
        </div>
      )}
      {error && (
        <span className="pbr-err" role="alert">
          {error}
        </span>
      )}
      {data && !s && <div className="pbr-empty">비교할 역할이 없습니다. 비슷한 역할이 없거나 사용할 수 없는 역할입니다.</div>}
      {view && s && (
        <>
          <div className="pbr-tiles">
            {view.tiles.map((t) => (
              <div key={t.label}>
                <b>{t.value}</b>
                <span>{t.label}</span>
              </div>
            ))}
          </div>
          <div className="pbr-note" style={{ marginBottom: 8 }}>
            <b>{view.read}</b>
            <br />A 사용자 {s.USER_CNT_A}명 · 소속 그룹 {s.GROUP_CNT_A}개 / B 사용자 {s.USER_CNT_B}명 · 소속 그룹 {s.GROUP_CNT_B}개 / 두 역할을 모두 가진 사용자 {s.BOTH_USER_CNT}명
          </div>
          {lines.length === 0 && <div className="pbr-empty">차이가 없습니다.</div>}
          <AgDataGrid
            title="화면별 비교"
            ariaLabel="역할 비교"
            columns={columns}
            data={rows}
            rowKey="objectId"
            height="auto"
            columnSizing="fit"
            personalize={false}
            publishScreenContext={false}
          />
          <div className="pbr-note" style={{ marginTop: 6 }}>
            <span className="pbr-tok">권한</span> 양쪽 모두 · <span className="pbr-tok a">권한</span> A에만 · <span className="pbr-tok b">권한</span> B에만
          </div>
        </>
      )}
    </Modal>
  );
});
