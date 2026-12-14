/** @vitest-environment happy-dom */

// SearchArea·AgDataGrid·GridLimitNotice 가 화면 조작 등록소(screen-ops)에 스스로 올라오는지.
import { act, createElement, useRef, useState, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MantineProvider } from "@mantine/core";
import { Button } from "../../src/components/form/Button";
import { Checkbox, Input, Select, Textarea } from "../../src/components/form";
import { MdmFieldLabel } from "../../src/mdm-meta/MdmFieldLabel";
import { AgDataGrid } from "../../src/components/grid/AgDataGrid";
import { GridLimitNotice } from "../../src/components/grid/GridLimitNotice";
import { GridPanel } from "../../src/components/grid/GridPanel";
import { Tabs } from "../../src/components/tabs/Tabs";
import { Modal } from "../../src/components/modal";
import { PageLayout, SearchArea, SearchField } from "../../src/layout";
import { subscribeSearch } from "../../src/layout/search-history-bus";
import { TabPageContext } from "../../src/portal-shell/tab-page-context";
import { ScreenFillOff, createScreenSession, screenOpsStore, screenPlace } from "../../src/screen-ops";
import { screenMessages } from "../../src/screen-ops/message-bus";
import { useScreenActions } from "../../src/screen-ops/useScreenActions";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const TAB = { pageId: "mls:lsi/x", serviceId: "", tabId: "t1" };
let container: HTMLDivElement;
let root: Root;

const settle = (ms = 60) =>
  act(async () => {
    await new Promise((r) => setTimeout(r, ms));
  });

async function render(node: ReactNode, tab = TAB) {
  await act(async () => {
    root.render(createElement(MantineProvider, null, createElement(TabPageContext.Provider, { value: tab }, node)));
  });
  await settle();
}

const session = () => createScreenSession(() => screenOpsStore.get("t1"));
/** 실제처럼 갱신이 기다리는 중에도 반영되게 act 밖에서 돌린다(async act 는 끝날 때까지 갱신을 미룬다). */
const during = async <T,>(p: () => Promise<T>): Promise<T> => {
  const g = globalThis as Record<string, unknown>;
  g.IS_REACT_ACT_ENVIRONMENT = false;
  try {
    return await p();
  } finally {
    g.IS_REACT_ACT_ENVIRONMENT = true;
  }
};

beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

describe("조회 기본값 대상이 아닌 칸(defaultable={false})", () => {
  const searched = vi.fn();
  function LogScreen() {
    const [f, setF] = useState({ module: "mcm", from: "2026-12-09 09:51:33", to: "2026-12-09 10:11:33" });
    return createElement(
      SearchArea,
      { onSearch: () => searched(f) } as never,
      createElement(SearchField, { label: "모듈", defaultKey: "module", type: "select", options: [{ value: "mcm", label: "mcm" }, { value: "mdm", label: "mdm" }], value: f.module, onChange: (v: string) => setF((p) => ({ ...p, module: v })) }),
      createElement(SearchField, { label: "시작일시", defaultKey: "from", defaultable: false, value: f.from, onChange: (v: string) => setF((p) => ({ ...p, from: v })) }),
      createElement(SearchField, { label: "종료일시", defaultable: false, value: f.to, onChange: (v: string) => setF((p) => ({ ...p, to: v })) }),
    );
  }

  it("도우미에게 보이고 값을 넣어 조회한다 — 키가 없으면 라벨이 키다(로그 뷰어 시작·종료 일시, 2026-12-09)", async () => {
    searched.mockReset();
    await render(createElement(LogScreen));
    const d = session().describe();
    expect(d?.conditions.map((c) => [c.key, c.settable, c.value])).toEqual([
      ["module", true, "mcm"],
      ["from", true, "2026-12-09 09:51:33"],
      ["종료일시", true, "2026-12-09 10:11:33"],
    ]);
    await during(() => session().setCond({ from: "2026-12-09 09:00:00", 종료일시: "2026-12-09 10:00:00" }));
    await settle();
    await during(async () => {
      await session().search();
    });
    await settle();
    expect(searched).toHaveBeenLastCalledWith({ module: "mcm", from: "2026-12-09 09:00:00", to: "2026-12-09 10:00:00" });
  });
});

