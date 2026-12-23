"use client";

/**
 * 탭 ③ 의 숫자 붙은 컬럼 → {N} 대체 구역(기능설계서 §5.2 A-NUM, 설계 §10, 시안 3 아래쪽).
 * 수치 4칸 · 같은 틀 묶음 그리드(G-401~G-406, 행 단추 GB-201 [대체]/[대체 취소]) · 규칙 5칸.
 * 서버 동작(numReplace·numCancel)은 P3 에서 붙인다. 지금은 그리드가 비어 있고 단추는 막혀 있다.
 */
import { memo } from "react";

import { KpiTile, KpiTileGroup } from "@dk-oasis/shared/dashboard";
import { AgDataGrid, GridPanel, type GridColumn } from "@dk-oasis/shared/grid";
import { Button } from "@dk-oasis/shared/form";
import { uiCols } from "@/ui-meta";

import { MAP_EMPTY_VALUE, MAP_NEXT_PHASE_TIP, MapHint, MapRuleBox } from "./MapParts";

/** A-NUM 한 행(P3 에서 서버 응답과 맞춘다). */
export interface MapNumRow {
  /** 기존 컬럼(같은 틀) — 예: COIL_ID1 ~ COIL_ID5 */
  legacyGroup: string;
  /** 묶인 컬럼 수 */
  memberCnt?: number;
  sampleCmt?: string;
  numPos?: string;
  /** 사전 컬럼(안) 물리명 */
  dictCol?: string;
  /** 사전 컬럼(안) 논리명 */
  dictLogical?: string;
  result?: string;
  /** [대체] 를 눌러 묶였는가 */
  replaced?: boolean;
}

/** 행 단추 — 대체 전이면 [대체], 대체했으면 [대체 취소]. P3 전에는 늘 막는다. */
function renderNumAction(_v: unknown, row: Record<string, unknown>) {
  const replaced = (row as unknown as MapNumRow).replaced === true;
  return (
    <span title={MAP_NEXT_PHASE_TIP}>
      <Button size="mini" variant={replaced ? "default" : "primary"} disabled title={MAP_NEXT_PHASE_TIP}>
        {replaced ? "대체 취소" : "대체"}
      </Button>
    </span>
  );
}

function renderLegacyGroup(v: unknown, row: Record<string, unknown>) {
  const cnt = (row as unknown as MapNumRow).memberCnt;
  return cnt == null ? String(v ?? "") : `${String(v ?? "")} (${cnt}개)`;
}

function renderDictCol(v: unknown, row: Record<string, unknown>) {
  const logical = (row as unknown as MapNumRow).dictLogical;
  return logical ? `${String(v ?? "")} · ${logical}` : String(v ?? "");
}

/** A-NUM 숫자 {N} 묶음(G-401~G-406). 머리글은 시안 그대로. */
const NUM_COLUMNS: GridColumn[] = uiCols([
  { key: "legacyGroup", header: "기존 컬럼(같은 틀)", width: 20, minWidth: 160, render: renderLegacyGroup },
  { key: "sampleCmt", header: "설명 예", width: 16, minWidth: 130 },
  { key: "numPos", header: "숫자 자리", width: 18, minWidth: 130 },
  { key: "dictCol", header: "사전 컬럼(안)", width: 17, minWidth: 150, render: renderDictCol },
  { key: "result", header: "결과", width: 19, minWidth: 150 },
  { key: "act", header: "대체", width: 10, minWidth: 100, align: "center", render: renderNumAction },
], []);

const EMPTY: Record<string, unknown>[] = [];

/** 수치 4칸 — 라벨은 시안 그대로, 값은 P3 집계 전이라 비운다. */
const NUM_STATS: Array<{ label: string; foot?: string }> = [
  { label: "숫자 든 기존 컬럼" },
  { label: "같은 틀 묶음(2개 이상)" },
  { label: "지금 숫자가 모르는 낱말", foot: "코일ID1 → COIL_ID_***" },
  { label: "숫자만 걸린 설명", foot: "대체하면 바로 풀림" },
];

