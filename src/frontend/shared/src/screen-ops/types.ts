/** 화면 조작 등록소의 모양 — 조회 조건 영역과 그리드가 자기를 올리고, 도우미(AI 채팅창 등)가 읽고 부른다. */

import type { AiPress, ButtonSource } from "./button-kind";
import type { ScreenMessageType } from "./message-bus";

export interface ScreenOption {
  value: string;
  label: string;
}

/** 조회 조건 칸. */
export interface ScreenField {
  key: string;
  label: string;
  valueType: "text" | "select" | "radio" | "date";
  /** 고를 수 있는 값(select·radio). */
  options?: readonly ScreenOption[];
  /** 기준 칸의 키 — 기준 칸이 바뀌면 이 칸이 비워진다. */
  dependsOn?: string;
  /** 밖에서 값을 넣을 수 있는가. 화면이 직접 그린 칸(찾기 팝업 등)은 false. */
  settable: boolean;
  /** 지금 값. */
  value: string;
}

export interface ScreenSearchHandle {
  fields(): ScreenField[];
  getValue(key: string): string | undefined;
  /** 화면의 onChange 를 부른다(값은 다음 렌더에 반영된다). */
  setValue(key: string, value: string): void;
  /** 조회를 부를 수 있는가(onSearch 가 있는가). */
  canSearch(): boolean;
  /** 사람이 조회한 것과 같게 부른다. 화면이 Promise 를 돌려주면 그대로 준다. */
  search(): unknown;
  /** 조회 영역 설정 메뉴. 없거나 지금 보이지 않으면 null. */
  menu?(): ScreenSearchMenu | null;
  /** 영역이 놓인 자리의 이름(단추 place 와 같은 규칙). 없으면 "". 조회 영역이 여럿일 때 `search(이름)` 으로 고른다. */
  place?(): string;
  /** 화면(PageLayout) 제목. 이름표 없는 조회 영역이 화면에 하나뿐일 때 그 영역의 이름으로 쓴다. */
  screenTitle?(): string;
  /** 사람에게 보이는가(숨은 탭 안의 영역은 아니다). 없으면 보이는 것으로 본다. */
  shown?(): boolean;
}

/** 그리드 열. */
export interface ScreenColumn {
  key: string;
  label: string;
  type?: "string" | "number" | "boolean";
  /** 칸을 고칠 수 있는 열인가(행마다 다르면 true). */
  editable: boolean;
  options?: readonly ScreenOption[];
  /** MDM 컬럼 사전의 뜻. */
  meaning?: string;
  /** 지금 정렬. 없으면 정렬하지 않은 열이다. */
  sort?: "asc" | "desc";
  /** 숨긴 열인가. */
  hidden?: boolean;
  pinned?: "left" | "right";
  /** 입력 폼 칸 — 칸이 놓인 묶음의 제목과 안내 글. */
  section?: string;
  hint?: string;
  /** 입력 폼 칸 — 라벨에 * 가 붙은 필수 칸. 저장 전에 채운다. */
  required?: boolean;
}

export interface ScreenSort {
  column: string;
  dir: "asc" | "desc";
}

/** 옮긴 열이 놓일 자리. */
export type ScreenColumnPlace = "first" | "last" | { before: string } | { after: string };

/** 옮긴 행이 놓일 자리. */
export type ScreenRowPlace = ScreenColumnPlace;

export type ScreenArrangeResult = { ok: true } | { ok: false; reason: string };

/** 엑셀 작업 지시서로 내려받은 파일의 요약(utils/excel-work ExcelWorkSummary 와 같은 모양). */
export interface ScreenExcelWork {
  fileName: string;
  rows: number;
  shownRows: number;
  formulas: number;
  filters: number;
  sorted: boolean;
  totalRow: boolean;
  pivots: { sheet: string; rowItems: number; columnItems: number }[];
}

