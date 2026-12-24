"use client";

/**
 * lgcColMng — 기존 컬럼 관리. 정본: docs/mdm/screens/lgcColMng/lgcColMng_기능설계서.md, 설계 docs/superpowers/specs/2026-12-21-legacy-column-migration-design.md.
 *
 * 기존 MES·APS 컬럼 목록을 올리고, 설명을 용어로 분해하고, 새 컬럼 사전에 연결한다. 탭 3개:
 * ① 기존 컬럼 ② 용어 대상·내용 유추 ③ 등록 대상(담은 컬럼을 한 번에 맵핑).
 *
 * 상단 단추는 탭 ① 의 단추(조회·올리기·다듬기·분해)만 있다. 탭 ① 의 체크 단추(등록 대상·보류·제외·되돌리기·엑셀 내려받기)는 탭 안 상태 탭 줄에,
 * 탭 ②·③ 은 [조회]를 비롯한 단추를 탭 안에 둔다(머리 단추와 겹치지 않게). 단추 `action` 은 기능설계서 §6.2 의 서버 action 이름이다.
 */
import { useCallback, useId, useMemo, useRef, useState } from "react";

import { SearchFoldButton, canDoButton, useUserButtonRbac, type PageButton, type SearchFoldCondition } from "@dk-oasis/shared/layout";
import { Badge } from "@dk-oasis/shared/form";
import { Tabs, type TabItem } from "@dk-oasis/shared/tabs";
import { DetailPopover } from "@dk-oasis/shared/detail-popover";
import { MdmPageLayout } from "@/shell";

import { CandTab } from "./CandTab";
import { loadHeadText, loadLine, procStatBadge, resultCountText, splitButtonLabel } from "./helpers";
import { LegacyTab, type LegacyHead, type LegacyTabHandle } from "./LegacyTab";
import { MapTab } from "./MapTab";
import { HEAD_STATS, PROC_STAT_LABEL, TERM_WAIT_SAVED, termWaitLabel } from "./types";

const SCREEN_ID = "lgcColMng";

type TabKey = "legacy" | "cand" | "map";

// 탭 ③ 의 key 는 처음 이름(map) 그대로 둔다 — 화면 글만 「등록 대상」 으로 바꿨다.
const TAB_ITEMS: TabItem[] = [
  { key: "legacy", label: "기존 컬럼" },
  { key: "cand", label: "용어 대상·내용 유추" },
  { key: "map", label: "등록 대상" },
];

/** 탭 ②·③ 은 머리 단추가 없다(탭 안에 단추가 있다). */
const NO_BUTTONS: PageButton[] = [];

