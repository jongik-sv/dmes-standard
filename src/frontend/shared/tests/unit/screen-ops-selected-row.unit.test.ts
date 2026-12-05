/** @vitest-environment happy-dom */

// GridPanel 내장 [행삭제]·[행복사] 는 체크한 행이 아니라 고른 행(selectedRowKey)에 일한다(13i).
// AI 가 체크만 하고 누르면 다른 행이 지워진다 — 등록소가 고른 행을 알리고, 고른 행이 없거나 체크와 어긋나면 누르지 않는다.
import { act, createElement as h, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MantineProvider } from "@mantine/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AgDataGrid, GridPanel } from "../../src/components/grid";
import { TabPageContext } from "../../src/portal-shell/tab-page-context";
import { createScreenSession, screenOpsStore } from "../../src/screen-ops";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const COLS = [
  { key: "ID", header: "번호" },
  { key: "NAME", header: "이름" },
];
type Row = Record<string, unknown>;
const ROWS: Row[] = [
  { ID: "A", NAME: "가" },
  { ID: "B", NAME: "나" },
  { ID: "C", NAME: "다" },
];

// 조사는 단추 이름 끝 글자에 맞춘다 — 「행삭제」「행복사」 는 받침이 없어 「는」「가」(고침 1회 #2).
const NO_PICK = (label: string) => `[${label}] 는 목록에서 고른(연) 행에 일합니다. 먼저 openRow 로 그 행을 고르세요. 체크는 이 단추에 쓰이지 않습니다.`;
const MISMATCH = (label: string) => `체크한 행과 고른 행이 다릅니다 — openRow 로 [${label}] 가 일할 행을 고르고, 다른 행 체크는 checkRows(…, false) 로 푸세요.`;

let root: Root | null = null;
let box: HTMLDivElement;
const session = () => createScreenSession(() => screenOpsStore.get("sr"));
const run = async <T,>(p: () => Promise<T>): Promise<T> => {
  const g = globalThis as Record<string, unknown>;
  g.IS_REACT_ACT_ENVIRONMENT = false;
  try {
    return await p();
  } finally {
    g.IS_REACT_ACT_ENVIRONMENT = true;
  }
};
const wait = (ms: number) => run(() => new Promise((r) => setTimeout(r, ms)));

/** 메뉴 관리처럼 — 행삭제로 빠진 행은 지움 표시를 달고 목록에 남는다. 행을 누르면 그 행을 고른다. */
function Screen({ panel = {} }: { panel?: Record<string, unknown> } = {}) {
  const [rows, setRows] = useState<Row[]>(ROWS);
  const [sel, setSel] = useState<string | null>(null);
  const [checked, setChecked] = useState<string[]>([]);
  const onDataChange = (next: Row[]) =>
    setRows((prev) => {
      const keep = new Set(next.map((r) => r.ID));
      const removed = prev.filter((r) => !keep.has(r.ID)).map((r) => ({ ...r, nativeeditor_status: "deleted" }));
      return [...next, ...removed];
    });
  return h(
    GridPanel,
    { title: "목록", showDeleteButton: true, showCopyButton: true, data: rows, rowKey: "ID", columns: COLS, selectedRowKey: sel, onDataChange, ...panel } as never,
    h(AgDataGrid, {
      gridId: "list",
      columns: COLS,
      data: rows,
      rowKey: "ID",
      selectable: true,
      multiSelect: true,
      selectedRows: checked,
      onRowSelect: (ids: string[]) => setChecked(ids),
      highlightedRowKey: sel,
      onRowClick: (r: Row) => setSel(String(r.ID)),
    } as never),
  );
}

async function mount(view: () => ReturnType<typeof h> = () => h(Screen)) {
  box = document.createElement("div");
  document.body.appendChild(box);
  root = createRoot(box);
  await act(async () => root?.render(h(MantineProvider, null, h(TabPageContext.Provider, { value: { pageId: "x:y", serviceId: "", tabId: "sr" } }, view()))));
  await wait(400);
}

afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  box.remove();
});

