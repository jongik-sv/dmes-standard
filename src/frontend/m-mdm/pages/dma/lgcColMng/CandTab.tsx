"use client";

/**
 * 탭 ② 용어 대상·내용 유추(기능설계서 §4, 설계 §8). 배치는 시안 `TermMatch` 를 따른다.
 * 위에서부터 목표 머리(§4.1 머리) → 진행 순서 ①~⑤ → 상태 탭·실행 단추 → [용어 대상 목록 | 대상 상세] → 추천 합성어(A-COMP).
 *
 * 서버 동작(`candSearch`·`inferStart`·`candSave` 등)은 P2 에서 붙인다. 지금은 API 를 부르지 않고, 그리드는 비어 있고,
 * 단추는 모두 막혀 「다음 단계에서 열립니다」 툴팁을 단다. 시안의 아래쪽 설계 메모(분해 순서·참고 사전 대조·LLM 입력·출력·상태 설명)는 화면에 두지 않는다.
 */
import { memo, useMemo, useState } from "react";

import { ContentBody, ContentPanel, PanelFrame } from "@dk-oasis/shared/layout";
import { AgDataGrid, GridPanel, type GridColumn } from "@dk-oasis/shared/grid";
import { Badge, NoticeBox, ProgressBar } from "@dk-oasis/shared/form";
import { CardFrame, CardGroup, MutedText } from "@dk-oasis/shared/card";
import { Tabs, type TabItem } from "@dk-oasis/shared/tabs";
import { uiCols } from "@/ui-meta";

import { CandDetail } from "./CandDetail";
import { NextPhaseButton } from "./CandParts";
import {
  CAND_PROGRESS_LEGEND,
  CAND_STAT_BADGE,
  CAND_STEPS,
  CAND_TAB_KEYS,
  CAND_TAB_LABEL,
  type CandCounts,
  type CandDetailView,
  type CandGoal,
  type CandTabKey,
  type KureRow,
} from "./CandTypes";

/** A-CAND 용어 대상 목록(G-101~G-108). 폭 비율은 시안 열 폭을 따른다. */
const CAND_COLUMNS: GridColumn[] = uiCols([
  { key: "word", header: "낱말", width: 9, minWidth: 80 },
  { key: "srcKind", header: "출처", width: 8, minWidth: 70 },
  { key: "srcText", header: "걸린 설명·행", width: 10, minWidth: 90 },
  { key: "candStat", header: "상태", width: 11, minWidth: 80, align: "center" },
  { key: "action", header: "조치", width: 12, minWidth: 80 },
  { key: "aiResult", header: "유추 결과", width: 21, minWidth: 140 },
  { key: "confidence", header: "신뢰도", width: 9, minWidth: 60, align: "center" },
  { key: "checks", header: "검사", width: 20, minWidth: 120 },
], []);

/** A-COMP 추천 합성어(G-201~G-205). */
const COMP_COLUMNS: GridColumn[] = uiCols([
  { key: "word", header: "낱말", width: 9, minWidth: 80 },
  { key: "current", header: "지금 분해", width: 17, minWidth: 120 },
  { key: "legacyGroup", header: "기존 컬럼명 묶음", width: 20, minWidth: 140 },
  { key: "suggest", header: "추천 합성어", width: 22, minWidth: 140 },
  { key: "reSplit", header: "등록하면", width: 32, minWidth: 160 },
], []);

const EMPTY: Record<string, unknown>[] = [];
const NO_KURE: KureRow[] = [];
/** 서버가 없어 건수·머리 값은 비어 있다. P2 에서 `candSearch` 응답으로 채운다. */
const NO_COUNTS: CandCounts = {};
const NO_GOAL: CandGoal = {};

const PAD = { padding: "0 10px", display: "flex", flexDirection: "column", gap: "var(--spacing-xs)" } as const;
const ROW = { display: "flex", flexWrap: "wrap", gap: "var(--spacing-sm)", alignItems: "center" } as const;
const GOAL_BODY = { display: "flex", flexDirection: "column", gap: "var(--spacing-xs)", padding: "var(--spacing-xs) var(--spacing-sm)" } as const;

const num = (v: number | null | undefined) => (typeof v === "number" ? v.toLocaleString() : "—");

function goalText(g: CandGoal): string {
  return `지금 ${num(g.round)}회차 · 남은 한글 모르는 낱말 ${num(g.unknownLeft)} / ${num(g.unknownTotal)} · 분해 안 끝난 설명 ${num(g.descLeft)} / ${num(g.descTotal)}`;
}

function statusTabs(counts: CandCounts): TabItem[] {
  return CAND_TAB_KEYS.map((k) => ({ key: k, label: `${CAND_TAB_LABEL[k]} ${(counts[k] ?? 0).toLocaleString()}` }));
}

export interface CandTabProps {
  /** 탭 ① 의 분해 칩에서 넘어온 낱말. */
  focusWord: string | null;
}

