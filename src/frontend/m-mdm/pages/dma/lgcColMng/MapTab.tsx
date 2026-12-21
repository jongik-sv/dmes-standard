"use client";

/**
 * 탭 ③ 컬럼 사전 대응(기능설계서 §5). 이번 단계는 배치·그리드·열·단추만 둔다. 서버 호출은 다음 단계에서 붙인다.
 * 단추(B-201~B-203)는 page.tsx 상단에 비활성으로 있고, 숫자 묶음 행 단추(GB-201)는 이 탭 그리드에 비활성으로 있다.
 */
import { memo } from "react";

import { ContentBody, ContentPanel } from "@dk-oasis/shared/layout";
import { AgDataGrid, GridPanel, type GridColumn } from "@dk-oasis/shared/grid";
import { Button, NoticeBox } from "@dk-oasis/shared/form";
import { uiCols } from "@/ui-meta";

/** A-MAP 대응 목록(G-301~G-309). 9열이라 fixed(가로 스크롤). */
const MAP_COLUMNS: GridColumn[] = uiCols([
  { key: "cleanCmt", header: "설명(다듬은 값)", width: 220 },
  { key: "propLogical", header: "새 논리명", width: 160 },
  { key: "propPhys", header: "새 물리명", width: 160 },
  { key: "dictStat", header: "사전", width: 90, align: "center" },
  { key: "legacyNames", header: "기존 컬럼명(행 수)", width: 200 },
  { key: "dataType", header: "타입(최빈)", width: 120 },
  { key: "domainName", header: "도메인", width: 140 },
  { key: "nameChange", header: "이름", width: 100 },
  { key: "checks", header: "확인", width: 160 },
], []);

/** A-NUM 숫자 {N} 묶음(G-401~G-406). */
const NUM_COLUMNS: GridColumn[] = uiCols([
  { key: "legacyGroup", header: "기존 컬럼(같은 틀)", width: 2, minWidth: 150 },
  { key: "sampleCmt", header: "설명 예", width: 2, minWidth: 140 },
  { key: "numPos", header: "숫자 자리", width: 1, minWidth: 100 },
  { key: "dictCol", header: "사전 컬럼(안)", width: 2, minWidth: 130 },
  { key: "result", header: "결과", width: 1, minWidth: 80, align: "center" },
  {
    key: "act",
    header: "",
    width: 1,
    minWidth: 150,
    render: () => (
      <>
        <Button size="mini" disabled>
          대체
        </Button>{" "}
        <Button size="mini" disabled>
          대체 취소
        </Button>
      </>
    ),
  },
], []);

const EMPTY: Record<string, unknown>[] = [];

export const MapTab = memo(function MapTab() {
  return (
    <>
      <div style={{ padding: "0 10px" }}>
        <NoticeBox tone="primary" testId="lgc-map-next-phase">
          컬럼 사전 대응 탭은 다음 단계에서 엽니다. 지금은 화면 배치만 보입니다.
        </NoticeBox>
      </div>
      <ContentBody root direction="column" resizable storageKey="mdm.dma.lgcColMng.map">
        <ContentPanel>
          <GridPanel title="대응 목록" count={0}>
            <AgDataGrid gridId="mapList" columnSizing="fixed" columns={MAP_COLUMNS} data={EMPTY} rowKey="cleanCmt" selectable multiSelect />
          </GridPanel>
        </ContentPanel>
        <ContentPanel height="35%">
          <GridPanel title="숫자 {N} 묶음" count={0}>
            <AgDataGrid gridId="mapNum" columnSizing="fit" columns={NUM_COLUMNS} data={EMPTY} rowKey="legacyGroup" />
          </GridPanel>
        </ContentPanel>
      </ContentBody>
    </>
  );
});
