"use client";

/**
 * 작업대 「팀」 모드의 팀 칸(4단계, 시안 renderBench 팀). 팀 = commTeamStdMng searchTeams 의 모든 팀.
 * 읽지 못하면 읽은 사람의 팀 + 팀 표준이 있는 팀만 보인다.
 */
import { memo, useMemo, useState } from "react";
import { IconUsers } from "@tabler/icons-react";
import { Input } from "@dk-oasis/shared/form";
import { fmtNum } from "./model";
import type { TeamListRow } from "./types";
import { Panel, PeopleModeToggle, StatusTag, useBench } from "./parts";
import { deptCodes, deptName, teamMembersOf } from "./team";

export const TeamListCol = memo(function TeamListCol({ teamCd, rows, failed, onSelect, onPeopleMode }: {
  teamCd: string | null;
  rows: readonly TeamListRow[];
  failed: boolean;
  onSelect: (deptCd: string) => void;
  onPeopleMode: () => void;
}) {
  const { bench, base } = useBench();
  const [q, setQ] = useState("");
  const byCd = useMemo(() => new Map(rows.map((r) => [r.DEPT_CD, r])), [rows]);
  const codes = useMemo(() => (rows.length ? rows.map((r) => r.DEPT_CD) : deptCodes(base)), [base, rows]);
  // 팀마다 사람 전부를 훑으므로 찾는 말 한 글자마다 다시 세지 않는다
  const memberCnt = useMemo(() => new Map(codes.map((cd) => [cd, teamMembersOf(base, cd).length])), [base, codes]);
  const word = q.trim().toLowerCase();
  const list = word ? codes.filter((cd) => `${cd} ${deptName(base, cd)}`.toLowerCase().includes(word) || cd === teamCd) : codes;
  return (
    <Panel
      title="팀"
      icon={<IconUsers size={16} stroke={2} />}
      count={fmtNum(codes.length)}
      hint={
        <>
          <PeopleModeToggle team onChange={(team) => !team && onPeopleMode()} />
          <Input value={q} onChange={setQ} placeholder="팀 이름·코드 찾기" aria-label="팀 이름·코드 찾기" autoComplete="off" />
          {failed && <span role="alert">팀 목록을 읽지 못해 읽은 사람의 팀만 보입니다</span>}
        </>
      }
    >
      {list.map((cd) => {
        const on = cd === teamCd;
        const std = bench.teams?.deptGroups.get(cd) ?? [];
        const cur = base.teams?.deptGroups.get(cd) ?? [];
        const row = byCd.get(cd);
        // 팀 표준을 아직 읽지 않은 팀은 목록 조회의 수를 보인다
        const known = base.teams?.deptGroups.has(cd) || bench.teams?.deptGroups.has(cd);
        const stdCnt = known || !row ? std.length : row.STD_GRP_CNT;
        const members = row ? row.MAIN_CNT + row.SUB_CNT + row.PREV_CNT : memberCnt.get(cd) ?? 0;
        const changed = std.length !== cur.length || std.some((g) => !cur.includes(g));
        return (
          <div key={cd} className={`pb-pick${on ? " is-on" : ""}`}>
            <button type="button" className="pb-pick__nm" onClick={() => onSelect(cd)} aria-pressed={on}>
              <span>
                {deptName(base, cd)}
                {!stdCnt && <StatusTag kind="mod">팀 표준 없음</StatusTag>}
                {changed && <StatusTag kind="add">초안</StatusTag>}
              </span>
              <small>
                팀 표준 {stdCnt}개 · 소속 {fmtNum(members)}명
              </small>
            </button>
            {on && <span className="pb-pick__go">›</span>}
          </div>
        );
      })}
      {!list.length && <span className="pb-empty-note">찾는 팀이 없습니다.</span>}
    </Panel>
  );
});
