import { describe, expect, it, vi } from "vitest";
import { placeRows, createScreenOpsStore, createScreenSession, type ScreenCellCheck, type ScreenEntry, type ScreenField, type ScreenGridHandle, type ScreenSearchHandle } from "../../src/screen-ops";

/** 가짜 시계 — sleep 이 시간을 흘리고 예약한 일을 돌린다. */
function clock() {
  let t = 0;
  const jobs: { at: number; run: () => void }[] = [];
  return {
    now: () => t,
    sleep: async (ms: number) => {
      t += ms;
      for (const j of jobs.filter((x) => x.at <= t)) {
        jobs.splice(jobs.indexOf(j), 1);
        j.run();
      }
    },
    after: (ms: number, run: () => void) => void jobs.push({ at: t + ms, run }),
  };
}

type Row = Record<string, unknown>;

function screen() {
  const c = clock();
  const values: Record<string, string> = { fromDt: "2026-11-01", knd: "", sub: "", who: "a" };
  const fields: Omit<ScreenField, "value">[] = [
    { key: "fromDt", label: "처리일", valueType: "date", settable: true },
    { key: "sub", label: "세부", valueType: "text", settable: true, dependsOn: "knd" },
    { key: "knd", label: "구분", valueType: "select", settable: true, options: [{ value: "", label: "전체" }, { value: "S", label: "도료" }] },
    { key: "who", label: "담당", valueType: "text", settable: false },
  ];
  const setLog: string[] = [];
  const state = { loading: false, version: 1, edited: 0, accepts: true, rows: [{ id: "1", qty: 3, memo: "" }, { id: "2", qty: 5, memo: "x" }] as Row[], count: null as number | null, stuck: false };
  let onSearch: () => unknown = () => {
    state.version += 1;
  };
  const search: ScreenSearchHandle = {
    fields: () => fields.map((f) => ({ ...f, value: values[f.key] })),
    getValue: (k) => values[k],
    setValue: (k, v) => {
      setLog.push(k);
      if (state.stuck) return;
      c.after(20, () => {
        values[k] = v;
        if (k === "knd") values.sub = "";
      });
    },
    canSearch: () => true,
    search: () => onSearch(),
  };
  const find = (k: string) => state.rows.find((r) => r.id === k);
  const grid: ScreenGridHandle = {
    gridId: "main",
    title: () => "목록",
    rowKey: "id",
    columns: () => [{ key: "memo", label: "메모", editable: true }],
    rows: () => ({ rows: state.rows.map((r) => ({ ...r })), hidden: 0 }),
    rowCount: () => state.count ?? state.rows.length,
    loading: () => state.loading,
    version: () => state.version,
    editedCount: () => state.edited,
    acceptsValues: () => state.accepts,
    checkCell: (k, col, v): ScreenCellCheck => {
      const r = find(k);
      if (!r) return { ok: false, reason: "없는 행입니다." };
      if (col !== "memo") return { ok: false, reason: "고칠 수 없는 칸입니다." };
      return { ok: true, before: r[col], after: v, columnLabel: "메모" };
    },
    setCell: (k, col, v) => {
      (find(k) as Row)[col] = v;
      return true;
    },
    getCell: (k, col) => find(k)?.[col],
  };
  let entry: ScreenEntry | null = { searches: [search], grids: new Map([["main", grid]]), limited: false };
  const session = createScreenSession(() => entry, { sleep: c.sleep, now: c.now });
  return { c, fields, values, state, setLog, grid, session, setSearch: (f: () => unknown) => void (onSearch = f), setEntry: (e: ScreenEntry | null) => void (entry = e), getEntry: () => entry as ScreenEntry };
}

describe("정렬·열 이동", () => {
  it("화면을 만지면 안 되거나 받지 않는 목록이면 던진다", async () => {
    const x = screen();
    await expect(x.session.sort("main", [])).rejects.toThrow("바꿀 수 없습니다");
    const blocked = createScreenSession(x.getEntry, { blocked: () => "창이 열려 있습니다" });
    await expect(blocked.moveColumns("main", ["memo"], "first")).rejects.toThrow("창이 열려 있습니다");
    const setSort = vi.fn(() => ({ ok: true as const }));
    x.grid.setSort = setSort;
    expect(await x.session.sort(undefined, { column: "memo" })).toEqual({ columns: ["memo"], sort: [] });
    expect(setSort).toHaveBeenCalledWith([{ column: "memo", dir: "asc" }]);
  });
});