export const MapNumSection = memo(function MapNumSection() {
  return (
    <section
      data-testid="lgc-map-num"
      style={{
        border: "1px solid var(--color-border)",
        borderRadius: "var(--radius-sm)",
        padding: "var(--spacing-md)",
        display: "flex",
        flexDirection: "column",
        gap: "var(--spacing-md)",
      }}
    >
      <div style={{ display: "flex", gap: "var(--spacing-sm)", alignItems: "baseline", flexWrap: "wrap" }}>
        <b style={{ fontSize: "var(--font-size-lg)" }}>숫자 붙은 컬럼 → {"{N}"} 대체</b>
        <MapHint>{"{N}"} 은 컬럼 사전에만, 용어 사전에는 안 올림</MapHint>
      </div>

      <KpiTileGroup ariaLabel="숫자 붙은 컬럼 수치" testId="lgc-map-num-stats">
        {NUM_STATS.map((s) => (
          <KpiTile key={s.label} label={s.label} value={MAP_EMPTY_VALUE} target={s.foot} />
        ))}
      </KpiTileGroup>

      <div style={{ height: 300 }}>
        <GridPanel title="숫자 {N} 묶음" count={0}>
          <AgDataGrid gridId="mapNum" columnSizing="fit" columns={NUM_COLUMNS} data={EMPTY} rowKey="legacyGroup" />
        </GridPanel>
      </div>

      {/* 규칙 5칸 — 시안 순서(①②③⑤④) 그대로 */}
      <div
        data-testid="lgc-map-num-rules"
        style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: "var(--spacing-sm)" }}
      >
        <MapRuleBox title={<>① 용어 뒤·가운데 숫자 → {"{N}"}</>}>
          사람이 [대체] 를 누르면 그 컬럼의 숫자 자리를 모두 {"{N}"} 으로 바꾸고, 같은 틀 컬럼 전부를 한 사전 컬럼으로 묶음. <code>COIL_ID1</code>~
          <code>5</code> → <code>COIL_ID{"{N}"}</code> 하나, 논리명 「코일ID{"{N}"}」. 숫자 자리가 여럿이면 모두 {"{N}"}(
          <code>CHN{"{N}"}_INTL_AIR_TEM{"{N}"}_POT{"{N}"}_L2</code>)
        </MapRuleBox>
        <MapRuleBox
          title={
            <>
              ② 끝 <code>_숫자</code> → 배열
            </>
          }
        >
          맨 뒤 <code>_1</code>·<code>_01</code> 은 배열 순번. 사전 컬럼은 숫자 없는 이름(<code>RCT_MON</code>, 「배열」 표시), 실제 컬럼은{" "}
          <code>RCT_MON_{"{N}"}</code>. 0 채움 자리수(01·0001)는 사전에 보관 — 이관 때 그대로 씀.
        </MapRuleBox>
        <MapRuleBox title="③ 숫자가 용어 일부면 그대로">
          레벨2(<code>L2</code>)·1급(<code>GRD1</code>)처럼 사전 용어에 숫자가 든 것은 기본은 대체 안 함. 숫자 자리 칩을 눌러 사람이 {"{N}"} 으로 바꿀 수
          있음(1급~4급 → <code>GRD{"{N}"}</code>)
        </MapRuleBox>
        <MapRuleBox title="⑤ 「#」 = 번호(NO)">
          설명의 「#」 은 번호로 해석 — <code>#1 H/L 사포</code> → 번호1 헤어라인 사포 → <code>NO1_HL_GRIT</code> → <code>NO{"{N}"}_HL_GRIT</code>. 「#」 든 행 대부분은 기존 컬럼도{" "}
          <code>NO숫자</code>. 나머지는 앞 낱말에 숫자만 붙임(<code>FLT#1</code> → 기존 <code>FLT1</code>, 새 이름 <code>FLT_NO1</code>) — 이름이 바뀌니
          확인
        </MapRuleBox>
        <MapRuleBox title="④ 변환 규칙">
          묶인 기존 컬럼마다 N 값을 규칙에 남김(<code>COIL_ID3</code> → 사전 <code>COIL_ID{"{N}"}</code>, N=3 → 새 컬럼 <code>COIL_ID3</code>). 이관은 N
          을 넣어 실제 이름을 만듦. 되돌리기 = [대체 취소]
        </MapRuleBox>
      </div>
    </section>
  );
});
