"use client";

/**
 * 역할 그룹 칸(시안 colGroups). 체크 = 고른 사람이 속한 그룹(초안 포함). 2단계부터 체크로 넣고 뺀다(USER_GRP).
 * SYSADMIN 을 주는 그룹의 소속은 SYSADMIN 사용자만 바꾼다 — 그렇지 않으면 체크를 잠그고 이유를 보인다.
 * 찾는 말(ROLE_GROUP_ID·ROLE_GROUP_NM)과 정렬(ID·이름, 오름·내림)은 이 칸 안에만 둔다 — 다른 칸을 다시 그리지 않는다.
 * 고른 그룹은 맨 위로 올리지 않고 정렬된 자리에 둔다(찾기로 걸러져도 목록에 남는다).
 * 4단계: 팀 표준으로 받는 그룹은 회색(잠긴) 체크 + 「팀」 칩 + 팀 이름. 같은 그룹의 개인 소속이 겹치면 「개인 소속 빼기」(USER_GRP DEL 초안).
 */
import { memo, useMemo, useState } from "react";
import { IconCalendarPlus, IconPencil, IconPlus, IconUsersGroup } from "@tabler/icons-react";
import { Button, Checkbox, Input } from "@dk-oasis/shared/form";
import { COL_SORT_DEFAULT, fmtNum, foundHint, groupsOfUser, pickList, periodOf, rolesOfGroup, sortRows } from "./model";
import { groupGivesSysadmin, linkDiffKind, localDate } from "./draft";
import { periodChipText, periodEnded, periodSoon, periodStartChipText } from "./roleRules";
import { ColSort, EDIT_BLOCKED_DEFAULT, LegacyIconButton, Panel, SimEye, StatusTag, Why, useBench } from "./parts";
import { personalGroupsOf, teamSourceText, teamSourcesOf } from "./team";
import { TeamTable } from "./TeamTable";
import type { PermChangeRow } from "./types";

const PERIOD_LABEL = "고른 사람을 종료일을 두고 그룹에 넣기(지원 근무)";
const SYS_LOCK = "시스템 관리자(SYSADMIN) 역할을 주는 그룹의 소속은 SYSADMIN 사용자만 바꿉니다";

const EDIT_LABEL = "고른 역할 그룹의 이름·설명·사용 여부를 고칩니다(초안에 담김)";
const ADD_LABEL = "새 역할 그룹을 만듭니다(초안에 담김)";
const TEAM_LOCK = "팀 표준으로 받습니다. 빼려면 「팀 기본 권한」에서 팀 표준을 고칩니다";