describe("SearchArea 등록", () => {
  const searched = vi.fn();
  let renders = 0;

  function Screen() {
    renders += 1;
    const [f, setF] = useState({ from: "2026-11-01", to: "", knd: "", pick: "p", off: "", day: "2026-11-02", kw: "", ver: "", closed: "N" });
    const set = (k: string) => (v: string) => setF((p) => ({ ...p, [k]: v }));
    return createElement(
      SearchArea,
      { onSearch: () => searched(f) } as never,
      createElement(SearchField, { label: "처리일", defaultKey: "fromDt", type: "date", value: f.from, onChange: set("from") }),
      createElement(SearchField, { label: "~", type: "date", value: f.to, onChange: set("to") }),
      createElement(SearchField, { label: "구분", name: "KND", type: "select", options: [{ value: "", label: "전체" }, { value: "S", label: "도료" }], value: f.knd, onChange: set("knd") }),
      createElement(SearchField, { label: "찾기", name: "PICK", value: f.pick, onChange: set("pick") }, createElement("input", { value: f.pick, readOnly: true })),
      createElement(SearchField, { label: "막음", name: "OFF", value: f.off, onChange: set("off"), disabled: true }),
      // 화면이 날짜 부품을 직접 그린 칸 — 날짜 글자로 넣을 수 있다(#23).
      createElement(SearchField, { label: "기준일", name: "DAY", type: "date", value: f.day, onChange: set("day") }, createElement("input", { value: f.day, readOnly: true })),
      createElement(SearchField, { label: "키 없음", value: "", onChange: () => {} }),
      // 화면이 공통 입력 칸을 직접 그린 검색어 칸 — 글로 넣을 수 있다(#7).
      createElement(SearchField, { label: "검색어", name: "KW", meta: false, value: f.kw, onChange: set("kw") }, createElement(Input, { value: f.kw, onChange: set("kw"), placeholder: "논리명" })),
      // 화면이 직접 그린 선택 칸(버전 Select·체크 상자) — 선택지 안의 값으로 넣을 수 있다(#41).
      createElement(SearchField, { label: "버전", defaultKey: "ver", type: "select", options: [{ value: "1", label: "V1 DRAFT" }], value: f.ver, onChange: set("ver") }, createElement(Select, { value: f.ver, onChange: set("ver"), options: [{ value: "1", label: "V1 DRAFT" }] })),
      createElement(SearchField, { label: "닫힌 코드", defaultKey: "closed", type: "select", options: [{ value: "N", label: "숨김" }, { value: "Y", label: "보기" }], value: f.closed, onChange: set("closed") }, createElement(Checkbox, { label: "닫힌 코드 보기", checked: f.closed === "Y", onChange: (c: boolean) => set("closed")(c ? "Y" : "N") })),
      // 선택지가 아직 없는 직접 그린 선택 칸은 넣을 수 없다.
      createElement(SearchField, { label: "빈 선택", defaultKey: "none", type: "select", options: [], value: "", onChange: () => {} }, createElement("span", null, "")),
      // 화면이 직접 그린 선택 칸을 막았으면(SearchField 에는 disabled 를 안 줌) 사람처럼 넣을 수 없다.
      createElement(SearchField, { label: "막은 선택", defaultKey: "lockedSel", type: "select", options: [{ value: "1", label: "V1" }], value: "", onChange: () => {} }, createElement(Select, { value: "", onChange: () => {}, options: [{ value: "1", label: "V1" }], disabled: true })),
    );
  }

  beforeEach(() => {
    searched.mockReset();
    renders = 0;
  });

  it("칸·선택지·값을 낸다. 읽기 전용으로 직접 그린 칸·선택지 없는 칸·막은 칸은 넣을 수 없다", async () => {
    await render(createElement(Screen));
    const d = session().describe();
    expect(d?.canSearch).toBe(true);
    expect(d?.conditions.map((c) => [c.key, c.valueType, c.settable, c.value])).toEqual([
      ["fromDt", "date", true, "2026-11-01"],
      ["fromDt~to", "date", true, ""],
      ["KND", "select", true, ""],
      ["PICK", "text", false, "p"],
      ["OFF", "text", false, ""],
      ["DAY", "date", true, "2026-11-02"],
      ["KW", "text", true, ""],
      ["ver", "select", true, ""],
      ["closed", "select", true, "N"],
      ["none", "select", false, ""],
      ["lockedSel", "select", false, ""],
      // 키 없는 칸도 사람에게 보이는 칸이라 도우미에게 올린다 — 라벨이 키다(조회 기본값 대상은 아니다).
      ["키 없음", "text", true, ""],
    ]);
    expect(d?.conditions[2].options).toEqual([{ value: "", label: "전체" }, { value: "S", label: "도료" }]);
  });

  it("값을 넣은 뒤의 조건으로 조회하고 조회 이벤트도 낸다", async () => {
    await render(createElement(Screen));
    const heard = vi.fn();
    const off = subscribeSearch(TAB.pageId, heard);
    const s = session();
    await during(() => s.setCond({ "fromDt~to": "2026-11-30", KND: "S", DAY: "2026-11-15", KW: "주문 용도", ver: "1", closed: "Y" }));
    await expect(during(() => s.setCond({ DAY: "2026-13-01" }))).rejects.toThrow("있는 날짜를 YYYY-MM-DD 로");
    await expect(during(() => s.setCond({ PICK: "x" }))).rejects.toThrow("사용자가 직접 골라야 하는 칸");
    const r = await during(() => s.search());
    off();
    expect(searched).toHaveBeenCalledTimes(1);
    expect(searched).toHaveBeenCalledWith(expect.objectContaining({ from: "2026-11-01", to: "2026-11-30", knd: "S", day: "2026-11-15", kw: "주문 용도", ver: "1", closed: "Y" }));
    expect(heard).toHaveBeenCalledTimes(1);
    expect(r.state).toBe("변화 없음");
  });

  it("등록이 화면을 다시 그리지 않고 언마운트하면 내려간다", async () => {
    await render(createElement(Screen));
    const n = renders;
    session().describe();
    await settle();
    expect(renders).toBe(n);
    await render(null);
    expect(screenOpsStore.get("t1")).toBeNull();
  });

  it("조회 기본값을 끈 조회 영역(defaults=false — 다른 화면이 넘겨 연 때)도 칸을 올리고 넣는다(#41)", async () => {
    function Handed() {
      const [code, setCode] = useState("");
      return createElement(
        SearchArea,
        { onSearch: () => {}, defaults: false } as never,
        createElement(SearchField, { label: "마스터 코드", defaultKey: "maruCodeId", value: code, onChange: setCode }, createElement(Input, { value: code, onChange: setCode, placeholder: "코드 ID·코드명" })),
      );
    }
    await render(createElement(Handed));
    expect(session().describe()?.conditions.map((c) => [c.key, c.settable])).toEqual([["maruCodeId", true]]);
    await during(() => session().setCond({ maruCodeId: "CHK_CD1" }));
    expect(session().describe()?.conditions[0].value).toBe("CHK_CD1");
  });

  it("조회 영역이 둘이면 이름표(screenPlace) 자리로 고르고, 겹치는 머리 [조회] 는 화면 제목을 자리로 쓴다(13j J1)", async () => {
    const listRun = vi.fn();
    const resultRun = vi.fn();
    const h = createElement;
    await render(
      h(PageLayout, { title: "맞춤 레포트 조회", buttons: [{ id: "btn_search", label: "조회", action: "run", type: "primary", onClick: resultRun }] } as never,
        h("div", { className: "content-panel" },
          h("div", screenPlace("쿼리 목록"),
            h(SearchArea, { onSearch: () => listRun() } as never, h(SearchField, { label: "" }, h(Button, { type: "submit" }, "조회"))),
            // 이름표 안이어도 그리드 패널 단추는 그 패널 제목을 쓴다.
            h(GridPanel, { title: "목록 거름" } as never, h(Button, null, "거름")),
          ),
        ),
        h("div", { className: "content-panel" },
          h("div", screenPlace("쿼리 결과"), h(SearchArea, { onSearch: () => resultRun(), defaults: false } as never, h(SearchField, { label: "기간", defaultKey: "fromDt", type: "date", value: "", onChange: () => {} }))),
        ),
      ),
    );
    const s = session();
    const d = s.describe();
    expect(d?.searchAreas).toEqual(["쿼리 목록", "쿼리 결과"]);
    expect(d?.buttons.filter((b) => b.label === "조회").map((b) => b.place)).toEqual(["맞춤 레포트 조회", "쿼리 목록"]);
    expect(d?.buttons.find((b) => b.label === "거름")?.place).toBe("목록 거름");
    await expect(during(() => s.search())).rejects.toThrow('조회 영역이 둘 이상입니다: 쿼리 목록, 쿼리 결과 — search("<이름>") 로 고르세요');
    await during(() => s.search("쿼리 결과"));
    expect(resultRun).toHaveBeenCalledTimes(1);
    expect(listRun).not.toHaveBeenCalled();
    // 이름이 겹치지 않으면 머리 단추 자리는 그대로 빈다 — 「조회 (맞춤 레포트 조회)」 로도, 「조회 (쿼리 목록)」 으로도 하나씩 고른다.
    expect(s.findButton("조회 (맞춤 레포트 조회)").id).toContain("btn_search");
    // 빌린 자리라 본래 자리 ""(머리 단추)를 남긴다 — 확인 카드·저장 기억이 쓴다(13j 고침 1회 #2).
    expect(s.findButton("조회 (맞춤 레포트 조회)").ownPlace).toBe("");
    expect(s.findButton("조회 (쿼리 목록)").ownPlace).toBeUndefined();
    expect(s.findButton("조회 (쿼리 목록)").source).toBe("body");
    expect(() => s.findButton("조회")).toThrow("2개입니다");
  });

  it("자리 이름표가 없는 조회 영역은 화면 제목을 이름으로 쓰고, 제목도 없으면 「조회 영역 N」 이다(13k K2)", async () => {
    const h = createElement;
    const run = vi.fn();
    await render(h(PageLayout, { title: "용어 관리" } as never, h(SearchArea, { onSearch: () => run(), defaults: false } as never, h(SearchField, { label: "용어", defaultKey: "term", value: "", onChange: () => {} }))));
    const s = session();
    // 영역이 하나뿐이라 이름 없이 부르면 된다 — 틀린 이름은 거절하고 그 영역 이름을 알린다.
    await expect(during(() => s.search("termList"))).rejects.toThrow("없는 조회 영역입니다: termList. 이 화면의 조회 영역은 「용어 관리」 하나뿐입니다 — 이름 없이 search() 로 부르세요.");
    expect(run).not.toHaveBeenCalled();
    await during(() => s.search("용어 관리"));
    expect(run).toHaveBeenCalledTimes(1);
    await render(h(SearchArea, { onSearch: () => run(), defaults: false } as never, h(SearchField, { label: "용어", defaultKey: "term", value: "", onChange: () => {} })));
    await expect(during(() => session().search("termList"))).rejects.toThrow("「조회 영역 1」 하나뿐입니다");
  });

  it("fill_off_search: ScreenFillOff 안의 조회 영역과 칸은 올리지 않는다(13d V4)", async () => {
    function Off() {
      const [a, setA] = useState("");
      const [b, setB] = useState("");
      return createElement(
        "div",
        null,
        createElement(
          SearchArea,
          { onSearch: () => {} } as never,
          createElement(SearchField, { label: "보임", name: "A", value: a, onChange: setA }),
          createElement(ScreenFillOff, null, createElement(SearchField, { label: "뺀 칸", name: "B", value: b, onChange: setB })),
        ),
      );
    }
    await render(createElement(Off));
    expect(session().describe()?.conditions.map((c) => c.key)).toEqual(["A"]);
    await render(createElement(ScreenFillOff, null, createElement(Off)));
    expect(screenOpsStore.get("t1")).toBeNull();
  });

  it("custom_settable_strict: 직접 그린 선택 칸은 단추만 살아 있거나 읽기 전용 입력이면 넣지 않는다(13d V5)", async () => {
    function Custom() {
      const [v, setV] = useState("");
      const opts = [{ value: "1", label: "하나" }];
      return createElement(
        SearchArea,
        { onSearch: () => {} } as never,
        // 찾기 단추만 살아 있고 입력은 읽기 전용 — 사람도 팝업으로만 고른다.
        createElement(SearchField, { label: "찾기 선택", defaultKey: "popSel", type: "select", options: opts, value: v, onChange: setV }, createElement("input", { value: v, readOnly: true }), createElement("button", { type: "button" }, "찾기")),
        createElement(SearchField, { label: "읽기 선택", defaultKey: "roSel", type: "select", options: opts, value: v, onChange: setV }, createElement("input", { role: "combobox", value: v, readOnly: true })),
        createElement(SearchField, { label: "고름", defaultKey: "okSel", type: "select", options: opts, value: v, onChange: setV }, createElement(Select, { value: v, onChange: setV, options: opts })),
      );
    }
    await render(createElement(Custom));
    expect(session().describe()?.conditions.map((c) => [c.key, c.settable])).toEqual([
      ["popSel", false],
      ["roSel", false],
      ["okSel", true],
    ]);
  });

  it("버전처럼 선택지를 늦게 받는 직접 그린 선택 칸은 받은 뒤 넣을 수 있다(코드 편집 「버전」, 13e #41)", async () => {
    let load: (v: { value: string; label: string }[]) => void = () => {};
    function Ver() {
      const [opts, setOpts] = useState<{ value: string; label: string }[]>([]);
      const [v, setV] = useState("");
      load = (o) => (setOpts(o), setV(o[0]?.value ?? ""));
      return createElement(
        SearchArea,
        { onSearch: () => {} } as never,
        createElement(SearchField, { label: "버전", defaultKey: "ver", type: "select", options: opts, value: v, onChange: setV }, createElement(Select, { value: v, onChange: setV, options: opts, disabled: opts.length === 0 })),
      );
    }
    await render(createElement(Ver));
    expect(session().describe()?.conditions.map((c) => [c.key, c.settable])).toEqual([["ver", false]]);
    await act(async () => load([{ value: "1", label: "v1.000 DRAFT" }, { value: "2", label: "v2.000 RELEASED" }]));
    await settle();
    expect(session().describe()?.conditions.map((c) => [c.key, c.settable, c.value])).toEqual([["ver", true, "1"]]);
    await during(() => session().setCond({ ver: "2" }));
    expect(session().describe()?.conditions[0].value).toBe("2");
  });

  it("포털 밖과 대화 상자 안은 올리지 않는다", async () => {
    await render(createElement(Screen), { pageId: "", serviceId: "", tabId: undefined } as never);
    expect(screenOpsStore.get("")).toBeNull();
    await render(createElement("div", { role: "dialog", key: "d" }, createElement(Screen)));
    expect(screenOpsStore.get("t1")).toBeNull();
  });
});

