"use client";

/**
 * 작업대 「팀」 모드의 자료(4단계) — 모든 팀(searchTeams)과 팀 표준(searchTeamStd)을 읽어 작업대 색인에 얹는다.
 * searchUserTeams 는 읽은 사람의 팀만 주므로, 읽은 사람이 없는 팀의 현재 팀 표준은 여기서 읽는다(안 읽으면 체크가 모두 비어 보인다).
 */
import { useEffect, useMemo, useRef, useState } from "react";
import type { DraftMap } from "./draft";
import type { BenchIndex } from "./model";
import { deptCodes, indexTeams } from "./team";
import type { PermBenchApi, PermChangeRow, TeamListRow, TeamStdRow } from "./types";

/** 팀 하나의 현재 팀 표준 + 넣을 수 없는 그룹. */
export interface TeamStd {
  groups: string[];
  blocked: ReadonlySet<string>;
}

export const toTeamStd = (rows: readonly TeamStdRow[]): TeamStd => ({
  groups: rows.filter((r) => r.SELECTED_YN === "Y").map((r) => r.ROLE_GROUP_ID),
  blocked: new Set(rows.filter((r) => !!r.DISABLED_RSN).map((r) => r.ROLE_GROUP_ID)),
});

/** 읽은 팀 이름·팀 표준을 색인에 얹는다. draft 를 주면 그 팀의 DEPT_GRP 초안까지 얹는다(화면 값). */
export function withTeamStd(idx: BenchIndex, list: readonly TeamListRow[], stds: ReadonlyMap<string, TeamStd>, draft?: Iterable<PermChangeRow>): BenchIndex {
  if (!list.length && !stds.size) return idx;
  const teams = idx.teams ?? indexTeams([], []);
  const deptNames = new Map(teams.deptNames);
  for (const r of list) if (r.DEPT_NM) deptNames.set(r.DEPT_CD, r.DEPT_NM);
  const deptGroups = new Map(teams.deptGroups);
  for (const [cd, std] of stds) {
    let groups = std.groups;
    for (const c of draft ?? []) {
      if (c.TP !== "DEPT_GRP" || c.KEY1 !== cd) continue;
      groups = groups.filter((g) => g !== c.KEY2);
      if (c.OP !== "DEL") groups = [...groups, c.KEY2];
    }
    deptGroups.set(cd, groups);
  }
  return { ...idx, teams: { ...teams, deptNames, deptGroups } };
}

const EMPTY_LIST: readonly TeamListRow[] = [];
const EMPTY_STDS: ReadonlyMap<string, TeamStd> = new Map();

export interface TeamListData {
  list: readonly TeamListRow[];
  /** 팀 목록을 읽지 못했다 — 읽은 사람의 팀만 보인다. */
  listFailed: boolean;
  stds: ReadonlyMap<string, TeamStd>;
  /** 고른 팀. 고른 적이 없거나 목록에 없으면 첫 팀. */
  teamCd: string | null;
}

/**
 * enabled = 팀 모드. epoch = 작업대 현재 값 색인(다시 읽으면 바뀐다 → 처음부터 다시 읽는다).
 * 팀 표준은 고른 팀 + 초안에 DEPT_GRP 가 있는 팀만 읽는다.
 */
export function useTeamList(api: PermBenchApi, enabled: boolean, epoch: BenchIndex | null, selected: string | null, draft: DraftMap): TeamListData {
  const [listState, setList] = useState<{ epoch: object | null; list: readonly TeamListRow[]; failed: boolean }>({ epoch: null, list: EMPTY_LIST, failed: false });
  const [stdState, setStds] = useState<{ epoch: object | null; stds: ReadonlyMap<string, TeamStd> }>({ epoch: null, stds: EMPTY_STDS });
  const asked = useRef<{ list: object | null; epoch: object | null; stds: Set<string> }>({ list: null, epoch: null, stds: new Set() });
  const list = listState.epoch === epoch ? listState.list : EMPTY_LIST;
  const listFailed = listState.epoch === epoch && listState.failed;
  const stds = stdState.epoch === epoch ? stdState.stds : EMPTY_STDS;
  const codes = useMemo(() => (list.length ? list.map((r) => r.DEPT_CD) : epoch ? deptCodes(epoch) : []), [list, epoch]);
  const teamCd = selected && codes.includes(selected) ? selected : codes[0] ?? null;
  const wanted = new Set<string>(enabled && teamCd ? [teamCd] : []);
  for (const c of draft.values()) if (c.TP === "DEPT_GRP") wanted.add(c.KEY1);
  const wantedKey = [...wanted].join(",");

  useEffect(() => {
    if (!enabled || !epoch || asked.current.list === epoch) return;
    asked.current.list = epoch;
    api.searchTeams().then(
      (r) => asked.current.list === epoch && setList({ epoch, list: r.teams, failed: false }),
      () => asked.current.list === epoch && setList({ epoch, list: EMPTY_LIST, failed: true }),
    );
  }, [api, enabled, epoch]);

  useEffect(() => {
    if (!epoch || !wantedKey) return;
    if (asked.current.epoch !== epoch) asked.current = { ...asked.current, epoch, stds: new Set() };
    for (const cd of wantedKey.split(",")) {
      if (asked.current.stds.has(cd)) continue;
      asked.current.stds.add(cd);
      api.searchTeamStd({ deptCd: cd }).then(
        (r) => {
          if (asked.current.epoch !== epoch) return;
          setStds((p) => ({ epoch, stds: new Map(p.epoch === epoch ? p.stds : []).set(cd, toTeamStd(r.stdGroups)) }));
        },
        // 읽지 못한 팀은 stds 에 없다 — 화면이 작업대 색인에 없는 팀의 체크를 잠근다. 다시 고르면 다시 읽는다
        () => asked.current.epoch === epoch && asked.current.stds.delete(cd),
      );
    }
  }, [api, epoch, wantedKey]);

  return useMemo(() => ({ list, listFailed, stds, teamCd }), [list, listFailed, stds, teamCd]);
}