/** 그리드 메뉴 명령 결과 — 엑셀 작업 지시서로 내려받았으면 `work` 요약이 붙는다. */
export type ScreenGridMenuRunResult = { ok: true; work?: ScreenExcelWork } | { ok: false; reason: string };

/** 행을 트리에 놓은 결과. `rowCount` 는 화면이 알려 준 실제로 옮긴 행 수(모르면 없음). */
export type ScreenDropResult = { ok: true; rowCount?: number } | { ok: false; reason: string };

export type ScreenCellCheck =
  | { ok: true; before: unknown; after: unknown; columnLabel: string }
  | { ok: false; reason: string };

/** 저장 전 변경 — 걸러져 숨은 행까지 모든 행을 센다. 한 행은 추가·삭제·바뀜 중 하나로만 센다. */
export interface ScreenGridChanges {
  /** 칸을 고친 행 수. */
  cellRows: number;
  /** 추가한 행 수(빈 행 포함). */
  inserted: number;
  /** 칸이나 행 상태가 바뀐 행 수(옮긴 행 포함). */
  updated: number;
  /** 지움 표시한 행 수. */
  deleted: number;
  /** 위의 행 가운데 걸러져 보이지 않는 행 수. */
  hidden: number;
}

export interface ScreenGridHandle {
  /** 화면이 준 gridId(기본 "main"). 등록소가 한 탭 안에서 겹치지 않게 이름을 붙인다. */
  gridId: string;
  title(): string;
  rowKey: string;
  /** 지금 보이는 순서의 열. */
  columns(): ScreenColumn[];
  /**
   * 지금 보이는 행의 복사본과 필터로 숨은 행 수. 고친 칸은 행의 `__edited` 에 열 키로 담기고, 체크한 행은 `__checked` 가 true 다.
   * 저장 전 행 상태가 있으면 `__status`("inserted"·"updated"·"deleted")에 담긴다. 지움 표시 행(저장 전이라 목록에 남음)은 `__deleted` 가 true 다.
   */
  rows(): { rows: Record<string, unknown>[]; hidden: number };
  rowCount(): number;
  loading(): boolean;
  /** 행 묶음이 바뀔 때마다 커진다. */
  version(): number;
  editedCount(): number;
  /** 저장 전 변경을 행 단위로 센다. 없으면 셀 수 없는 그리드다. */
  changes?(): ScreenGridChanges;
  /** 밖에서 값을 넣을 수 있는 그리드인가. */
  acceptsValues(): boolean;
  checkCell(rowKey: string, column: string, value: unknown): ScreenCellCheck;
  /** 사람이 고친 것과 같은 길로 값을 넣는다. 받지 않으면 false. */
  setCell(rowKey: string, column: string, value: unknown): boolean;
  getCell(rowKey: string, column: string): unknown;
  /** 머리글을 눌러 정렬한 것과 같다. 앞이 먼저다. 빈 배열이면 정렬을 없앤다. 없으면 정렬을 바꿀 수 없는 목록이다. */
  setSort?(sort: readonly ScreenSort[]): ScreenArrangeResult;
  /** 머리글을 끌어 옮긴 것과 같다. 받은 순서로 붙여 놓는다. */
  moveColumns?(columns: readonly string[], place: ScreenColumnPlace): ScreenArrangeResult;
  /** 행을 끌어 옮긴 것과 같다(저장은 안 된다). 받은 순서로 붙여 놓는다. 없으면 순서를 바꿀 수 없는 목록이다(`onRowOrderChange` 없음). */
  moveRows?(rowKeys: readonly string[], place: ScreenRowPlace): ScreenArrangeResult;
  /** 행을 누른 것과 같다(체크는 바꾸지 않는다). 없으면 행을 눌러 여는 목록이 아니다. */
  openRow?(rowKey: string): ScreenArrangeResult;
  /**
   * 행을 더블클릭한 것과 같다 — 그리드의 `onRowDoubleClick` 을 그 행으로 부른다(체크·커서는 바꾸지 않는다).
   * 없으면 더블클릭해 일하는 목록이 아니거나 화면이 `aiDoubleClick: "never"` 로 막았다.
   */
  doubleClickRow?(rowKey: string): ScreenArrangeResult;
  /** 행 체크 칸을 누른 것과 같다(ag-grid 선택 → 그리드의 onRowSelect). `only` 면 나머지 체크를 푼다. 없으면 체크 칸이 없는 목록이다. */
  checkRows?(rowKeys: readonly string[], on: boolean, only?: boolean): ScreenArrangeResult;
  /** 걸러져 숨었지만 체크가 남은 행 수. `rows()` 에는 보이지 않는다. 체크 칸이 없으면 없다. */
  checkedHidden?(): number;
  /** 행을 끌어 트리 노드에 놓은 것과 같다. `treeId` 를 비우면 첫 트리. 없으면 트리로 옮길 수 없는 목록이다. */
  dropRows?(rowKeys: readonly string[], nodeId: string, treeId?: string): Promise<ScreenDropResult>;
  /** 놓을 수 있는 트리 이름(`GridRowDropZone.treeId`). */
  dropTo?(): string[];
  /** 그리드 설정 메뉴. 없으면 설정 메뉴가 없는 목록이다. */
  menu?: ScreenGridMenu;
  /** 목록이 아니라 입력 폼(행 하나)일 때. */
  form?: ScreenFormOps;
  /** 그리드 요소. 놓인 GridPanel 의 [행추가] 단추를 찾을 때 쓴다. */
  el?(): HTMLElement | null;
  /** 값을 넣거나 행을 고를 때 열려 있어도 되는 대화 상자 수 — 대화 상자 안 목록이면 그 창까지. 없거나 0 이면 화면 목록이다. 입력 폼은 form.layers 를 쓴다. */
  layers?(): number;
  /** 목록이 놓인 대화 상자의 제목. 대화 상자 밖이면 "". */
  place?(): string;
}

