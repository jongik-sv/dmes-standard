"use client";

/**
 * 작업대 「팀」 모드의 역할 칸(4단계) — 고른 팀의 팀 표준이 주는 역할(초안 DEPT_GRP · GRP_ROLE 을 얹은 값).
 * 고르지 않으면 메뉴 칸 · 미리보기가 팀 표준 역할 전부를 합쳐 보이고, 하나를 고르면 메뉴 칸이 그 역할만 보인다(사람 기준과 같이 고친다).
 * 역할을 그룹에 넣고 빼는 일은 사람 모드 역할 칸에서 한다 — 여기는 고르기만.
 */
import { memo, useMemo } from "react";
import { IconShieldCheck } from "@tabler/icons-react";
import { Button } from "@dk-oasis/shared/form";
import { fmtNum, permCntText } from "./model";
import { GroupInitials, Panel, RoleChip, StatusTag, useBench } from "./parts";
import { teamEmptyText, teamRoleRows, teamStdGroupsOf } from "./teamView";

const BLOCK_TEXT = "시스템 관리자·데이터 권한 그룹은 팀 표준에 넣을 수 없습니다(이미 든 것은 받습니다)";

export const TeamRoleCol = memo(function TeamRoleCol({ teamCd, ready, roleId, blockedIds, onSelect }: {
  teamCd: string | null;
  /** 이 팀의 현재 팀 표준을 안다. 모르면 「없음」으로 보지 않는다. */
  ready: boolean;
  roleId: string | null;
  /** searchTeamStd 가 넣을 수 없다고 한 그룹. */
  blockedIds?: ReadonlySet<string>;
  /** null = 팀 표준 역할 전부. */
  onSelect: (roleId: string | null) => void;
}) {
  const { bench, base } = useBench();
  const rows = useMemo(() => teamRoleRows(bench, base, teamCd, blockedIds), [bench, base, teamCd, blockedIds]);
  const groupCnt = teamStdGroupsOf(bench, teamCd).length;
  const live = rows.filter((r) => r.chg !== "del");
  const empty = teamEmptyText(teamCd, ready, groupCnt, live.length);
  const gname = (g: string) => bench.groupById.get(g)?.ROLE_GROUP_NM ?? g;

  return (
    <Panel
      title="역할"
      icon={<IconShieldCheck size={16} stroke={2} />}
      fold="roles"
      count={live.length}
      icons={
        roleId ? (
          <Button size="mini" title="팀 표준 역할 전부를 합쳐 봅니다" onClick={() => onSelect(null)}>
            팀 전체
          </Button>
        ) : undefined
      }
      hint={!empty ? <span>팀 표준으로 받는 역할입니다. 고르면 메뉴 칸에 그 역할만 보입니다.</span> : undefined}
    >
      {empty ? (
        <span className="pb-empty-note" data-testid="pb-team-roles-empty">
          {empty}
        </span>
      ) : (
        rows.map((r) => {
          const role = bench.roleById.get(r.roleId) ?? base.roleById.get(r.roleId);
          const gone = r.chg === "del";
          const cur = r.roleId === roleId;
          return (
            <div key={r.roleId} className={`pb-pick${cur ? " is-on" : ""}${r.active && !gone ? "" : " is-offv"}`} title={role?.ROLE_DESC?.trim() || undefined}>
              <button type="button" className="pb-pick__nm" disabled={gone} onClick={() => onSelect(r.roleId)} aria-pressed={cur}>
                <span>
                  <RoleChip roleId={r.roleId} off={!r.active || gone} />
                  <GroupInitials groupIds={r.groups} title={(names) => `주는 팀 표준 그룹: ${names}`} />
                  {role?.USE_TP === "N" && <StatusTag kind="block">사용 안 함</StatusTag>}
                  {role?.USE_TP !== "N" && r.groupOff && (
                    <StatusTag kind="block" title={`${r.groups.map(gname).join(", ")} 그룹이 「사용 안 함」이라 받지 못합니다`}>
                      그룹 사용 안 함
                    </StatusTag>
                  )}
                  {r.blocked && (
                    <StatusTag kind="block" title={BLOCK_TEXT}>
                      팀 표준 불가
                    </StatusTag>
                  )}
                  {r.chg && (
                    <StatusTag kind={r.chg} title={r.chg === "add" ? "초안에서 팀 표준으로 받게 됨" : "초안에서 팀 표준으로 받지 않게 됨"}>
                      {r.chg === "add" ? "초안 넣음" : "초안 뺌"}
                    </StatusTag>
                  )}
                </span>
                <small>
                  {permCntText(role?.PERM_CNT ?? 0)} · 사람 {fmtNum(role?.USER_CNT ?? 0)}명
                </small>
              </button>
              {cur && <span className="pb-pick__go">›</span>}
            </div>
          );
        })
      )}
    </Panel>
  );
});
