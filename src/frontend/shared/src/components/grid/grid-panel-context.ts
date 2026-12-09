/**
 * GridPanel ↔ 안쪽 AgDataGrid 연결 — 컬럼 개인화가 켜졌거나 엑셀 출력이 켜진 그리드(GridPanel 안에서는 `excelExport={false}` 가 아니면 기본 켬)가 「컬럼 설정 열기·초기화 요청·자동 설정 저장 스위치·엑셀 내려받기」
 * 명령을 GridPanel 에 올려 두면 GridPanel 머리줄의 「그리드 설정」 아이콘 메뉴(GridSettingsMenu)가 그것을 부른다.
 *
 * - GridPanel 이 등록 함수를 Provider 로 내리고, 개인화가 켜진 AgDataGrid 가 등록·해제한다. Provider 밖(GridPanel 없이 쓰는 그리드)이면 null 이다.
 * - 이 파일은 GridPanel.tsx ↔ AgDataGrid.tsx 순환을 만들지 않으려고 따로 둔다(AgDataGrid 는 이미 GridPanel 에서 GRID_TEMP_ID_FIELD 를 가져온다).
 * - tsup 여러 entry 에서 Context 가 둘로 갈리지 않게 globalThis 에 캐시한다(portal-shell/tab-page-context.ts 와 같은 방식).
 */
import { createContext, createElement, useContext, type Context, type ReactNode } from "react";
import type { ExcelWorkResult } from "../../utils/excel-work";

/**
 * 개인화가 켜졌거나 엑셀 출력이 켜진 그리드가 GridPanel 에 내주는 명령. 객체는 그리드가 사는 동안(켜짐 상태가 같은 동안)
 * 같은 것이어야 한다(렌더마다 새로 만들지 않는다).
 * - 개인화 명령 5개(openSettings·requestReset·getAutoSave·setAutoSave·subscribeAutoSave)는 개인화가 켜진 그리드만 채운다. 엑셀만 켠 그리드는 비워 둔다.
 * - 엑셀 명령 2개(exportExcel·canExportExcel)는 엑셀 출력이 켜진 그리드만 채운다(GridPanel 안이면 `excelExport={false}` 가 아닌 모든 그리드).
 */