export const CandTab = memo(function CandTab({ focusWord }: CandTabProps) {
  const [tab, setTab] = useState<CandTabKey>("ALL");
  const counts = NO_COUNTS;
  const goal = NO_GOAL;
  const detail: CandDetailView | null = null;
  const tabs = useMemo(() => statusTabs(counts), [counts]);

  const total = counts.ALL ?? 0;
  const registered = counts.REGISTERED ?? 0;

  return (
    <>
      <div style={PAD}>
        <NoticeBox tone="primary" testId="lgc-cand-next-phase">
          용어 대상 탭은 다음 단계에서 엽니다. 지금은 화면 배치만 보입니다.
          {focusWord ? ` 고른 낱말: 「${focusWord}」` : ""}
        </NoticeBox>

        {/* 머리(§4.1) — 목표·회차·남은 낱말·분해 안 끝난 설명, 상태별 막대 */}
        <PanelFrame
          testId="lgc-cand-goal"
          fill={false}
          title="목표: 모르는 낱말 0 → 모든 기존 컬럼 등록"
          right={<NextPhaseButton label="다시 분해(전체)" size="sm" />}
        >
          <div style={GOAL_BODY}>
            <span data-testid="lgc-cand-goal-text">{goalText(goal)}</span>
            <ProgressBar status="idle" hideWhenIdle={false} value={total > 0 ? (registered / total) * 100 : 0} showPercent={false} label="" />
            <div style={ROW}>
              {CAND_PROGRESS_LEGEND.map((l) => (
                <Badge
                  key={l.label}
                  tone={CAND_STAT_BADGE[l.stats[0]].tone}
                  variant={CAND_STAT_BADGE[l.stats[0]].variant}
                  label={`${l.label} ${l.stats.reduce((s, k) => s + (counts[k] ?? 0), 0).toLocaleString()}`}
                />
              ))}
            </div>
          </div>
        </PanelFrame>

        {/* 진행 순서 ①~⑤ */}
        <CardGroup id="lgc-cand-steps" title="진행 순서" columns={5}>
          {CAND_STEPS.map((s) => (
            <CardFrame key={s.title} title={s.title}>
              {s.body}
            </CardFrame>
          ))}
        </CardGroup>

        {/* 상태 탭 + 실행 단추(B-101·B-104) */}
        <div style={{ ...ROW, justifyContent: "space-between" }}>
          <Tabs title="용어 대상 상태" items={tabs} activeKey={tab} onChange={(k) => setTab(k as CandTabKey)} />
          <div style={ROW} data-testid="lgc-cand-run-buttons">
            <NextPhaseButton label="선택 유추 실행" />
            <NextPhaseButton label="유추 전 전체 실행" variant="primary" />
            <NextPhaseButton label="확인함 일괄 등록" variant="primary" />
          </div>
        </div>
      </div>

      <ContentBody root direction="column" resizable storageKey="mdm.dma.lgcColMng.cand.v2">
        <ContentBody direction="row" resizable storageKey="mdm.dma.lgcColMng.cand.v2.main" flex={1}>
          <ContentPanel>
            <GridPanel title="용어 대상" count={0}>
              <AgDataGrid gridId="candList" columnSizing="fit" columns={CAND_COLUMNS} data={EMPTY} rowKey="candId" selectable multiSelect />
            </GridPanel>
          </ContentPanel>
          <ContentPanel width="40%" scrollY>
            <CandDetail view={detail} focusWord={focusWord} kure={NO_KURE} />
          </ContentPanel>
        </ContentBody>
        <ContentPanel height="30%">
          <div style={{ display: "flex", flexDirection: "column", height: "100%", gap: "var(--spacing-xs)" }}>
            <div style={{ flex: 1, minHeight: 0 }}>
              <GridPanel
                title="추천 합성어"
                count={0}
                titleExtra={<MutedText>분해는 되지만 기존 컬럼명이 다른 약어 묶음을 꾸준히 쓰는 낱말 → 합성어 대상으로 추천. 담당자가 직접 추가도 가능</MutedText>}
                headerExtra={
                  <span style={ROW}>
                    <NextPhaseButton label="추천 찾기 실행" size="sm" />
                    <NextPhaseButton label="합성어 직접 추가" size="sm" />
                  </span>
                }
              >
                <AgDataGrid gridId="candCompound" columnSizing="fit" columns={COMP_COLUMNS} data={EMPTY} rowKey="word" />
              </GridPanel>
            </div>
            <MutedText>
              추천 기준(안): 한 낱말이 든 기존 컬럼의 [70]% 이상이 같은 약어 묶음을 쓰고, 그 묶음의 조각이 모두 사전 용어 약어(예: SHT=시트, CNT=수)일 때. 직접 추가는 용어명과
              약어 묶음(SHT_CNT)만 넣으면 구성 용어를 사전에서 찾아 채움.
            </MutedText>
          </div>
        </ContentPanel>
      </ContentBody>
    </>
  );
});
