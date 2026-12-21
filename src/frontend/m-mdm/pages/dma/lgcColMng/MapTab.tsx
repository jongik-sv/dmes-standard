"use client";

/**
 * 탭 ③ 컬럼 사전 대응(기능설계서 §5·§6·§8.3, 설계 §10, 시안 3). 시안 배치를 그대로 따른다:
 * 수치 4칸 → 대응 목록(A-MAP) → 같은 기존 컬럼명·다른 설명 + 저장할 때 하는 일 → 숫자 {N} 대체(A-NUM).
 * 서버 동작(mapSearch·mapSave·groupSame·domainDraft·numReplace·numCancel)은 P3 에서 붙인다.
 * 지금은 API 를 부르지 않고, 그리드는 비어 있으며 단추(B-201~B-203·GB-201)는 막고 툴팁으로 까닭을 보인다.
 */
import { memo } from "react";

import { ContentBody, ContentPanel } from "@dk-oasis/shared/layout";
import { KpiTile, KpiTileGroup } from "@dk-oasis/shared/dashboard";
import { AgDataGrid, GridBadge, GridPanel, type GridColumn } from "@dk-oasis/shared/grid";
import { NoticeBox } from "@dk-oasis/shared/form";
import { CardFrame } from "@dk-oasis/shared/card";
import { uiCols } from "@/ui-meta";

import { MapNumSection } from "./MapNumSection";
import { MAP_EMPTY_VALUE, MapButtonRow, MapHint, MapNextPhaseButton } from "./MapParts";

/** A-MAP 사전 칸 값(G-304). P3 에서 서버 응답과 맞춘다. */
export type MapDictStat = "EXISTS" | "NEW" | "BLOCKED";

export const MAP_DICT_STAT_LABEL: Record<MapDictStat, string> = {
  EXISTS: "있음",
  NEW: "새로 만듦",
  BLOCKED: "등록 불가",
};

/** A-MAP 한 행(P3 에서 서버 응답과 맞춘다). */
export interface MapRow {
  cleanCmt: string;
  propLogical?: string;
  propPhys?: string;
  /** 구성 낱말에 용어 대상(미등록)이 있어 유추·확인 값으로 만든 가안 이름인가 */
  placeholder?: boolean;
  dictStat?: MapDictStat;
  legacyNames?: string;
  dataType?: string;
  domainName?: string;
  /** 기존 컬럼명과 이름이 바뀌는가 */
  nameChanged?: boolean;
  checks?: string;
}

const DICT_STAT_TONE: Record<MapDictStat, { bg: string; color: string }> = {
  EXISTS: { bg: "var(--color-success-soft)", color: "var(--color-success)" },
  NEW: { bg: "var(--color-primary-soft)", color: "var(--color-primary)" },
  BLOCKED: { bg: "var(--color-danger-soft)", color: "var(--color-danger)" },
};

function renderPropPhys(v: unknown, row: Record<string, unknown>) {
  const text = String(v ?? "");
  return (row as unknown as MapRow).placeholder ? (
    <>
      {text} <GridBadge label="가안" bg="var(--color-warning-soft)" color="var(--color-warning)" />
    </>
  ) : (
    text
  );
}

function renderDictStat(v: unknown) {
  const stat = v as MapDictStat | undefined;
  if (!stat || !(stat in MAP_DICT_STAT_LABEL)) return "";
  const tone = DICT_STAT_TONE[stat];
  return <GridBadge label={MAP_DICT_STAT_LABEL[stat]} bg={tone.bg} color={tone.color} strong />;
}

function renderNameChange(v: unknown) {
  if (v == null || v === "") return "";
  return v === true ? <GridBadge label="바뀜" bg="var(--color-warning-soft)" color="var(--color-warning)" strong /> : "같음";
}

/** A-MAP 대응 목록(G-301~G-309). 머리글은 시안 그대로, 폭 비율도 시안(11·11·13·8·15·11·10·6·15). */
const MAP_COLUMNS: GridColumn[] = uiCols([
  { key: "cleanCmt", header: "설명(다듬은 값)", width: 11, minWidth: 120 },
  { key: "propLogical", header: "새 논리명", width: 11, minWidth: 120 },
  { key: "propPhys", header: "새 물리명", width: 13, minWidth: 140, render: renderPropPhys },
  { key: "dictStat", header: "사전", width: 8, minWidth: 90, align: "center", render: renderDictStat },
  { key: "legacyNames", header: "기존 컬럼명 (행 수)", width: 15, minWidth: 160 },
  { key: "dataType", header: "타입(최빈)", width: 11, minWidth: 110 },
  { key: "domainName", header: "도메인", width: 10, minWidth: 110 },
  { key: "nameChanged", header: "이름", width: 6, minWidth: 70, align: "center", render: renderNameChange },
  { key: "checks", header: "확인", width: 15, minWidth: 160 },
], []);

/** 같은 기존 컬럼명 · 다른 설명. 규칙이 테이블 단위라 한 컬럼명이 여러 사전 컬럼으로 갈라질 수 있다. */
const SAME_NAME_COLUMNS: GridColumn[] = uiCols([
  { key: "legacyLoc", header: "기존 위치", width: 30, minWidth: 180 },
  { key: "comments", header: "설명", width: 18, minWidth: 110 },
  { key: "propPhys", header: "새 물리명", width: 22, minWidth: 120 },
  { key: "handling", header: "처리", width: 30, minWidth: 160 },
], []);

const EMPTY: Record<string, unknown>[] = [];