describe("AgDataGrid 등록", () => {
  const COLUMNS = [
    { key: "name", header: "이름" },
    { key: "g", header: "묶음", children: [{ key: "qty", header: "수량", type: "number", cellEditor: "number", editable: true }, { key: "tp", header: "구분", editable: true, cellEditor: "select", cellEditorValues: ["A", "B"], cellEditorValueLabels: { A: "가", B: "나" } }] },
    { key: "memo", header: "메모", editable: (row: Record<string, unknown>) => row.id !== 3 },
    { key: "secret", header: "숨김", hide: true, editable: true },
  ];
  const changed = vi.fn();

  function Grid({ accept = true, initial, loading = false, ...rest }: { accept?: boolean; initial?: Record<string, unknown>[]; loading?: boolean; [k: string]: unknown }) {
    const [rows, setRows] = useState<Record<string, unknown>[]>(
      initial ?? [
        { id: 1, name: "가", qty: 3, tp: "A", memo: null, secret: "s", fn: () => 1 },
        { id: 2, name: "나", qty: 5, tp: "B", memo: "x", secret: "s" },
        { id: 3, name: "다", qty: 7, tp: "A", memo: "", secret: "s" },
      ],
    );
    return createElement(AgDataGrid, {
      columns: COLUMNS,
      data: rows,
      loading,
      title: "목록",
      height: "auto",
      acceptScreenApply: accept,
      pinnedBottomRows: [{ id: "합계", qty: 15 }],
      onCellValueChanged: (e: { rowKey: string | number; field: string; newValue: unknown }) => {
        changed(e.rowKey, e.field, e.newValue);
        setRows((p) => p.map((r) => (r.id === e.rowKey ? { ...r, [e.field]: e.newValue } : r)));
      },
      ...rest,
    } as never);
  }

  beforeEach(() => changed.mockReset());

  it("보이는 열과 행만 낸다(숨은 열·합계 행·함수 값 제외)", async () => {
    await render(createElement(Grid));
    const d = session().describe();
    expect(d?.grids).toHaveLength(1);
    expect(d?.grids[0]).toMatchObject({ gridId: "main", title: "목록", rowKey: "id", rowCount: 3, canFill: true });
    expect(d?.grids[0].columns).toEqual([
      { key: "name", label: "이름", type: undefined, editable: false, options: undefined, meaning: undefined },
      { key: "qty", label: "수량", type: "number", editable: true, options: undefined, meaning: undefined },
      { key: "tp", label: "구분", type: undefined, editable: true, options: [{ value: "A", label: "가" }, { value: "B", label: "나" }], meaning: undefined },
      { key: "memo", label: "메모", type: undefined, editable: true, options: undefined, meaning: undefined },
    ]);
    // 행 키(__key)는 세션이 단다 — openRow·checkRows 가 받는 값이다(13h H5).
    expect((await session().rows("main")).rows[0]).toEqual({ __key: "1", id: 1, name: "가", qty: 3, tp: "A", memo: null });
  });

  it("행을 눌러 여는 목록만 openRow 가 되고, 체크·필터로 숨은 행은 건드리지 않는다", async () => {
    await render(createElement(Grid));
    await expect(session().openRow("main", "2")).rejects.toThrow("여는 목록이 아닙니다");
    const clicked = vi.fn();
    const picked = vi.fn();
    await render(createElement(Grid, { onRowClick: clicked, selectable: true, rowClickCheck: true, onRowSelect: picked }));
    await during(() => session().openRow("main", "2"));
    expect(clicked).toHaveBeenCalledTimes(1);
    expect(clicked.mock.calls[0][0]).toMatchObject({ id: 2, name: "나" });
    expect(picked).not.toHaveBeenCalled();
    await expect(session().openRow("main", "9")).rejects.toThrow("없는 행");
  });

  it("rows_key_is_node_id: 키 칸 값이 없는 행도 __key 를 가진다 — 그리드 행 이름이라 openRow 가 받는다(13h 고침 1회 #5)", async () => {
    const clicked = vi.fn();
    await render(createElement(Grid, { rowKey: "CODE", onRowClick: clicked }));
    const s = session();
    const rows = (await s.rows("main")).rows;
    expect(rows.every((r) => typeof r.__key === "string" && r.__key !== "")).toBe(true);
    await during(() => s.openRow("main", String(rows[1].__key)));
    expect(clicked.mock.calls[0][0]).toMatchObject({ name: "나" });
  });

  it("double_click_row: onRowDoubleClick 이 있는 목록은 canDoubleClick 을 내고, 행을 누른 뒤 더블클릭 처리 함수를 그 행으로 부른다. 체크는 바꾸지 않는다", async () => {
    await render(createElement(Grid));
    expect(session().describe()?.grids[0].canDoubleClick).toBeUndefined();
    await expect(session().doubleClickRow("main", "2")).rejects.toThrow("더블클릭해 일하는 목록이 아닙니다");
    const order: string[] = [];
    const clicked = vi.fn((row: Record<string, unknown>) => void order.push(`click:${String(row.id)}`));
    const doubled = vi.fn((row: Record<string, unknown>) => void order.push(`double:${String(row.id)}`));
    const picked = vi.fn();
    await render(createElement(Grid, { onRowClick: clicked, onRowDoubleClick: doubled, selectable: true, onRowSelect: picked }));
    const s = session();
    expect(s.describe()?.grids[0].canDoubleClick).toBe(true);
    const out = await during(() => s.doubleClickRow("main", "2"));
    expect(doubled).toHaveBeenCalledTimes(1);
    expect(doubled.mock.calls[0][0]).toMatchObject({ id: 2, name: "나" });
    expect(order).toEqual(["click:2", "double:2"]);
    expect(picked).not.toHaveBeenCalled();
    expect(out.grids).toEqual([{ gridId: "main", count: 3 }]);
    expect(out.messages).toBeUndefined();
    await expect(s.doubleClickRow("main", "9")).rejects.toThrow("없는 행");
  });

  it("double_click_row_by_key: 키 칸 값이 없는 행도 rows() 의 __key 로 더블클릭한다", async () => {
    const doubled = vi.fn();
    await render(createElement(Grid, { rowKey: "CODE", onRowDoubleClick: doubled }));
    const s = session();
    const rows = (await s.rows("main")).rows;
    await during(() => s.doubleClickRow("main", String(rows[2].__key)));
    expect(doubled.mock.calls[0][0]).toMatchObject({ name: "다" });
  });

  it("double_click_never: aiDoubleClick 「never」 면 사람 더블클릭은 그대로지만 도우미에게는 내세우지도 받지도 않는다", async () => {
    const doubled = vi.fn();
    await render(createElement(Grid, { onRowDoubleClick: doubled, aiDoubleClick: "never" }));
    const s = session();
    expect(s.describe()?.grids[0].canDoubleClick).toBeUndefined();
    await expect(s.doubleClickRow("main", "1")).rejects.toThrow("더블클릭해 일하는 목록이 아닙니다");
    expect(doubled).not.toHaveBeenCalled();
  });

  it("double_click_messages: 처리 함수가 띄운 경고 글을 결과 messages 로 돌려준다(창 대신 알림으로 뜬다)", async () => {
    const doubled = vi.fn(() => void screenMessages.note({ type: "warning", text: "잔량이 없습니다.", tabId: "t1" }));
    await render(createElement(Grid, { onRowDoubleClick: doubled }));
    const out = await during(() => session().doubleClickRow("main", "1", { tabId: "t1", stillValid: () => true }));
    expect(out.messages).toEqual([{ type: "warning", text: "잔량이 없습니다." }]);
  });

  it("double_click_after_reserve: 예약한 값이 있으면 더블클릭하지 않는다 — 값 넣기와 더블클릭은 코드를 나눈다", async () => {
    const doubled = vi.fn();
    await render(createElement(Grid, { onRowDoubleClick: doubled }));
    const s = session();
    s.fillCell("main", 1, "memo", "확인");
    await expect(s.doubleClickRow("main", "2")).rejects.toThrow("코드를 나누어");
    expect(doubled).not.toHaveBeenCalled();
    s.discard();
  });

  it("check_rows_calls_on_row_select: 체크하면 그리드의 onRowSelect 가 불리고 rows 에 __checked 가 붙는다", async () => {
    const picked = vi.fn();
    await render(createElement(Grid, { selectable: true, multiSelect: true, onRowSelect: picked }));
    const s = session();
    expect(s.describe()?.grids[0].checkable).toBe(true);
    expect(await s.checkRows("main", ["1", 3], true)).toEqual({ checked: ["1", "3"], hiddenChecked: 0 });
    expect(picked.mock.calls.at(-1)?.[0]).toEqual([1, 3]);
    expect((await s.rows()).rows.map((r) => r.__checked)).toEqual([true, undefined, true]);
    await s.checkRows("main", ["1"], false);
    expect(picked.mock.calls.at(-1)?.[0]).toEqual([3]);
    await expect(s.checkRows("main", ["9"], true)).rejects.toThrow("없는 행");
  });

  it("check_only_clears_others: only 면 나머지 체크를 푼다", async () => {
    const picked = vi.fn();
    await render(createElement(Grid, { selectable: true, multiSelect: true, onRowSelect: picked }));
    const s = session();
    await s.checkRows("main", ["1", "2"], true);
    expect(await s.checkRows("main", ["3"], true, true)).toEqual({ checked: ["3"], hiddenChecked: 0 });
    expect(picked.mock.calls.at(-1)?.[0]).toEqual([3]);
  });

  it("rows_show_checked: 제어형 selectedRows 도 화면이 다시 그려진 뒤 __checked 로 보인다", async () => {
    const seen = vi.fn();
    function Controlled() {
      const [sel, setSel] = useState<(string | number)[]>([]);
      seen(sel);
      return createElement(Grid, { selectable: true, multiSelect: true, selectedRows: sel, onRowSelect: (ids: (string | number)[]) => setSel(ids) });
    }
    await render(createElement(Controlled));
    const s = session();
    expect((await s.rows()).rows.map((r) => r.__checked)).toEqual([undefined, undefined, undefined]);
    await s.checkRows("main", ["2"], true);
    await settle();
    await s.checkRows("main", ["3"], true);
    await settle();
    expect(seen.mock.calls.at(-1)?.[0]).toEqual([2, 3]);
    expect((await s.rows()).rows.map((r) => r.__checked)).toEqual([undefined, true, true]);
  });

  it("not_selectable_has_no_check: 체크 칸이 없는 그리드는 checkRows 가 거절된다", async () => {
    await render(createElement(Grid));
    const s = session();
    expect(s.describe()?.grids[0].checkable).toBeUndefined();
    await expect(s.checkRows("main", ["1"], true)).rejects.toThrow("체크 칸이 없는");
    await render(createElement(Grid, { selectable: true }));
    await expect(session().checkRows("main", ["1", "2"], true)).rejects.toThrow("한 행만");
  });

  it("값을 넣으면 사람이 고친 것과 같은 길을 탄다. 되돌리면 고친 칸이 0", async () => {
    await render(createElement(Grid));
    const s = session();
    s.fillCell("main", 1, "memo", "확인");
    s.fillCell("main", "2", "qty", "12");
    s.fillCell("main", 2, "tp", "가");
    let out: ReturnType<typeof s.commit> | undefined;
    await act(async () => {
      out = s.commit();
    });
    await settle();
    expect(out?.skipped).toEqual([]);
    expect(out?.applied.map((c) => [c.rowKey, c.column, c.columnLabel, c.before, c.after])).toEqual([
      ["1", "memo", "메모", null, "확인"],
      ["2", "qty", "수량", 5, 12],
      ["2", "tp", "구분", "B", "A"],
    ]);
    expect(changed.mock.calls).toEqual([
      [1, "memo", "확인"],
      [2, "qty", 12],
      [2, "tp", "A"],
    ]);
    expect(s.editedCount()).toBe(3);
    expect((await s.rows()).rows[0].__edited).toEqual(["memo"]);
    // 고친 칸의 처음 값(13h H3a) — 비어 있던 칸은 null.
    expect((await s.rows()).rows[0].__was).toEqual({ memo: null });
    expect((await s.rows()).rows[1].__was).toEqual({ qty: 5, tp: "B" });
    await act(async () => {
      expect(s.undo(out?.applied ?? [])).toEqual({ undone: 3, left: [] });
    });
    await settle();
    expect(s.editedCount()).toBe(0);
  });

  it("정렬하고 정렬을 없앤다. 바뀐 순서의 행과 정렬을 낸다", async () => {
    await render(createElement(Grid));
    const s = session();
    expect(await during(() => s.sort("main", [{ column: "tp", dir: "asc" }, { column: "qty", dir: "desc" }]))).toEqual({
      columns: ["name", "qty", "tp", "memo"],
      sort: [{ column: "qty", dir: "desc" }, { column: "tp", dir: "asc" }],
    });
    expect((await s.rows()).rows.map((r) => r.id)).toEqual([3, 1, 2]);
    expect(s.describe()?.grids[0].columns.map((c) => c.sort)).toEqual([undefined, "desc", "asc", undefined]);
    expect((await during(() => s.sort("main", []))).sort).toEqual([]);
    expect((await s.rows()).rows.map((r) => r.id)).toEqual([1, 2, 3]);
    await expect(s.sort("main", [{ column: "secret" }])).rejects.toThrow("숨긴 열");
    await expect(s.sort("main", [{ column: "qty", dir: "up" }])).rejects.toThrow("dir");
    await render(createElement(Grid, { sortable: false }));
    await expect(session().sort("main", [{ column: "qty" }])).rejects.toThrow("정렬할 수 없는");
  });

  it("열을 옮긴다. 번호 열은 넘지 않고 묶음은 가르지 않는다", async () => {
    await render(createElement(Grid, { rowNumber: true, rowSelection: "multiple", selectable: true }));
    const s = session();
    const move = async (c: unknown, p: unknown) => (await during(() => s.moveColumns("main", c, p))).columns;
    expect(await move("memo", "first")).toEqual(["memo", "name", "qty", "tp"]);
    expect(await move(["name"], "last")).toEqual(["memo", "qty", "tp", "name"]);
    expect(await move(["tp"], { before: "qty" })).toEqual(["memo", "tp", "qty", "name"]);
    expect(await move(["name", "memo"], { after: "qty" })).toEqual(["tp", "qty", "name", "memo"]);
    await expect(s.moveColumns("main", ["name"], { after: "tp" })).rejects.toThrow("묶인 열");
    expect(s.describe()?.grids[0].columns.map((c) => c.key)).toEqual(["tp", "qty", "name", "memo"]);
    await expect(s.moveColumns("main", ["name"], { after: "name" })).rejects.toThrow("기준");
    await expect(s.moveColumns("main", ["없음"], "first")).rejects.toThrow("없는 열");
    await expect(s.moveColumns("main", ["name"], "왼쪽")).rejects.toThrow("자리는");
  });

  it("move_rows_*: 행 순서를 바꾸고, 순서 함수가 없으면 못 바꾼다", async () => {
    const order = vi.fn();
    await render(createElement(Grid, { onRowOrderChange: order, rowDragField: "name" }));
    const s = session();
    expect(s.describe()?.grids[0].canReorder).toBe(true);
    expect((await during(() => s.moveRows("main", ["3"], { before: "1" }))).order).toEqual(["1", "2", "3"]);
    expect(order).toHaveBeenLastCalledWith([3, 1, 2]);
    await during(() => s.moveRows("main", ["1", "2"], "last"));
    expect(order).toHaveBeenLastCalledWith([3, 1, 2]);
    order.mockClear();
    await during(() => s.moveRows("main", ["1", "2"], "first"));
    expect(order).not.toHaveBeenCalled();
    await expect(s.moveRows("main", ["1"], { after: "1" })).rejects.toThrow("기준");
    await expect(s.moveRows("main", ["9"], "first")).rejects.toThrow("없는 행");
    await render(createElement(Grid));
    expect(session().describe()?.grids[0].canReorder).toBe(false);
    await expect(session().moveRows("main", ["1"], "first")).rejects.toThrow("행 순서를 바꿀 수 없");
  });

  it("move_rows_filtered_refused: 걸러 보는 중에는 행 순서를 바꾸지 않는다", async () => {
    const order = vi.fn();
    await render(createElement(Grid, { onRowOrderChange: order, rowDragField: "name" }));
    const s = session();
    await act(async () => s.gridMenu("main", "quickFilter", "나"));
    await settle();
    await expect(s.moveRows("main", ["2"], "first")).rejects.toThrow("걸러 보기를 풀고");
    expect(order).not.toHaveBeenCalled();
  });

  it("move_rows_temp_key: 돌려주는 order 는 다시 넘길 수 있는 행 키(임시 키 포함)다", async () => {
    const order = vi.fn();
    await render(
      createElement(Grid, {
        onRowOrderChange: order,
        rowDragField: "name",
        initial: [{ id: 1, name: "가", qty: 1 }, { id: "", name: "새", qty: 2, __gridTempId: "tmp-1" }],
      }),
    );
    const s = session();
    const out = await during(() => s.moveRows("main", ["tmp-1"], "first"));
    expect(out.order).toEqual(["1", "tmp-1"]);
    expect(order).toHaveBeenLastCalledWith(["tmp-1", 1]);
  });

  it("못 넣는 칸을 거절한다", async () => {
    await render(createElement(Grid));
    const s = session();
    expect(() => s.fillCell("main", 1, "name", "x")).toThrow("고칠 수 없는");
    expect(() => s.fillCell("main", 3, "memo", "x")).toThrow("고칠 수 없는");
    expect(() => s.fillCell("main", 1, "secret", "x")).toThrow("숨긴 열");
    expect(() => s.fillCell("main", 9, "memo", "x")).toThrow("없는 행");
    expect(() => s.fillCell("main", "합계", "qty", 1)).toThrow("없는 행");
    expect(() => s.fillCell("main", 1, "tp", "Z")).toThrow("A(가)");
    expect(() => s.fillCell("main", 1, "qty", "글자")).toThrow("형식");
    expect(changed).not.toHaveBeenCalled();
  });

  it("acceptScreenApply 를 켜지 않은 그리드는 값을 받지 않는다", async () => {
    await render(createElement(Grid, { accept: false }));
    expect(session().describe()?.grids[0].canFill).toBe(false);
    expect(() => session().fillCell("main", 1, "memo", "x")).toThrow("값을 넣을 수 없습니다");
  });

  it("필터로 숨은 행은 읽지도 고치지도 않는다", async () => {
    await render(createElement(GridPanel, { title: "패널 제목", count: 3 } as never, createElement(Grid, { title: undefined })));
    expect(session().describe()?.grids[0].title).toBe("패널 제목");
    const input = document.querySelector('[data-testid="grid-quick-filter-input"]') as HTMLInputElement | null;
    expect(input).not.toBeNull();
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, "나");
      input?.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await settle(500);
    const s = session();
    expect(await s.rows()).toMatchObject({ hidden: 2, rows: [{ id: 2 }] });
    expect(s.describe()?.grids[0].rowCount).toBe(1);
    expect(() => s.fillCell("main", 1, "memo", "x")).toThrow("보이지 않는 행");
  });

  it("걸러져 숨은 체크는 hiddenChecked 로 보이고 only 로 풀린다", async () => {
    // 필터를 건 뒤 화면이 선택을 넣는 길(제어형 selectedRows)로 숨은 행의 체크를 만든다.
    let setSel: (v: (string | number)[]) => void = () => {};
    function Controlled() {
      const [sel, set] = useState<(string | number)[]>([]);
      setSel = set;
      return createElement(Grid, { selectable: true, multiSelect: true, selectedRows: sel, onRowSelect: (ids: (string | number)[]) => set(ids) });
    }
    await render(createElement(GridPanel, { title: "패널", count: 3 } as never, createElement(Controlled)));
    const s = session();
    const input = document.querySelector('[data-testid="grid-quick-filter-input"]') as HTMLInputElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, "나");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await settle(500);
    await act(async () => setSel([1, 2]));
    await settle();
    expect((await s.rows()).rows.map((r) => r.id)).toEqual([2]);
    expect(s.describe()?.grids[0].checkedHidden).toBe(1);
    expect(await s.checkRows("main", ["2"], true)).toMatchObject({ checked: ["2"], hiddenChecked: 1 });
    expect(await s.checkRows("main", ["2"], true, true)).toMatchObject({ checked: ["2"], hiddenChecked: 0 });
    await expect(s.checkRows("main", ["2"], false, true)).rejects.toThrow("only 는");
  });

  it("행 상태(nativeeditor_status)가 바뀐 행도 고친 것으로 센다. 칸도 고친 행은 한 번만 센다", async () => {
    let setRows: (f: (p: Record<string, unknown>[]) => Record<string, unknown>[]) => void = () => undefined;
    function StatusGrid() {
      const [rows, set] = useState<Record<string, unknown>[]>([
        { id: 1, name: "가", memo: "", nativeeditor_status: "" },
        { id: 2, name: "나", memo: "", nativeeditor_status: "" },
        { id: 3, name: "다", memo: "", nativeeditor_status: "" },
      ]);
      setRows = set;
      return createElement(AgDataGrid, {
        columns: [{ key: "name", header: "이름" }, { key: "memo", header: "메모", editable: true }],
        data: rows,
        title: "목록",
        height: "auto",
        acceptScreenApply: true,
        onCellValueChanged: (e: { rowKey: string | number; field: string; newValue: unknown }) =>
          set((p) => p.map((r) => (r.id === e.rowKey ? { ...r, [e.field]: e.newValue } : r))),
      } as never);
    }
    await render(createElement(StatusGrid));
    const s = session();
    expect(s.editedCount()).toBe(0);
    // 화면이 setRows 로 행을 옮기거나 지움 표시를 한다(칸 편집 이벤트 없음).
    await act(async () => setRows((p) => p.map((r) => (r.id === 1 ? r : { ...r, nativeeditor_status: r.id === 2 ? "updated" : "deleted" }))));
    await settle();
    expect(s.editedCount()).toBe(2);
    s.fillCell("main", 2, "memo", "x");
    await act(async () => void s.commit());
    await settle();
    expect(s.editedCount()).toBe(2);
  });

  it("grid_changes_counts_rows: 추가·지움·바뀐 행을 행마다 한 번 센다(칸 고친 행·상태만 바뀐 행 모두)", async () => {
    let setRows: (f: (p: Record<string, unknown>[]) => Record<string, unknown>[]) => void = () => undefined;
    function StatusGrid() {
      const [rows, set] = useState<Record<string, unknown>[]>([
        { id: 1, name: "가", memo: "", nativeeditor_status: "" },
        { id: 2, name: "나", memo: "", nativeeditor_status: "" },
        { id: 3, name: "다", memo: "", nativeeditor_status: "" },
      ]);
      setRows = set;
      return createElement(AgDataGrid, {
        columns: [{ key: "name", header: "이름" }, { key: "memo", header: "메모", editable: true }],
        data: rows,
        title: "목록",
        height: "auto",
        acceptScreenApply: true,
        onCellValueChanged: (e: { rowKey: string | number; field: string; newValue: unknown }) =>
          set((p) => p.map((r) => (r.id === e.rowKey ? { ...r, [e.field]: e.newValue } : r))),
      } as never);
    }
    await render(createElement(StatusGrid));
    const s = session();
    expect(s.gridChanges("main")).toEqual({ cellRows: 0, inserted: 0, updated: 0, deleted: 0, hidden: 0 });
    await act(async () =>
      setRows((p) => [...p.map((r) => (r.id === 1 ? r : { ...r, nativeeditor_status: r.id === 2 ? "updated" : "deleted" })), { id: 4, name: "", memo: "", nativeeditor_status: "inserted" }]),
    );
    await settle();
    s.fillCell("main", 1, "memo", "x");
    await act(async () => void s.commit());
    await settle();
    expect(s.gridChanges("main")).toEqual({ cellRows: 1, inserted: 1, updated: 2, deleted: 1, hidden: 0 });
    // 행 상태는 rows() 의 __status 로도 보인다 — 확인 카드가 추가·지운 행의 이름을 싣는다.
    expect((await s.rows()).rows.map((r) => [r.id, r.__status])).toEqual([[1, undefined], [2, "updated"], [3, "deleted"], [4, "inserted"]]);
  });

  it("grid_changes_counts_filtered: 걸러져 숨은 행의 변경도 세고 hidden 으로 알린다", async () => {
    await render(createElement(GridPanel, { title: "패널", count: 3 } as never, createElement(Grid)));
    const s = session();
    s.fillCell("main", 1, "memo", "a");
    await act(async () => void s.commit());
    await settle();
    const input = document.querySelector('[data-testid="grid-quick-filter-input"]') as HTMLInputElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, "나");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await settle(500);
    expect((await s.rows()).rows.map((r) => r.id)).toEqual([2]);
    expect(s.gridChanges("main")).toEqual({ cellRows: 1, inserted: 0, updated: 1, deleted: 0, hidden: 1 });
  });

  it("조회가 끝나면(loading 꺼짐) 고친 칸 기록을 지운다", async () => {
    await render(createElement(Grid, { loading: false }));
    const s = session();
    s.fillCell("main", 1, "memo", "a");
    await act(async () => void s.commit());
    await settle();
    expect(s.editedCount()).toBe(1);
    await render(createElement(Grid, { loading: true }));
    await render(createElement(Grid, { loading: false }));
    expect(s.editedCount()).toBe(0);
  });

  it("탭이 닫히면 내려가고 모달이 아닌 대화 상자(role=dialog, aria-modal 없음) 안은 올리지 않는다 — 모달 창 안은 screen-ops-dialog-grid 시험", async () => {
    await render(createElement(Grid));
    await render(null);
    expect(screenOpsStore.get("t1")).toBeNull();
    await render(createElement("div", { role: "dialog", key: "d" }, createElement(Grid)));
    expect(screenOpsStore.get("t1")).toBeNull();
  });
});

