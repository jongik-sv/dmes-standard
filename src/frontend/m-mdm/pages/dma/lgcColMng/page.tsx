"use client";

/**
 * lgcColMng — 기존 컬럼 관리. 정본: docs/mdm/screens/lgcColMng/lgcColMng_기능설계서.md, 설계 docs/superpowers/specs/2026-12-21-legacy-column-migration-design.md.
 *
 * 기존 MES·APS 컬럼 목록을 올리고, 설명을 용어로 분해하고, 새 컬럼 사전에 연결한다. 탭 3개:
 * ① 기존 컬럼(이번 단계에서 동작) ② 용어 대상·내용 유추 ③ 컬럼 사전 대응(②·③ 은 배치·단추만, 서버 호출은 다음 단계).
 *
 * 상단 단추는 고른 탭의 단추만 보인다. 단추 `action` 은 기능설계서 §6.2 의 서버 action 이름이다(OBJECT 버튼 권한 = BPMN 분기 이름).
 * 「엑셀 내려받기」 는 서버 동작이 없어 받아 둔 행을 화면에서 내린다. 따로 권한 키를 두지 않고 조회(`search`)와 같이 둔다.
 */
import { useCallback, useMemo, useRef, useState } from "react";

import { canDoButton, useUserButtonRbac, type PageButton } from "@dk-oasis/shared/layout";
import { Badge } from "@dk-oasis/shared/form";
import { Tabs, type TabItem } from "@dk-oasis/shared/tabs";
import { MdmPageLayout } from "@/shell";

import { CandTab } from "./CandTab";
import { loadHeadText, loadLine, procStatBadge, resultCountText } from "./helpers";
import { LegacyTab, type LegacyHead, type LegacyTabHandle } from "./LegacyTab";
import { MapTab } from "./MapTab";
import { HEAD_STATS, PROC_STAT_LABEL } from "./types";

const SCREEN_ID = "lgcColMng";

type TabKey = "legacy" | "cand" | "map";

const TAB_ITEMS: TabItem[] = [
  { key: "legacy", label: "기존 컬럼" },
  { key: "cand", label: "용어 대상·내용 유추" },
  { key: "map", label: "컬럼 사전 대응" },
];

/** 다음 단계 단추 — 탭 ②·③. 서버 호출이 아직 없어 늘 비활성이다. */
function nextPhaseButtons(items: Array<[id: string, label: string, action: string]>): PageButton[] {
  return items.map(([id, label, action]) => ({ id, label, action, onClick: () => {}, disabled: true }));
}

const CAND_BUTTONS = nextPhaseButtons([
  ["btn_search", "조회", "candSearch"],
  ["btn_infer_sel", "선택 유추", "inferStart"],
  ["btn_infer_all", "유추 전 전체", "inferStart"],
  ["btn_infer_stop", "멈춤", "inferStop"],
  ["btn_cand_save", "확인 저장", "candSave"],
  ["btn_cand_accept", "유추 값 그대로 확인", "candSave"],
  ["btn_cand_reg", "등록", "candRegister"],
  ["btn_cand_reg_all", "확인함 일괄 등록", "candRegister"],
  ["btn_cand_hold", "보류", "candHold"],
  ["btn_cand_reject", "반려", "candReject"],
  ["btn_ref_upload", "참고 사전 올리기", "refUpload"],
  ["btn_compound", "추천 찾기", "compoundSuggest"],
  ["btn_compound_add", "합성어 직접 추가", "candSave"],
]);

const MAP_BUTTONS = nextPhaseButtons([
  ["btn_search", "조회", "mapSearch"],
  ["btn_map_link", "사전에 있는 것 일괄 연결", "mapSave"],
  ["btn_map_new", "새 컬럼 일괄 저장", "mapSave"],
  ["btn_group_same", "같은 뜻으로 묶기", "groupSame"],
  ["btn_domain_draft", "도메인 초안 등록", "domainDraft"],
]);

