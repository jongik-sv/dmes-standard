"use client";

/** 사람 칸(시안 colPeople). 찾는 말은 이 칸 안에만 둔다 — 한 글자마다 다른 칸을 다시 그리지 않는다. */
import { memo, useMemo, useState } from "react";
import { IconArrowsExchange, IconPencil, IconUser } from "@tabler/icons-react";
import { Input } from "@dk-oasis/shared/form";
import { COL_SORT_DEFAULT, fmtNum, groupsOfUser, peopleHint, peopleList, periodOf, type BenchIndex } from "./model";
import { localDate } from "./draft";
import { periodChipText, periodEnded, periodSoon, periodStartChipText } from "./roleRules";
import { ColSort, EDIT_BLOCKED_DEFAULT, LegacyIconButton, Panel, PeopleModeToggle, StatusTag, Why, useBench } from "./parts";
import { ToolBtn } from "./ToolBtn";
import { personalGroupsOf, teamSourcesOf } from "./team";

/** 사람의 소속 기간 요약(⑦): 끝나지 않은 기간 소속 중 가장 빠른 종료일 칩, 소속이 전부 끝났으면 dim. 기간 소속이 없으면 둘 다 비다. */
export function memberPeriodSummary(idx: BenchIndex, userId: string, today: string): { chip: string | null; ended: boolean; soon: boolean; startChip: string | null } {
  // 기간은 개인 소속에만 있다. 팀 표준으로 받는 그룹이 있으면 「소속 끝남」이 아니다
  const gs = personalGroupsOf(idx, userId);
  let soonest: string | null = null;
  let endedCnt = 0;
  let nextStart: string | null = null;
  for (const g of gs) {
    const per = periodOf(idx, userId, g);
    const st = per?.start ?? null;
    if (st && st > today && (!nextStart || st < nextStart)) nextStart = st;
    const end = per?.end ?? null;
    if (!end) continue;
    if (periodEnded(end, today)) endedCnt += 1;
    else if (!soonest || end < soonest) soonest = end;
  }
  return { chip: periodChipText(soonest), ended: gs.length > 0 && endedCnt === gs.length && !teamSourcesOf(idx, userId).size, soon: periodSoon(soonest, today), startChip: periodStartChipText(nextStart, today) };
}

const MOVE_LABEL = "고른 사람을 새 팀으로 옮기기(옛 소속에 종료일)";

export const PeopleCol = memo(function PeopleCol({ userId, canEdit, onSelect, onTeamMove, onTeamMode }: {
  userId: string | null;
  canEdit?: boolean;
  onSelect: (userId: string) => void;
  /** 「팀 이동」 — 팀 이동 창을 연다(창은 page 몫). 없으면 버튼 없음. */
  onTeamMove?: () => void;
  /** 「팀」 모드로 바꾼다. 팀 자료가 없으면(옛 서버·읽기 실패) 단추를 그리지 않는다. */
  onTeamMode?: () => void;
}) {
  const { bench, editBlocked } = useBench();
  const today = useMemo(() => localDate(), []);
  // 「팀 이동」은 못 쓸 때도 없애지 않고 흐리게 + 이유(D35)
  const moveWhy = !canEdit ? editBlocked ?? EDIT_BLOCKED_DEFAULT : !userId ? "사람을 먼저 고릅니다" : null;
  const [q, setQ] = useState("");
  const [sort, setSort] = useState(COL_SORT_DEFAULT);
  const { list, found } = useMemo(() => peopleList(bench, userId, q, sort), [bench, userId, q, sort]);
  const note = peopleHint(bench.users.length, found);

  return (
    <Panel
      title="사람"
      icon={<IconUser size={16} stroke={2} />}
      count={fmtNum(bench.users.length)}
      icons={
        <span className="pb-tb pb-tb--people">
          <ColSort label="사람 정렬" value={sort} onChange={setSort} testId="pb-sort-user" />
          {onTeamMove && (
            <Why tip={moveWhy}>
              <ToolBtn icon={<IconArrowsExchange size={14} aria-hidden />} label="팀 이동" tip={MOVE_LABEL} disabled={!!moveWhy} onClick={onTeamMove} />
            </Why>
          )}
          <LegacyIconButton target="user" mode="edit" id={userId} label="고른 사람 편집" icon={<IconPencil size={14} />} disabled={!userId} />
        </span>
      }
      hint={
        <>
          {onTeamMode && bench.teams && <PeopleModeToggle team={false} onChange={(team) => team && onTeamMode()} />}
          <Input value={q} onChange={setQ} placeholder="이름·부서·사번 찾기" aria-label="이름·부서·사번 찾기" autoComplete="off" />
          {note && <span>{note}</span>}
        </>
      }
    >
      {list.map((p) => {
        const on = p.USER_ID === userId;
        const per = memberPeriodSummary(bench, p.USER_ID, today);
        return (
          <div key={p.USER_ID} className={`pb-pick${on ? " is-on" : ""}`} style={per.ended ? { opacity: 0.55 } : undefined}>
            <button type="button" className="pb-pick__nm" onClick={() => onSelect(p.USER_ID)} aria-pressed={on}>
              <span>
                {p.USER_NM}
                {p.USE_TP === "N" && <StatusTag kind="block">사용 안 함</StatusTag>}
                {p.HR_ST === "LEAVE" && <StatusTag kind="block" title="휴직 — 팀 표준 계산에서 빠집니다">휴직</StatusTag>}
                {p.HR_ST === "RETIRED" && <StatusTag kind="block" title="퇴사 — 팀 표준 계산에서 빠집니다">퇴사</StatusTag>}
                {per.startChip && <StatusTag kind="add" title="미래에 시작하는 소속이 있습니다">{per.startChip}</StatusTag>}
                {per.chip && <StatusTag kind={per.soon ? "del" : "mod"} title={per.soon ? "7일 안에 끝나는 소속이 있습니다" : "기간이 있는 소속 중 가장 빠른 종료일"}>{per.soon ? `곧 끝남 ${per.chip}` : per.chip}</StatusTag>}
                {per.ended && <StatusTag kind="block" title="모든 소속이 끝났습니다">소속 끝남</StatusTag>}
              </span>
              <small>
                {p.DEPT_NM ?? "부서 없음"} · 그룹 {groupsOfUser(bench, p.USER_ID).length}개
              </small>
            </button>
            {on && <span className="pb-pick__go">›</span>}
          </div>
        );
      })}
      {!list.length && <span className="pb-empty-note">찾는 사람이 없습니다.</span>}
    </Panel>
  );
});
