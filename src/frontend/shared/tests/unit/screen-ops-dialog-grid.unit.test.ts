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
import { MessageProvider, useMessage } from "../../src/components/message-provider";
import { TabPageContext } from "../../src/portal-shell/tab-page-context";
import { createScreenSession, screenOpsStore } from "../../src/screen-ops";
import { openDialogs } from "../../src/screen-ops/auto-form";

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
// 맨 위 창에 누를 단추가 없으면 호스트처럼 창을 닫아 달라는 안내를 붙인다.
const blocked = (dialogs: number, opts?: { topPressable?: boolean }) =>
  document.querySelectorAll('[aria-modal="true"]').length > dialogs
    ? `대화 상자가 열려 있습니다${opts?.topPressable === false ? ". 사용자에게 창을 닫아 달라고 안내하세요" : ""}`
    : null;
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
      { title: "메뉴 목록", showAddButton: true, data: page, columns: [{ key: "name", header: "이름" }, { key: "memo", header: "메모", editable: true }], rowKey: "id", onDataChange: (next: Row[]) => setPage(next) } as never,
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

  it("창 뒤 화면 목록은 체크·순서·설정 메뉴·놓기도 내세우지 않는다 — 막힘과 describe 가 같다", async () => {
    await render(h(Screen));
    expect(gridOf("main")).toMatchObject({ checkable: true });
    await openDialog();
    const back = gridOf("main");
    expect(back).toMatchObject({ canFill: false, canReorder: false });
    expect(back?.checkable).toBeUndefined();
    expect(back?.menu).toBeUndefined();
    expect(back?.dropTo).toBeUndefined();
    expect(gridOf("modal-field")).toMatchObject({ checkable: true });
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
    // 모든 행에 __key 가 있다(13h H5) — 새 행은 키 칸이 비어 __key 가 그리드 행 이름이다.
    const added = (await s.rows("modal-field")).rows.find((r) => r.__status === "inserted" || String(r.__key) !== String(r.rid ?? ""));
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

describe("창이 열린 동안 막힘 글", () => {
  it("gridId 없이 openRow 를 부르면 막힘 글이 아니라 「목록이 여러 개입니다」 를 준다", async () => {
    await render(h(Screen));
    await openDialog();
    await expect(during(() => session().openRow(undefined, "f1"))).rejects.toThrow("목록이 여러 개입니다");
    await expect(during(() => session().checkRows("없는목록", ["f1"], true))).rejects.toThrow("없는 gridId 입니다");
  });
});

describe("창 뒤 화면 목록 막힘 — 나머지 조작", () => {
  it("행 누르기·행추가·정렬·되돌리기도 창이 열린 동안 막힌다", async () => {
    await render(h(Screen));
    // 창을 열기 전에 뒤 목록에 값을 하나 넣어 둔다(되돌리기 대상).
    const before = session();
    before.fillCell("main", 1, "memo", "x");
    let c!: ReturnType<typeof before.commit>;
    await act(async () => void (c = before.commit()));
    expect(c.applied).toHaveLength(1);
    await openDialog();
    const s = session();
    await expect(during(() => s.openRow("main", "1"))).rejects.toThrow("대화 상자가 열려 있습니다");
    await expect(during(() => s.addRow("main"))).rejects.toThrow("대화 상자가 열려 있습니다");
    await expect(during(() => s.sort("main", [{ column: "memo", dir: "asc" }]))).rejects.toThrow("대화 상자가 열려 있습니다");
    let u!: ReturnType<typeof s.undo>;
    await act(async () => void (u = s.undo(c.applied)));
    expect(u).toMatchObject({ undone: 0, left: c.applied });
    expect((await s.rows("main")).rows[0]).toMatchObject({ memo: "x" });
  }, 20_000);

  it("겹쳐 뜬 두 창 — 아래 창의 목록은 막히고 위 창의 목록은 된다", async () => {
    const fields = (n: string) => [{ rid: `${n}1`, MENU_NM: `${n} 하나` }];
    function DialogGrid({ id, rows }: { id: string; rows: Row[] }) {
      const [data, setData] = useState(rows);
      return h(AgDataGrid, {
        gridId: id,
        columns: FIELD_COLUMNS,
        data,
        rowKey: "rid",
        height: "auto",
        selectable: true,
        onCellValueChanged: (e: { rowKey: string | number; field: string; newValue: unknown }) => setData((p) => p.map((r) => (r.rid === e.rowKey ? { ...r, [e.field]: e.newValue } : r))),
      } as never);
    }
    function Stacked() {
      const [a, setA] = useState(false);
      const [b, setB] = useState(false);
      return h(
        "div",
        null,
        h(Button, { onClick: () => setA(true) }, "아래 창"),
        h(Modal, { open: a, title: "아래", onClose: () => setA(false) } as never, h(DialogGrid, { id: "lower", rows: fields("아래") }), h(Button, { onClick: () => setB(true) }, "위 창")),
        h(Modal, { open: b, title: "위", onClose: () => setB(false) } as never, h(DialogGrid, { id: "upper", rows: fields("위") })),
      );
    }
    await render(h(Stacked));
    await during(() => session().pressButton(session().findButton("아래 창"), { confirmed: true, stillValid: () => true }));
    await settle(400);
    await during(() => session().pressButton(session().findButton("위 창"), { confirmed: true, stillValid: () => true }));
    await settle(400);
    const s = session();
    expect(gridOf("lower")).toMatchObject({ place: "아래", canFill: false });
    expect(gridOf("upper")).toMatchObject({ place: "위", canFill: true });
    expect(() => s.fillCell("lower", "아래1", "MENU_NM", "x")).toThrow("대화 상자가 열려 있습니다");
    await expect(during(() => s.checkRows("lower", ["아래1"], true))).rejects.toThrow("대화 상자가 열려 있습니다");
    s.fillCell("upper", "위1", "MENU_NM", "고침");
    let c!: ReturnType<typeof s.commit>;
    await act(async () => void (c = s.commit()));
    expect(c.skipped).toEqual([]);
    expect(await during(() => s.checkRows("upper", ["위1"], true))).toMatchObject({ checked: ["위1"] });
  }, 20_000);
});

describe("z-index 가 같은 두 화면 창", () => {
  it("나중에 연 창이 문서에서 앞에 있어도 맨 위 창이다 — 열린 순서로 정한다", async () => {
    let openTop: () => void = () => {};
    function Two() {
      const [a, setA] = useState(false);
      const [b, setB] = useState(false);
      openTop = () => setB(true);
      // 위에 뜰 창(B)을 문서에서 먼저 둔다.
      return h(
        "div",
        null,
        h(Modal, { open: b, title: "위", onClose: () => setB(false) } as never, h(Button, { onClick: () => setB(false) }, "위 닫기")),
        h(Button, { onClick: () => setA(true) }, "아래 열기"),
        h(Modal, { open: a, title: "아래", onClose: () => setA(false) } as never, h(Button, { onClick: () => setB(true) }, "위 열기")),
      );
    }
    await render(h(Two));
    await during(() => session().pressButton(session().findButton("아래 열기"), { confirmed: true, stillValid: () => true }));
    await settle(400);
    await during(() => session().pressButton(session().findButton("위 열기"), { confirmed: true, stillValid: () => true }));
    await settle(400);
    const s = session();
    expect(s.buttons().map((b) => b.label)).toEqual(["위 닫기"]);
    expect(() => s.findButton("위 열기")).toThrow("열린 대화 상자 뒤");
    // 닫았다 다시 열어도 새로 붙은 창이 맨 위다.
    await during(() => s.pressButton(s.findButton("위 닫기"), { confirmed: true, stillValid: () => true }));
    await settle(400);
    expect(session().buttons().map((b) => b.label)).toEqual(["위 열기"]);
    await act(async () => openTop());
    await settle(400);
    expect(session().buttons().map((b) => b.label)).toEqual(["위 닫기"]);
  }, 20_000);

  it("앞서 본 창 뒤에 새로 보인 창이 문서에서 앞에 붙어도 위로 센다. 닫았다 다시 보이면 새로 센다", () => {
    const box = (name: string) => Object.assign(document.createElement("div"), { title: name });
    const lower = box("아래");
    lower.setAttribute("aria-modal", "true");
    document.body.appendChild(lower);
    expect(openDialogs().map((d) => d.title)).toEqual(["아래"]);
    const upper = box("위");
    upper.setAttribute("aria-modal", "true");
    document.body.insertBefore(upper, document.body.firstChild);
    expect(openDialogs().map((d) => d.title)).toEqual(["아래", "위"]);
    // 아래 창을 닫았다 다시 열면(같은 요소가 다시 붙어도) 이제 그것이 위다.
    lower.remove();
    expect(openDialogs().map((d) => d.title)).toEqual(["위"]);
    document.body.appendChild(lower);
    expect(openDialogs().map((d) => d.title)).toEqual(["위", "아래"]);
    lower.remove();
    upper.remove();
  });
});

describe("창 위에 뜬 알림 창(MessageModal)", () => {
  // 브라우저처럼 알림 창을 늘 위에 둔다(modal.css). happy-dom 은 CSS 파일을 읽지 않아 같은 규칙을 넣는다.
  let style: HTMLStyleElement;
  beforeEach(() => {
    style = document.createElement("style");
    style.textContent = ".cm-message-modal-overlay { position: fixed; z-index: 10000; }";
    document.head.appendChild(style);
  });
  afterEach(() => style.remove());

  // 알림 창 단추는 포털 뿌리라 탭 화면 단추로 오르지 않는다 — 단추 목록은 비고, 막힘 글이 사용자에게 창을 닫아 달라고 안내하게 한다.
  it("알림 창이 먼저 붙은 뒤 화면 창이 열리고 그 위에 알림이 뜨면 — 아래 창 단추·목록이 막히고 단추 목록이 빈다", async () => {
    let show: ReturnType<typeof useMessage>["showMessage"] = () => {};
    function Grab() {
      show = useMessage().showMessage;
      return null;
    }
    // 포털 화면 뿌리처럼 MessageProvider(알림 창)가 먼저 붙고, 탭 화면이 나중에 붙는다.
    await render(h(MessageProvider, null, null));
    await render(h(MessageProvider, null, h(Grab), h(Screen)));
    await openDialog();
    expect(gridOf("modal-field")).toMatchObject({ canFill: true });
    await act(async () => show({ title: "알림", message: "저장 완료", alertType: "info" } as never));
    await settle(400);
    const s = session();
    expect(s.buttons()).toEqual([]);
    expect(s.describe()).toMatchObject({ buttons: [], newButtons: [], blockedBy: expect.stringContaining("창을 닫아 달라고") });
    expect(() => s.findButton("저장")).toThrow("창을 닫아 달라고");
    await expect(during(() => s.addRow("modal-field"))).rejects.toThrow("대화 상자가 열려 있습니다");
    expect(gridOf("modal-field")).toMatchObject({ canFill: false });
    expect(() => s.fillCell("modal-field", "f1", "MENU_NM", "x")).toThrow("대화 상자가 열려 있습니다");
    await expect(during(() => s.checkRows("modal-field", ["f1"], true))).rejects.toThrow("대화 상자가 열려 있습니다");
  }, 20_000);
});