export default function LgcColMngPage() {
  const rbac = useUserButtonRbac(true);
  const [tab, setTab] = useState<TabKey>("legacy");
  const [busy, setBusy] = useState(false);
  const [head, setHead] = useState<LegacyHead | null>(null);
  const [focusWord, setFocusWord] = useState<string | null>(null);
  /** 관련 테이블에서 체크한 행 수 — 보류·제외·되돌리기 단추 활성. */
  const [checkedCnt, setCheckedCnt] = useState(0);
  const legacyRef = useRef<LegacyTabHandle>(null);

  /** 용어 대상 탭으로 — 낱말을 주면 그 낱말을 연다. 빈 글이면 탭만 옮긴다. */
  const openCand = useCallback((word: string) => {
    setFocusWord(word || null);
    setTab("cand");
  }, []);

  // 시안 1 의 단추 줄 순서: 엑셀 올리기 · 설명 다듬기 · 용어 대조 실행 · 숫자 {N} 대체 · 보류 · 제외 · 엑셀 내려받기.
  // [조회]는 화면 표준대로 맨 앞, [타입 파일 올리기]·[경계 제안(LLM)]·[되돌리기]는 기능설계서 단추라 같은 묶음 곁에 둔다.
  // 보류·제외·되돌리기는 관련 테이블에서 체크한 행에 일한다(B-006).
  const noCheck = checkedCnt === 0;
  const legacyButtons = useMemo<PageButton[]>(
    () => [
      { id: "btn_search", label: "조회", type: "primary", action: "search", disabled: busy, onClick: () => legacyRef.current?.search() },
      { id: "btn_upload", label: "엑셀 올리기", action: "upload", disabled: busy, aiPress: "never", onClick: () => legacyRef.current?.pickUpload() },
      { id: "btn_upload_type", label: "타입 파일 올리기", action: "uploadType", disabled: busy, aiPress: "never", onClick: () => legacyRef.current?.pickType() },
      { id: "btn_clean", label: "설명 다듬기", action: "clean", disabled: busy, aiPress: "never", onClick: () => legacyRef.current?.clean() },
      // 경계 제안(LLM)은 BE 가 P2 라 아직 막아 둔다. 화면 쪽 처리(boundaryStart → inferStatus 2초 조회)는 LegacyTab 에 있다.
      { id: "btn_boundary", label: "경계 제안(LLM)", action: "boundaryStart", disabled: true, aiPress: "never", onClick: () => legacyRef.current?.boundary() },
      { id: "btn_split", label: "용어 대조 실행", action: "split", disabled: busy, aiPress: "never", onClick: () => legacyRef.current?.split() },
      // 숫자 {N} 대체는 다음 단계(서버 동작 없음) — 늘 비활성.
      { id: "btn_num_replace", label: "숫자 {N} 대체", action: "numReplace", disabled: true, aiPress: "never", onClick: () => {} },
      { id: "btn_hold", label: "보류", action: "hold", disabled: busy || noCheck, onClick: () => legacyRef.current?.hold() },
      { id: "btn_exclude", label: "제외", action: "exclude", disabled: busy || noCheck, onClick: () => legacyRef.current?.exclude() },
      { id: "btn_release", label: "되돌리기", action: "release", disabled: busy || noCheck, onClick: () => legacyRef.current?.release() },
      { id: "btn_export", label: "엑셀 내려받기", action: "search", disabled: busy, onClick: () => legacyRef.current?.exportList() },
    ],
    [busy, noCheck],
  );

  const buttons = tab === "legacy" ? legacyButtons : tab === "cand" ? CAND_BUTTONS : MAP_BUTTONS;

  const stateCounts = head?.stateCounts as Record<string, number> | undefined;
  const loadText = loadHeadText([loadLine("컬럼 목록", head?.lastLoads.COLUMN ?? null), loadLine("타입", head?.lastLoads.TYPE ?? null)]);
  const resultText = resultCountText(head?.rowStateCounts.ALL, stateCounts?.ALL);

  return (
    <MdmPageLayout group="dma" screenId={SCREEN_ID} title="기존 컬럼 관리" buttons={buttons}>
      {/* A-HEAD — 최근 적재 회차·조회 결과 행 수·상태별 건수(탭 공통) */}
      <div
        data-testid="lgc-head"
        style={{ padding: "var(--spacing-xs) 10px", display: "flex", flexWrap: "wrap", gap: "var(--spacing-sm)", alignItems: "center" }}
      >
        <span style={{ color: "var(--color-text-secondary)" }}>{loadText}</span>
        {resultText ? (
          <span data-testid="lgc-head-result" style={{ fontWeight: 600 }}>
            {resultText}
          </span>
        ) : null}
        {HEAD_STATS.map((s) => (
          <Badge key={s} label={`${PROC_STAT_LABEL[s]} ${(stateCounts?.[s] ?? 0).toLocaleString()}`} tone={procStatBadge(s).tone} />
        ))}
      </div>

      <div style={{ padding: "0 10px" }}>
        <Tabs title="기존 컬럼 관리" items={TAB_ITEMS} activeKey={tab} onChange={(k) => setTab(k as TabKey)} />
      </div>

      {/* 탭 ① 은 숨기기만 하고 내리지 않는다 — 탭을 오가도 조회 결과·진행 중인 작업이 남는다. */}
      <div style={{ display: tab === "legacy" ? "contents" : "none" }}>
        <LegacyTab
          ref={legacyRef}
          onBusyChange={setBusy}
          onHead={setHead}
          onOpenCand={openCand}
          onOpenMap={() => setTab("map")}
          onCheckedChange={setCheckedCnt}
          canEditClean={canDoButton(rbac, SCREEN_ID, "editClean")}
        />
      </div>
      {tab === "cand" ? <CandTab focusWord={focusWord} /> : null}
      {tab === "map" ? <MapTab /> : null}
    </MdmPageLayout>
  );
}
