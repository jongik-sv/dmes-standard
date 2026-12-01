"use client";

/**
 * 역할 칸 — 사람 기준(시안 colRoles: 고른 그룹에 든 역할)과 역할 기준(시안 colRoleAll: 모든 역할에서 고름).
 * 찾는 말(ROLE_ID·ROLE_NM)과 정렬(ID·이름, 오름·내림)은 칸 안에만 둔다 — 다른 칸을 다시 그리지 않는다.
 * 고른 역할은 맨 위로 올리지 않고 정렬된 자리에 둔다(찾기로 걸러져도 목록에 남는다).
 */
import { memo, useMemo, useState, type ReactNode } from "react";
import { IconArrowsDiff, IconPencil, IconPlus } from "@tabler/icons-react";
import { Button, Checkbox, Input } from "@dk-oasis/shared/form";
import { COL_SORT_DEFAULT, fmtNum, foundHint, permCntText, pickList, rolesOfGroup, sortRows } from "./model";
import { ColSort, LegacyIconButton, OffEye, Panel, RoleChip, StatusTag, useBench } from "./parts";
import { linkDiffKind } from "./draft";
import { PERM_SYSADMIN_ROLE_ID, type BenchRoleRow } from "./types";
import { roleSimChips, useRoleSim, type RoleSimRow } from "./ObjRolesPanel";

const SYS_LOCK = "시스템 관리자(SYSADMIN) 역할을 그룹에 넣고 빼는 일은 SYSADMIN 사용자만 합니다";
const FIND_LABEL = "역할 이름·ROLE_ID 찾기";