describe("GridLimitNotice", () => {
  it("일부만 보이는 동안 limited", async () => {
    const notice = (shownCount: number) => createElement(GridLimitNotice, { shownCount, totalCount: 10, onShowAll: () => {} });
    await render(notice(5));
    expect(screenOpsStore.get("t1")?.limited).toBe(true);
    await render(notice(10));
    expect(screenOpsStore.get("t1")).toBeNull();
  });
});

describe("단추 등록", () => {
  const h = createElement;
  const buttons = () => session().describe()?.buttons ?? [];
  const brief = () => buttons().map((b) => [b.label, b.place, b.kind, b.disabled, b.row]);

  it("page_header_lists_all_buttons — 머리 단추를 모두 올리고 새로 쓰기는 newButtons 에만", async () => {
    const noop = () => {};
    await render(
      h(PageLayout, {
        title: "시험",
        buttons: [
          { id: "s", label: "조회", action: "search", onClick: noop },
          { id: "n", label: "신규", action: "save", onClick: noop },
          { id: "v", label: "저장", action: "save", onClick: noop },
          { id: "x", label: "닫기", type: "close", onClick: noop },
          { id: "b", label: "배치 실행", action: "execute", aiPress: "never", onClick: noop },
        ],
      } as never, null),
    );
    expect(brief()).toEqual([
      ["조회", "", "direct", false, undefined],
      ["신규", "", "direct", false, undefined],
      ["저장", "", "confirm", false, undefined],
    ]);
    expect(session().describe()?.newButtons).toEqual(["신규"]);
    const ids = buttons().map((b) => b.id);
    expect(new Set(ids).size).toBe(3);
    expect(buttons().map((b) => b.id)).toEqual(ids);
  });

  it("shared_button_registers_with_place — 공통 단추는 놓인 자리 제목과 함께 오르고 누르면 클릭이 간다", async () => {
    const clicked = vi.fn();
    await render(
      h(GridPanel, { title: "분해 결과" } as never,
        h(Button, { aiPress: "direct", onClick: (e: { stopPropagation(): void }) => (e.stopPropagation(), clicked()) }, "분해"),
        h(Button, null, "적용"),
      ),
    );
    expect(buttons()).toEqual([
      expect.objectContaining({ label: "분해", place: "분해 결과", kind: "direct", disabled: false }),
      expect.objectContaining({ label: "적용", place: "분해 결과", kind: "confirm", disabled: false }),
    ]);
    const action = screenOpsStore.get("t1")?.actions?.[0];
    expect(action?.el()?.tagName).toBe("BUTTON");
    await act(async () => action?.run());
    expect(clicked).toHaveBeenCalledTimes(1);
  });

  it("row_button_carries_row_id — 그리드 행 안 단추는 행 키를 싣고 화면 글을 그대로 이름으로 쓴다", async () => {
    await render(h("div", { className: "ag-row", "row-id": "T1" }, h(Button, null, "*** 용어 등록")));
    expect(brief()).toEqual([["*** 용어 등록", "", "confirm", false, "T1"]]);
    expect(session().describe()?.newButtons).toEqual([]);
  });

  it("ag-grid 셀 안의 공통 단추는 행마다 오르고 행 키가 rows() 의 키와 같다", async () => {
    const rows = [
      { id: 1, name: "가" },
      { id: 2, name: "나" },
    ];
    await render(
      h(GridPanel, { title: "분해 결과" } as never,
        h(AgDataGrid, {
          columns: [{ key: "name", header: "이름" }, { key: "act", header: "", render: () => h(Button, { size: "mini" }, "*** 용어 등록") }],
          data: rows,
          height: "auto",
        } as never),
      ),
    );
    const keys = (await session().rows()).rows.map((r) => String(r.id));
    expect(keys).toEqual(["1", "2"]);
    expect(buttons().map((b) => [b.label, b.place, b.row])).toEqual(keys.map((k) => ["*** 용어 등록", "분해 결과", k]));
  });

  it("행 안 단추는 숫자 키·새 행(임시 키)도 rows() 의 키로 고르고 누른다", async () => {
    const opened = vi.fn();
    const rows = [
      { id: 7, name: "가" },
      { __gridTempId: "tmp-1", id: "", name: "새 행" },
    ];
    await render(
      h(GridPanel, { title: "목록" } as never,
        h(AgDataGrid, {
          columns: [{ key: "name", header: "이름" }, { key: "act", header: "", render: (_v: unknown, r: { name: string }) => h(Button, { size: "mini", onClick: () => opened(r.name) }, "열기") }],
          data: rows,
          height: "auto",
        } as never),
      ),
    );
    const s = session();
    const keys = (await s.rows()).rows.map((r) => String(r.__key ?? r.id));
    expect(keys).toEqual(["7", "tmp-1"]);
    await act(async () => s.findButton("열기", { row: 7 }).run());
    await act(async () => s.findButton("열기", { row: keys[1] }).run());
    expect(opened.mock.calls).toEqual([["가"], ["새 행"]]);
  });

  it("icon_button_without_label_skipped — 글도 ariaLabel 도 없는 단추는 빼고, 막힌 단추는 막힘으로 낸다", async () => {
    await render(
      h(
        "div",
        null,
        h(Button, null, h("svg")),
        h(Button, { ariaLabel: "새로고침" }, h("svg")),
        h(Button, { disabled: true }, "저장"),
      ),
    );
    expect(brief()).toEqual([
      ["새로고침", "", "direct", false, undefined],
      ["저장", "", "confirm", true, undefined],
    ]);
  });

  it("symbol_label_uses_aria_label — 글이 기호뿐인 단추는 aria-label → title 을 이름으로 쓰고, 그 이름으로 눌린다", async () => {
    const add = vi.fn();
    const remove = vi.fn();
    await render(
      h(
        GridPanel,
        { title: "역할" } as never,
        h(Button, { ariaLabel: "선택 역할 넣기", onClick: add }, "◀"),
        h(Button, { title: "선택 역할 빼기", onClick: remove }, "▶"),
      ),
    );
    expect(brief()).toEqual([
      ["선택 역할 넣기", "역할", "confirm", false, undefined],
      ["선택 역할 빼기", "역할", "confirm", false, undefined],
    ]);
    const s = session();
    const b = s.findButton("선택 역할 빼기");
    await act(async () => b.run());
    expect(remove).toHaveBeenCalledTimes(1);
    expect(add).not.toHaveBeenCalled();
    // 다시 그려도 같은 단추를 가리킨다.
    await render(
      h(
        GridPanel,
        { title: "역할" } as never,
        h(Button, { ariaLabel: "선택 역할 넣기", onClick: add }, "◀"),
        h(Button, { title: "선택 역할 빼기", onClick: remove }, "▶"),
      ),
    );
    await act(async () => b.run());
    expect(remove).toHaveBeenCalledTimes(2);
  });

  it("symbol_label_without_name_skipped — 기호뿐이고 다른 이름도 없으면 목록에서 빼고 한 번만 알린다", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      await render(
        h(
          "div",
          null,
          h(Button, null, "◀"),
          h(GridPanel, { title: "목록", buttons: [{ id: "up", label: "▲", onClick: () => {} }, { id: "add", label: "+ 추가", onClick: () => {} }] } as never),
        ),
      );
      expect(brief()).toEqual([["+ 추가", "목록", "direct", false, undefined]]);
      buttons();
      buttons();
      expect(warn).toHaveBeenCalledTimes(2);
      expect(String(warn.mock.calls[0][0])).toContain("◀");
    } finally {
      warn.mockRestore();
    }
  });

  it("never_button_hidden — aiPress never 와 숨은 단추는 목록에 없다", async () => {
    await render(
      h(
        "div",
        null,
        h(Button, { aiPress: "never" }, "비밀번호 초기화"),
        h("div", { style: { display: "none" } }, h(Button, null, "숨은 단추")),
        h(Button, { aiPress: "direct" }, "동의어로 확정"),
      ),
    );
    expect(brief()).toEqual([["동의어로 확정", "", "direct", false, undefined]]);
  });

  it("본문 공통 단추는 새로 쓰기 이름으로 바로 누르지 않는다 — 대화 상자 footer [추가]는 확인 뒤", async () => {
    await render(
      h(
        "div",
        null,
        h("div", { role: "dialog", "aria-modal": "true", "aria-label": "카테고리 추가" }, h(Button, { variant: "primary" }, "추가")),
        h(Button, null, "신규"),
        h(Button, { aiPress: "direct" }, "+ 항목 추가"),
      ),
    );
    expect(brief()).toEqual([
      ["추가", "카테고리 추가", "confirm", false, undefined],
      ["신규", "", "confirm", false, undefined],
      ["+ 항목 추가", "", "direct", false, undefined],
    ]);
    expect(session().describe()?.newButtons).toEqual([]);
  });

  it("대화 상자가 열리면 목록에 그 안의 단추만 보이고, 여는 단추와 이름이 같아도 안의 단추를 누른다", async () => {
    const opened = vi.fn();
    const done = vi.fn();
    const blocked = (dialogs: number) => (document.querySelectorAll('[aria-modal="true"]').length > dialogs ? "대화 상자가 열려 있습니다" : null);
    const s = () => createScreenSession(() => screenOpsStore.get("t1"), { blocked });
    const page = (open: boolean) =>
      h(
        "div",
        null,
        h(GridPanel, { title: "상세 정보" } as never, h(Button, { onClick: opened }, "잠금 해제")),
        open ? h("div", { role: "dialog", "aria-modal": "true", "aria-label": "잠금 해제 · 사용자" }, h(Button, null, "취소"), h(Button, { onClick: done }, "잠금 해제")) : null,
      );
    await render(page(false));
    expect(s().buttons().map((b) => [b.label, b.place])).toEqual([["잠금 해제", "상세 정보"]]);
    await render(page(true));
    expect(s().buttons().map((b) => [b.label, b.place])).toEqual([
      ["취소", "잠금 해제 · 사용자"],
      ["잠금 해제", "잠금 해제 · 사용자"],
    ]);
    const b = s().findButton("잠금 해제");
    expect(b.place).toBe("잠금 해제 · 사용자");
    await act(async () => b.run());
    expect(done).toHaveBeenCalledTimes(1);
    expect(opened).not.toHaveBeenCalled();
  });

  it("실제 공통 Modal — 열리면 목록에 창 단추만 자리 = 창 제목으로 오르고, 누른 결과에 창 제목이 dialog 로 온다(#2)", async () => {
    const opened = vi.fn();
    const done = vi.fn();
    // happy-dom 은 배치를 계산하지 않아 붙은 창 수로 본다(호스트는 보이는 창 수).
    const blocked = (dialogs: number) => (document.querySelectorAll('[aria-modal="true"]').length > dialogs ? "대화 상자가 열려 있습니다" : null);
    const s = () => createScreenSession(() => screenOpsStore.get("t1"), { blocked });
    function Screen() {
      const [open, setOpen] = useState(false);
      return h(
        "div",
        null,
        h(GridPanel, { title: "상세 정보" } as never, h(Button, { onClick: () => (opened(), setOpen(true)) }, "잠금 해제")),
        h(
          Modal,
          {
            open,
            title: "잠금 해제 · 사용자",
            onClose: () => setOpen(false),
            footer: h("div", null, h(Button, { onClick: () => setOpen(false) }, "취소"), h(Button, { variant: "primary", onClick: () => (done(), setOpen(false)) }, "잠금 해제")),
          } as never,
          h("p", null, "실패 횟수를 0으로 돌립니다."),
        ),
      );
    }
    await render(h(Screen));
    const r1 = await during(() => s().pressButton(s().findButton("잠금 해제"), { confirmed: true, stillValid: () => true }));
    await settle(400);
    expect(opened).toHaveBeenCalledTimes(1);
    expect(r1.dialog).toBe("잠금 해제 · 사용자");
    expect(s().buttons().map((b) => [b.label, b.place])).toEqual([
      ["취소", "잠금 해제 · 사용자"],
      ["잠금 해제", "잠금 해제 · 사용자"],
    ]);
    const inside = s().findButton("잠금 해제");
    expect(inside.place).toBe("잠금 해제 · 사용자");
    await during(() => s().pressButton(inside, { confirmed: true, stillValid: () => true }));
    await settle(400);
    expect(done).toHaveBeenCalledTimes(1);
    expect(opened).toHaveBeenCalledTimes(1);
  });

  it("tabs_register_as_direct_buttons — 공통 Tabs 의 탭은 바로 누르는 단추로 오르고 누르면 탭이 바뀐다(#43)", async () => {
    const changed = vi.fn();
    function Screen() {
      const [tab, setTab] = useState("overview");
      return h(Tabs, {
        title: "통계 보기",
        items: [
          { key: "overview", label: "개요" },
          { key: "unused", label: h("span", null, "미사용 화면 ", h("b", null, "3")) },
          { key: "history", label: "이력", disabled: true },
          { key: "new", label: "신규 등록" },
        ],
        activeKey: tab,
        onChange: (k: string) => (setTab(k), changed(k)),
      });
    }
    await render(h(Screen));
    expect(brief()).toEqual([
      ["개요", "통계 보기", "direct", false, undefined],
      ["미사용 화면 3", "통계 보기", "direct", false, undefined],
      ["이력", "통계 보기", "direct", true, undefined],
      ["신규 등록", "통계 보기", "direct", false, undefined],
    ]);
    // 탭은 새로 쓰기 단추가 아니다.
    expect(session().describe()?.newButtons).toEqual([]);
    const s = session();
    await act(async () => s.findButton("미사용 화면 3").run());
    expect(changed).toHaveBeenCalledWith("unused");
    expect(() => s.findButton("이력")).toThrow("막힘");
  });

  it("이름 없는 Tabs 는 자리를 「탭」 으로 낸다", async () => {
    await render(h(Tabs, { items: [{ key: "a", label: "기본정보" }], activeKey: "a", onChange: () => {} }));
    expect(brief()).toEqual([["기본정보", "탭", "direct", false, undefined]]);
  });

  it("fill_off_button_skipped — ScreenFillOff 안 단추는 올리지 않는다", async () => {
    await render(h("div", null, h(Button, null, "밖"), h(ScreenFillOff, null, h(Button, null, "안"))));
    expect(buttons().map((b) => b.label)).toEqual(["밖"]);
  });

  it("막히거나 사라진 단추는 누르지 않는다 — 목록 뒤에 바뀌어도 누를 때 다시 본다", async () => {
    const pressed = vi.fn();
    const page = (disabled: boolean, shown = true) =>
      h(PageLayout, { title: "시험", buttons: shown ? [{ id: "v", label: "저장", action: "save", disabled, onClick: pressed }] : [] } as never, null);
    await render(page(false));
    const listed = screenOpsStore.get("t1")?.actions?.[0];
    await render(page(true));
    expect(() => listed?.run()).toThrow("단추를 누를 수 없습니다(막힘 또는 사라짐)");
    await render(page(false, false));
    expect(() => listed?.run()).toThrow("단추를 누를 수 없습니다");
    await render(page(false));
    listed?.run();
    expect(pressed).toHaveBeenCalledTimes(1);
  });

  it("id 없는 단추 앞에 다른 단추가 끼어들면 옛 id 로 다른 단추를 누르지 않는다", async () => {
    const a = vi.fn();
    const x = vi.fn();
    const panel = (list: { label: string; onClick: () => void }[]) => h(GridPanel, { title: "목록", buttons: list } as never);
    await render(panel([{ label: "가", onClick: a }]));
    const listed = screenOpsStore.get("t1")?.actions?.[0];
    await render(panel([{ label: "나", onClick: x }, { label: "가", onClick: a }]));
    expect(() => listed?.run()).toThrow("단추를 누를 수 없습니다");
    expect(x).not.toHaveBeenCalled();
    expect(a).not.toHaveBeenCalled();
    expect(buttons().map((b) => b.label)).toEqual(["나", "가"]);
    expect(buttons()[1].id).not.toBe(listed?.id);
  });

  it("header_button_not_duplicated — 머리 감싸개 안 공통 단추는 한 번만, 머리 옆 칸의 공통 단추는 따로 오른다", async () => {
    function Header() {
      const ref = useRef<HTMLDivElement>(null);
      useScreenActions(() => ref.current, [{ id: "save", label: "저장", el: () => ref.current?.querySelector("button") ?? null, onClick: () => {} }]);
      return h("div", { ref, "data-screen-actions": "" }, h(Button, null, "저장"));
    }
    await render(
      h(
        "div",
        null,
        h(Header),
        h(GridPanel, { title: "목록", buttons: [{ id: "add", label: "행추가", onClick: () => {} }], headerExtra: h(Button, null, "펼치기") } as never),
      ),
    );
    expect(buttons().map((b) => [b.label, b.place])).toEqual([
      ["저장", ""],
      ["행추가", "목록"],
      ["펼치기", "목록"],
    ]);
  });
});