export interface GridPanelGridControls {
  /** 컬럼 설정 창을 연다. */
  openSettings?(): void;
  /** 초기화를 요청한다 — 그리드가 확인 창을 띄우고, 확인하면 저장값을 지우고 정의 기준으로 되돌린다(자동 설정 저장 스위치 값은 그대로). */
  requestReset?(): void;
  /** 자동 설정 저장 스위치의 지금 값. */
  getAutoSave?(): boolean;
  /** 자동 설정 저장 스위치를 바꾼다. */
  setAutoSave?(next: boolean): void;
  /** 스위치 값이 바뀔 때 알린다(`useSyncExternalStore` 의 subscribe). 돌려주는 함수로 해제한다. */
  subscribeAutoSave?(listener: () => void): () => void;
  /**
   * 엑셀 파일을 내려받는다 — `excelExport` 를 준 그리드는 아래 줄 [엑셀] 단추와 같은 로직(컬럼 순서·숨긴 열·정렬·필터 반영).
   * AI 도우미는 엑셀 작업 지시서(`order`, utils/excel-work)를 줄 수 있다 — 그때만 피벗·필터·수식을 넣고 결과(요약 또는 틀린 까닭)를 돌려준다.
   */
  exportExcel?(order?: unknown): Promise<ExcelWorkResult> | void;
  /** 내려받을 수 있는가 — 행이 0 이면 false. 메뉴를 열 때와 GridPanel 이 그릴 때 읽는다. */
  canExportExcel?(): boolean;
  /**
   * [컬럼 원래대로] — 개인화가 꺼진 그리드만 채운다(켜진 그리드는 [설정 초기화…] 가 같은 일을 하며 저장값까지 지운다).
   * 지금 화면의 칸 순서·너비·숨김·고정을 열 정의대로 되돌린다. 정렬은 그대로 둔다(서버 페이징 그리드는 정렬이 조회 조건이다). 저장하는 것은 없다.
   */
  resetColumns?(): void;
  /** 「엑셀식 칸 선택」(칸 범위 고르기·복사·붙여넣기) 스위치의 지금 값. 설정 메뉴가 있는 그리드(`settingsMenu` 생략·true)는 모두 채운다. */
  getRangeMode?(): boolean;
  /** 「엑셀식 칸 선택」 을 켜고 끈다. 개인화가 동작 중인 그리드는 값을 옆 키에 저장한다. */
  setRangeMode?(next: boolean): void;
  /** 스위치 값이 바뀔 때 알린다. 돌려주는 함수로 해제한다. */
  subscribeRangeMode?(listener: () => void): () => void;
  /**
   * 필터 명령. 그리드 `filter={true}` 인 그리드와, `filter` 를 생략한 GridPanel 안 그리드(설정 메뉴가 있는 것)가 올린다. 빠른 검색어·거른 건수는 GridPanel 머리줄이 쓰고,
   * 입력 줄 켜기(「칸별 필터 보기」)는 설정 메뉴가 쓴다. 입력 줄 명령(getFilterRowOpen·setFilterRowOpen)은 설정 메뉴를 켠 그리드만 채운다(`settingsMenu={false}` 면 비운다).
   */
  setQuickFilter?(text: string): void;
  /** 그리드에 지금 걸려 있는 빠른 검색어 — 검색 칸이 다시 마운트될 때 이 값으로 시작한다(빈칸인데 행이 숨는 일이 없게). */
  getQuickFilterText?(): string;
  /**
   * 칸별 입력 줄이 펼쳐져 있는가(메뉴의 「칸별 필터 보기」). 서버 페이징 GridPanel 의 `filter` 생략 그리드는 이 값이 검색 칸의 보임도 겸한다(「필터 창 보기」).
   */
  getFilterRowOpen?(): boolean;
  /**
   * 칸별 입력 줄을 켜고 끈다. 입력 줄만 펴고 접으며 끄면 칸별 조건만 지운다(빠른 검색어는 그대로). 켜짐은 그리드가 기억한다.
   * 단 서버 페이징 GridPanel 의 `filter` 생략 그리드는 검색 칸과 입력 줄이 함께 나타나고 사라지며, 끄면 칸별 조건과 검색어를 모두 지운다.
   */
  setFilterRowOpen?(open: boolean): void;
  /**
   * 빠른 검색 칸을 지금 보일 것인가. `filter` 생략 그리드만 채운다(걸러 보기 대상이 되기 전, 서버 페이징에서 입력 줄을 켜기 전에는 칸이 없다) — 비어 있으면(`filter={true}`) 늘 보인다.
   * 바뀔 때 `subscribeFilter` 로 알린다.
   */
  getQuickFilterVisible?(): boolean;
  /** 편집 칸이 있는 그리드인가 — 검색 칸 안내 글에 「새로 넣은 행도 조건에 맞지 않으면 숨습니다」 를 덧붙인다. */
  isFilterEditable?(): boolean;
  /** 거른 건수 — 걸러 보이는 행 수와 전체 행 수. 거르지 않으면 null. 값이 같으면 같은 객체를 돌려준다(`useSyncExternalStore` 의 getSnapshot). */
  getFilterCount?(): GridFilterCount | null;
  /** 입력 줄·거른 건수·걸린 조건(칩)이 바뀔 때 알린다. 돌려주는 함수로 해제한다. */
  subscribeFilter?(listener: () => void): () => void;
  /**
   * 걸린 조건 — 빠른 검색어(맨 앞)와 칸별 필터 조건. 머리줄 아래 「걸린 조건」 칩 줄이 읽는다. 없으면 빈 목록.
   * 조건이 같으면 같은 배열을 돌려준다(`useSyncExternalStore` 의 getSnapshot). 바뀔 때 `subscribeFilter` 로 알린다.
   */
  getFilterChips?(): readonly GridFilterChip[];
  /**
   * 칩 하나가 가리키는 조건만 지운다. 검색어 칩은 빠른 검색 지우기 경로(`setQuickFilter("")`)와 같다 — 검색 칸 입력은 머리줄이 비운다.
   * 칸별 조건 칩은 그 칸의 필터 모델만 비운다(`setColumnFilterModel(colId, null)` 뒤 `onFilterChanged`).
   */
  clearFilterChip?(id: string): void;
}