export const GroupCol = memo(function GroupCol({ userId, groupId, canEdit, onSelect, onToggleMember, onAddPeriod, onEditGroup, onAddGroup, sim, onToggleOff, onPutRows, onRevert }: {
  userId: string | null;
  groupId: string | null;
  canEdit: boolean;
  onSelect: (groupId: string) => void;
  /** 사람 ↔ 그룹 체크(USER_GRP 초안). */
  onToggleMember: (groupId: string, on: boolean) => void;
  /** 「기간 소속 추가」 — 지원 근무처럼 종료일을 두고 넣는 창을 연다(창은 page 몫). 없으면 버튼 없음. */
  onAddPeriod?: () => void;
  /** 「역할 그룹 편집」 창(초안). 없거나 편집 권한이 없으면 원래 프로그램(역할 그룹 관리) 링크를 둔다. */
  onEditGroup?: (groupId: string) => void;
  /** 「역할 그룹 추가」 창(초안). 없거나 편집 권한이 없으면 원래 프로그램 링크. */
  onAddGroup?: () => void;
  /** 사람 기준 미리보기 눈 아이콘 — off = 끈 소속 그룹, on = 켠(소속이 아닌데 더한) 그룹. 없으면 눈 아이콘을 그리지 않는다. */
  sim?: { off: ReadonlySet<string>; on: ReadonlySet<string> };
  /** held = 그 사람이 지금 속한 그룹인가. */
  onToggleOff?: (groupId: string, held: boolean) => void;
  /** 이전 팀 「바로 끝내기」 초안 넣기·되돌리기. */
  onPutRows?: (rows: PermChangeRow[]) => void;
  onRevert?: (key: string) => void;
}) {
  const { bench, base, isSysadmin, editBlocked } = useBench();
  const blocked = canEdit ? null : editBlocked ?? EDIT_BLOCKED_DEFAULT;
  const periodWhy = blocked ?? (!userId ? "사람을 먼저 고릅니다" : null);
  const editWhy = blocked ?? (!groupId ? "역할 그룹을 먼저 고릅니다" : null);
  const user = userId ? bench.userById.get(userId) : undefined;
  const mine = userId ? groupsOfUser(bench, userId) : [];
  // 넣음·뺌 표시와 기간은 개인 소속만 본다
  const own = userId ? personalGroupsOf(bench, userId) : [];
  const was = userId ? personalGroupsOf(base, userId) : [];
  const fromTeam = useMemo(() => (userId ? teamSourcesOf(bench, userId) : new Map<string, never[]>()), [bench, userId]);
  const uname = user?.USER_NM ?? "";
  const today = useMemo(() => localDate(), []);
  const [q, setQ] = useState("");
  const [sort, setSort] = useState(COL_SORT_DEFAULT);
  const { list, found } = useMemo(() => {
    const sorted = sortRows(bench.groups, sort, (g) => g.ROLE_GROUP_ID, (g) => g.ROLE_GROUP_NM);
    return pickList(sorted, groupId, q, (g) => g.ROLE_GROUP_ID, (g) => `${g.ROLE_GROUP_ID} ${g.ROLE_GROUP_NM}`);
  }, [bench.groups, groupId, q, sort]);
  const note = foundHint(found);

  return (
    <Panel
      title="역할 그룹"
      icon={<IconUsersGroup size={16} stroke={2} />}
      fold="groups"
      count={bench.groups.length}
      icons={
        <>
          <ColSort label="그룹 정렬" value={sort} onChange={setSort} testId="pb-sort-group" />
          {/* 못 쓸 때도 없애지 않고 흐리게 + 이유(D35). 처리기가 없으면(옛 호출) 원래 프로그램 링크 */}
          {onAddPeriod && (
            <Why tip={periodWhy}>
              <Button size="mini" title={periodWhy ? undefined : PERIOD_LABEL} disabled={!!periodWhy} onClick={onAddPeriod}>
                <IconCalendarPlus size={14} aria-hidden /> 기간 소속
              </Button>
            </Why>
          )}
          {onEditGroup ? (
            <Why tip={editWhy}>
              <Button size="mini" title={editWhy ? undefined : EDIT_LABEL} disabled={!!editWhy} onClick={() => groupId && onEditGroup(groupId)}>
                <IconPencil size={14} aria-hidden /> 그룹 수정
              </Button>
            </Why>
          ) : (
            <LegacyIconButton target="group" mode="edit" id={groupId} label="고른 역할 그룹 편집" icon={<IconPencil size={14} />} disabled={!groupId} />
          )}
          {onAddGroup ? (
            <Why tip={blocked}>
              <Button size="mini" title={blocked ? undefined : ADD_LABEL} disabled={!!blocked} onClick={onAddGroup}>
                <IconPlus size={14} aria-hidden /> 새 그룹
              </Button>
            </Why>
          ) : (
            <LegacyIconButton target="group" mode="new" label="역할 그룹 추가" icon={<IconPlus size={14} />} />
          )}
        </>
      }
      hint={
        <>
          <Input value={q} onChange={setQ} placeholder="그룹 이름·ROLE_GROUP_ID 찾기" aria-label="그룹 이름·ROLE_GROUP_ID 찾기" autoComplete="off" />
          {note && <span>{note}</span>}
        </>
      }
    >
      {userId && <TeamTable key={userId} userId={userId} canEdit={canEdit} onPutRows={onPutRows} onRevert={onRevert} />}
      {list.map((g) => {
        const gid = g.ROLE_GROUP_ID;
        const mem = mine.includes(gid);
        const on = gid === groupId;
        const teamSrc = fromTeam.get(gid);
        const personal = own.includes(gid);
        const wasPersonal = was.includes(gid);
        const chg = linkDiffKind(wasPersonal, personal);
        const per = userId && personal ? periodOf(bench, userId, gid) : undefined;
        const ended = periodEnded(per?.end, today);
        const chip = periodChipText(per?.end);
        const startChip = periodStartChipText(per?.start, today);
        const soon = !ended && periodSoon(per?.end, today);
        const sysLock = !isSysadmin && (groupGivesSysadmin(base, gid) || groupGivesSysadmin(bench, gid));
        return (
          <div key={gid} className={`pb-pick${on ? " is-on" : ""}${mem && sim?.off.has(gid) ? " is-offv" : ""}${teamSrc ? " is-team" : ""}`} style={ended ? { opacity: 0.55 } : undefined} title={g.ROLE_GROUP_DESC?.trim() || undefined}>
            <span title={teamSrc ? TEAM_LOCK : canEdit && sysLock ? SYS_LOCK : undefined}>
              <Checkbox
                checked={mem}
                disabled={!canEdit || sysLock || !!teamSrc}
                aria-label={`${uname}을(를) ${g.ROLE_GROUP_NM}에 넣기`}
                onChange={(v) => onToggleMember(gid, v)}
              />
            </span>
            <button
              type="button"
              className="pb-pick__nm"
              disabled={!mem}
              title={mem ? g.ROLE_GROUP_DESC?.trim() || undefined : `${uname}이(가) 속하지 않은 그룹이라 고를 수 없습니다.`}
              onClick={() => onSelect(gid)}
              aria-pressed={on}
            >
              <span>
                {g.ROLE_GROUP_NM}
                {g.USE_TP === "N" && <StatusTag kind="block">사용 안 함</StatusTag>}
                {g.isNew && <StatusTag kind="add" title="초안에서 새로 만든 그룹(적용하면 만들어집니다)">새</StatusTag>}
                {startChip && (
                  <StatusTag kind="add" title="소속이 이 날부터 시작합니다(그때까지는 권한이 없습니다)">
                    {startChip}
                  </StatusTag>
                )}
                {chip && (
                  <StatusTag kind={ended ? "block" : soon ? "del" : "mod"} title={`${soon ? "7일 안에 끝납니다. " : ""}${per?.rsn ? `사유: ${per.rsn}` : "소속 종료일"}`}>
                    {ended ? `끝남 ${chip}` : soon ? `곧 끝남 ${chip}` : chip}
                  </StatusTag>
                )}
                {chg && (
                  <StatusTag kind={chg} title={chg === "add" ? "초안에서 이 그룹에 넣음" : "초안에서 이 그룹에서 뺌"}>
                    {chg === "add" ? "넣음" : "뺌"}
                  </StatusTag>
                )}
              </span>
              <small>
                역할 {rolesOfGroup(bench, gid).length}개 · 사람 {fmtNum(g.USER_CNT)}명
              </small>
            </button>
            {sim && onToggleOff && (
              <SimEye held={mem} active={mem ? sim.off.has(gid) : sim.on.has(gid)} name={g.ROLE_GROUP_NM} onToggle={() => onToggleOff(gid, mem)} />
            )}
            {on && <span className="pb-pick__go">›</span>}
            {teamSrc && (
              <div className="pb-teamline">
                <span className="pb-teamchip" title="팀 표준으로 받음">팀</span>
                <span className="pb-small pb-muted">{teamSrc.map(teamSourceText).join(" · ")}</span>
                {wasPersonal && personal && (
                  <>
                    <StatusTag kind="mod" title="팀 표준과 같은 개인 소속이 있습니다. 빼도 권한은 같습니다">개인 소속 겹침</StatusTag>
                    {canEdit && !sysLock && (
                      <Button size="mini" ariaLabel={`${g.ROLE_GROUP_NM} 개인 소속 빼기`} onClick={() => onToggleMember(gid, false)}>
                        개인 소속 빼기
                      </Button>
                    )}
                  </>
                )}
                {wasPersonal && !personal && canEdit && !sysLock && (
                  <Button size="mini" ariaLabel={`${g.ROLE_GROUP_NM} 개인 소속 빼기 되돌리기`} onClick={() => onToggleMember(gid, true)}>
                    되돌리기
                  </Button>
                )}
              </div>
            )}
          </div>
        );
      })}
      {!list.length && <span className="pb-empty-note">찾는 그룹이 없습니다.</span>}
    </Panel>
  );
});