describe("행 순서", () => {
  const order = (...ids: string[]) => ids;
  it("move_rows_before: 기준 행 앞에 끼운다", () => {
    expect(placeRows(order("a", "b", "c", "d"), ["c"], { before: "a" })).toEqual({ ok: true, order: ["c", "a", "b", "d"] });
    expect(placeRows(order("a", "b", "c", "d"), ["a"], { after: "c" })).toEqual({ ok: true, order: ["b", "c", "a", "d"] });
  });
  it("move_rows_last_keeps_given_order: 받은 순서를 지켜 붙인다", () => {
    expect(placeRows(order("a", "b", "c", "d"), ["c", "a"], "last")).toEqual({ ok: true, order: ["b", "d", "c", "a"] });
    expect(placeRows(order("a", "b", "c", "d"), ["d", "b"], "first")).toEqual({ ok: true, order: ["d", "b", "a", "c"] });
  });
  it("move_rows_target_inside_selection_fails: 기준이 옮기는 행이거나 없으면 실패한다", () => {
    expect(placeRows(order("a", "b", "c"), ["a", "b"], { before: "b" })).toMatchObject({ ok: false });
    expect(placeRows(order("a", "b", "c"), ["a"], { after: "z" })).toMatchObject({ ok: false });
    expect(placeRows(order("a", "b", "c"), ["z"], "first")).toMatchObject({ ok: false });
  });
  it("move_rows_absent_without_order_prop: moveRows 가 없는 목록은 못 바꾼다", async () => {
    const x = screen();
    expect(x.session.describe()?.grids[0].canReorder).toBe(false);
    await expect(x.session.moveRows("main", ["1"], "first")).rejects.toThrow("행 순서를 바꿀 수 없");
    const moveRows = vi.fn(() => ({ ok: true as const }));
    x.grid.moveRows = moveRows;
    expect(x.session.describe()?.grids[0].canReorder).toBe(true);
    expect(await x.session.moveRows("main", "2", { before: "1" })).toEqual({ order: ["1", "2"] });
    expect(moveRows).toHaveBeenCalledWith(["2"], { before: "1" });
    await expect(x.session.moveRows("main", ["1"], "위")).rejects.toThrow("자리는");
    await expect(x.session.moveRows("main", [], "first")).rejects.toThrow("행의 키");
  });
});

describe("checkRows", () => {
  it("check_rows: 입력을 확인하고 체크된 행 키를 돌려준다", async () => {
    const x = screen();
    const checkRows = vi.fn(() => ({ ok: true as const }));
    x.grid.checkRows = checkRows;
    x.grid.rows = () => ({ rows: [{ id: "1", __checked: true }, { id: "2" }], hidden: 0 });
    expect(await x.session.checkRows("main", [1], true, true)).toEqual({ checked: ["1"], hiddenChecked: 0 });
    expect(checkRows).toHaveBeenCalledWith(["1"], true, true);
    x.grid.checkedHidden = () => 2;
    x.grid.rows = () => ({ rows: Array.from({ length: 51 }, (_, i) => ({ id: String(i), __checked: true })), hidden: 0 });
    expect(await x.session.checkRows("main", [1], true)).toMatchObject({ hiddenChecked: 2, limited: true });
    await expect(x.session.checkRows("main", [], true)).rejects.toThrow("배열");
    await expect(x.session.checkRows("main", ["1"], "yes")).rejects.toThrow("true 또는 false");
    x.grid.checkRows = () => ({ ok: false, reason: "체크할 수 없는 행입니다: 1." });
    await expect(x.session.checkRows("main", ["1"], true)).rejects.toThrow("체크할 수 없는");
  });
});

