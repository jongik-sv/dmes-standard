/** 화면 조작 등록소의 모양 — 조회 조건 영역과 그리드가 자기를 올리고, 도우미(AI 채팅창 등)가 읽고 부른다. */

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
}

export interface ScreenSort {
  column: string;
  dir: "asc" | "desc";
}

/** 옮긴 열이 놓일 자리. */
export type ScreenColumnPlace = "first" | "last" | { before: string } | { after: string };

export type ScreenArrangeResult = { ok: true } | { ok: false; reason: string };

export type ScreenCellCheck =
  | { ok: true; before: unknown; after: unknown; columnLabel: string }
  | { ok: false; reason: string };

export interface ScreenGridHandle {
  /** 화면이 준 gridId(기본 "main"). 등록소가 한 탭 안에서 겹치지 않게 이름을 붙인다. */
  gridId: string;
  title(): string;
  rowKey: string;
  /** 지금 보이는 순서의 열. */
  columns(): ScreenColumn[];
  /** 지금 보이는 행의 복사본과 필터로 숨은 행 수. 고친 칸은 행의 `__edited` 에 열 키로 담긴다. */
  rows(): { rows: Record<string, unknown>[]; hidden: number };
  rowCount(): number;
  loading(): boolean;
  /** 행 묶음이 바뀔 때마다 커진다. */
  version(): number;
  editedCount(): number;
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
  /** 행을 누른 것과 같다(체크는 바꾸지 않는다). 없으면 행을 눌러 여는 목록이 아니다. */
  openRow?(rowKey: string): ScreenArrangeResult;
  /** 목록이 아니라 입력 폼(행 하나)일 때. */
  form?: ScreenFormOps;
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
  fieldType(column: string): string;
}

export interface ScreenEntry {
  searches: readonly ScreenSearchHandle[];
  /** 탭 안에서 겹치지 않는 이름 → 그리드. */
  grids: ReadonlyMap<string, ScreenGridHandle>;
  /** 화면이 일부만 조회했는가. */
  limited: boolean;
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
  /** 값을 넣을 수 있는 그리드인가. */
  canFill: boolean;
}

/** 입력 폼. */
export interface ScreenFormDescription {
  gridId: string;
  title: string;
  /** 값을 넣을 때 쓰는 행 키. 열린 것이 없으면 null. */
  key: string | null;
  canNew: boolean;
  fields: (Omit<ScreenColumn, "type"> & { value: string; type: string })[];
}

export interface ScreenDescription {
  conditions: ScreenField[];
  canSearch: boolean;
  grids: ScreenGridDescription[];
  /** 입력 폼. 없으면 빈 배열. */
  forms: ScreenFormDescription[];
  limited: boolean;
}