export default function LgcColMngPage() {
  const rbac = useUserButtonRbac(true);
  const [tab, setTab] = useState<TabKey>("legacy");
  const [busy, setBusy] = useState(false);
  const [head, setHead] = useState<LegacyHead | null>(null);
  /** 탭 ① 목록에서 체크한 컬럼명 수 — [용어 대조 실행 n]. */
  const [listChecked, setListChecked] = useState(0);
  /** [용어 대상 탭에서 보기] 로 넘긴 낱말 — 탭 ② 가 그 낱말을 고른 채 연다. */
  const [focusWord, setFocusWord] = useState<string | null>(null);
  const legacyRef = useRef<LegacyTabHandle>(null);
  /** 조회조건은 접힌 채 연다 — 그리드 자리를 넓힌다(2026-12-24). 탭을 오가도 펼친 상태는 그대로다. */
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchConds, setSearchConds] = useState<SearchFoldCondition[]>([]);
  const searchFoldId = useId();

  /** 용어 대상 탭으로 — 낱말을 주면 그 낱말을 연다. 빈 글이면 탭만 옮긴다. */
  const openCand = useCallback((word: string) => {
    setFocusWord(word || null);
    setTab("cand");
  }, []);

  // 머리 단추 순서: 조회 · 엑셀 올리기 · 타입 파일 올리기 · 설명 다듬기 · 경계 제안(LLM) · 용어 대조 실행 · 숫자 {N} 대체.
  // 보류·제외·되돌리기·엑셀 내려받기와 등록 대상 단추는 시안 1-B 대로 탭 ① 의 상태 탭 줄에 있다(LegacyTab).
  const legacyButtons = useMemo<PageButton[]>(
    () => [
      { id: "btn_search", label: "조회", type: "primary", action: "search", disabled: busy, onClick: () => legacyRef.current?.search() },
      { id: "btn_upload", label: "엑셀 올리기", action: "upload", disabled: busy, aiPress: "never", onClick: () => legacyRef.current?.pickUpload() },
      { id: "btn_upload_type", label: "타입 파일 올리기", action: "uploadType", disabled: busy, aiPress: "never", onClick: () => legacyRef.current?.pickType() },
      { id: "btn_clean", label: "설명 다듬기", action: "clean", disabled: busy, aiPress: "never", onClick: () => legacyRef.current?.clean() },
      // 설명 경계 제안(LLM, §7.1 5단계)은 BE 가 없어 다음 단계로 미룬다 — 늘 비활성, 서버를 호출하지 않는다.
      // (inferStart·inferStatus·inferStop 은 탭 ② 용어 대상 유추 전용이다.)
      { id: "btn_boundary", label: "경계 제안(LLM)", action: "boundaryStart", disabled: true, aiPress: "never", onClick: () => {} },
      // 체크한 컬럼명이 있으면 그 행만, 없으면 확인 창 뒤 전체(2026-12-22)
      { id: "btn_split", label: splitButtonLabel(listChecked), action: "split", disabled: busy, aiPress: "never", onClick: () => legacyRef.current?.split() },
      // 숫자 {N} 대체는 다음 단계(서버 동작 없음) — 늘 비활성.
      { id: "btn_num_replace", label: "숫자 {N} 대체", action: "numReplace", disabled: true, aiPress: "never", onClick: () => {} },
    ],
    [busy, listChecked],
  );

  const buttons = tab === "legacy" ? legacyButtons : NO_BUTTONS;

  const stateCounts = head?.stateCounts as Record<string, number> | undefined;
  const loadText = loadHeadText([loadLine("컬럼 목록", head?.lastLoads.COLUMN ?? null), loadLine("타입", head?.lastLoads.TYPE ?? null)]);
  const resultText = resultCountText(head?.rowStateCounts.ALL, stateCounts?.ALL);

  return (
    <MdmPageLayout group="dma" screenId={SCREEN_ID} title="기존 컬럼 관리" buttons={buttons}>
      {/* A-HEAD — 조회 결과 행 수는 탭 줄 오른쪽에, 최근 적재 회차·상태별 건수는 [적재·상태] 를 눌러 본다(2026-12-22 — 자리를 줄인다) */}
      <div style={{ padding: "0 10px", display: "flex", alignItems: "center", gap: "var(--spacing-sm)" }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <Tabs title="기존 컬럼 관리" items={TAB_ITEMS} activeKey={tab} onChange={(k) => setTab(k as TabKey)} />
        </div>
        {tab === "legacy" ? <SearchFoldButton foldId={searchFoldId} open={searchOpen} onToggle={setSearchOpen} conditions={searchConds} /> : null}
        {resultText ? (
          <span data-testid="lgc-head-result" style={{ fontWeight: 600, whiteSpace: "nowrap" }}>
            {resultText}
          </span>
        ) : null}
        <DetailPopover
          title="최근 적재 · 상태별 건수"
          triggerLabel="최근 적재 · 상태별 건수"
          width={560}
          testId="lgc-head"
          content={
            <div style={{ display: "flex", flexDirection: "column", gap: "var(--spacing-sm)" }}>
              <span style={{ color: "var(--color-text-secondary)" }}>{loadText}</span>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "var(--spacing-xs)" }}>
                {HEAD_STATS.map((s) => (
                  <Badge
                    key={s}
                    label={s === "TERM_WAIT" ? termWaitLabel(PROC_STAT_LABEL[s], stateCounts?.[s] ?? 0, stateCounts?.[TERM_WAIT_SAVED]) : `${PROC_STAT_LABEL[s]} ${(stateCounts?.[s] ?? 0).toLocaleString()}`}
                    tone={procStatBadge(s).tone}
                  />
                ))}
              </div>
            </div>
          }
        >
          <span style={{ whiteSpace: "nowrap" }}>적재·상태</span>
        </DetailPopover>
      </div>

      {/* 탭 ① 은 숨기기만 하고 내리지 않는다 — 탭을 오가도 조회 결과·진행 중인 작업이 남는다. */}
      <div style={{ display: tab === "legacy" ? "contents" : "none" }}>
        <LegacyTab
          ref={legacyRef}
          onBusyChange={setBusy}
          onHead={setHead}
          onOpenCand={openCand}
          canEditClean={canDoButton(rbac, SCREEN_ID, "editClean")}
          onListCheckedChange={setListChecked}
          searchOpen={searchOpen}
          searchFoldId={searchFoldId}
          onConditionsChange={setSearchConds}
        />
      </div>
      {tab === "cand" ? <CandTab focusWord={focusWord} /> : null}
      {tab === "map" ? <MapTab /> : null}
    </MdmPageLayout>
  );
}