describe("고른 행에 일하는 내장 단추(13i)", () => {
  it("selected_target_registered: [행삭제]·[행복사] 는 고른 행에 일한다고 등록한다. 화면 단추는 아니다", async () => {
    await mount();
    const action = screenOpsStore.get("sr")?.actions?.find((a) => a.label === "행삭제");
    expect(action?.target).toBe("selected");
    expect(action?.selectedRow?.()).toBeNull();
    expect(screenOpsStore.get("sr")?.actions?.find((a) => a.label === "행복사")?.target).toBe("selected");
  });

  it("acts_selected_row_in_list: buttons()·describe 는 [행삭제]·[행복사] 가 고른 행에 일한다고 적는다(I3)", async () => {
    await mount();
    const s = session();
    for (const list of [s.buttons(), s.describe()?.buttons ?? []]) {
      expect(list.find((b) => b.label === "행삭제")).toMatchObject({ acts: "고른 행에 일함" });
      expect(list.find((b) => b.label === "행복사")).toMatchObject({ acts: "고른 행에 일함" });
    }
  });

  it("no_selection_refused: 고른 행이 없으면 체크했어도 누르지 않는다 — 막힘 글이 아니라 openRow 로 고르라는 글", async () => {
    await mount();
    const s = session();
    await run(() => s.checkRows("list", ["A"], true));
    expect(() => s.findButton("행삭제")).toThrow(NO_PICK("행삭제"));
    expect(() => s.findButton("행복사")).toThrow(NO_PICK("행복사"));
  });

  it("checked_other_row_refused: A 를 체크하고 B 를 고르면 누르지 않는다 — 찾기·누르기·newForm 모두", async () => {
    await mount();
    const s = session();
    await run(() => s.openRow("list", "B"));
    await run(() => s.checkRows("list", ["A"], true));
    expect(() => s.findButton("행삭제")).toThrow(MISMATCH("행삭제"));
    expect(() => s.findButton("행복사")).toThrow(MISMATCH("행복사"));
    expect(() => s.findButton("행복사")).not.toThrow("지울");
    // 찾은 뒤에 체크가 바뀌어도 누르는 순간 다시 본다.
    const del = screenOpsStore.get("sr")!.actions!.find((a) => a.label === "행삭제")!;
    await expect(run(() => s.pressButton(del, { confirmed: true, stillValid: () => true }))).rejects.toThrow(MISMATCH("행삭제"));
    await expect(run(() => s.newForm("행복사"))).rejects.toThrow(MISMATCH("행복사"));
    expect((await run(() => s.rows("list"))).rows.map((r) => r.__status ?? "")).toEqual(["", "", ""]);
  });

  it("open_row_then_press: openRow A → 대상은 A → 누르면 A 가 지움 표시된다", async () => {
    await mount();
    const s = session();
    await run(() => s.openRow("list", "A"));
    const b = s.findButton("행삭제");
    expect(s.pressTarget(b)).toMatchObject({ gridId: "list", title: "목록", rowKey: "A", row: { ID: "A", NAME: "가" } });
    await run(() => s.pressButton(b, { confirmed: true, stillValid: () => true, waitMs: 50 }));
    await wait(50);
    const rows = (await run(() => s.rows("list"))).rows;
    expect(rows.find((r) => r.ID === "A")).toMatchObject({ __status: "deleted" });
    expect(rows.filter((r) => r.__status === "deleted").map((r) => r.ID)).toEqual(["A"]);
  });

  it("checked_same_row_ok: 고른 행이 체크한 행 가운데 있으면 누를 수 있다", async () => {
    await mount();
    const s = session();
    await run(() => s.openRow("list", "A"));
    await run(() => s.checkRows("list", ["A", "C"], true));
    expect(s.pressTarget(s.findButton("행삭제"))).toMatchObject({ rowKey: "A" });
  });

  it("row_on_target_button: [행삭제] 에 row 를 주면 체크가 아니라 openRow 로 고르라고 알린다", async () => {
    await mount();
    const s = session();
    await run(() => s.openRow("list", "A"));
    expect(() => s.findButton("행삭제", { row: "B" })).toThrow("row 없이 press 하세요. 이 단추는 목록에서 고른(연) 행에 일합니다 — 먼저 openRow 로 그 행을 고르세요. 체크는 이 단추에 쓰이지 않습니다.");
  });
});

describe("화면 단추 aiTarget(13i 고침 1회 #6)", () => {
  /** 화면이 만든 [행취소] — 고른 행에 일한다. aiTarget 이 없는 [체크 지우기] 는 체크한 행에 일한다. */
  const cancel = vi.fn();
  const panel = {
    showDeleteButton: false,
    showCopyButton: false,
    buttons: [
      { id: "btn_rowCancel", label: "행취소", onClick: cancel, aiTarget: "selected" },
      { id: "btn_checked", label: "체크 지우기", onClick: () => undefined },
    ],
  };

  it("screen_button_ai_target: aiTarget 단추는 고른 행 단추로 오르고 카드 대상은 연 행이다. 체크와 어긋나면 누르지 않는다", async () => {
    await mount(() => h(Screen, { panel }));
    const s = session();
    const actions = screenOpsStore.get("sr")?.actions ?? [];
    expect(actions.find((a) => a.label === "행취소")?.target).toBe("selected");
    expect(actions.find((a) => a.label === "체크 지우기")?.target).toBeUndefined();
    expect(s.buttons().find((b) => b.label === "행취소")).toMatchObject({ acts: "고른 행에 일함" });
    // 고른 행이 없으면 거절(단추는 막혀 있지 않아도).
    expect(() => s.findButton("행취소")).toThrow("[행취소] 는 목록에서 고른(연) 행에 일합니다.");
    await run(() => s.openRow("list", "B"));
    expect(s.pressTarget(s.findButton("행취소"))).toMatchObject({ rowKey: "B", row: { NAME: "나" } });
    await run(() => s.checkRows("list", ["A"], true));
    expect(() => s.findButton("행취소")).toThrow("체크한 행과 고른 행이 다릅니다 — openRow 로 [행취소] 가 일할 행을 고르고");
    // 사람이 누르는 것은 그대로 — 처리 함수가 불린다.
    await act(async () => void (document.getElementById("btn_rowCancel") as HTMLButtonElement).click());
    expect(cancel).toHaveBeenCalledTimes(1);
  });
});