describe("행을 트리 폴더로 옮기기(dropRows)", () => {
  it("drop_rows_calls_on_drop_to_node — 행 키와 노드 id 를 그리드에 넘기고 옮긴 행 수를 준다", async () => {
    const x = screen();
    const dropRows = vi.fn(async () => ({ ok: true as const }));
    x.grid.dropRows = dropRows;
    x.grid.dropTo = () => ["menuTree"];
    expect(x.session.describe()?.grids[0].dropTo).toEqual(["menuTree"]);
    expect(await x.session.dropRows("main", ["1", "2"], "F1")).toEqual({ rowCount: 2 });
    expect(dropRows).toHaveBeenCalledWith(["1", "2"], "F1", undefined);
    expect(await x.session.dropRows("main", "1", "F1", "menuTree")).toEqual({ rowCount: 1 });
    expect(dropRows).toHaveBeenLastCalledWith(["1"], "F1", "menuTree");
    // 그리드가 실제로 옮긴 수를 주면 그 수를 준다.
    dropRows.mockResolvedValueOnce({ ok: true, rowCount: 0 } as never);
    expect(await x.session.dropRows("main", ["1", "2"], "F1")).toEqual({ rowCount: 0 });
  });

  it("drop_rows_absent_without_handler — 놓을 자리가 없는 목록은 dropTo 가 없고 거절한다", async () => {
    const x = screen();
    expect(x.session.describe()?.grids[0]).not.toHaveProperty("dropTo");
    await expect(x.session.dropRows("main", ["1"], "F1")).rejects.toThrow("트리 폴더로 옮길 수 없는 목록");
  });

  it("그리드가 거절한 까닭을 알린다. 모양이 틀린 인자는 그리드에 넘기지 않는다", async () => {
    const x = screen();
    const dropRows = vi.fn(async () => ({ ok: false as const, reason: "옮길 수 없는 행입니다: 2." }));
    x.grid.dropRows = dropRows;
    await expect(x.session.dropRows("main", ["2"], "F1")).rejects.toThrow("옮길 수 없는 행입니다: 2.");
    await expect(x.session.dropRows("main", [], "F1")).rejects.toThrow("행 키");
    await expect(x.session.dropRows("main", ["1", "1"], "F1")).rejects.toThrow("두 번");
    await expect(x.session.dropRows("main", ["1"], "")).rejects.toThrow("노드 id");
    await expect(x.session.dropRows("main", ["1"], "F1", 3)).rejects.toThrow("treeId");
    expect(dropRows).toHaveBeenCalledTimes(1);
    const blocked = createScreenSession(x.getEntry, { blocked: () => "창이 열려 있습니다" });
    await expect(blocked.dropRows("main", ["1"], "F1")).rejects.toThrow("창이 열려 있습니다");
  });
});

describe("setCond", () => {
  it("기준 칸을 먼저 넣고 모두 반영된 값을 돌려준다", async () => {
    const s = screen();
    expect(await s.session.setCond({ sub: "x", knd: "S" })).toMatchObject({ knd: "S", sub: "x" });
    expect(s.setLog).toEqual(["knd", "sub"]);
  });

  it("없는 조건·선택지 밖 값·직접 골라야 하는 칸·틀린 날짜를 거절하고 쓸 수 있는 값을 알린다", async () => {
    const s = screen();
    await expect(s.session.setCond({ zzz: "1" })).rejects.toThrow("knd(구분)");
    await expect(s.session.setCond({ knd: "도료" })).rejects.toThrow('"S"(도료)');
    await expect(s.session.setCond({ who: "b" })).rejects.toThrow("직접 골라야");
    await expect(s.session.setCond({ fromDt: "20261101" })).rejects.toThrow("YYYY-MM-DD");
    for (const bad of [null, [], "a", {}, { sub: {} }]) await expect(s.session.setCond(bad)).rejects.toThrow();
    expect(s.values.knd).toBe("");
  });

  it("검사에서 걸리면 앞 칸도 바꾸지 않는다(모양 검사)", async () => {
    const s = screen();
    await expect(s.session.setCond({ sub: "x", zzz: 1 })).rejects.toThrow();
    expect(s.setLog).toEqual([]);
  });

  it("반영되지 않으면 오류", async () => {
    const s = screen();
    s.state.stuck = true;
    await expect(s.session.setCond({ sub: "x" })).rejects.toThrow("화면 값이");
  });

  it("값을 넣어 조회가 시작되면 끝날 때까지 기다린다", async () => {
    const s = screen();
    s.c.after(30, () => (s.state.loading = true));
    s.c.after(3_000, () => (s.state.loading = false));
    await s.session.setCond({ sub: "x" });
    expect(s.c.now()).toBeGreaterThanOrEqual(3_000);
  });
});

