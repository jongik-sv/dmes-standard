"use client";

/**
 * 역할 칸 — 사람 기준(시안 colRoles: 고른 그룹에 든 역할)과 역할 기준(시안 colRoleAll: 모든 역할에서 고름).
 * 찾는 말(ROLE_ID·ROLE_NM)과 정렬(ID·이름, 오름·내림)은 칸 안에만 둔다 — 다른 칸을 다시 그리지 않는다.
 * 고른 역할은 맨 위로 올리지 않고 정렬된 자리에 둔다(찾기로 걸러져도 목록에 남는다).
 * 4단계: 사람이 팀 표준으로 받는 역할 · 팀 표준으로 받는 그룹의 역할은 잠긴 체크 + 「팀」 칩(역할 그룹 칸과 같다). 고치는 일은 팀 모드에서 한다.
 *   팀 모드에서 팀 표준 그룹을 고르면 같은 칸이 그 그룹의 역할을 고친다(team — GRP_ROLE 초안, 시스템 관리자 역할은 넣지 못한다).
 */
import { memo, useMemo, useState, type ReactNode } from "react";
import { IconArrowsDiff, IconListCheck, IconPencil, IconPlus, IconShieldCheck, IconUsers } from "@tabler/icons-react";
import { Checkbox, Input } from "@dk-oasis/shared/form";
import { COL_SORT_DEFAULT, fmtNum, foundHint, groupsOfUser, permCntText, pickList, rolesOfGroup, sortRows } from "./model";
import { ColSort, EDIT_BLOCKED_DEFAULT, GroupInitials, LegacyIconButton, Panel, RoleChip, SimEye, StatusTag, Why, useBench } from "./parts";
import { ToolBtn } from "./ToolBtn";
import { linkDiffKind } from "./draft";
import { openRoleClean, ROLE_CLEAN_LABEL } from "./nav";
import { PERM_SYSADMIN_ROLE_ID, type BenchRoleRow } from "./types";
import { roleSimChips, useRoleSim, type RoleSimRow } from "./ObjRolesPanel";
import { isTeamGroupOf, teamHeldRolesOf } from "./teamView";

const SYS_LOCK = "시스템 관리자(SYSADMIN) 역할을 그룹에 넣고 빼는 일은 SYSADMIN 사용자만 합니다";
const FIND_LABEL = "역할 이름·ROLE_ID 찾기";
const TEAM_ROLE_LOCK = "팀 표준으로 받는 역할 — 팀 모드에서 고칩니다";
const TEAM_GROUP_LOCK = "팀 표준으로 받는 그룹의 역할 — 팀 모드에서 고칩니다";
const TEAM_SYS_LOCK = "시스템 관리자 역할은 팀 표준 그룹에 넣을 수 없습니다";

/** 역할 칸 칩(동일 역할 / 유사 n%). 자료 = searchRoleSimilar(지연). 폴더 수 칩은 역할 칸에 두지 않는다(2026-12-01 사용자 결정 — 고르면 보인다). */
function SimChips({ row }: { row: RoleSimRow | undefined }) {
  const { bench } = useBench();
  return (
    <>
      {roleSimChips(row, (id) => bench.roleById.get(id)?.ROLE_NM ?? id).filter((c) => c.key !== "folder").map((c) => (
        <StatusTag key={c.key} kind={c.kind} title={c.title}>
          {c.text}
        </StatusTag>
      ))}
    </>
  );
}

function useRoleFind(roles: readonly BenchRoleRow[], roleId: string | null) {
  const [q, setQ] = useState("");
  const [sort, setSort] = useState(COL_SORT_DEFAULT);
  const { list, found } = useMemo(() => {
    const sorted = sortRows(roles, sort, (r) => r.ROLE_ID, (r) => r.ROLE_NM);
    return pickList(sorted, roleId, q, (r) => r.ROLE_ID, (r) => `${r.ROLE_ID} ${r.ROLE_NM}`);
  }, [roles, roleId, q, sort]);
  const input = <Input value={q} onChange={setQ} placeholder={FIND_LABEL} aria-label={FIND_LABEL} autoComplete="off" />;
  const sortBtn = <ColSort label="역할 정렬" value={sort} onChange={setSort} testId="pb-sort-role" />;
  return { list, note: foundHint(found), input, sortBtn };
}

/** 새 역할 칩(초안에만 있음). 역할 종류(기본·추가) 칩은 2026-12-01 사용자 결정으로 없앴다. */
const KindChips = memo(function KindChips({ row }: { row: BenchRoleRow }) {
  return row.isNew ? (
    <StatusTag kind="add" title="초안에서 새로 만든 역할(적용하면 만들어집니다)">
      새
    </StatusTag>
  ) : null;
});