/** 그리드 설정 메뉴·오른쪽 클릭 메뉴에 있는 일. */
export interface ScreenGridMenu {
  /** 지금 쓸 수 있는 명령. */
  items(): string[];
  run(command: string, arg: unknown): ScreenGridMenuRunResult | Promise<ScreenGridMenuRunResult>;
  /** 걸린 검색어·칸별 조건. */
  filters(): string[];
  /** 스위치의 지금 값(없는 스위치는 undefined). 쪽으로 나눠 받는 목록이면 thisPageOnly — 엑셀·필터가 지금 쪽에만 걸린다. */
  state(): { filterRow?: boolean; autoSave?: boolean; rangeMode?: boolean; thisPageOnly?: boolean };
}

/** 조회 영역 설정 메뉴. 저장·초기화는 확인 창에서 사람이 답한다. */
export interface ScreenSearchMenu {
  items(): string[];
  run(command: string): ScreenArrangeResult;
}

/** 단추가 막힌 까닭 — 「권한」 = 사용자 권한 없음, 「AI 권한」 = 도우미가 누를 권한 없음(사람은 누를 수 있다). */
export type ScreenDisabledBy = "권한" | "AI 권한";

/** 화면의 단추 — 화면 머리·목록 머리 단추와 공통 Button. 숨은 단추와 aiPress 「never」 단추는 오르지 않는다. */
export interface ScreenAction {
  /** 탭 안에서 겹치지 않는 이름. 단추가 그려져 있는 동안 바뀌지 않는다. */
  id: string;
  /** 화면에 보이는 단추 글. */
  label: string;
  /** 놓인 자리의 제목(대화 상자·GridPanel·ContentPanel). 없으면 "". */
  place: string;
  /**
   * 화면 제목을 자리로 빌린 머리 단추면 본래 자리 ""(13j). 자리 밖 머리 단추의 이름이 다른 단추와 겹칠 때만 붙는다.
   * place 는 이름으로 고를 때 쓰고, 단추가 어느 건에 일하는지(머리 단추인지)는 이 값으로 본다.
   */
  ownPlace?: string;
  kind: AiPress;
  /** 본문 단추(공통 Button)면 "body". 없으면 화면·목록 머리 단추. */
  source?: ButtonSource;
  /** 새로 쓰기를 시작할 뿐 저장하지 않는 단추인가([신규]·[추가]). */
  startsNew: boolean;
  /** 화면이 준 권한 액션 코드(search·save·cancel 등). cancel 은 건 열기처럼 본다. */
  action?: string;
  /** 그리드 행 안의 단추면 그 행의 키(ag-row 의 row-id). */
  row?: string;
  /** 「selected」 면 목록에서 고른(연) 행에 일하는 단추다 — 체크한 행에는 일하지 않는다(GridPanel [행삭제]·[행복사], 13i). */
  target?: "selected";
  /** target 이 selected 일 때 — 단추가 지금 일할 행의 키(rows() 의 __key). 고른 행이 없거나 목록 데이터에 없으면 null. */
  selectedRow?(): string | null;
  /** 도우미가 누를 수 없다. 사람은 누를 수 있어도 AI 권한이 없으면 참이다(disabledBy 「AI 권한」). */
  disabled: boolean;
  /**
   * 막힌 까닭 — 「권한」 이면 사용자에게 그 일의 권한이 없어 막혔다(값을 넣어도 풀리지 않는다).
   * 「AI 권한」 이면 사람은 누를 수 있지만 도우미에게 누를 권한이 없다(D48, 역할 퍼미션 AI_PERM). 사람 권한 막힘이 먼저다.
   * 없으면 화면이 막았거나 까닭을 모른다.
   */
  disabledBy?: ScreenDisabledBy;
  el(): HTMLElement | null;
  /** 사람이 누른 것과 같다. 화면 처리 함수가 Promise 를 주면 그대로 준다. 누를 수 없으면(사라짐·숨음·막힘) 던진다. */
  run(): unknown;
}