describe("search", () => {
  it("행 묶음이 바뀌면 완료", async () => {
    const s = screen();
    s.setSearch(() => s.c.after(400, () => ((s.state.version += 1), (s.state.rows = [s.state.rows[0]]))));
    expect(await s.session.search()).toEqual({ state: "완료", grids: [{ gridId: "main", count: 1 }], limited: false });
  });

  it("loading 이 꺼질 때까지 기다린다", async () => {
    const s = screen();
    s.setSearch(() => {
      s.state.loading = true;
      s.c.after(5_000, () => (s.state.loading = false));
    });
    expect((await s.session.search()).state).toBe("완료");
    expect(s.c.now()).toBeGreaterThanOrEqual(5_000);
  });

  it("Promise 를 기다리고 실패면 던진다", async () => {
    const s = screen();
    let release = () => {};
    s.setSearch(() => new Promise<void>((r) => (release = r)));
    s.c.after(4_000, () => release());
    expect((await s.session.search()).state).toBe("완료");
    s.setSearch(() => Promise.reject(new Error("서버 오류")));
    await expect(s.session.search()).rejects.toThrow("서버 오류");
  });

  it("변화 없음·시간 초과·조회 중 거절", async () => {
    const s = screen();
    s.setSearch(() => undefined);
    expect((await s.session.search()).state).toBe("변화 없음");
    s.setSearch(() => void (s.state.loading = true));
    expect((await s.session.search()).state).toBe("시간 초과");
    await expect(s.session.search()).rejects.toThrow("이미 조회 중");
  });

  it("기다리는 중 화면이 닫히면 오류", async () => {
    const s = screen();
    s.setSearch(() => s.c.after(100, () => s.setEntry(null)));
    await expect(s.session.search()).rejects.toThrow("닫혔");
  });
});

describe("막힌 화면", () => {
  it("대화 상자가 열려 있으면 조건·조회·값 넣기·되돌리기를 하지 않는다", async () => {
    const s = screen();
    let why: string | null = null;
    const session = createScreenSession(s.getEntry, { blocked: () => why });
    session.fillCell("main", "1", "memo", "가");
    why = "대화 상자가 열려 있습니다";
    await expect(session.setCond({ fromDt: "2026-11-02" })).rejects.toThrow("대화 상자");
    await expect(session.search()).rejects.toThrow("대화 상자");
    expect(session.commit()).toMatchObject({ applied: [], skipped: [{ reason: "대화 상자가 열려 있습니다" }] });
    expect(s.state.rows[0].memo).toBe("");
    const change = { gridId: "main", rowKey: "1", column: "memo", columnLabel: "메모", before: "z", after: "" };
    expect(session.undo([change])).toEqual({ undone: 0, left: [change] });
    why = null;
    expect(session.undo([change])).toEqual({ undone: 1, left: [] });
  });

  it("조회 중이면 끝난 뒤의 행을 주고, 끝나지 않으면 오류", async () => {
    const s = screen();
    s.state.loading = true;
    s.c.after(300, () => {
      s.state.loading = false;
      s.state.rows = [{ id: "9" }];
    });
    expect((await s.session.rows()).rows).toEqual([{ id: "9" }]);
    s.state.loading = true;
    await expect(s.session.rows()).rejects.toThrow("끝나지 않아");
  });

  it("선택지를 아직 못 읽은 칸과 없는 날짜는 거절한다", async () => {
    const s = screen();
    s.fields[2].options = [];
    await expect(s.session.setCond({ knd: "S" })).rejects.toThrow("아직 읽지 못했습니다");
    await expect(s.session.setCond({ fromDt: "2026-02-31" })).rejects.toThrow("있는 날짜");
  });
});