const EDIT_LABEL = "고른 역할의 이름·설명을 고칩니다(초안에 담김)";
const ADD_LABEL = "새 역할을 만듭니다(초안에 담김)";
const CMP_LABEL = "고른 역할을 비슷한 역할과 비교";
const NO_ROLE = "역할을 먼저 고릅니다";
const CLEAN_TIP = "고른 역할을 역할 관리 「점검」 탭으로 엽니다 — 합치기 · 나누기 · 사용 안 함은 역할 관리에서 바로 저장 ↗";

/**
 * 역할 칸 머리 버튼(D35): 글자 「비교」 · 「역할 관리에서 정리」(W5) · 「역할 수정」 · 「새 역할」. 못 쓰면 없애지 않고 흐리게 + 이유.
 * blocked = 편집할 수 없는 이유(null = 편집 가능). 처리기가 없으면(옛 호출) 원래 프로그램 링크를 둔다.
 */
function RoleIcons({ roleId, sortBtn, blocked, onCompare, onAddRole, onEditRole }: { roleId: string | null; sortBtn?: ReactNode; blocked: string | null; onCompare?: (roleId: string) => void; onAddRole?: () => void; onEditRole?: (roleId: string) => void }) {
  const { canLink } = useBench();
  const sys = roleId === PERM_SYSADMIN_ROLE_ID;
  // 「역할 관리에서 정리」(W5) = 링크 — 편집 권한이 아니라 3단계(링크)인지만 본다
  const cleanWhy = !roleId ? NO_ROLE : sys ? "시스템 관리자 역할은 정리하지 않습니다" : !canLink ? "3단계에서 엽니다" : null;
  const cmpWhy = !roleId ? NO_ROLE : sys ? "시스템 관리자 역할은 비교하지 않습니다" : null;
  const editWhy = blocked ?? (!roleId ? NO_ROLE : sys ? "시스템 관리자 역할은 고치지 않습니다" : null);
  return (
    <>
      {sortBtn}
      {onCompare && (
        <Why tip={cmpWhy}>
          <ToolBtn icon={<IconArrowsDiff size={14} aria-hidden />} label="비교" tip={CMP_LABEL} disabled={!!cmpWhy} onClick={() => roleId && onCompare(roleId)} />
        </Why>
      )}
      <Why tip={cleanWhy}>
        <ToolBtn icon={<IconListCheck size={14} aria-hidden />} label={ROLE_CLEAN_LABEL} tip={CLEAN_TIP} className="pb-go" disabled={!!cleanWhy} onClick={() => roleId && openRoleClean(roleId)} />
      </Why>
      {/* 편집·추가 = 작업대 창(초안) */}
      {onEditRole ? (
        <Why tip={editWhy}>
          <ToolBtn icon={<IconPencil size={14} aria-hidden />} label="역할 수정" tip={EDIT_LABEL} disabled={!!editWhy} onClick={() => roleId && onEditRole(roleId)} />
        </Why>
      ) : (
        <LegacyIconButton target="role" mode="edit" id={roleId} label="고른 역할 편집" icon={<IconPencil size={14} />} disabled={!roleId} />
      )}
      {onAddRole ? (
        <Why tip={blocked}>
          <ToolBtn icon={<IconPlus size={14} aria-hidden />} label="새 역할" tip={ADD_LABEL} disabled={!!blocked} onClick={onAddRole} />
        </Why>
      ) : (
        <LegacyIconButton target="role" mode="new" label="역할 추가" icon={<IconPlus size={14} />} />
      )}
    </>
  );
}

