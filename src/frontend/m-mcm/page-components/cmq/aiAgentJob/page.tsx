"use client";

/**
 * aiAgentJob — AI 예약(공통관리 > 맞춤 레포트). 설계 docs/superpowers/specs/2026-12-23-ai-scheduled-tasks-design.md §8.2.
 * 탭: 받은 결과 · 내 예약 · 전체 예약(동작 권한 searchAll 이 있을 때만).
 * 조회 조건·목록·선택은 탭 부품이 가진다. 루트는 상단 단추를 ref 핸들로만 넘긴다(화면 성능 가이드 R12).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { canDoButton, PageLayout, useUserButtonRbac, type PageButton } from "@dk-oasis/shared/layout";
import { Tabs, type TabItem } from "@dk-oasis/shared/tabs";

import { JobPane, type JobPaneHandle, type JobPermissions } from "./JobPane";
import { OPEN_RUN_EVENT } from "./model";
import { ResultPane, type ResultPaneHandle } from "./ResultPane";
import { SCREEN_ID } from "./types";

type TabKey = "results" | "mine" | "all";

const TABS: TabItem[] = [
  { key: "results", label: "받은 결과" },
  { key: "mine", label: "내 예약" },
];
const TABS_ALL: TabItem[] = [...TABS, { key: "all", label: "전체 예약" }];

/** 탭마다 [조회] 가 부르는 서버 동작이 달라 단추의 권한도 다르다. */
const SEARCH_ACTION: Record<TabKey, string> = { results: "resultList", mine: "search", all: "searchAll" };

export default function AiAgentJobPage() {
  const rbac = useUserButtonRbac();
  const [tab, setTab] = useState<TabKey>("results");
  const [busy, setBusy] = useState(false);
  const resultRef = useRef<ResultPaneHandle>(null);
  const jobRef = useRef<JobPaneHandle>(null);

  const permissions = useMemo<JobPermissions>(
    () => ({
      save: canDoButton(rbac, SCREEN_ID, "save"),
      setUse: canDoButton(rbac, SCREEN_ID, "setUse"),
      delete: canDoButton(rbac, SCREEN_ID, "delete"),
      runNow: canDoButton(rbac, SCREEN_ID, "runNow"),
      stopAll: canDoButton(rbac, SCREEN_ID, "stopAll"),
      changeOwner: canDoButton(rbac, SCREEN_ID, "changeOwner"),
    }),
    [rbac],
  );
  const canSeeAll = canDoButton(rbac, SCREEN_ID, "searchAll");

  // 홈 위젯에서 결과를 누르면 다른 탭에 있어도 「받은 결과」 로 돌아온다. 결과를 여는 일은 ResultPane 이 한다.
  useEffect(() => {
    const show = () => setTab("results");
    window.addEventListener(OPEN_RUN_EVENT, show);
    return () => window.removeEventListener(OPEN_RUN_EVENT, show);
  }, []);

  const handleSearch = useCallback(() => (tab === "results" ? resultRef.current?.search() : jobRef.current?.search()), [tab]);

  /** 반복 예약을 등록하면 「내 예약」 에서 주기와 다음 실행을 보인다. */
  const handleRegistered = useCallback(() => setTab("mine"), []);

  const handleNew = useCallback(() => jobRef.current?.create(), []);

  const buttons: PageButton[] = [
    { id: "btn_search", label: "조회", onClick: handleSearch, type: "primary", action: SEARCH_ACTION[tab], disabled: busy },
    ...(tab === "mine" ? [{ id: "btn_new", label: "신규", onClick: handleNew, action: "save", disabled: busy }] : []),
  ];

  return (
    <PageLayout title="AI 예약" breadcrumb="공통관리 > 맞춤 레포트 > AI 예약" screenId={SCREEN_ID} objId={SCREEN_ID} buttons={buttons}>
      <Tabs items={canSeeAll ? TABS_ALL : TABS} activeKey={tab} onChange={(k) => setTab(k as TabKey)} />
      {tab === "results" ? (
        <ResultPane ref={resultRef} canSave={permissions.save} onBusyChange={setBusy} onRegistered={handleRegistered} />
      ) : (
        <JobPane key={tab} ref={jobRef} scope={tab === "all" ? "all" : "mine"} permissions={permissions} onBusyChange={setBusy} />
      )}
    </PageLayout>
  );
}