/** 고른 행에 일하는 단추(target selected)가 지금 일할 행 — 그 행이 든 목록과 행의 복사본(rows() 의 행과 같은 모양). */
export interface ScreenPressTarget {
  gridId: string;
  /** 목록 제목. */
  title: string;
  /** rows() 의 __key. */
  rowKey: string;
  row: Record<string, unknown>;
}

export interface ScreenActionHandle {
  /** 지금 보이는 단추. */
  list(): ScreenAction[];
}

/** 입력 폼에만 있는 조작. */
export interface ScreenFormOps {
  /** 지금 폼이 담은 것의 이름("신규" 포함). 열린 것이 없으면 null. */
  recordKey(): string | null;
  canNew(): boolean;
  /** [신규] 단추를 누른 것과 같다. */
  startNew(): void;
  /** 대화 상자 안의 폼인가. */
  dialog(): boolean;
  /** 연 뒤에 고친 것이 남아 있을 수 있는가. 저장한 뒤에도 참일 수 있다. */
  touched?(): boolean;
  /**
   * touched 가운데 사람이 손으로 고친 것이 남았는가 — 도우미가 넣은 값은 세지 않는다. 없으면 가를 수 없는 폼이다
   * (markClean aiOnly 가 지우지 않는다).
   */
  handTouched?(): boolean;
  /** 지금 값을 저장한 것으로 본다 — 이 뒤로 다시 고치기 전까지 touched·handTouched 는 거짓. 도우미가 저장 성공을 본 뒤 부른다. */
  markClean?(): void;
  /** 폼이 놓인 자리(대화 상자·GridPanel·ContentPanel) 요소. 누른 단추가 이 폼의 것인지 볼 때 쓴다. */
  box?(): HTMLElement | null;
  /** 칸이 모두 목록 머리(제목 줄)에 놓였는가 — 목록을 거르거나 보는 도구라 건이 아니다. */
  toolbar?(): boolean;
  /** 값을 넣을 때 열려 있어도 되는 대화 상자 수. 없으면 대화 상자 폼은 1, 아니면 0. */
  layers?(): number;
  fieldType(column: string): string;
}