export const RoleCol = memo(function RoleCol({ userId, groupId, roleId, canEdit, onSelect, onToggleGroupRole, onCompare, onAddRole, onEditRole, sim: eye, onToggleOff, onTeamAll }: {
  /** 보는 사람 — 다른 소속 그룹에서 받은 역할을 체크(잠김)로 보이고, 역할 뒤에 주는 그룹 칩을 붙인다. */
  userId?: string | null;
  groupId: string | null;
  roleId: string | null;
  canEdit: boolean;
  onSelect: (roleId: string) => void;
  /** 그룹 ↔ 역할 체크(GRP_ROLE 초안). */
  onToggleGroupRole: (roleId: string, on: boolean) => void;
  /** 「비교」 — 고른 역할로 비교 창을 연다(창은 page 몫). 없으면 버튼 없음. */
  onCompare?: (roleId: string) => void;
  /** 「새 역할」 — 역할 추가 창을 연다(창은 page 몫). 없으면 버튼 없음. */
  onAddRole?: () => void;
  /** 「편집」 — 역할 편집 창을 연다(창은 page 몫). 없으면 버튼 없음. */
  onEditRole?: (roleId: string) => void;
  /** 사람 기준 미리보기 눈 아이콘 — off = 끈 받은 역할, on = 켠(안 받았는데 더한) 역할. 없으면 눈 아이콘을 그리지 않는다. */
  sim?: { off: ReadonlySet<string>; on: ReadonlySet<string> };
  /** held = 그 사람이 지금 받은 역할인가. */
  onToggleOff?: (roleId: string, held: boolean) => void;
  /** 팀 모드에서 팀 표준 그룹을 고쳐 볼 때 — 「팀 전체」(팀 표준 역할 전부 보기)로 돌아간다. 있으면 팀 모드로 그린다. */
  onTeamAll?: () => void;
}) {
  const { bench, base, isSysadmin, editBlocked } = useBench();
  const sim = useRoleSim(base);
  const blocked = canEdit ? null : editBlocked ?? EDIT_BLOCKED_DEFAULT;
  const inGroup = rolesOfGroup(bench, groupId);
  // 역할 → 그 사람에게 그 역할을 주는 소속 그룹
  const givers = useMemo(() => {
    const m = new Map<string, string[]>();
    if (!userId) return m;
    for (const g of groupsOfUser(bench, userId)) for (const r of rolesOfGroup(bench, g)) m.set(r, [...(m.get(r) ?? []), g]);
    return m;
  }, [bench, userId]);
  const wasIn = rolesOfGroup(base, groupId);
  const { list, note, input, sortBtn } = useRoleFind(bench.roles, roleId);
  const teamMode = !!onTeamAll;
  // 사람이 팀 표준으로 받는 역할 · 고른 그룹이 팀 표준 그룹인가 — 사람 화면에서는 잠근다
  const teamHeld = useMemo(() => teamHeldRolesOf(bench, teamMode ? null : userId ?? null), [bench, teamMode, userId]);
  const groupTeam = !teamMode && isTeamGroupOf(bench, userId ?? null, groupId);
  const gname = (g: string) => bench.groupById.get(g)?.ROLE_GROUP_NM ?? g;

  return (
    <Panel
      title="역할"
      icon={<IconShieldCheck size={16} stroke={2} />}
      fold="roles"
      count={bench.roles.length}
      icons={
        <span className={`pb-tb pb-tb--role${onTeamAll ? " pb-tb--team" : ""}`}>
          {onTeamAll && <ToolBtn icon={<IconUsers size={14} aria-hidden />} label="팀 전체" tip="팀 표준 역할 전부를 합쳐 봅니다" onClick={onTeamAll} />}
          <RoleIcons roleId={roleId} sortBtn={groupId ? sortBtn : undefined} blocked={blocked} onCompare={onCompare} onAddRole={onAddRole} onEditRole={onEditRole} />
        </span>
      }
      hint={
        groupId ? (
          <>
            {input}
            {note && <span>{note}</span>}
            {teamMode && <span>팀 표준 그룹 「{gname(groupId)}」의 역할 — 체크를 바꾸면 이 그룹을 받는 사람 모두(팀 표준 포함)에게 적용됩니다.</span>}
            {groupTeam && <span>{TEAM_GROUP_LOCK}</span>}
          </>
        ) : undefined
      }
    >
      {!groupId ? (
        <span className="pb-empty-note">고른 역할 그룹이 없습니다.</span>
      ) : !list.length ? (
        <span className="pb-empty-note">찾는 역할이 없습니다.</span>
      ) : (
        list.map((r) => {
          const on = inGroup.includes(r.ROLE_ID);
          const cur = r.ROLE_ID === roleId;
          const chg = linkDiffKind(wasIn.includes(r.ROLE_ID), on);
          // 팀 표준 그룹에는 시스템 관리자 역할을 넣지 못한다(서버 PERM_TEAM_STD_SENSITIVE) — 이미 든 것은 뺄 수 있게 둔다
          const sysLock = r.ROLE_ID === PERM_SYSADMIN_ROLE_ID && (!isSysadmin || (teamMode && !on));
          const gs = givers.get(r.ROLE_ID) ?? [];
          const held = gs.length > 0;
          // 고른 그룹에는 없지만 다른 소속 그룹에서 이미 받은 역할 — 체크(잠김)로 보여 중복 부여를 막는다
          const viaOther = !on && held;
          const otherTip = viaOther ? `다른 역할 그룹(${gs.map(gname).join(", ")})에서 이미 받은 역할입니다` : undefined;
          // 팀 표준으로 받는 역할(또는 팀 표준 그룹의 역할)은 사람 화면에서 고치지 않는다
          const th = teamHeld.get(r.ROLE_ID);
          const teamLock = !!th || groupTeam;
          const lockTip = teamLock ? (th ? `${TEAM_ROLE_LOCK} (${th.teamGroups.map(gname).join(", ")})` : TEAM_GROUP_LOCK) : canEdit && sysLock ? (teamMode && !on ? TEAM_SYS_LOCK : SYS_LOCK) : otherTip;
          return (
            <div key={r.ROLE_ID} className={`pb-pick${cur ? " is-on" : ""}${held && eye?.off.has(r.ROLE_ID) ? " is-offv" : ""}`} title={r.ROLE_DESC?.trim() || undefined}>
              <span title={lockTip}>
                <Checkbox
                  checked={on || viaOther}
                  disabled={!canEdit || sysLock || viaOther || teamLock}
                  aria-label={`${r.ROLE_NM}을(를) 그룹에 넣기`}
                  onChange={(v) => onToggleGroupRole(r.ROLE_ID, v)}
                />
              </span>
              <button type="button" className="pb-pick__nm" disabled={!on} onClick={() => onSelect(r.ROLE_ID)} aria-pressed={cur}>
                <span>
                  <RoleChip roleId={r.ROLE_ID} />
                  <GroupInitials groupIds={gs} title={(names) => `이 사람이 받는 역할 그룹: ${names}`} />
                  {th && (
                    <span className="pb-teamchip" title={`팀 표준으로 받음: ${th.teamGroups.map(gname).join(", ")}`}>
                      팀
                    </span>
                  )}
                  {th?.overlap && (
                    <StatusTag kind="mod" title="개인 소속 그룹으로도 받습니다. 팀 표준만으로도 권한은 같습니다">
                      개인 소속 겹침
                    </StatusTag>
                  )}
                  {r.USE_TP === "N" && <StatusTag kind="block">사용 안 함</StatusTag>}
                  <KindChips row={r} />
                  <SimChips row={sim?.get(r.ROLE_ID)} />
                  {chg && (
                    <StatusTag kind={chg} title={chg === "add" ? "초안에서 이 그룹에 넣음" : "초안에서 이 그룹에서 뺌"}>
                      {chg === "add" ? "넣음" : "뺌"}
                    </StatusTag>
                  )}
                </span>
                <small>
                  {permCntText(r.PERM_CNT)} · 사람 {fmtNum(r.USER_CNT)}명
                </small>
              </button>
              {eye && onToggleOff && (
                <SimEye held={held} active={held ? eye.off.has(r.ROLE_ID) : eye.on.has(r.ROLE_ID)} name={r.ROLE_NM} onToggle={() => onToggleOff(r.ROLE_ID, held)} />
              )}
              {cur && <span className="pb-pick__go">›</span>}
            </div>
          );
        })
      )}
    </Panel>
  );
});

