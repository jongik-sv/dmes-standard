"use client";

/**
 * 정리 보고서 창(③) — 보기 전용. 열릴 때 searchRoleSimilar 를 한 번 읽고 절 6개를 건수와 함께 보인다.
 * 역할 이름을 누르면 onCompare(roleA, roleB?) 만 부른다(비교 창은 바깥이 연다).
 * 줄 끝 「역할 관리에서 정리」 = onClean(정리할 역할) — 합치기 · 나누기 · 사용 안 함은 역할 관리에서 한다(W5, D37).
 */
import { memo, useEffect, useMemo, useState, type ReactNode } from "react";
import { Modal } from "@dk-oasis/shared/modal";
import { Button } from "@dk-oasis/shared/form";
import { AgDataGrid, type GridColumn } from "@dk-oasis/shared/grid";
import { benchErrorText } from "./draft";
import { pickKeep } from "./clean";
import { ROLE_CLEAN_LABEL } from "./nav";
import { buildReport, pctText, REPORT_CSS, roleLabel, splitCsv, type ReportSection, type RoleSimilarResult, type SimApi } from "./report";

export interface SimilarReportModalProps {
  api: SimApi;
  opened: boolean;
  onClose: () => void;
  onCompare: (roleA: string, roleB?: string) => void;
  /** 역할 ID → 이름(bench 역할 목록). 없으면 ID 만 보인다. */
  roleName?: (roleId: string) => string | undefined;
  /**
   * 「역할 관리에서 정리」 — 정리할 역할(비슷한 역할 = 받은 사람 적은 쪽, 대부분 포함 = 작은 역할, 그 밖 = 그 줄 역할)로
   * 역할 관리를 연다(바깥 몫). 쓸 수 있는지는 누를 때 바깥이 판단한다(D35). 없으면 칸 없음.
   */
  onClean?: (roleId: string) => void;
}