describe("rows·fillCell", () => {
  it("복사본을 준다. 50,000행을 넘으면 오류", async () => {
    const s = screen();
    const r = await s.session.rows("main");
    expect(r).toMatchObject({ hidden: 0, limited: false });
    r.rows[0].qty = 99;
    expect(s.state.rows[0].qty).toBe(3);
    s.state.count = 50_001;
    await expect(s.session.rows()).rejects.toThrow("50000");
  });

  it("gridId 생략은 목록이 하나일 때만, 없는 이름은 쓸 수 있는 이름을 알린다", async () => {
    const s = screen();
    expect((await s.session.rows()).rows).toHaveLength(2);
    await expect(s.session.rows("zz")).rejects.toThrow("main");
    s.setEntry({ ...s.getEntry(), grids: new Map([["main", s.grid], ["b", s.grid]]) });
    await expect(s.session.rows()).rejects.toThrow("main, b");
  });

  it("예약했다가 commit 때 넣는다", () => {
    const s = screen();
    expect(s.session.fillCell("main", 1, "memo", "가")).toEqual({ reserved: 1 });
    expect(s.state.rows[0].memo).toBe("");
    expect(s.session.commit()).toEqual({ applied: [{ gridId: "main", rowKey: "1", column: "memo", columnLabel: "메모", before: "", after: "가" }], skipped: [] });
    expect(s.state.rows[0].memo).toBe("가");
    expect(s.session.pending()).toBe(0);
  });

  it("discard 하면 넣지 않는다", () => {
    const s = screen();
    s.session.fillCell("main", "1", "memo", "가");
    s.session.discard();
    expect(s.session.commit().applied).toEqual([]);
    expect(s.state.rows[0].memo).toBe("");
  });

  it("못 넣는 칸·값·목록은 예약 때 거절", () => {
    const s = screen();
    expect(() => s.session.fillCell("main", "9", "memo", "x")).toThrow("없는 행");
    expect(() => s.session.fillCell("main", "1", "qty", 1)).toThrow("고칠 수 없는");
    expect(() => s.session.fillCell("main", "1", "memo", {})).toThrow("값은");
    s.state.accepts = false;
    expect(() => s.session.fillCell("main", "1", "memo", "x")).toThrow("값을 넣을 수 없습니다");
  });

  it("500칸까지", () => {
    const s = screen();
    for (let i = 0; i < 500; i++) s.session.fillCell("main", "1", "memo", String(i));
    expect(() => s.session.fillCell("main", "1", "memo", "x")).toThrow("500칸");
  });

  it("commit 때 사라진 행·같은 값·닫힌 목록은 skipped", () => {
    const s = screen();
    s.session.fillCell("main", "1", "memo", "");
    s.session.fillCell("main", "2", "memo", "y");
    s.state.rows = [s.state.rows[0]];
    expect(s.session.commit()).toMatchObject({ applied: [], skipped: [{ reason: "이미 같은 값입니다." }, { reason: "없는 행입니다." }] });
    s.session.fillCell("main", "1", "memo", "z");
    s.setEntry(null);
    expect(s.session.commit().skipped).toHaveLength(1);
  });

  it("undo 는 사람이 다시 고친 칸을 건너뛴다", () => {
    const s = screen();
    s.session.fillCell("main", "1", "memo", "가");
    s.session.fillCell("main", "2", "memo", "나");
    const { applied } = s.session.commit();
    s.state.rows[1].memo = "사람";
    expect(s.session.undo(applied)).toMatchObject({ undone: 1, left: [{ rowKey: "2", after: "나" }] });
    expect(s.state.rows.map((r) => r.memo)).toEqual(["", "사람"]);
  });

  it("같은 칸을 두 번 넣어도 되돌리면 처음 값", () => {
    const s = screen();
    s.session.fillCell("main", "1", "memo", "가");
    s.session.fillCell("main", "1", "memo", "나");
    const { applied } = s.session.commit();
    expect(s.session.undo(applied)).toEqual({ undone: 2, left: [] });
    expect(s.state.rows[0].memo).toBe("");
  });

  it("화면이 닫혔으면 describe 는 null, 나머지는 오류", async () => {
    const s = screen();
    s.state.edited = 2;
    expect(s.session.editedCount()).toBe(2);
    expect(s.session.describe()).toMatchObject({ canSearch: true, limited: false, grids: [{ gridId: "main", rowKey: "id", rowCount: 2, canFill: true }] });
    s.setEntry(null);
    expect(s.session.describe()).toBeNull();
    expect(s.session.editedCount()).toBe(0);
    await expect(s.session.rows()).rejects.toThrow("닫혔");
    await expect(s.session.setCond({ knd: "S" })).rejects.toThrow("닫혔");
  });
});

describe("등록소", () => {
  it("같은 gridId 는 번호를 붙이고 해제하면 없어진다", () => {
    const store = createScreenOpsStore();
    const { grid } = screen();
    const off1 = store.registerGrid("t1", "a", grid);
    const off2 = store.registerGrid("t1", "b", { ...grid });
    expect([...(store.get("t1")?.grids.keys() ?? [])]).toEqual(["main", "main#2"]);
    off1();
    expect([...(store.get("t1")?.grids.keys() ?? [])]).toEqual(["main"]);
    off2();
    expect(store.get("t1")).toBeNull();
  });

  it("탭끼리 섞이지 않고 빈 키는 등록하지 않는다", () => {
    const store = createScreenOpsStore();
    const { grid } = screen();
    store.registerGrid("", "a", grid);
    store.registerGrid("t1", "a", grid);
    expect(store.get("")).toBeNull();
    expect(store.get("t2")).toBeNull();
  });

  it("limited 는 하나라도 켜져 있으면 true. 낡은 해제는 새 등록을 지우지 않는다", () => {
    const store = createScreenOpsStore();
    store.setLimited("t", "a", true);
    store.setLimited("t", "b", false);
    expect(store.get("t")?.limited).toBe(true);
    store.setLimited("t", "a", false);
    expect(store.get("t")).toBeNull();
    const { grid } = screen();
    const off = store.registerGrid("t", "a", grid);
    const next = { ...grid };
    store.registerGrid("t", "a", next);
    off();
    expect(store.get("t")?.grids.get("main")).toBe(next);
    vi.restoreAllMocks();
  });
});