export interface ScreenEntry {
  searches: readonly ScreenSearchHandle[];
  /** 탭 안에서 겹치지 않는 이름 → 그리드. */
  grids: ReadonlyMap<string, ScreenGridHandle>;
  /** 지금 보이는 단추. */
  actions?: readonly ScreenAction[];
  /** 화면이 일부만 조회했는가. */
  limited: boolean;
  /** 탭 안에서 겹치지 않는 이름 → 트리. 보이는 트리만 든다. */
  trees?: ReadonlyMap<string, ScreenTreeHandle>;
}

/** 트리 노드 하나. 부모가 먼저, 형제는 화면 순서다. */
export interface ScreenTreeNode {
  id: string;
  label: string;
  /** 뿌리가 0. */
  depth: number;
  parentId: string | null;
  expanded: boolean;
  selected: boolean;
  hasChildren: boolean;
}

export interface ScreenTreeHandle {
  /** 화면이 준 treeId(기본 "main"). 등록소가 한 탭 안에서 겹치지 않게 이름을 붙인다. */
  treeId: string;
  title(): string;
  /** 모든 노드(접힌 노드 아래도 포함). */
  nodes(): ScreenTreeNode[];
  /** 노드를 누른 것과 같다. 없으면 고를 수 없는 트리다. */
  select?(id: string): void;
  /** 화살표를 누른 것과 같다. 바뀐 펼친 노드 목록을 준다. 없으면 펼침을 바꿀 수 없는 트리다. */
  expand?(id: string, open: boolean): string[];
  /** 지금 보이는가. 없으면 보인다. */
  visible?(): boolean;
}

export interface ScreenCellChange {
  gridId: string;
  rowKey: string;
  column: string;
  columnLabel: string;
  before: unknown;
  after: unknown;
}

export interface ScreenGridDescription {
  gridId: string;
  title: string;
  rowKey: string;
  rowCount: number;
  columns: ScreenColumn[];
  /** 대화 상자 안 목록이면 그 창의 제목. 창이 열린 동안 뒤 화면 목록은 canFill 이 false 다. */
  place?: string;
  /** 값을 넣을 수 있는 그리드인가. */
  canFill: boolean;
  /** 행 순서를 바꿀 수 있는 그리드인가(moveRows). */
  canReorder: boolean;
  /** 행 체크 칸이 있는가. 체크한 행은 `rows()` 의 `__checked` 로 보인다. */
  checkable?: boolean;
  /** 행을 더블클릭해 일하는 목록인가(`screen.doubleClickRow`). 화면이 막았거나(`aiDoubleClick: "never"`) 더블클릭 처리가 없으면 없다. */
  canDoubleClick?: boolean;
  /** 저장 전 지움 표시한 행 수(0 이면 없음) — 걸러 숨은 행 포함. 보이는 지움 표시 행은 목록에 남아 rowCount 와 `rows()`(`__deleted`)에 든다. */
  deleted?: number;
  /** 걸러져 숨었지만 체크가 남은 행 수(0 이면 없음). 이 행에도 체크한 행에 일하는 단추가 일한다. */
  checkedHidden?: number;
  /** 설정 메뉴 명령과 지금 상태. */
  menu?: { items: string[]; filters: string[]; filterRow?: boolean; autoSave?: boolean; rangeMode?: boolean };
  /** 행을 옮겨 놓을 수 있는 트리 이름(`screen.dropRows`). 없으면 옮길 수 없다. */
  dropTo?: string[];
}

