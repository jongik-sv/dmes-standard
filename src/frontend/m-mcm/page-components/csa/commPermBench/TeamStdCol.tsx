"use client";

/**
 * 작업대 「팀」 모드의 팀 표준 칸(4단계, 시안 renderBenchTeam). 체크 = 이 팀 표준, 바꾸면 DEPT_GRP 초안.
 * 시스템 관리자·민감 그룹(TEAM_STD_BLOCK_YN)은 팀 표준에 넣을 수 없다.
 */
import { memo } from "react";
import { IconUsersGroup } from "@tabler/icons-react";
import { Checkbox } from "@dk-oasis/shared/form";
import { groupGivesSysadmin, linkDiffKind } from "./draft";
import { Panel, StatusTag, useBench } from "./parts";
import { TEAM_TP_LABEL, deptName, effectiveGroupsOf, hrExcluded, teamMembersOf } from "./team";

const BLOCK_TEXT = "시스템 관리자·데이터 권한 그룹은 팀 표준에 넣을 수 없습니다";

export const TeamStdCol = memo(function TeamStdCol({ teamCd, canEdit, ready = true, blockedIds, memberTotal, onToggle }: {
  teamCd: string | null;
  /** 이 팀의 현재 팀 표준을 안다. 모르면 체크를 잠근다(빈 체크를 현재 값으로 보고 고치지 않게). */
  ready?: boolean;
  /** searchTeamStd 가 넣을 수 없다고 한 그룹. */
  blockedIds?: ReadonlySet<string>;
  /** searchTeams 의 소속 수 — 읽은 사람보다 많으면 알린다. */
  memberTotal?: number;
  canEdit: boolean;
  onToggle: (deptCd: string, groupId: string, on: boolean) => void;
}) {
  const { bench, base } = useBench();
  const std = (teamCd && bench.teams?.deptGroups.get(teamCd)) || [];
  const cur = (teamCd && base.teams?.deptGroups.get(teamCd)) || [];
  const members = teamCd ? teamMembersOf(base, teamCd) : [];
  const name = teamCd ? deptName(base, teamCd) : "";
  return (
    <Panel
      title="팀 표준"
      icon={<IconUsersGroup size={16} stroke={2} />}
      fold="groups"
      count={std.length}
      hint={<span>{teamCd ? "체크 = 이 팀 표준 · 적용하면 소속(주·보조·이전) 모두의 권한이 바로 바뀝니다" : "팀을 고릅니다."}</span>}
    >
      {teamCd && !ready && <div className="pb-teams__warn">팀 표준을 읽는 중이거나 읽지 못했습니다. 읽기 전에는 고칠 수 없습니다.</div>}
      {teamCd && ready && !cur.length && <div className="pb-teams__warn">팀 표준이 없습니다. 고르면 등록 초안이 됩니다.</div>}
      {teamCd &&
        bench.groups.map((g) => {
          const gid = g.ROLE_GROUP_ID;
          const on = std.includes(gid);
          const blocked = g.TEAM_STD_BLOCK_YN === "Y" || !!blockedIds?.has(gid) || groupGivesSysadmin(base, gid) || groupGivesSysadmin(bench, gid);
          const chg = linkDiffKind(cur.includes(gid), on);
          // 이미 들어 있는 줄은 뺄 수 있게 둔다
          const locked = !on && (blocked || g.USE_TP === "N");
          return (
            <div key={gid} className="pb-pick">
              <span title={blocked ? BLOCK_TEXT : undefined}>
                <Checkbox checked={on} disabled={!canEdit || !ready || locked} aria-label={`${name} 팀 표준에 ${g.ROLE_GROUP_NM} 넣기`} onChange={(v) => onToggle(teamCd, gid, v)} />
              </span>
              <span className="pb-pick__nm" style={{ cursor: "default" }}>
                <span>
                  {g.ROLE_GROUP_NM}
                  {g.USE_TP === "N" && <StatusTag kind="block">사용 안 함</StatusTag>}
                  {blocked && <StatusTag kind="block" title={BLOCK_TEXT}>팀 표준 불가</StatusTag>}
                  {chg && <StatusTag kind={chg}>{chg === "add" ? "초안 넣음" : "초안 뺌"}</StatusTag>}
                </span>
              </span>
            </div>
          );
        })}
      {teamCd && (
        <div className="pb-teams" data-testid="pb-team-members">
          <div className="pb-teams__h">초안 적용 뒤 소속</div>
          {(memberTotal ?? 0) > members.length && (
            <span className="pb-empty-note">
              소속 {memberTotal}명 가운데 읽은 사람 {members.length}명만 보입니다.
            </span>
          )}
          {!members.length && !memberTotal && <span className="pb-empty-note">이 팀 소속이 없습니다.</span>}
          <ul>
            {members.map(({ userId, row }) => {
              const before = effectiveGroupsOf(base, userId);
              const after = effectiveGroupsOf(bench, userId);
              const gain = after.filter((x) => !before.includes(x)).length;
              const lose = before.filter((x) => !after.includes(x)).length;
              return (
                <li key={userId}>
                  <span className={`pb-teamtp is-${row.TEAM_TP.toLowerCase()}`}>{TEAM_TP_LABEL[row.TEAM_TP]}</span>
                  {base.userById.get(userId)?.USER_NM ?? userId}
                  {hrExcluded(base.userById.get(userId)?.HR_ST) ? (
                    <span className="pb-small pb-muted">계산 제외</span>
                  ) : gain || lose ? (
                    <>
                      {!!gain && <StatusTag kind="add">+{gain} 그룹</StatusTag>}
                      {!!lose && <StatusTag kind="del">−{lose} 그룹</StatusTag>}
                    </>
                  ) : (
                    <span className="pb-small pb-muted">그대로</span>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </Panel>
  );
});