/** 머리 수치 4칸 — 라벨은 시안 그대로, 값은 P3 집계 전이라 비운다(숫자 든 보조 글도 뺀다). */
const MAP_STATS: Array<{ label: string; foot?: string }> = [
  { label: "분해 끝난 새 물리명" },
  { label: "사전에 이미 있음", foot: "연결만 하면 됨" },
  { label: "기존 컬럼명 여러 개 → 하나" },
  { label: "기존 컬럼명과 같은 행", foot: "이관 때 이름 변경 없음" },
];

/** 저장할 때 하는 일 — 시안 문구 그대로. */
function SaveStepsCard() {
  return (
    <CardFrame title="저장할 때 하는 일" testId="lgc-map-save-steps">
      <div style={{ padding: "var(--spacing-sm) var(--spacing-md)", display: "flex", flexDirection: "column", gap: "var(--spacing-sm)", lineHeight: 1.6 }}>
        <NoticeBox tone="warning">
          <b>막는 조건</b> — 구성 낱말 중 하나라도 용어 대상(미등록)이면 저장 안 됨. 화면에는 대상의 유추·확인 값으로 가안 이름을 보여 줌
        </NoticeBox>
        <div>① 사전에 있음 → 기존 컬럼에 사전 컬럼 ID 만 연결</div>
        <div>② 새로 만듦 → 컬럼 관리 저장 API 로 사전 컬럼 생성(도메인 추천 값 사용), 그 ID 연결</div>
        <div>③ 연결된 기존 컬럼 상태 = 「이름 확정」</div>
        <div>④ 사용 시스템 = 원천(MES·APS) 표시 — 어느 시스템에서 온 컬럼인지 사전에서 조회</div>
        <div>⑤ 타입 = 같은 컬럼의 최빈 타입(llm-wiki). 분류어 + 타입으로 도메인 찾아 연결, 없으면 도메인 초안 등록</div>
        <MapHint>
          재사용: 컬럼 관리 <code>compare</code>(분해·중복 검사·도메인 추천), <code>save</code>(사전 저장)
        </MapHint>
      </div>
    </CardFrame>
  );
}

export const MapTab = memo(function MapTab() {
  return (
    <ContentBody root>
      <ContentPanel scrollY>
        <div
          data-testid="lgc-map"
          style={{ padding: "var(--spacing-sm) 10px", display: "flex", flexDirection: "column", gap: "var(--spacing-md)" }}
        >
          <NoticeBox tone="primary" testId="lgc-map-next-phase">
            분해가 끝난 설명마다 새 논리명·물리명을 정해 컬럼 사전에 연결합니다. 조회·저장은 다음 단계에서 열립니다. 지금은 화면 배치만 보입니다.
          </NoticeBox>

          <KpiTileGroup ariaLabel="컬럼 사전 대응 수치" testId="lgc-map-stats">
            {MAP_STATS.map((s) => (
              <KpiTile key={s.label} label={s.label} value={MAP_EMPTY_VALUE} target={s.foot} />
            ))}
          </KpiTileGroup>

          {/* A-MAP 대응 목록 — 일괄 단추(B-201)·보류·도메인 초안 등록(B-203)은 머리에 */}
          <div style={{ height: 380 }}>
            <GridPanel
              title="대응 목록"
              count={0}
              titleExtra={<MapHint>설명 하나 = 사전 컬럼 하나. 기존 컬럼은 여러 테이블에 걸칠 수 있음</MapHint>}
              headerExtra={
                <MapButtonRow>
                  <MapNextPhaseButton label="사전에 있는 것 일괄 연결" testId="lgc-map-btn-link" />
                  <MapNextPhaseButton label="새 컬럼 일괄 저장(가안 빼고)" testId="lgc-map-btn-new" />
                  <MapNextPhaseButton label="보류" testId="lgc-map-btn-hold" />
                  <MapNextPhaseButton label="도메인 초안 등록" testId="lgc-map-btn-domain" />
                </MapButtonRow>
              }
            >
              <AgDataGrid gridId="mapList" columnSizing="fit" columns={MAP_COLUMNS} data={EMPTY} rowKey="cleanCmt" selectable multiSelect />
            </GridPanel>
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: "var(--spacing-md)", alignItems: "flex-start" }}>
            <div style={{ flex: "1 1 560px", minWidth: 0, display: "flex", flexDirection: "column", gap: "var(--spacing-sm)" }}>
              <div style={{ height: 240 }}>
                <GridPanel
                  title="같은 기존 컬럼명 · 다른 설명"
                  count={0}
                  headerExtra={<MapNextPhaseButton label="같은 뜻으로 묶기" testId="lgc-map-btn-group" />}
                >
                  <AgDataGrid gridId="mapSameName" columnSizing="fit" columns={SAME_NAME_COLUMNS} data={EMPTY} rowKey="legacyLoc" selectable multiSelect />
                </GridPanel>
              </div>
              <div style={{ lineHeight: 1.6 }}>
                → 한 컬럼명이라도 테이블마다 새 컬럼이 갈라질 수 있음. 대응은 설명 단위, 규칙은 테이블 단위로 저장. 「같은 뜻으로 묶기」 단추로 담당자가 한
                사전 컬럼에 모을 수 있음
              </div>
            </div>
            <div style={{ flex: "1 1 420px", minWidth: 0 }}>
              <SaveStepsCard />
            </div>
          </div>

          <MapNumSection />
        </div>
      </ContentPanel>
    </ContentBody>
  );
});