/** 입력 폼. */
export interface ScreenFormDescription {
  gridId: string;
  title: string;
  /** 값을 넣을 때 쓰는 행 키. 열린 것이 없으면 null. */
  key: string | null;
  canNew: boolean;
  /** 연 뒤에 고친 것이 있는가(있을 수 있으면 true). */
  edited?: boolean;
  /** 목록 머리에 놓인 도구 칸뿐이다(목록 거르기·보기) — 건이 아니다. */
  toolbar?: boolean;
  fields: (Omit<ScreenColumn, "type"> & { value: string; type: string })[];
}

/** 화면 설명에 싣는 단추. */
export interface ScreenButtonDescription {
  id: string;
  label: string;
  place: string;
  kind: "direct" | "confirm";
  disabled: boolean;
  /** 막힌 까닭 — 「권한」 이면 권한이 없어 막혔다. 「AI 권한」 이면 사람만 누를 수 있다(도우미는 누르지 않는다). 없으면 화면이 막았거나 까닭을 모른다. */
  disabledBy?: ScreenDisabledBy;
  row?: string;
  /** 「고른 행에 일함」 이면 체크한 행이 아니라 openRow 로 고른 행에 일하는 단추다(GridPanel [행삭제]·[행복사], 13i). */
  acts?: "고른 행에 일함";
}

/** 단추를 누른 결과. */
export interface ScreenPressResult {
  pressed: true;
  /** 누른 뒤 화면이 띄운 글. answered 「yes」는 도우미가 대신 [확인] 을 누른 확인 창이다. */
  messages: { type: ScreenMessageType; text: string; answered?: "yes" | "shown" }[];
  /** 기다린 시간(ms). */
  waited: number;
  forms: { gridId: string; key: string | null }[];
  /** 목록마다 행 수(보이는 행). deleted 는 저장 전 지움 표시한 행 수(있을 때만, 걸러 숨은 행 포함) — 보이는 지움 표시 행은 count 에 든다. */
  grids: { gridId: string; count: number; deleted?: number }[];
  /** 누른 뒤 열려 있는 맨 위 대화 상자의 제목. 이때 buttons() 에는 그 안의 단추만 나온다. 없으면 열린 창이 없다. */
  dialog?: string;
  /**
   * 누른 뒤 단추와 같은 자리(대화 상자·그리드 패널·내용 패널)에 새로 뜬 오류 알림 글(role="alert", 빨간 Mantine Alert). 누르기 전에 있던 글·안내 표지·창과 똑같은 글은 뺀다.
   * messages 에는 섞지 않는다 — 성공 글과 함께 오면 성공이 이기므로 오류로 칠지는 부른 쪽이 정한다. 없으면 없다.
   */
  alerts?: string[];
}

export interface ScreenDescription {
  conditions: ScreenField[];
  canSearch: boolean;
  /** 조회할 수 있는 영역이 둘 이상일 때만 — 영역 이름. `search(이름)` 으로 고른다. */
  searchAreas?: string[];
  grids: ScreenGridDescription[];
  /** 입력 폼. 없으면 빈 배열. */
  forms: ScreenFormDescription[];
  /** 조회 영역 설정 메뉴 명령. */
  searchMenu: string[];
  /** 누를 수 있는 [신규]·[추가] 단추 이름. */
  newButtons: string[];
  /** 지금 보이는 단추(막힌 것 포함). */
  buttons: ScreenButtonDescription[];
  /** 맨 위 대화 상자에 도우미가 누를 단추가 없어 막혔을 때의 글(사용자에게 그 창을 닫아 달라고 안내). 그때 buttons 는 빈다. */
  blockedBy?: string;
  limited: boolean;
  /** 트리 — 뿌리와 펼친 노드의 자식까지 최대 200개. more 는 그 밖에 보이는 노드 수. */
  trees: ScreenTreeDescription[];
}

export interface ScreenTreeDescription {
  treeId: string;
  title: string;
  nodes: ScreenTreeNode[];
  more: number;
}