describe("대화 상자 안 입력 칸", () => {
  const h = createElement;

  it("dialog_fields_fillable — 실제 공통 Modal 안 Select·Textarea(th 사전 라벨, <label for>) 가 입력 폼으로 오르고 값이 들어간다(#30·#35)", async () => {
    // happy-dom 은 배치를 계산하지 않아 붙은 창 수로 본다(호스트는 보이는 창 수).
    const blocked = (dialogs: number) => (document.querySelectorAll('[aria-modal="true"]').length > dialogs ? "대화 상자가 열려 있습니다" : null);
    const s = () => createScreenSession(() => screenOpsStore.get("t1"), { blocked });
    // 화면처럼 th 에 사전 라벨 부품을 둔다(필수 표시 「*」 포함).
    const row = (label: string, cell: ReactNode) => h("tr", null, h("th", null, h(MdmFieldLabel, { name: label, meta: false, label, required: label === "사유" })), h("td", null, cell));
    function Retire({ onClose }: { onClose: () => void }) {
      const [reason, setReason] = useState("");
      const [memo, setMemo] = useState("");
      const [why, setWhy] = useState("");
      return h(
        Modal,
        { open: true, title: "퇴직 처리 · 사용자", onClose, footer: h(Button, { onClick: onClose }, "취소") } as never,
        h(
          "table",
          null,
          h(
            "tbody",
            null,
            row("사유", h(Select, { value: reason, onChange: setReason, placeholder: "고르세요", options: [{ value: "자진 퇴사", label: "자진 퇴사" }, { value: "기타", label: "기타(직접 입력)" }], "aria-label": "퇴직 사유" })),
            row("메모", h(Textarea, { value: memo, onChange: setMemo, rows: 2, maxLength: 100, "aria-label": "퇴직 메모" })),
          ),
        ),
        // 팀 표준 저장 창처럼 <label for> 로만 이름을 붙인 칸(#35).
        h("label", { htmlFor: "t13c-why" }, "저장 사유 *"),
        h(Textarea, { id: "t13c-why", value: why, onChange: setWhy, rows: 3 }),
      );
    }
    function Screen() {
      const [open, setOpen] = useState(false);
      const [name, setName] = useState("가");
      return h(
        "div",
        null,
        h(GridPanel, { title: "상세 정보" } as never, h("table", null, h("tbody", null, row("이름", h(Input, { value: name, onChange: setName })))), h(Button, { onClick: () => setOpen(true) }, "퇴직 처리")),
        open ? h(Retire, { onClose: () => setOpen(false) }) : null,
      );
    }
    await render(h(Screen));
    await during(() => s().pressButton(s().findButton("퇴직 처리"), { confirmed: true, stillValid: () => true }));
    await settle(400);
    const form = s().describe()?.forms ?? [];
    expect(form.map((f) => [f.gridId, f.title, f.fields.map((x) => [x.key, x.type, x.editable])])).toEqual([
      ["dialog", "퇴직 처리 · 사용자", [["사유", "select", true], ["메모", "text", true], ["저장 사유", "text", true]]],
    ]);
    const t = s();
    t.fillCell("dialog", form[0].key, "사유", "자진 퇴사");
    t.fillCell("dialog", form[0].key, "메모", "인사팀 통보");
    t.fillCell("dialog", form[0].key, "저장 사유", "조직 개편");
    let c!: ReturnType<typeof t.commit>;
    await act(async () => void (c = t.commit()));
    expect(c.skipped).toEqual([]);
    expect(Object.fromEntries((s().describe()?.forms[0].fields ?? []).map((f) => [f.key, f.value]))).toEqual({ 사유: "자진 퇴사", 메모: "인사팀 통보", "저장 사유": "조직 개편" });
  });
});