export const SimilarReportModal = memo(function SimilarReportModal({ api, opened, onClose, onCompare, roleName, onClean }: SimilarReportModalProps) {
  const [data, setData] = useState<RoleSimilarResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!opened) return;
    let live = true;
    setLoading(true);
    setError(null);
    api.searchRoleSimilar().then(
      (r) => {
        if (!live) return;
        setData(r);
        setLoading(false);
      },
      (e: unknown) => {
        if (!live) return;
        setData(null);
        setError(benchErrorText(e).message);
        setLoading(false);
      },
    );
    return () => {
      live = false;
    };
  }, [api, opened]);

  const sections = useMemo(() => (data ? buildReport(data) : null), [data]);
  const lbl = (id: string) => roleLabel(id, roleName);
  const link = (a: string, b?: string, text = lbl(a)) => (
    <button type="button" className="pbr-link" onClick={() => onCompare(a, b)}>
      {text}
    </button>
  );

  const grid = <R extends object>(s: ReportSection, columns: GridColumn[], rows: R[], rowKey: (r: R) => string) => (
    <AgDataGrid
      title={s.title}
      ariaLabel={s.title}
      columns={columns}
      data={rows.map((r) => ({ ...r, _k: rowKey(r) })) as unknown as Record<string, unknown>[]}
      rowKey="_k"
      height="auto"
      columnSizing="fit"
      header={false}
      personalize={false}
      publishScreenContext={false}
    />
  );
  /** 역할 이름 칸 — 누르면 비교 창(상대 역할 칸 키가 있으면 그 역할과). */
  const roleCol = (key: string, header: string, other?: string): GridColumn => ({
    key,
    header,
    meta: false,
    minWidth: 240,
    render: (v, r) => link(String(v), other ? String(r[other]) : undefined),
  });
  const num = (key: string, header: string, pct = false, width = 110): GridColumn => ({
    key,
    header,
    meta: false,
    width,
    align: "right",
    render: pct ? (v) => pctText(v as number) : undefined,
  });
  const pair = (key: string, header: string, a: string, b: string): GridColumn => ({ key, header, meta: false, width: 120, align: "right", render: (_v, r) => `${String(r[a])} · ${String(r[b])}` });

  /** 줄 끝 「역할 관리에서 정리」 칸. target = 그 줄에서 정리할 역할. onClean 이 없으면 칸을 만들지 않는다. */
  const act = (target: (r: Record<string, unknown>) => string): GridColumn[] =>
    onClean
      ? [
          {
            key: "_act",
            header: "정리",
            meta: false,
            width: 150,
            render: (_v, r) => (
              <Button size="mini" className="pb-go" title={`「${lbl(target(r))}」 — 역할 관리에서 점검 · 합치기 · 나누기 · 사용 안 함 ↗`} onClick={() => onClean(target(r))}>
                {ROLE_CLEAN_LABEL}
              </Button>
            ),
          },
        ]
      : [];
  const rowRole = (r: Record<string, unknown>) => String(r.ROLE_ID);
  const body = (s: ReportSection): ReactNode => {
    const t = sections!;
    switch (s.key) {
      case "pairs":
        return grid(t[0], [roleCol("ROLE_A", "역할 A", "ROLE_B"), roleCol("ROLE_B", "역할 B", "ROLE_A"), num("SAME_PCT", "권한 일치율", true), num("SCREEN_PCT", "화면 일치율", true), pair("USERS", "사용자 A · B", "USER_CNT_A", "USER_CNT_B"), pair("GROUPS", "소속 그룹 A · B", "GROUP_CNT_A", "GROUP_CNT_B"), ...act((r) => pickKeep(String(r.ROLE_A), String(r.ROLE_B), Number(r.USER_CNT_A), Number(r.USER_CNT_B)).retire)], t[0].rows, (r) => r.ROLE_A + "|" + r.ROLE_B);
      case "contains":
        return grid(t[1], [roleCol("SMALL_ROLE_ID", "작은 역할", "BIG_ROLE_ID"), roleCol("BIG_ROLE_ID", "큰 역할", "SMALL_ROLE_ID"), num("CONTAIN_PCT", "포함률", true), num("SAME_PCT", "권한 일치율", true), num("OUTSIDE_CNT", "큰 역할에 없는 권한 수", false, 150), num("SMALL_USER_CNT", "사용자"), num("BOTH_USER_CNT", "둘 다 가진 사용자", false, 140), ...act((r) => String(r.SMALL_ROLE_ID))], t[1].rows, (r) => r.SMALL_ROLE_ID + "|" + r.BIG_ROLE_ID);
      case "plus":
        return grid(
          t[2],
          [
            roleCol("ROLE_ID", "역할", "BASE_ROLE_ID"),
            { key: "BASE_ROLE_ID", header: "포함된 기존 역할", meta: false, render: (v, r) => <>{link(String(v), String(r.ROLE_ID))} <span className="pbr-note">(포함률 {pctText(r.CONTAIN_PCT as number)})</span></> },
            { key: "ADDED_OBJECT_IDS", header: "추가된 화면", meta: false, render: (v) => splitCsv(String(v ?? "")).map((o) => <span key={o} className="pbr-tok a">{o}</span>) },
            { key: "ALT_ROLE_IDS", header: "대신 쓸 추가 역할", meta: false, render: (v) => (splitCsv(String(v ?? "")).map(lbl).join(", ") || "없음 (새로 생성)") },
            pair("USERS", "사용자 · 소속 그룹", "USER_CNT", "GROUP_CNT"),
            ...act(rowRole),
          ],
          t[2].rows,
          (r) => r.ROLE_ID,
        );
      case "noUser":
        return grid(t[3], [roleCol("ROLE_ID", "역할"), { key: "ROLE_NM", header: "역할 이름", meta: false, minWidth: 200 }, num("GROUP_CNT", "소속 그룹 수"), ...act(rowRole)], t[3].rows, (r) => r.ROLE_ID);
      case "multiFolder":
        return grid(t[4], [roleCol("ROLE_ID", "역할"), num("FOLDER_CNT", "폴더 수", false, 90), { key: "FOLDER_PATHS", header: "메뉴 폴더", meta: false, width: 420 }, ...act(rowRole)], t[4].rows, (r) => r.ROLE_ID);
      case "groupPlus":
        return grid(t[5], [{ key: "ROLE_GROUP_ID", header: "역할 그룹", meta: false }, { key: "BASE_GROUP_ID", header: "기존 그룹", meta: false }, { key: "ADDED_ROLE_ID", header: "더한 역할", meta: false }], t[5].rows, (r) => r.ROLE_GROUP_ID);
    }
  };

  return (
    <Modal open={opened} title="정리 대상 보고서" size="xl" onClose={onClose} closeOnClickOutside footer={<Button onClick={onClose}>닫기</Button>}>
      <style href="mcm-perm-bench-report" precedence="default">
        {REPORT_CSS}
      </style>
      {loading && (
        <div className="pbr-empty" role="status">
          보고서를 읽는 중입니다.
        </div>
      )}
      {error && (
        <span className="pbr-err" role="alert">
          {error}
        </span>
      )}
      {sections?.map((s) => (
        <section key={s.key} className="pbr-sec" data-testid={`report-${s.key}`}>
          <div className="pbr-h">
            <h3>{s.title}</h3>
            <span className="pbr-cnt">{s.count}건</span>
            <span className="pbr-note">{s.note}</span>
          </div>
          {s.count === 0 ? <div className="pbr-empty">{s.empty}</div> : body(s)}
        </section>
      ))}
    </Modal>
  );
});
