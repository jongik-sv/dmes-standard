"use client";

/** 사람 칸(시안 colPeople). 찾는 말은 이 칸 안에만 둔다 — 한 글자마다 다른 칸을 다시 그리지 않는다. */
import { memo, useMemo, useState } from "react";
import { IconArrowsExchange, IconPencil, IconPlus } from "@tabler/icons-react";
import { Button, Input } from "@dk-oasis/shared/form";
import { COL_SORT_DEFAULT, fmtNum, groupsOfUser, peopleHint, peopleList, periodOf, type BenchIndex } from "./model";
import { localDate } from "./draft";
import { periodChipText, periodEnded, periodSoon, periodStartChipText } from "./roleRules";
import { ColSort, LegacyIconButton, Panel, StatusTag, useBench } from "./parts";

/** 사람의 소속 기간 요약(⑦): 끝나지 않은 기간 소속 중 가장 빠른 종료일 칩, 소속이 전부 끝났으면 dim. 기간 소속이 없으면 둘 다 비다. */
export function memberPeriodSummary(idx: BenchIndex, userId: string, today: string): { chip: string | null; ended: boolean; soon: boolean; startChip: string | null } {
  const gs = groupsOfUser(idx, userId);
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
  return { chip: periodChipText(soonest), ended: gs.length > 0 && endedCnt === gs.length, soon: periodSoon(soonest, today), startChip: periodStartChipText(nextStart, today) };
}

const MOVE_LABEL = "고른 사람을 새 팀으로 옮기기(옛 소속에 종료일)";

export const PeopleCol = memo(function PeopleCol({ userId, canEdit, onSelect, onTeamMove }: {
  userId: string | null;
  canEdit?: boolean;
  onSelect: (userId: string) => void;
  /** 「팀 이동」 — 팀 이동 창을 연다(창은 page 몫). 없으면 버튼 없음. */
  onTeamMove?: () => void;
}) {
  const { bench } = useBench();
  const today = useMemo(() => localDate(), []);
  const [q, setQ] = useState("");
  const [sort, setSort] = useState(COL_SORT_DEFAULT);
  const { list, found } = useMemo(() => peopleList(bench, userId, q, sort), [bench, userId, q, sort]);
  const note = peopleHint(bench.users.length, found);

  return (
    <Panel
      title="사람"
      count={fmtNum(bench.users.length)}
      icons={
        <>
          <ColSort label="사람 정렬" value={sort} onChange={setSort} testId="pb-sort-user" />
          {onTeamMove && canEdit && (
            <Button size="mini" ariaLabel={MOVE_LABEL} title={MOVE_LABEL} disabled={!userId} onClick={onTeamMove}>
              <IconArrowsExchange size={14} />
            </Button>
          )}
          <LegacyIconButton target="user" mode="edit" id={userId} label="고른 사람 편집" icon={<IconPencil size={14} />} disabled={!userId} />
          <LegacyIconButton target="user" mode="new" label="사용자 추가" icon={<IconPlus size={14} />} />
        </>
      }
      hint={
        <>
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
