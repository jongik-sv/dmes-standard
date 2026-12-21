"use client";

/**
 * 탭 ② 용어 대상·내용 유추(기능설계서 §4). 이번 단계는 배치·그리드·열·단추만 둔다. 서버 호출은 다음 단계에서 붙인다.
 * 단추(B-101~B-107)는 page.tsx 상단에 비활성으로 있고, KURE 후보 행 단추(GB-101·GB-102)는 이 탭 그리드에 비활성으로 있다.
 */
import { memo, useState } from "react";

import { ContentBody, ContentPanel, DETAIL_LABEL_CELL, DETAIL_TABLE_STYLE, DETAIL_VALUE_CELL } from "@dk-oasis/shared/layout";
import { AgDataGrid, GridPanel, type GridColumn } from "@dk-oasis/shared/grid";
import { Button, NoticeBox } from "@dk-oasis/shared/form";
import { Tabs, type TabItem } from "@dk-oasis/shared/tabs";
import { uiCols } from "@/ui-meta";

import { CAND_STATS, CAND_STAT_LABEL } from "./types";

const ALL_TAB = "ALL";
const STATUS_TABS: TabItem[] = [{ key: ALL_TAB, label: "전체" }, ...CAND_STATS.map((s) => ({ key: s, label: CAND_STAT_LABEL[s] }))];

/** A-CAND 용어 대상 목록(G-101~G-108). */
const CAND_COLUMNS: GridColumn[] = uiCols([
  { key: "word", header: "낱말", width: 2, minWidth: 100 },
  { key: "srcKind", header: "출처", width: 1, minWidth: 80 },
  { key: "srcText", header: "걸린 설명·행", width: 2, minWidth: 120 },
  { key: "candStat", header: "상태", width: 1, minWidth: 80, align: "center" },
  { key: "action", header: "조치", width: 1, minWidth: 80 },
  { key: "aiResult", header: "유추 결과", width: 3, minWidth: 150 },
  { key: "confidence", header: "신뢰도", width: 1, minWidth: 70, align: "center" },
  { key: "checks", header: "검사", width: 2, minWidth: 120 },
], []);

/** D-102 KURE 후보. 행마다 [별칭으로 등록](GB-101)·[등록 취소](GB-102). */
const KURE_COLUMNS: GridColumn[] = uiCols([
  { key: "termName", header: "용어명", width: 2, minWidth: 100 },
  { key: "abbr", header: "약어", width: 1, minWidth: 80 },
  { key: "score", header: "점수", width: 1, minWidth: 60, align: "right" },
  { key: "reason", header: "찾은 근거", width: 3, minWidth: 120 },
  {
    key: "act",
    header: "",
    width: 2,
    minWidth: 180,
    render: () => (
      <>
        <Button size="mini" disabled>
          별칭으로 등록
        </Button>{" "}
        <Button size="mini" disabled>
          등록 취소
        </Button>
      </>
    ),
  },
], []);

/** A-COMP 추천 합성어(G-201~G-205). */
const COMP_COLUMNS: GridColumn[] = uiCols([
  { key: "word", header: "낱말", width: 1, minWidth: 80 },
  { key: "current", header: "지금 분해", width: 2, minWidth: 120 },
  { key: "legacyGroup", header: "기존 컬럼명 묶음", width: 3, minWidth: 160 },
  { key: "suggest", header: "추천 합성어", width: 2, minWidth: 140 },
  { key: "reSplit", header: "등록하면", width: 1, minWidth: 90, align: "right" },
], []);

/** D-101 항목 표의 줄. */
const DETAIL_ITEMS = ["조치", "용어명", "약어", "영문명", "정의", "대표 용어", "구성 용어"];

const EMPTY: Record<string, unknown>[] = [];

export interface CandTabProps {
  /** 탭 ① 의 분해 칩에서 넘어온 낱말. */
  focusWord: string | null;
}

export const CandTab = memo(function CandTab({ focusWord }: CandTabProps) {
  const [tab, setTab] = useState(ALL_TAB);
  return (
    <>
      <div style={{ padding: "0 10px" }}>
        <NoticeBox tone="primary" testId="lgc-cand-next-phase">
          용어 대상 탭은 다음 단계에서 엽니다. 지금은 화면 배치만 보입니다.
          {focusWord ? ` 고른 낱말: 「${focusWord}」` : ""}
        </NoticeBox>
        <Tabs title="용어 대상 상태" items={STATUS_TABS} activeKey={tab} onChange={setTab} />
      </div>
      <ContentBody root resizable storageKey="mdm.dma.lgcColMng.cand">
        <ContentPanel>
          <GridPanel title="용어 대상" count={0}>
            <AgDataGrid gridId="candList" columnSizing="fit" columns={CAND_COLUMNS} data={EMPTY} rowKey="candId" selectable multiSelect />
          </GridPanel>
        </ContentPanel>
        <ContentBody direction="column" resizable storageKey="mdm.dma.lgcColMng.cand.right" width="45%">
          <ContentPanel scrollY>
            <table style={DETAIL_TABLE_STYLE} data-testid="lgc-cand-detail">
              <tbody>
                <tr>
                  <th style={DETAIL_LABEL_CELL}>항목</th>
                  <td style={DETAIL_VALUE_CELL}>LLM 유추</td>
                  <td style={DETAIL_VALUE_CELL}>확정 값</td>
                </tr>
                {DETAIL_ITEMS.map((item) => (
                  <tr key={item}>
                    <th style={DETAIL_LABEL_CELL}>{item}</th>
                    <td style={DETAIL_VALUE_CELL} />
                    <td style={DETAIL_VALUE_CELL} />
                  </tr>
                ))}
                <tr>
                  <th style={DETAIL_LABEL_CELL}>참고사항</th>
                  <td style={DETAIL_VALUE_CELL} colSpan={2} />
                </tr>
                <tr>
                  <th style={DETAIL_LABEL_CELL}>근거</th>
                  <td style={DETAIL_VALUE_CELL} colSpan={2} />
                </tr>
                <tr>
                  <th style={DETAIL_LABEL_CELL}>검사 결과</th>
                  <td style={DETAIL_VALUE_CELL} colSpan={2} />
                </tr>
              </tbody>
            </table>
          </ContentPanel>
          <ContentPanel height="30%">
            <GridPanel title="KURE 후보" count={0}>
              <AgDataGrid gridId="candKure" columnSizing="fit" columns={KURE_COLUMNS} data={EMPTY} rowKey="termId" />
            </GridPanel>
          </ContentPanel>
          <ContentPanel height="30%">
            <GridPanel title="추천 합성어" count={0}>
              <AgDataGrid gridId="candCompound" columnSizing="fit" columns={COMP_COLUMNS} data={EMPTY} rowKey="word" />
            </GridPanel>
          </ContentPanel>
        </ContentBody>
      </ContentBody>
    </>
  );
});
