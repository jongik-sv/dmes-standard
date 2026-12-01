"use client";

/**
 * commTeamStdMng — 팀 기본 권한. 팀마다 팀 표준 역할 그룹을 골라 바로 저장하고, 소속과 인사 발령 반영 내역은 읽기만 한다.
 * 설계: docs/mcm/design/commTeamStdMng/, 시안: docs/perm-bench/role-copy-dedup/perm-mng-screen.html 「팀 기본 권한」 탭.
 */
import { useCallback, useMemo, useState } from "react";
import { ContentBody, ContentPanel, PageLayout, SearchArea, SearchField } from "@dk-oasis/shared/layout";
import { Button } from "@dk-oasis/shared/form";
import { Tabs } from "@dk-oasis/shared/tabs";
import { canDoButton, useUserButtonRbac } from "@dk-oasis/shared/portal-shell";
import { SCREEN_ID } from "./api";
import { HrTab } from "./HrTab";
import { MemberTab } from "./MemberTab";
import { candidateGroups, teamMemberCount } from "./model";
import { SaveModal } from "./SaveModal";
import { StdPanel } from "./StdPanel";
import { TEAM_STD_CSS, TEAM_STD_STYLE_HREF } from "./styles";
import { TeamList } from "./TeamList";
import type { TeamStFilter, TeamSummaryRow } from "./types";
import { EMPTY_FILTERS, openUserScreen, useTeamStd, type BottomTab, type TeamFilters } from "./useTeamStd";
import { localDate } from "../commPermBench/draft";

const ST_OPTIONS = [
  { value: "all", label: "전체" },
  { value: "todo", label: "할 일 있음" },
  { value: "nobase", label: "팀 표준 없음" },
  { value: "dup", label: "겹치는 개인 소속 있음" },
  { value: "nomaster", label: "부서 기준 정보에 없음" },
];

function SummaryText({ s }: { s: TeamSummaryRow }) {
  return (
    <span>
      팀 표준 없는 팀 <b>{s.NOBASE_TEAM_CNT}</b>곳(소속 {s.NOBASE_MEMBER_CNT}명) · 팀 표준과 겹치는 개인 소속 <b>{s.DUP_CNT}</b>건 · 이전 팀 7일 안에 끝남{" "}
      <b>{s.PREV_SOON_CNT}</b>명 · 부서 기준 정보에 없는 코드 <b>{s.NOMASTER_CNT}</b>곳(ERP 확인){" "}
      <span className="tsm-faint">· 최근 7일 인사 발령 {s.RECENT_HR_CNT}건 반영함</span>
    </span>
  );
}

export default function CommTeamStdMngPage() {
  const st = useTeamStd();
  const rbac = useUserButtonRbac();
  const canSave = canDoButton(rbac, SCREEN_ID, "saveTeamStd");
  const canClean = canSave && canDoButton(rbac, "commPermBench", "loadDraft") && canDoButton(rbac, "commPermBench", "saveDraft");
  const [filters, setFilters] = useState<TeamFilters>(EMPTY_FILTERS);
  const [today] = useState(() => localDate());
  const setFilter = (key: keyof TeamFilters, value: string) => setFilters((p) => ({ ...p, [key]: value }) as TeamFilters);

  const { search, groups, members, change, add, tab } = st;
  const candidates = useMemo(
    () => candidateGroups(members, groups).filter((c) => !change.add.includes(c.groupId)),
    [members, groups, change],
  );
  const fillCandidates = useCallback(() => candidates.forEach((c) => add(c.groupId)), [candidates, add]);

  const reset = () => {
    setFilters(EMPTY_FILTERS);
    void search(EMPTY_FILTERS);
  };
  const onlyTodo = () => {
    const next: TeamFilters = { ...filters, st: "todo" };
    setFilters(next);
    void search(next);
  };

  const tabItems = useMemo(
    () => [
      { key: "mem", label: `소속 (${members.length})` },
      { key: "hr", label: "인사 발령 반영 내역" },
    ],
    [members.length],
  );
  const busy = st.listBusy || st.previewing || st.saving;
  const memberCnt = st.team ? teamMemberCount(st.team) : 0;

  return (
    <PageLayout
      title="팀 기본 권한"
      breadcrumb="공통관리 > 시스템관리 > 팀 기본 권한"
      screenId={SCREEN_ID}
      objId={SCREEN_ID}
      buttons={[
        { id: "btn_search", label: "조회", onClick: () => void search(filters), type: "primary", action: "searchTeams", emitSearch: true, disabled: busy },
        { id: "btn_reset", label: "초기화", onClick: reset, action: "searchTeams", disabled: busy },
        { id: "btn_save", label: "저장", onClick: () => void st.openSave(), type: "save", action: "saveTeamStd", disabled: busy },
      ]}
    >
      <style href={TEAM_STD_STYLE_HREF} precedence="default">
        {TEAM_STD_CSS}
      </style>
      <SearchArea onSearch={() => void search(filters)} autoSearch>
        <SearchField label="팀 코드" defaultKey="deptCd" value={filters.code} onChange={(v) => setFilter("code", v)} />
        <SearchField label="팀명" defaultKey="deptNm" value={filters.name} onChange={(v) => setFilter("name", v)} />
        <SearchField label="상태" defaultKey="st" type="select" options={ST_OPTIONS} value={filters.st} onChange={(v) => setFilter("st", v as TeamStFilter)} />
      </SearchArea>

      <div className="tsm-strip" aria-label="할 일">
        <strong>할 일</strong>
        {st.summary && <SummaryText s={st.summary} />}
        <span className="tsm-strip__sp" />
        {st.pending.size > 0 && <span className="tsm-loss">저장 안 한 변경: 팀 {st.pending.size}곳</span>}
        <Button onClick={st.showHr}>인사 발령 반영 내역</Button>
        <Button onClick={onlyTodo} disabled={busy}>할 일 있는 팀만</Button>
      </div>

      <ContentBody root direction="column" resizable storageKey="mcm.csa.commTeamStdMng">
        <ContentBody resizable storageKey="mcm.csa.commTeamStdMng.top">
          <ContentPanel>
            <TeamList teams={st.visibleTeams} pending={st.pending} selected={st.selected} busy={st.listBusy} onSelect={st.setSelected} />
          </ContentPanel>
          <ContentPanel width="40%" scrollY>
            <StdPanel
              key={st.selected}
              team={st.team}
              memberCnt={memberCnt}
              groups={groups}
              change={change}
              candidates={candidates}
              loading={st.stdLoading}
              canSave={canSave}
              onAdd={add}
              onRemove={st.remove}
              onUseCandidates={fillCandidates}
              onOpenUsers={openUserScreen}
            />
          </ContentPanel>
        </ContentBody>
        <ContentPanel height="40%">
          <Tabs items={tabItems} activeKey={tab} onChange={(k) => st.setTab(k as BottomTab)} />
          {tab === "mem" ? (
            <MemberTab members={members} today={today} busy={st.memLoading || st.cleaning} canClean={canClean} onClean={st.cleanup} />
          ) : (
            <HrTab rows={st.hrRows} scope={st.hrScope} busy={st.hrBusy} onScope={st.setHrScope} />
          )}
        </ContentPanel>
      </ContentBody>

      {st.saveState && (
        <SaveModal
          items={st.saveState.items}
          failures={st.saveState.failures}
          saving={st.saving}
          onClose={st.closeSave}
          onExecute={(memo, checked) => void st.executeSave(memo, checked)}
        />
      )}
    </PageLayout>
  );
}
