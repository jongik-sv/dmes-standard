/** @vitest-environment happy-dom */

// 대화 상자(공통 Modal) 안 목록도 화면 목록처럼 다룬다 — 읽기·체크·행추가·칸 넣기(13f-C).
// 창이 열린 동안 뒤 화면 목록은 고칠 수 없다(사람도 창 밖을 만질 수 없다). 창을 닫으면 다시 고칠 수 있다.
import { act, createElement, useState, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { MantineProvider } from "@mantine/core";
import { Button } from "../../src/components/form/Button";
import { AgDataGrid } from "../../src/components/grid/AgDataGrid";
import { GridPanel } from "../../src/components/grid/GridPanel";
import { Modal } from "../../src/components/modal";
import { TabPageContext } from "../../src/portal-shell/tab-page-context";
import { createScreenSession, screenOpsStore } from "../../src/screen-ops";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const TAB = { pageId: "mcm:csa/x", serviceId: "", tabId: "t1" };
const h = createElement;
let container: HTMLDivElement;
let root: Root;

const settle = (ms = 60) =>
  act(async () => {
    await new Promise((r) => setTimeout(r, ms));
  });

async function render(node: ReactNode) {
  await act(async () => {
    root.render(h(MantineProvider, null, h(TabPageContext.Provider, { value: TAB }, node)));
  });
  await settle();
}

/** 실제처럼 갱신이 기다리는 중에도 반영되게 act 밖에서 돌린다. */
const during = async <T,>(p: () => Promise<T>): Promise<T> => {
  const g = globalThis as Record<string, unknown>;
  g.IS_REACT_ACT_ENVIRONMENT = false;
  try {
    return await p();
  } finally {
    g.IS_REACT_ACT_ENVIRONMENT = true;
  }
};

// happy-dom 은 배치를 계산하지 않아 붙은 창 수로 본다(호스트는 보이는 창 수).
const blocked = (dialogs: number) => (document.querySelectorAll('[aria-modal="true"]').length > dialogs ? "대화 상자가 열려 있습니다" : null);
const session = () => createScreenSession(() => screenOpsStore.get("t1"), { blocked });

beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

type Row = Record<string, unknown>;
const FIELD_COLUMNS = [{ key: "MENU_NM", header: "메뉴명", editable: true }];

/** 화면 목록 하나와 [필드 관리] 로 여는 「메뉴 필드 관리」 창(목록 + [행추가] + [저장]). */
function Screen({ onSave = () => {} }: { onSave?: (rows: Row[]) => void }) {
  const [page, setPage] = useState<Row[]>([{ id: 1, name: "가", memo: "" }]);
  const [open, setOpen] = useState(false);
  const [fields, setFields] = useState<Row[]>([
    { rid: "f1", MENU_NM: "기준 정보" },
    { rid: "f2", MENU_NM: "생산" },
  ]);
  return h(
    "div",
    null,
    h(
      GridPanel,
      { title: "메뉴 목록" } as never,
      h(AgDataGrid, {
        columns: [{ key: "name", header: "이름" }, { key: "memo", header: "메모", editable: true }],
        data: page,
        rowKey: "id",
        height: "auto",
        selectable: true,
        onCellValueChanged: (e: { rowKey: string | number; field: string; newValue: unknown }) => setPage((p) => p.map((r) => (r.id === e.rowKey ? { ...r, [e.field]: e.newValue } : r))),
      } as never),
      h(Button, { onClick: () => setOpen(true) }, "필드 관리"),
    ),
    h(
      Modal,
      {
        open,
        title: "메뉴 필드 관리",
        onClose: () => setOpen(false),
        footer: h("div", null, h(Button, { onClick: () => setOpen(false) }, "닫기"), h(Button, { variant: "primary", onClick: () => onSave(fields) }, "저장")),
      } as never,
      h(
        GridPanel,
        { title: "메뉴 필드 목록", showAddButton: true, data: fields, columns: FIELD_COLUMNS, rowKey: "rid", onDataChange: (next: Row[]) => setFields(next) } as never,
        h(AgDataGrid, {
          gridId: "modal-field",
          columns: FIELD_COLUMNS,
          data: fields,
          rowKey: "rid",
          height: "auto",
          selectable: true,
          multiSelect: true,
          onCellValueChanged: (e: { rowKey: string | number; field: string; newValue: unknown }) => setFields((p) => p.map((r) => (r.rid === e.rowKey ? { ...r, [e.field]: e.newValue } : r))),
        } as never),
      ),
    ),
  );
}

async function openDialog() {
  const s = session();
  await during(() => s.pressButton(s.findButton("필드 관리"), { confirmed: true, stillValid: () => true }));
  await settle(400);
}

const gridOf = (gridId: string) => session().describe()?.grids.find((g) => g.gridId === gridId);

describe("대화 상자 안 목록", () => {
  it("describe 가 창 안 목록을 창 제목 자리(place)와 함께 싣는다. 뒤 화면 목록은 고칠 수 없다고 싣는다", async () => {
    await render(h(Screen));
    expect(gridOf("main")).toMatchObject({ title: "메뉴 목록", canFill: true });
    expect(gridOf("main")?.place).toBeUndefined();
    await openDialog();
    expect(gridOf("modal-field")).toMatchObject({ title: "메뉴 필드 목록", place: "메뉴 필드 관리", rowCount: 2, canFill: true, checkable: true });
    expect(gridOf("main")).toMatchObject({ canFill: false });
  });

  it("창 안 목록의 행을 읽고 체크한다", async () => {
    await render(h(Screen));
    await openDialog();
    const s = session();
    expect((await s.rows("modal-field")).rows.map((r) => r.MENU_NM)).toEqual(["기준 정보", "생산"]);
    expect(await during(() => s.checkRows("modal-field", ["f2"], true))).toMatchObject({ checked: ["f2"] });
  });

  it("창 안 목록에 행을 더하고 새 행 칸에 값을 넣는다 — 저장 전 변경으로 센다", async () => {
    await render(h(Screen));
    await openDialog();
    const s = session();
    expect(await during(() => s.addRow("modal-field"))).toMatchObject({ added: true, rowCount: 3 });
    await settle();
    const added = (await s.rows("modal-field")).rows.find((r) => r.__status === "inserted" || r.__key);
    const key = String(added?.__key ?? added?.rid);
    s.fillCell("modal-field", key, "MENU_NM", "품질");
    let c!: ReturnType<typeof s.commit>;
    await act(async () => void (c = s.commit()));
    expect(c.skipped).toEqual([]);
    expect(c.applied).toMatchObject([{ gridId: "modal-field", column: "MENU_NM", after: "품질" }]);
    await settle();
    expect((await s.rows("modal-field")).rows.map((r) => r.MENU_NM)).toEqual(["기준 정보", "생산", "품질"]);
    expect(s.gridChanges("modal-field")).toMatchObject({ cellRows: 1 });
  });

  it("창이 열린 동안 뒤 화면 목록은 값을 넣거나 체크할 수 없고, 창을 닫으면 다시 된다", async () => {
    await render(h(Screen));
    await openDialog();
    const s = session();
    expect(() => s.fillCell("main", 1, "memo", "x")).toThrow("대화 상자가 열려 있습니다");
    await expect(during(() => s.checkRows("main", ["1"], true))).rejects.toThrow("대화 상자가 열려 있습니다");
    // 창을 닫는다 — 창 안 목록은 내려가고 뒤 화면 목록은 다시 고칠 수 있다.
    await during(() => s.pressButton(s.findButton("닫기"), { confirmed: true, stillValid: () => true }));
    await settle(400);
    expect(gridOf("modal-field")).toBeUndefined();
    expect(gridOf("main")).toMatchObject({ canFill: true });
    const t = session();
    t.fillCell("main", 1, "memo", "x");
    let c!: ReturnType<typeof t.commit>;
    await act(async () => void (c = t.commit()));
    expect(c.skipped).toEqual([]);
    expect(await during(() => t.checkRows("main", ["1"], true))).toMatchObject({ checked: ["1"] });
  });
});