/** 걸린 조건 칩 하나. */
export interface GridFilterChip {
  /** 검색어 칩은 `quick`, 칸별 조건 칩은 `col:{colId}`. */
  id: string;
  kind: "quick" | "column";
  /** 이름 — 검색어 칩은 「검색어」, 칸별 조건 칩은 그 칸의 머리글 표시 이름. */
  label: string;
  /** 짧게 줄인 값. */
  value: string;
  /** 줄이지 않은 전체 글(툴팁). */
  title: string;
}

/** 거른 동안의 건수 — GridPanel 머리줄이 「보이는 행 / 전체 행」 으로 보인다. */
export interface GridFilterCount {
  shown: number;
  total: number;
}

export interface GridPanelRegistry {
  /** 이 GridPanel 의 제목(`title`) — 엑셀 파일 이름의 기본값. 내려받을 때 읽는다. */
  getTitle(): string | undefined;
  /** 이 GridPanel 이 서버 페이징인가(`serverPaged`) — `filter` 생략 그리드의 빠른 검색 칸을 기본으로 둘지 정한다. 생략하면 false. */
  isServerPaged?(): boolean;
  /**
   * 명령을 등록한다. 돌려주는 함수로 해제한다.
   * 같은 GridPanel 에 여럿이면 설정 메뉴 대상 순서: 개인화 명령을 가진 그리드 → 엑셀 명령을 가진 그리드 → 먼저 등록한 그리드.
   * 걸러 보기(검색 칸·건수·입력 줄 항목)의 대상은 따로다 — `filter={true}` 그리드 중 먼저 등록한 것, 없으면 메뉴 대상(검색 명령이 있을 때).
   * `onTargetChange` 는 이 그리드의 대상 여부가 바뀔 때(등록 직후 포함) 부른다 — `isMenuTarget`: 메뉴 대상(대상이 된 그리드만 아래 줄 [엑셀] 단추를 숨긴다),
   * `isFilterTarget`: 걸러 보기 대상(`filter` 생략 그리드는 이것일 때만 켜질 수 있다 — 끌 메뉴가 없는 그리드가 켜진 채 남지 않게).
   */
  register(controls: GridPanelGridControls, onTargetChange?: (isMenuTarget: boolean, isFilterTarget: boolean) => void): () => void;
}

const GLOBAL_KEY = "__dkOasisGridPanelContext__";

interface GlobalCache {
  [GLOBAL_KEY]?: Context<GridPanelRegistry | null>;
}

const cache = globalThis as unknown as GlobalCache;

export const GridPanelContext: Context<GridPanelRegistry | null> =
  cache[GLOBAL_KEY] ?? (cache[GLOBAL_KEY] = createContext<GridPanelRegistry | null>(null));

/** 가장 가까운 GridPanel 의 등록부. GridPanel 안이 아니면 null. */
export function useGridPanelRegistry(): GridPanelRegistry | null {
  return useContext(GridPanelContext);
}

/**
 * GridPanel 등록부를 끊는 경계 — 자식 AgDataGrid 가 바깥 GridPanel 을 「내 GridPanel」 로 보지 않게 한다. DOM 을 더하지 않는다(Provider 한 겹).
 * GridPanel 안에서 포털로 띄운 부품(대화 상자·떠 있는 창·상세 팝오버)은 React 트리로는 GridPanel 의 자손이라 등록부를 그대로 물려받는다 —
 * 끊지 않으면 그 안의 그리드가 머리줄을 못 그리고(GridPanel 이 그려 준다고 오해), 바깥 GridPanel 의 건수·검색 칸·설정 메뉴 대상으로 등록해 버린다.
 * 포털로 자식을 띄우는 shared 부품(Modal·FloatingPanel·DetailPopover)이 쓴다. 이 경계 안에 새 GridPanel 을 두면 그 GridPanel 이 다시 등록부를 내린다.
 */
export function GridPanelBoundary({ children }: { children?: ReactNode }) {
  return createElement(GridPanelContext.Provider, { value: null }, children);
}