describe("행 더하기는 고른 행 단추를 누르지 않는다(13i 고침 1회 #4)", () => {
  it("add_row_skips_selected_target: 이름이 새로 쓰기 같아도([복사 추가]) 고른 행에 일하는 단추는 addRow·이름 없는 newForm 이 누르지 않는다", async () => {
    await mount(() => h(Screen, { panel: { copyButtonLabel: "복사 추가" } }));
    const s = session();
    await run(() => s.openRow("list", "A"));
    await expect(run(() => s.addRow("list"))).rejects.toThrow("행을 더하는 단추가 없습니다");
    await expect(run(() => s.newForm())).rejects.toThrow();
    expect((await run(() => s.rows("list"))).rows).toHaveLength(3);
  });
});

describe("지운 행 보이기(13i I2)", () => {
  it("deleted_row_visible: [행삭제] 뒤 지움 표시 행은 rows() 에 __deleted·__status 로, 화면 설명·누른 결과에 지운 행 수로 보인다", async () => {
    await mount();
    const s = session();
    await run(() => s.openRow("list", "A"));
    const out = await run(() => s.pressButton(s.findButton("행삭제"), { confirmed: true, stillValid: () => true, waitMs: 50 }));
    await wait(50);
    const rows = (await run(() => s.rows("list"))).rows;
    // 화면이 지움 표시를 달아 목록에 남긴 행 — 행 수(3)는 그대로라 표시로 알아본다.
    expect(rows).toHaveLength(3);
    expect(rows.find((r) => r.ID === "A")).toMatchObject({ __status: "deleted", __deleted: true });
    expect(rows.filter((r) => r.__deleted === true).map((r) => r.ID)).toEqual(["A"]);
    expect(s.describe()?.grids.find((g) => g.gridId === "list")).toMatchObject({ rowCount: 3, deleted: 1 });
    expect(s.gridChanges("list")).toMatchObject({ deleted: 1 });
    // 누른 결과도 지운 행 수를 준다(누른 바로 뒤 화면).
    const after = await run(() => s.openRow("list", "B"));
    expect(after.grids.find((g) => g.gridId === "list")).toEqual({ gridId: "list", count: 3, deleted: 1 });
    expect(out.grids.find((g) => g.gridId === "list")?.count).toBe(3);
  });

  it("deleted_count_includes_hidden: 지운 행 수는 걸러 숨은 지움 표시 행도 센다 — rows()·rowCount 에는 보이는 행만(고침 1회 #3)", async () => {
    await mount();
    const s = session();
    await run(() => s.openRow("list", "A"));
    await run(() => s.pressButton(s.findButton("행삭제"), { confirmed: true, stillValid: () => true, waitMs: 50 }));
    await wait(50);
    // 「나」 로 걸러 지움 표시한 A(가)를 숨긴다.
    await run(() => s.gridMenu("list", "quickFilter", "나"));
    await wait(400);
    const got = await run(() => s.rows("list"));
    expect(got.rows.map((r) => r.ID)).toEqual(["B"]);
    expect(s.describe()?.grids.find((g) => g.gridId === "list")).toMatchObject({ rowCount: 1, deleted: 1 });
  });

  it("row_state_deleted: _rowState 「deleted」 행도 __deleted 다", async () => {
    const data: Row[] = [
      { ID: "A", NAME: "가", _rowState: "deleted" },
      { ID: "B", NAME: "나" },
    ];
    await mount(() => h(AgDataGrid, { gridId: "plain", columns: COLS, data, rowKey: "ID" } as never));
    const rows = (await run(() => session().rows("plain"))).rows;
    expect(rows.map((r) => [r.ID, r.__deleted ?? false, r.__status ?? ""])).toEqual([
      ["A", true, "deleted"],
      ["B", false, ""],
    ]);
  });
});
