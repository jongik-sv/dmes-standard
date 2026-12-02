"use client";

/**
 * 오른쪽 「점검」 탭 내용(계약 L3 · L4, 시안 renderSide · renderPre).
 *   - 저장된 역할: 상태 칩 · 문제 목록 · 권장 · 작업 버튼 · 중복도 순위(5줄 + 「더 보기」, 「비교」 버튼)
 *   - 새 역할 · 고친 역할(저장 전): 「저장 전 확인」 상자 — 퍼미션을 바꿀 때마다 서버 판정 글
 * 판정 · 칩은 서버가 정한다. 이 부품은 글과 버튼만 그린다(check.ts). 값 · 상태는 화면 루트가 갖는다.
 */
import { memo, useMemo, useState, type CSSProperties } from "react";
import { AgDataGrid, type GridColumn } from "@dk-oasis/shared/grid";
import { Badge, Button } from "@dk-oasis/shared/form";
import { MutedText } from "@dk-oasis/shared/card";
import {
  CLEAN_ST_VIEW,
  actionsOf,
  chipViews,
  pctText,
  recommendText,
  type CheckActionId,
  type VerdictView,
} from "./check";
import { BADGE_TONE, boxStyle, pctColor } from "./check-style";
import type { RoleCheckRow, RoleRankRow } from "./check-types";

/** 저장 전 확인 상태(저장 전 퍼미션이 있는 새 역할 · 고친 역할). */
export interface PreCheckState {
  /** 새 역할인가(저장 전 행). */
  isNew: boolean;
  loading: boolean;
  /** 확인 호출 실패 글(없으면 null) — 저장은 막지 않는다(서버가 저장 때 다시 검사). */
  error: string | null;
  verdict: VerdictView | null;
  /** 가장 비슷한 역할(없으면 null). */
  bestRoleId: string | null;
  bestPct: number | null;
  /** 「점검」 저장 규칙 한 줄 아래 순위(앞 5줄). */
  rank: RoleRankRow[];
}

export interface RoleCheckPanelProps {
  roleName: string;
  nameOf: (roleId: string) => string;
  /** none = 고른 역할 없음 · sys = 시스템관리자 · saved = 저장된 역할 · pre = 저장 전 확인 */
  mode: "none" | "sys" | "saved" | "pre";
  /** 저장된 역할의 점검 줄(불러오기 전 · 점검 대상 아님이면 null). */
  check: RoleCheckRow | null;
  checkLoading: boolean;
  checkError: boolean;
  rank: RoleRankRow[];
  rankLoading: boolean;
  rankError: boolean;
  pre: PreCheckState | null;
  /** 작업 버튼을 못 쓰는 이유(쓸 수 있으면 null). 버튼은 없애지 않고 흐리게 둔다. */
  actionBlock: (id: CheckActionId) => string | null;
  onAction: (id: CheckActionId) => void;
  /** 순위 줄 · 가장 비슷한 역할의 「비교」. */
  onCompare: (roleId: string) => void;
  onUndo: () => void;
}