export const RoleAllCol = memo(function RoleAllCol({ roleId, canEdit, onSelect, onCompare, onAddRole, onEditRole }: {
  roleId: string | null;
  canEdit?: boolean;
  onSelect: (roleId: string) => void;
  onCompare?: (roleId: string) => void;
  onAddRole?: () => void;
  onEditRole?: (roleId: string) => void;
}) {
  const { bench, base, editBlocked } = useBench();
  const sim = useRoleSim(base);
  const { list, note, input, sortBtn } = useRoleFind(bench.roles, roleId);
  const blocked = canEdit ? null : editBlocked ?? EDIT_BLOCKED_DEFAULT;

  return (
    <Panel
      title="역할"
      icon={<IconShieldCheck size={16} stroke={2} />}
      fold="roles"
      count={bench.roles.length}
      icons={
        <span className="pb-tb pb-tb--role">
          <RoleIcons roleId={roleId} sortBtn={sortBtn} blocked={blocked} onCompare={onCompare} onAddRole={onAddRole} onEditRole={onEditRole} />
        </span>
      }
      hint={
        <>
          {input}
          {note && <span>{note}</span>}
          <span>사람을 고르지 않고 역할만 고릅니다. 오른쪽은 이 역할만 받은 가상의 사람으로 그립니다.</span>
        </>
      }
    >
      {list.map((r) => {
        const cur = r.ROLE_ID === roleId;
        return (
          <div key={r.ROLE_ID} className={`pb-pick${cur ? " is-on" : ""}`} title={r.ROLE_DESC?.trim() || undefined}>
            <button type="button" className="pb-pick__nm" onClick={() => onSelect(r.ROLE_ID)} aria-pressed={cur}>
              <span>
                <RoleChip roleId={r.ROLE_ID} />
                {r.USE_TP === "N" && <StatusTag kind="block">사용 안 함</StatusTag>}
                <KindChips row={r} />
                <SimChips row={sim?.get(r.ROLE_ID)} />
              </span>
              <small>
                {permCntText(r.PERM_CNT)} · 사람 {fmtNum(r.USER_CNT)}명 · 그룹 {r.GROUP_CNT}개
              </small>
            </button>
            {cur && <span className="pb-pick__go">›</span>}
          </div>
        );
      })}
      {!list.length && <span className="pb-empty-note">찾는 역할이 없습니다.</span>}
    </Panel>
  );
});