/** 역할 칸 칩(동일 역할 / 유사 n% / 폴더 N곳). 자료 = searchRoleSimilar(지연). */
function SimChips({ row }: { row: RoleSimRow | undefined }) {
  const { bench } = useBench();
  return (
    <>
      {roleSimChips(row, (id) => bench.roleById.get(id)?.ROLE_NM ?? id).map((c) => (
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

/** 역할 종류 칩(추가 역할 A)·새 역할 칩(초안에만 있음). 기본 역할(B)은 칩이 없다. */
const KindChips = memo(function KindChips({ row }: { row: BenchRoleRow }) {
  return (
    <>
      {row.isNew && (
        <StatusTag kind="add" title="초안에서 새로 만든 역할(적용하면 만들어집니다)">
          새
        </StatusTag>
      )}
      {row.ROLE_KIND_TP === "A" && (
        <StatusTag kind="mod" title={row.ROLE_DESC ? `추가 역할 — ${row.ROLE_DESC}` : "더한 화면만 가진 추가 역할"}>
          추가
        </StatusTag>
      )}
      {row.ROLE_KIND_TP === "B" && (
        <span className="pb-st" title={row.ROLE_DESC ? `기본 역할 — ${row.ROLE_DESC}` : "기본 역할"}>
          기본
        </span>
      )}
    </>
  );
});

const EDIT_LABEL = "고른 역할 편집(이름·설명·종류·예외 사유, 초안에 담김)";
const ADD_LABEL = "역할 추가(초안에 담김)";
const CMP_LABEL = "고른 역할을 비슷한 역할과 비교";

function RoleIcons({ roleId, sortBtn, onCompare, onAddRole, onEditRole }: { roleId: string | null; sortBtn?: ReactNode; onCompare?: (roleId: string) => void; onAddRole?: () => void; onEditRole?: (roleId: string) => void }) {
  const sys = roleId === PERM_SYSADMIN_ROLE_ID;
  return (
    <>
      {sortBtn}
      {onCompare && (
        <Button
          size="mini"
          ariaLabel={CMP_LABEL}
          title={sys ? "시스템 관리자 역할은 비교하지 않습니다" : CMP_LABEL}
          disabled={!roleId || sys}
          onClick={() => roleId && onCompare(roleId)}
        >
          <IconArrowsDiff size={14} />
        </Button>
      )}
      {/* 편집·추가 = 작업대 창(초안). 편집 권한이 없으면 원래 프로그램(역할 관리) 링크를 둔다 */}
      {onEditRole ? (
        <Button size="mini" ariaLabel={EDIT_LABEL} title={sys ? "시스템 관리자 역할은 고치지 않습니다" : EDIT_LABEL} disabled={!roleId || sys} onClick={() => roleId && onEditRole(roleId)}>
          <IconPencil size={14} />
        </Button>
      ) : (
        <LegacyIconButton target="role" mode="edit" id={roleId} label="고른 역할 편집" icon={<IconPencil size={14} />} disabled={!roleId} />
      )}
      {onAddRole ? (
        <Button size="mini" ariaLabel={ADD_LABEL} title={ADD_LABEL} onClick={onAddRole}>
          <IconPlus size={14} />
        </Button>
      ) : (
        <LegacyIconButton target="role" mode="new" label="역할 추가" icon={<IconPlus size={14} />} />
      )}
    </>
  );
}

export const RoleCol = memo(function RoleCol({ groupId, roleId, canEdit, onSelect, onToggleGroupRole, onCompare, onAddRole, onEditRole, off, onToggleOff }: {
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
  /** 사람 기준 미리보기에서 끈 역할(눈 아이콘). 없으면 눈 아이콘을 그리지 않는다. */
  off?: ReadonlySet<string>;
  onToggleOff?: (roleId: string) => void;
}) {
  const { bench, base, isSysadmin } = useBench();
  const sim = useRoleSim(base);
  const inGroup = rolesOfGroup(bench, groupId);
  const wasIn = rolesOfGroup(base, groupId);
  const gname = groupId ? bench.groupById.get(groupId)?.ROLE_GROUP_NM ?? groupId : "";
  const { list, note, input, sortBtn } = useRoleFind(bench.roles, roleId);

  return (
    <Panel
      title="역할"
      count={bench.roles.length}
      icons={<RoleIcons roleId={roleId} sortBtn={groupId ? sortBtn : undefined} onCompare={onCompare} onAddRole={canEdit ? onAddRole : undefined} onEditRole={canEdit ? onEditRole : undefined} />}
      hint={
        groupId ? (
          <>
            {input}
            {note && <span>{note}</span>}
            <span>
              체크 = <b>「{gname}」</b>에 든 역할. 체크된 역할만 눌러 고릅니다.
            </span>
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
          const sysLock = !isSysadmin && r.ROLE_ID === PERM_SYSADMIN_ROLE_ID;
          return (
            <div key={r.ROLE_ID} className={`pb-pick${cur ? " is-on" : ""}${on && off?.has(r.ROLE_ID) ? " is-offv" : ""}`} title={r.ROLE_DESC?.trim() || undefined}>
              <span title={canEdit && sysLock ? SYS_LOCK : undefined}>
                <Checkbox
                  checked={on}
                  disabled={!canEdit || sysLock}
                  aria-label={`${r.ROLE_NM}을(를) 그룹에 넣기`}
                  onChange={(v) => onToggleGroupRole(r.ROLE_ID, v)}
                />
              </span>
              <button type="button" className="pb-pick__nm" disabled={!on} onClick={() => onSelect(r.ROLE_ID)} aria-pressed={cur}>
                <span>
                  <RoleChip roleId={r.ROLE_ID} />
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
              {on && onToggleOff && <OffEye off={!!off?.has(r.ROLE_ID)} name={r.ROLE_NM} onToggle={() => onToggleOff(r.ROLE_ID)} />}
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
  const { bench, base } = useBench();
  const sim = useRoleSim(base);
  const { list, note, input, sortBtn } = useRoleFind(bench.roles, roleId);

  return (
    <Panel
      title="역할"
      count={bench.roles.length}
      icons={<RoleIcons roleId={roleId} sortBtn={sortBtn} onCompare={onCompare} onAddRole={canEdit ? onAddRole : undefined} onEditRole={canEdit ? onEditRole : undefined} />}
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