const COL: CSSProperties = { display: "flex", flexDirection: "column", gap: 8 };
const ROW: CSSProperties = { display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" };
const LIST: CSSProperties = { margin: 0, paddingLeft: 16, display: "flex", flexDirection: "column", gap: 4 };
const SMALL: CSSProperties = { fontSize: "var(--font-size-xs)", color: "var(--color-text-muted)" };
const RANK_SHOWN = 5;

function RankTable({ rank, nameOf, onCompare }: { rank: RoleRankRow[]; nameOf: (id: string) => string; onCompare: (id: string) => void }) {
  const [more, setMore] = useState(false);
  const shown = more ? rank : rank.slice(0, RANK_SHOWN);
  const columns = useMemo<GridColumn[]>(
    () => [
      { key: "ROLE_ID", header: "역할", meta: false, minWidth: 120, render: (v) => nameOf(String(v)) },
      {
        key: "SAME_PCT",
        header: "권한 일치율",
        meta: false,
        width: 150,
        render: (v) => {
          const pct = Number(v);
          return (
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <span aria-hidden style={{ display: "inline-block", width: 50, height: 6, background: "var(--color-border)", borderRadius: 3, overflow: "hidden" }}>
                <i
                  style={{
                    display: "block",
                    height: "100%",
                    width: `${Math.min(100, Math.round(pct))}%`,
                    background: pct >= 90 ? "var(--color-warning)" : "var(--color-primary)",
                  }}
                />
              </span>
              <span style={{ color: pctColor(pct) }}>{pctText(pct)}</span>
            </span>
          );
        },
      },
      { key: "IN_PCT", header: "포함", meta: false, width: 70, align: "right", render: (v) => pctText(Number(v)) },
      {
        key: "__cmp",
        header: "",
        meta: false,
        width: 70,
        tooltip: false,
        render: (_v, r) => (
          <Button size="sm" onClick={() => onCompare(String(r.ROLE_ID))}>
            비교
          </Button>
        ),
      },
    ],
    [nameOf, onCompare],
  );
  if (rank.length === 0) return <MutedText>같은 권한을 가진 역할이 없습니다.</MutedText>;
  return (
    <div>
      <AgDataGrid
        ariaLabel="중복도 순위"
        columns={columns}
        data={shown as unknown as Record<string, unknown>[]}
        rowKey="ROLE_ID"
        height="auto"
        columnSizing="fit"
        header={false}
        personalize={false}
        publishScreenContext={false}
      />
      {rank.length > RANK_SHOWN ? (
        <div style={{ marginTop: 4 }}>
          <Button size="sm" onClick={() => setMore((v) => !v)}>
            {more ? "접기" : `더 보기 (${rank.length - RANK_SHOWN})`}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

function SavedView(p: RoleCheckPanelProps) {
  const { check } = p;
  if (p.checkLoading && !check) return <MutedText>불러오는 중…</MutedText>;
  if (p.checkError && !check) return <MutedText>점검을 불러오지 못했습니다. 다시 조회하세요.</MutedText>;
  if (!check) return <MutedText>점검 대상이 아닙니다(사용 안 함 · 기간 밖 역할은 비교하지 않습니다).</MutedText>;
  const chips = chipViews(check, p.nameOf);
  const st = check.CLEAN_ST;
  const rec = recommendText(check);
  const acts = actionsOf(check);
  const stView = st === "NONE" ? null : CLEAN_ST_VIEW[st];
  return (
    <div style={COL}>
      <div style={ROW}>
        <b style={{ fontSize: "var(--font-size-md)" }}>{p.roleName}</b>
        {stView ? (
          <Badge label={stView.text} tone={BADGE_TONE[stView.tone]} />
        ) : (
          <Badge label="문제 없음" tone="success" />
        )}
        {check.STALE_YN === "Y" ? <Badge label="권한이 바뀌어 다시 나옴" tone="warning" /> : null}
        <span style={{ flex: 1 }} />
        <span style={SMALL}>초안 없이 바로 계산</span>
      </div>

      {chips.length > 0 ? (
        <ul style={LIST} aria-label="문제 목록">
          {chips.map((c) => (
            <li key={c.code}>
              <Badge label={c.text} tone={BADGE_TONE[c.tone]} /> {c.desc}
            </li>
          ))}
        </ul>
      ) : (
        <MutedText>비슷한 역할·사용자 없음 문제가 없습니다.</MutedText>
      )}

      {rec && st === "TODO" ? (
        <div style={boxStyle("acc")}>
          <b>권장</b> · {rec}
        </div>
      ) : null}

      {st === "TODO" ? (
        <div style={ROW} aria-label="작업">
          {acts.map((a) => {
            const why = p.actionBlock(a.id);
            return (
              <Button key={a.id} variant={a.primary ? "primary" : "default"} disabled={!!why} title={why ?? undefined} onClick={() => p.onAction(a.id)}>
                {a.label}
              </Button>
            );
          })}
        </div>
      ) : st === "KEEP" ? (
        <div style={COL}>
          <MutedText>
            그대로 둠 · 사유: {check.CLEAN_RSN ?? "-"} · 권한이 바뀌면 다시 할 일로 나옵니다.
          </MutedText>
          <div>
            <Button size="sm" disabled={!!p.actionBlock("keep")} title={p.actionBlock("keep") ?? undefined} onClick={p.onUndo}>
              되돌리기
            </Button>
          </div>
        </div>
      ) : st === "DONE" ? (
        <MutedText>처리함{check.CLEAN_RSN ? ` · 사유: ${check.CLEAN_RSN}` : ""}</MutedText>
      ) : null}

      <div>
        <div style={{ ...SMALL, marginBottom: 4 }}>중복도 순위</div>
        {p.rankLoading ? (
          <MutedText>불러오는 중…</MutedText>
        ) : p.rankError ? (
          <MutedText>순위를 불러오지 못했습니다.</MutedText>
        ) : (
          <RankTable rank={p.rank} nameOf={p.nameOf} onCompare={p.onCompare} />
        )}
      </div>
    </div>
  );
}

function PreView(p: RoleCheckPanelProps) {
  const pre = p.pre;
  if (!pre) return null;
  const v = pre.verdict;
  return (
    <div style={COL}>
      <div style={ROW}>
        <b style={{ fontSize: "var(--font-size-md)" }}>{p.roleName || "(새 역할)"}</b>
        <Badge label={pre.isNew ? "새 역할" : "수정 중"} tone="primary" />
      </div>
      <div style={boxStyle("acc")}>
        <b>저장 전 확인</b> — 퍼미션을 바꿀 때마다 바로 계산합니다. 초안을 만들지 않습니다.
      </div>
      {pre.error ? (
        <div style={boxStyle("line")}>확인하지 못했습니다 — {pre.error} 저장할 때 서버가 다시 검사합니다.</div>
      ) : pre.loading && !v ? (
        <MutedText>계산 중…</MutedText>
      ) : v ? (
        <div style={{ ...boxStyle(v.tone), opacity: pre.loading ? 0.6 : 1 }} role={v.blocks ? "alert" : "status"}>
          {v.title ? <b>{v.title}</b> : null}
          {v.text}
        </div>
      ) : null}
      {pre.bestRoleId ? (
        <div style={ROW}>
          <span style={SMALL}>
            가장 비슷한 역할: 「{p.nameOf(pre.bestRoleId)}」 {pctText(pre.bestPct)}
          </span>
          <Button size="sm" onClick={() => p.onCompare(pre.bestRoleId as string)}>
            비교
          </Button>
        </div>
      ) : null}
      <div style={SMALL}>저장 규칙: 100% 같음 → 막음 · 90% 이상 또는 기존 역할이 모두 가짐 → 사유 입력</div>
    </div>
  );
}

/** 오른쪽 「점검」 탭 — 모드에 따라 저장된 역할 점검 · 저장 전 확인을 보인다. */
export const RoleCheckPanel = memo(function RoleCheckPanel(p: RoleCheckPanelProps) {
  if (p.mode === "none") return <MutedText>역할을 선택하거나 행을 추가하세요.</MutedText>;
  if (p.mode === "sys") return <MutedText>시스템관리자 역할은 점검 대상에서 빠집니다.</MutedText>;
  return p.mode === "pre" ? <PreView {...p} /> : <SavedView {...p} />;
});
