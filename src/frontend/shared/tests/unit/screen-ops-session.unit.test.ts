/** @vitest-environment happy-dom */
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  placeRows,
  createScreenOpsStore,
  createScreenSession,
  screenMessages,
  type ScreenAction,
  type ScreenCellCheck,
  type ScreenEntry,
  type ScreenField,
  type ScreenGridHandle,
  type ScreenSearchHandle,
} from "../../src/screen-ops";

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

describe("조회 영역이 여럿 (13j J1)", () => {
  /** 이름(자리)이 있는 두 번째 조회 영역을 붙인다. 첫 영역(목록)은 「쿼리 목록」. */
  const twoAreas = () => {
    const s = screen();
    const first = s.getEntry().searches[0];
    const listRun = vi.fn(() => s.c.after(400, () => (s.state.version += 1)));
    const resultRun = vi.fn(() => s.c.after(400, () => ((s.state.version += 1), (s.state.rows = [s.state.rows[0]]))));
    const list: ScreenSearchHandle = { ...first, place: () => "쿼리 목록", search: listRun };
    const result: ScreenSearchHandle = { ...first, fields: () => [], place: () => "쿼리 결과", search: resultRun };
    s.setEntry({ ...s.getEntry(), searches: [list, result] });
    return { ...s, list, result, listRun, resultRun };
  };

  it("이름 없이 부르면 거절하고 두 영역 이름을 알린다", async () => {
    const s = twoAreas();
    await expect(s.session.search()).rejects.toThrow('조회 영역이 둘 이상입니다: 쿼리 목록, 쿼리 결과 — search("<이름>") 로 고르세요');
    expect(s.listRun).not.toHaveBeenCalled();
    expect(s.resultRun).not.toHaveBeenCalled();
    expect(s.session.describe()?.searchAreas).toEqual(["쿼리 목록", "쿼리 결과"]);
  });

  it('search("쿼리 결과") 와 search({ place }) 는 그 영역의 조회만 부른다', async () => {
    const s = twoAreas();
    expect(await s.session.search("쿼리 결과")).toMatchObject({ state: "완료", grids: [{ gridId: "main", count: 1 }] });
    expect(s.resultRun).toHaveBeenCalledTimes(1);
    expect(s.listRun).not.toHaveBeenCalled();
    await s.session.search({ place: "쿼리 목록" });
    expect(s.listRun).toHaveBeenCalledTimes(1);
    expect(s.resultRun).toHaveBeenCalledTimes(1);
  });

  it("없는 이름·글자가 아닌 값은 거절한다", async () => {
    const s = twoAreas();
    await expect(s.session.search("결과")).rejects.toThrow("없는 조회 영역입니다: 결과. 있는 영역: 쿼리 목록, 쿼리 결과");
    await expect(s.session.search(3)).rejects.toThrow('search("이름")');
    expect(s.listRun).not.toHaveBeenCalled();
    expect(s.resultRun).not.toHaveBeenCalled();
  });

  it("영역이 하나뿐일 때 틀린 이름은 거절하되 그 영역 이름과 「이름 없이 search() 로 부르세요」 를 알린다(13k K2)", async () => {
    const s = twoAreas();
    s.setEntry({ ...s.getEntry(), searches: [{ ...s.list, shown: () => false }, s.result] });
    await expect(s.session.search("termList")).rejects.toThrow("없는 조회 영역입니다: termList. 이 화면의 조회 영역은 「쿼리 결과」 하나뿐입니다 — 이름 없이 search() 로 부르세요.");
    expect(s.resultRun).not.toHaveBeenCalled();
  });

  it("이름표 없는 영역이 하나뿐이면 화면 제목, 둘 이상이면 「조회 영역 N」 을 쓴다(13k 고침 1회 #2)", async () => {
    const s = twoAreas();
    // 이름 있는 영역 하나 + 이름 없는 영역 하나 → 이름 없는 쪽만 화면 제목.
    s.setEntry({ ...s.getEntry(), searches: [s.list, { ...s.result, place: () => "", screenTitle: () => "용어 관리" } as never] });
    expect(s.session.describe()?.searchAreas).toEqual(["쿼리 목록", "용어 관리"]);
    // 이름 없는 영역이 둘 이상이면 모두 「조회 영역 N」.
    s.setEntry({ ...s.getEntry(), searches: [{ ...s.list, place: () => "", screenTitle: () => "용어 관리" } as never, { ...s.result, place: () => "", screenTitle: () => "용어 관리" } as never] });
    expect(s.session.describe()?.searchAreas).toEqual(["조회 영역 1", "조회 영역 2"]);
  });

  it("checkSearch 는 이미 조회 중이어도 search 처럼 던진다(13k 고침 1회 #3)", () => {
    const s = twoAreas();
    s.state.loading = true;
    expect(() => s.session.checkSearch("쿼리 결과")).toThrow("이미 조회 중입니다");
  });

  it("checkCond 는 setCond 가 거절할 일을 값을 넣기 전에 던진다(13k 고침 1회 #4)", () => {
    const s = screen();
    expect(() => s.session.checkCond({ nope: "1" })).toThrow("없는 조건입니다: nope");
    expect(() => s.session.checkCond({ who: "1" })).toThrow("직접 골라야");
    expect(() => s.session.checkCond({ fromDt: "2026-13-40" })).toThrow("있는 날짜");
    expect(() => s.session.checkCond({})).toThrow("setCond({키: 값})");
    expect(() => s.session.checkCond({ fromDt: "2026-11-02" })).not.toThrow();
    const open = createScreenSession(s.getEntry, { sleep: async () => undefined, now: () => 0, blocked: () => "창이 열려 있어 지금은 할 수 없습니다." });
    expect(() => open.checkCond({ fromDt: "2026-11-02" })).toThrow("창이 열려 있어");
    expect(s.setLog).toEqual([]);
  });

  it("checkSearch 는 조회하지 않고 search 가 거절할 일만 먼저 던진다(13k K1)", () => {
    const s = twoAreas();
    expect(() => s.session.checkSearch("결과")).toThrow("없는 조회 영역입니다: 결과");
    expect(() => s.session.checkSearch()).toThrow("조회 영역이 둘 이상입니다");
    expect(() => s.session.checkSearch("쿼리 결과")).not.toThrow();
    expect(s.resultRun).not.toHaveBeenCalled();
  });

  it("창이 열려 있으면 checkSearch 도 search 처럼 던진다(13k K1)", () => {
    const s = twoAreas();
    const open = createScreenSession(s.getEntry, { sleep: async () => undefined, now: () => 0, blocked: () => "창이 열려 있어 지금은 할 수 없습니다." });
    expect(() => open.checkSearch("쿼리 결과")).toThrow("창이 열려 있어");
  });

  it("숨은 영역은 세지 않는다 — 보이는 영역이 하나면 이름 없이 그 영역", async () => {
    const s = twoAreas();
    s.setEntry({ ...s.getEntry(), searches: [{ ...s.list, shown: () => false }, s.result] });
    await s.session.search();
    expect(s.resultRun).toHaveBeenCalledTimes(1);
    expect(s.listRun).not.toHaveBeenCalled();
    expect(s.session.describe()?.searchAreas).toBeUndefined();
  });

  it("영역이 모두 숨었으면 canSearch 가 false 이고 search() 는 그 탭을 먼저 열라고 한다(13j 고침 1회 #3a)", async () => {
    const s = twoAreas();
    s.setEntry({ ...s.getEntry(), searches: [{ ...s.list, shown: () => false }, { ...s.result, shown: () => false }] });
    expect(s.session.describe()?.canSearch).toBe(false);
    await expect(s.session.search()).rejects.toThrow("조회 영역이 보이지 않습니다 — 그 탭을 먼저 여세요");
    await expect(s.session.search("쿼리 결과")).rejects.toThrow("조회 영역이 보이지 않습니다");
    expect(s.listRun).not.toHaveBeenCalled();
    expect(s.resultRun).not.toHaveBeenCalled();
    s.setEntry({ ...s.getEntry(), searches: [] });
    expect(s.session.describe()?.canSearch).toBe(false);
    await expect(s.session.search()).rejects.toThrow("이 화면에는 조회가 없습니다");
  });

  it("영역이 하나면 그대로 — 이름이 없어도 되고 describe 에 searchAreas 가 없다", async () => {
    const s = screen();
    s.setSearch(() => s.c.after(400, () => (s.state.version += 1)));
    expect((await s.session.search()).state).toBe("완료");
    expect(s.session.describe()?.searchAreas).toBeUndefined();
  });

  it("이름 없는 영역은 「조회 영역 N」, 같은 이름은 「이름#2」", async () => {
    const s = twoAreas();
    s.setEntry({ ...s.getEntry(), searches: [{ ...s.list, place: () => "" }, s.result, { ...s.result, search: s.listRun }] });
    expect(s.session.describe()?.searchAreas).toEqual(["조회 영역 1", "쿼리 결과", "쿼리 결과#2"]);
    await s.session.search("쿼리 결과#2");
    expect(s.listRun).toHaveBeenCalledTimes(1);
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
    expect((await s.session.rows()).rows).toEqual([{ __key: "9", id: "9" }]);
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

  it("read_only_list_points_to_form: 고칠 수 없는 목록·열이면 같은 화면의 입력 폼 이름을 알린다", () => {
    const s = screen();
    const form = (title: string): ScreenGridHandle => ({
      ...s.grid,
      title: () => title,
      form: { recordKey: () => "입력", canNew: () => false, startNew: () => undefined, dialog: () => false, fieldType: () => "text" },
    });
    s.setEntry({ ...s.getEntry(), grids: new Map([["main", s.grid], ["form", form("상세 정보")], ["form#2", form("비밀번호")]]) });
    expect(() => s.session.fillCell("main", "1", "qty", 1)).toThrow("칸에 넣을 수 없습니다(1, qty): 고칠 수 없는 칸입니다. 값은 입력 폼 「상세 정보」·「비밀번호」에 넣으세요.");
    expect(() => s.session.fillCell("main", "9", "memo", "x")).toThrow(/없는 행입니다\.$/);
    // 폼에 넣는 것은 그대로다.
    expect(() => s.session.fillCell("form", "1", "qty", 1)).toThrow(/고칠 수 없는 칸입니다\.$/);
    s.state.accepts = false;
    expect(() => s.session.fillCell("main", "1", "memo", "x")).toThrow("이 목록은 고칠 수 없습니다. 값은 입력 폼 「상세 정보」·「비밀번호」에 넣으세요.");
  });

  it("500칸까지", () => {
    const s = screen();
    for (let i = 0; i < 500; i++) s.session.fillCell("main", "1", "memo", String(i));
    expect(() => s.session.fillCell("main", "1", "memo", "x")).toThrow("500칸");
  });

  it("commit 때 사라진 행·닫힌 목록은 skipped, 이미 같은 값은 넣을 것이 없을 뿐이라 unchanged(13g A3)", () => {
    const s = screen();
    s.session.fillCell("main", "1", "memo", "");
    s.session.fillCell("main", "2", "memo", "y");
    s.state.rows = [s.state.rows[0]];
    expect(s.session.commit()).toEqual({ applied: [], skipped: [{ gridId: "main", rowKey: "2", column: "memo", reason: "없는 행입니다." }], unchanged: [{ gridId: "main", rowKey: "1", column: "memo" }] });
    s.session.fillCell("main", "1", "memo", "z");
    s.setEntry(null);
    expect(s.session.commit().skipped).toHaveLength(1);
  });

  it("same_pending_refill_noop: 예약한 칸에 같은 값을 다시 넣으면 예약을 늘리지 않는다(13g A3)", () => {
    const s = screen();
    expect(s.session.fillCell("main", "1", "memo", "가")).toEqual({ reserved: 1 });
    expect(s.session.fillCell("main", "1", "memo", "가")).toEqual({ reserved: 1 });
    expect(s.session.fillCell("main", "1", "memo", "나")).toEqual({ reserved: 2 });
    expect(s.session.commit()).toMatchObject({ applied: [{ rowKey: "1", after: "가" }, { rowKey: "1", after: "나" }], skipped: [] });
  });

  it("rows_carry_key: rows() 의 행마다 __key 가 있다 — openRow·checkRows 가 받는 행 키다. 그리드가 준 __key 는 그대로 둔다(13h H5)", async () => {
    const s = screen();
    expect((await s.session.rows("main")).rows.map((r) => r.__key)).toEqual(["1", "2"]);
    s.state.rows = [{ id: "1", qty: 3, memo: "" }, { __key: "r-2", id: "", qty: 0, memo: "" }];
    expect((await s.session.rows("main")).rows.map((r) => r.__key)).toEqual(["1", "r-2"]);
  });

  it("rows_show_pending: rows() 는 예약한 값을 보이고 그 칸을 __pending 에 적는다 — 화면에는 아직 들어가지 않았다(13g A3, #22)", async () => {
    const s = screen();
    s.session.fillCell("main", "2", "memo", "시험별칭");
    const { rows } = await s.session.rows("main");
    expect(rows).toEqual([
      { __key: "1", id: "1", qty: 3, memo: "" },
      { __key: "2", id: "2", qty: 5, memo: "시험별칭", __pending: ["memo"] },
    ]);
    expect(s.state.rows[1].memo).toBe("x");
    s.session.discard();
    expect((await s.session.rows("main")).rows[1]).toEqual({ __key: "2", id: "2", qty: 5, memo: "x" });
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

  it("grid_changes_from_handle: 목록의 변경 수를 그대로 주고, 셀 수 없는 목록은 null. 고친 폼은 edited", () => {
    const s = screen();
    expect(s.session.gridChanges("main")).toBeNull();
    s.grid.changes = () => ({ cellRows: 1, inserted: 0, updated: 1, deleted: 2, hidden: 1 });
    expect(s.session.gridChanges("main")).toEqual({ cellRows: 1, inserted: 0, updated: 1, deleted: 2, hidden: 1 });
    expect(() => s.session.gridChanges("nope")).toThrow("없는 gridId");
    const form = (edited: number, touched: boolean): ScreenGridHandle => ({
      ...s.grid,
      editedCount: () => edited,
      form: { recordKey: () => "k", canNew: () => false, startNew: () => undefined, dialog: () => false, touched: () => touched, fieldType: () => "text" },
    });
    s.setEntry({ ...s.getEntry(), grids: new Map([["main", s.grid], ["a", form(0, false)], ["b", form(1, false)], ["c", form(0, true)]]) });
    expect(s.session.describe()?.forms.map((f) => [f.gridId, f.edited])).toEqual([["a", undefined], ["b", true], ["c", true]]);
  });

  it("mark_clean_forms: markClean 은 누른 단추에 묶인 폼만 깨끗함으로 본다. 폼이 없거나 화면이 닫혀도 던지지 않는다", () => {
    const s = screen();
    const page = document.body.appendChild(document.createElement("div"));
    const panel = (cls: string) => {
      const el = document.createElement("div");
      el.className = cls;
      page.append(el);
      return el;
    };
    const detail = panel("content-panel");
    const roles = panel("grid-panel");
    const dialog = panel("content-panel");
    const btn = (at: HTMLElement) => at.appendChild(document.createElement("button"));
    expect(() => s.session.markClean({ el: btn(detail), place: "" })).not.toThrow();
    let cleaned: string[] = [];
    const form = (id: string, title: string, box: HTMLElement | null, opts: { dialog?: boolean; mark?: boolean } = {}): ScreenGridHandle => ({
      ...s.grid,
      title: () => title,
      form: {
        recordKey: () => "k", canNew: () => false, startNew: () => undefined, dialog: () => opts.dialog ?? false, touched: () => true, fieldType: () => "text",
        ...(box ? { box: () => box } : {}),
        ...(opts.mark === false ? {} : { markClean: () => void cleaned.push(id) }),
      },
    });
    s.setEntry({
      ...s.getEntry(),
      grids: new Map([["main", s.grid], ["a", form("a", "상세 정보", detail)], ["b", form("b", "보유 역할그룹", roles)], ["c", form("c", "비밀번호", dialog, { dialog: true })], ["d", form("d", "입력", null)], ["e", form("e", "상세 정보", detail, { mark: false })]]),
    });
    // aiOnly 면 사람 손 신호(handTouched)가 없는 폼은 가를 수 없어 지우지 않는다(최종 검토 2 G9 좁힘).
    s.session.markClean({ el: btn(detail), place: "상세 정보" }, { aiOnly: true });
    expect(cleaned).toEqual([]);
    // 단추를 품은 자리의 폼만. 단추 이름은 보지 않는다 — 부를지는 부른 쪽이 정한다(최종 검토 2 G9).
    s.session.markClean({ el: btn(detail), place: "상세 정보" });
    expect(cleaned).toEqual(["a"]);
    // aiOnly — 사람이 손으로 고친 폼은 두고, AI 만 넣은 폼만 지운다.
    cleaned = [];
    const handForm = (id: string, hand: boolean) => ({ ...form(id, "상세 정보", detail), form: { ...form(id, "상세 정보", detail).form!, handTouched: () => hand } });
    s.setEntry({ ...s.getEntry(), grids: new Map([["main", s.grid], ["h", handForm("h", true)], ["i", handForm("i", false)]]) });
    s.session.markClean({ el: btn(detail), place: "상세 정보" }, { aiOnly: true });
    expect(cleaned).toEqual(["i"]);
    s.setEntry({
      ...s.getEntry(),
      grids: new Map([["main", s.grid], ["a", form("a", "상세 정보", detail)], ["b", form("b", "보유 역할그룹", roles)], ["c", form("c", "비밀번호", dialog, { dialog: true })], ["d", form("d", "입력", null)], ["e", form("e", "상세 정보", detail, { mark: false })]]),
    });
    // 다른 자리의 단추는 상세 폼을 건드리지 않는다.
    cleaned = [];
    s.session.markClean({ el: btn(roles), place: "보유 역할그룹" });
    expect(cleaned).toEqual(["b"]);
    // 단추가 사라졌으면 자리 제목이 같은 폼만.
    cleaned = [];
    s.session.markClean({ el: null, place: "비밀번호" });
    expect(cleaned).toEqual(["c"]);
    // 화면 위 도구 막대(어느 자리에도 없는 단추)는 대화 상자가 아닌 폼 전부.
    cleaned = [];
    s.session.markClean({ el: page.appendChild(document.createElement("button")), place: "" });
    expect(cleaned).toEqual(["a", "b", "d"]);
    // 자리도 제목도 없으면 아무것도 안 지운다.
    cleaned = [];
    s.session.markClean({ el: null, place: "" });
    expect(cleaned).toEqual([]);
    // boundForms 는 markClean 과 같은 규칙으로 묶인 폼을 준다 — markClean 이 없는 폼도(13h 고침 1회 #2).
    expect(s.session.boundForms({ el: btn(detail), place: "상세 정보" })).toEqual(["a", "e"]);
    expect(s.session.boundForms({ el: page.appendChild(document.createElement("button")), place: "" })).toEqual(["a", "b", "d", "e"]);
    expect(s.session.boundForms({ el: null, place: "비밀번호" })).toEqual(["c"]);
    expect(s.session.boundForms({ el: null, place: "" })).toEqual([]);
    s.setEntry(null);
    expect(() => s.session.markClean({ el: null, place: "" })).not.toThrow();
    expect(s.session.boundForms({ el: null, place: "" })).toEqual([]);
    page.remove();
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

/** 단추 하나. run 은 사람이 누른 것과 같다. */
function action(over: Partial<ScreenAction> & { label: string }, run: () => unknown = () => undefined): ScreenAction {
  return { id: over.label, place: "", kind: "direct", startsNew: false, disabled: false, el: () => null, run, ...over };
}

/** 가짜 시계로 누르기 — 버스가 대신 답하는 일(setTimeout 0)도 시계를 흘려야 돈다. */
function pressScreen(actions: ScreenAction[], blocked?: (dialogs: number) => string | null) {
  vi.useFakeTimers();
  const x = screen();
  x.setEntry({ ...x.getEntry(), actions });
  const session = createScreenSession(x.getEntry, { sleep: async (ms) => void (await vi.advanceTimersByTimeAsync(ms)), now: Date.now, blocked });
  return { ...x, session };
}

const go = { confirmed: false, stillValid: () => true };

describe("단추 찾기", () => {
  afterEach(() => vi.useRealTimers());

  it("press_ambiguous_label_errors: 같은 이름이 둘이면 자리를 붙여 부르게 한다", () => {
    const { session } = pressScreen([action({ id: "a", label: "저장", place: "컬럼 목록" }), action({ id: "b", label: "저장", place: "컬럼 상세" })]);
    expect(() => session.findButton("저장")).toThrow("단추 「저장」가 2개입니다: 「저장 (컬럼 목록)」, 「저장 (컬럼 상세)」 중 하나로 부르세요.");
    expect(session.findButton("저장 (컬럼 상세)").id).toBe("b");
    expect(session.findButton("a").place).toBe("컬럼 목록");
  });

  it("press_by_row: 행마다 같은 이름이면 row 로 고른다", () => {
    const { session } = pressScreen(["T1", "T2", "T3"].map((row) => action({ id: `open-${row}`, label: "열기", row, kind: "direct" })));
    expect(() => session.findButton("열기")).toThrow("{row: 행 키}");
    expect(session.findButton("열기", { row: "T2" }).id).toBe("open-T2");
    expect(() => session.findButton("열기", { row: "T9" })).toThrow("없습니다");
  });

  it("press_row_on_header_button: 행 안 단추가 아닌데 row 를 주면 row 없이 부르라고 알린다(#4) — 행에 일하는 단추가 아니면 행 안내를 붙이지 않는다(13k K3)", () => {
    const { session } = pressScreen([action({ id: "btn_search", label: "검색", place: "상세 정보", kind: "confirm" })]);
    expect(() => session.findButton("검색", { row: "U0001" })).toThrow("단추 「검색 (상세 정보)」는 행 안의 단추가 아닙니다. row 없이 press 하세요.");
    expect(() => session.findButton("검색", { row: "U0001" })).not.toThrow("체크하거나 고른 행");
    expect(session.findButton("검색").id).toBe("btn_search");
  });

  it("체크 칸이 있는 목록 자리의 단추면 체크하거나 고른 행 안내를 붙인다(13k K3)", () => {
    const x = pressScreen([action({ id: "btn_rolAdd", label: "역할추가", place: "추가 가능 역할그룹", kind: "confirm" }), action({ id: "btn_search", label: "검색", place: "상세 정보", kind: "confirm" })]);
    x.setEntry({ ...x.getEntry(), grids: new Map([["main", { ...x.grid, title: () => "추가 가능 역할그룹", checkRows: () => ({ ok: true }) } as never]]) });
    expect(() => x.session.findButton("역할추가", { row: "U0001" })).toThrow(
      "단추 「역할추가 (추가 가능 역할그룹)」는 행 안의 단추가 아닙니다. row 없이 press 하세요. 이 단추는 목록에서 체크하거나 고른 행에 일합니다 — 먼저 checkRows·openRow 로 행을 고르세요.",
    );
    // 같은 화면이어도 다른 자리의 단추에는 붙이지 않는다.
    expect(() => x.session.findButton("검색", { row: "U0001" })).toThrow(/^단추 「검색 \(상세 정보\)」는 행 안의 단추가 아닙니다\. row 없이 press 하세요\.$/);
  });

  it("자리 없는 머리 단추는 체크 칸 목록이 있는 화면이어도 행 안내를 붙이지 않는다(13k 고침 1회 #1)", () => {
    const x = pressScreen([action({ id: "btn_save", label: "저장", place: "", kind: "confirm" })]);
    x.setEntry({ ...x.getEntry(), grids: new Map([["main", { ...x.grid, title: () => "목록", checkRows: () => ({ ok: true }) } as never]]) });
    expect(() => x.session.findButton("저장", { row: "U0001" })).toThrow(/^단추 「저장」는 행 안의 단추가 아닙니다\. row 없이 press 하세요\.$/);
  });

  it("press_row_number_and_bad_type: 행 키는 숫자로 줘도 맞추고, 글자·숫자가 아니면 알린다", () => {
    const { session } = pressScreen([1, 2].map((n) => action({ id: `del-${n}`, label: "삭제", row: String(n), kind: "confirm" })));
    expect(session.findButton("삭제", { row: 2 }).id).toBe("del-2");
    expect(() => session.findButton("삭제", { row: { id: 2 } })).toThrow("row 에는 행 키(글자나 숫자)를 주세요");
    expect(() => session.findButton("삭제", { row: 9 })).toThrow("단추 「삭제」가 행 9 에 없습니다. 이 단추가 있는 행: 1, 2");
  });

  it("press_disabled_throws: 막힌 단추·없는 단추·never 단추는 고르지 못한다", () => {
    const { session } = pressScreen([action({ label: "삭제", disabled: true }), action({ label: "초기화", kind: "never" })]);
    expect(() => session.findButton("삭제")).toThrow("단추 「삭제」는 지금 누를 수 없습니다(막힘).");
    expect(() => session.findButton("저장")).toThrow("단추 「저장」가 없습니다. buttons() 로 이름을 보세요.");
    expect(() => session.findButton("초기화")).toThrow("없습니다");
    expect(() => session.findButton(3)).toThrow("글자로");
    expect(session.buttons().map((b) => b.label)).toEqual(["삭제"]);
    // 값을 넣기 전에는 막힘을 보지 않고 고를 수 있다 — 넣을 값이 단추를 켤 수 있다(13f A1).
    expect(session.findButton("삭제", { disabledOk: true })).toMatchObject({ label: "삭제", disabled: true });
    expect(() => session.findButton("저장", { disabledOk: true })).toThrow("없습니다");
  });

  it("wait_button_until_enabled: 값을 넣은 뒤 화면이 다시 그려져 단추가 풀리면 그 단추를 준다(13f A1)", async () => {
    const x = pressScreen([action({ label: "분해", disabled: true })]);
    // 화면이 값을 받고 다시 그리면 단추가 풀린다.
    setTimeout(() => x.setEntry({ ...x.getEntry(), actions: [action({ label: "분해" })] }), 100);
    const b = await x.session.waitButton("분해");
    expect(b).toMatchObject({ label: "분해", disabled: false });
  });

  it("wait_button_still_disabled: 한도 안에 풀리지 않으면 막힘으로 던진다(13f A1)", async () => {
    // 가짜 시계 — sleep 이 시계만 앞으로 돌린다.
    let clock = 0;
    const x = screen();
    x.setEntry({ ...x.getEntry(), actions: [action({ label: "분해", disabled: true })] });
    const session = createScreenSession(x.getEntry, { sleep: async (ms) => void (clock += ms), now: () => clock });
    await expect(session.waitButton("분해")).rejects.toThrow("단추 「분해」는 지금 누를 수 없습니다(막힘).");
    expect(clock).toBeGreaterThanOrEqual(1_000);
    expect(clock).toBeLessThan(1_100);
    await expect(session.waitButton("없는 단추")).rejects.toThrow("없습니다");
  });

  it("대화 상자가 열려 있으면 그 안의 단추만 고른다", () => {
    const dialog = document.createElement("div");
    dialog.setAttribute("aria-modal", "true");
    const inside = document.createElement("button");
    dialog.append(inside);
    document.body.append(dialog);
    const outside = document.createElement("button");
    document.body.append(outside);
    const { session } = pressScreen(
      [action({ label: "확인", el: () => inside }), action({ label: "저장", el: () => outside })],
      (dialogs) => (dialogs < 1 ? "대화 상자가 열려 있습니다" : null),
    );
    expect(session.findButton("확인").label).toBe("확인");
    expect(() => session.findButton("저장")).toThrow("단추 「저장」는 열린 대화 상자 뒤에 있어 지금 누를 수 없습니다. 대화 상자의 단추: 「확인」. 대화 상자 일을 마치거나 닫은 뒤 누르세요.");
    // 뒤에 가린 단추는 목록에 없다 — 사람도 누를 수 없다.
    expect(session.buttons().map((b) => b.label)).toEqual(["확인"]);
    dialog.remove();
    outside.remove();
  });

  it("dialog_button_same_name: 대화 상자를 연 단추와 대화 상자 안 단추의 이름이 같으면 안의 단추를 고른다(#2)", () => {
    const dialog = document.createElement("div");
    dialog.setAttribute("aria-modal", "true");
    const inside = document.createElement("button");
    dialog.append(inside);
    document.body.append(dialog);
    const outside = document.createElement("button");
    document.body.append(outside);
    const { session } = pressScreen(
      [action({ id: "open", label: "잠금 해제", place: "상세 정보", kind: "confirm", el: () => outside }), action({ id: "ok", label: "잠금 해제", place: "잠금 해제 · 사용자", kind: "confirm", el: () => inside })],
      (dialogs) => (document.querySelectorAll('[aria-modal="true"]').length > dialogs ? "대화 상자가 열려 있습니다" : null),
    );
    expect(session.findButton("잠금 해제").id).toBe("ok");
    expect(session.describe()?.buttons.map((b) => [b.label, b.place])).toEqual([["잠금 해제", "잠금 해제 · 사용자"]]);
    dialog.remove();
    expect(() => session.findButton("잠금 해제")).toThrow("2개입니다");
    outside.remove();
  });

  it("대화 상자 안에 단추가 하나도 없으면 목록은 그대로이고 누를 때 막힘을 알린다", () => {
    const outside = document.createElement("button");
    document.body.append(outside);
    const { session } = pressScreen([action({ label: "저장", el: () => outside })], () => "대화 상자가 열려 있습니다");
    expect(session.buttons().map((b) => b.label)).toEqual(["저장"]);
    expect(() => session.findButton("저장")).toThrow("대화 상자가 열려 있습니다");
    outside.remove();
  });
});

describe("단추 누르기", () => {
  afterEach(() => vi.useRealTimers());

  it("press_collects_toast: 누른 뒤 뜬 글을 모아 준다", async () => {
    const { session } = pressScreen([action({ label: "저장" }, () => void screenMessages.note({ type: "success", text: "저장했습니다" }))]);
    const r = await session.pressButton(session.findButton("저장"), go);
    expect(r).toMatchObject({ pressed: true, messages: [{ type: "success", text: "저장했습니다" }], grids: [{ gridId: "main", count: 2 }], forms: [] });
    expect(r.waited).toBeLessThan(300);
  });

  it("press_reports_open_dialog: 누른 뒤 대화 상자가 열려 있으면 그 제목을 dialog 로 준다(#2·#16)", async () => {
    const dialog = document.createElement("div");
    const { session } = pressScreen([
      action({ label: "필드 관리" }, () => {
        dialog.setAttribute("aria-modal", "true");
        dialog.setAttribute("aria-label", "메뉴 필드 관리");
        document.body.append(dialog);
      }),
    ]);
    const r = await session.pressButton(session.findButton("필드 관리"), go);
    expect(r.dialog).toBe("메뉴 필드 관리");
    dialog.remove();
    const again = await session.pressButton(session.findButton("필드 관리"), go);
    dialog.remove();
    expect(again.dialog).toBe("메뉴 필드 관리");
    const { session: plain } = pressScreen([action({ label: "조회" })]);
    expect((await plain.pressButton(plain.findButton("조회"), go)).dialog).toBeUndefined();
  });

  it("press_place_alert_ends_wait: 처리가 끝나고 같은 자리에 새 오류 글이 뜨면 단추가 막힌 채여도 10초를 기다리지 않는다(13f 수정 3)", async () => {
    let clock = 0;
    const panel = document.createElement("div");
    panel.className = "content-panel";
    const el = document.createElement("button");
    panel.append(el);
    document.body.append(panel);
    const x = screen();
    const check = action({ label: "검사", el: () => el }, () => {
      const alert = document.createElement("div");
      alert.setAttribute("role", "alert");
      alert.textContent = "적용 시작 일시를 입력하세요";
      panel.append(alert);
      // 오류 뒤 단추가 막힌 채 남는다.
      x.setEntry({ ...x.getEntry(), actions: [{ ...check, disabled: true }] });
    });
    x.setEntry({ ...x.getEntry(), actions: [check] });
    const session = createScreenSession(x.getEntry, { sleep: async (ms) => void (clock += ms), now: () => clock });
    const r = await session.pressButton(session.findButton("검사"), go);
    panel.remove();
    expect(r.alerts).toEqual(["적용 시작 일시를 입력하세요"]);
    expect(r.waited).toBeLessThan(300);
  });

  it("press_reports_error_message: 오류 글은 error 로 준다", async () => {
    const { session } = pressScreen([action({ label: "저장" }, () => void screenMessages.note({ type: "error", text: "필수 칸이 비었습니다" }))]);
    const r = await session.pressButton(session.findButton("저장"), go);
    expect(r.messages[0]).toEqual({ type: "error", text: "필수 칸이 비었습니다" });
  });

  it("press_answers_confirm_when_confirmed: 확인받은 누름은 첫 확인 창에 답하고 그 뒤 글까지 기다린다", async () => {
    const answer = vi.fn(() => void setTimeout(() => screenMessages.note({ type: "success", text: "저장했습니다" }), 800));
    const { session } = pressScreen([action({ label: "저장", kind: "confirm" }, () => void screenMessages.note({ type: "confirm", text: "저장할까요?", answer }))]);
    const r = await session.pressButton(session.findButton("저장"), { confirmed: true, stillValid: () => true });
    expect(answer).toHaveBeenCalledTimes(1);
    expect(r.messages).toEqual([
      { type: "confirm", text: "저장할까요?", answered: "yes" },
      { type: "success", text: "저장했습니다" },
    ]);
  });

  it("press_answers_only_own_tab: 확인받은 누름도 다른 탭이 띄운 확인 창에는 답하지 않는다", async () => {
    const answer = vi.fn();
    const { session } = pressScreen([action({ label: "저장", kind: "confirm" }, () => void screenMessages.note({ type: "confirm", text: "저장할까요?", answer, tabId: "t2" }))]);
    const r = await session.pressButton(session.findButton("저장"), { confirmed: true, stillValid: () => true, tabId: "t1" });
    expect(answer).not.toHaveBeenCalled();
    expect(r.messages).toEqual([{ type: "confirm", text: "저장할까요?" }]);
  });

  it("press_ignores_confirm_when_not_confirmed: 확인받지 않은 누름은 확인 창에 답하지 않고 글만 준다", async () => {
    const answer = vi.fn();
    const { session } = pressScreen([action({ label: "조회" }, () => void screenMessages.note({ type: "confirm", text: "조회할까요?", answer }))]);
    const r = await session.pressButton(session.findButton("조회"), go);
    await vi.advanceTimersByTimeAsync(10);
    expect(answer).not.toHaveBeenCalled();
    expect(r.messages).toEqual([{ type: "confirm", text: "조회할까요?" }]);
  });

  it("글이 없으면 1.5초, 처리 함수의 Promise 는 끝까지, 한도는 10초 기다린다", async () => {
    let release = () => {};
    const { session } = pressScreen([
      action({ label: "조용" }),
      action({ label: "느림" }, () => new Promise<void>((r) => (release = () => (screenMessages.note({ type: "info", text: "끝" }), r())))),
      action({ label: "멈춤" }, () => new Promise(() => {})),
    ]);
    const quiet = await session.pressButton(session.findButton("조용"), go);
    expect(quiet.messages).toEqual([]);
    expect(quiet.waited).toBeGreaterThanOrEqual(1_500);
    expect(quiet.waited).toBeLessThan(2_000);
    setTimeout(() => release(), 3_000);
    const slow = await session.pressButton(session.findButton("느림"), go);
    expect(slow.messages).toEqual([{ type: "info", text: "끝" }]);
    expect(slow.waited).toBeGreaterThanOrEqual(3_000);
    expect(slow.waited).toBeLessThan(3_500);
    const stuck = await session.pressButton(session.findButton("멈춤"), { ...go, waitMs: 60_000 });
    expect(stuck.waited).toBeGreaterThanOrEqual(10_000);
    expect(stuck.waited).toBeLessThan(10_500);
  });

  it("막혔던 단추가 풀리고 글이 오면 끝난다. 처리 함수가 실패하면 error 글로 준다", async () => {
    let busy = false;
    const save = action({ label: "저장" }, () => {
      busy = true;
      setTimeout(() => screenMessages.note({ type: "success", text: "저장했습니다" }), 1_000);
      setTimeout(() => (busy = false), 2_000);
    });
    Object.defineProperty(save, "disabled", { get: () => busy });
    const { session } = pressScreen([save, action({ label: "실패" }, () => Promise.reject(new Error("서버 오류")))]);
    const r = await session.pressButton(save, go);
    expect(r.messages).toEqual([{ type: "success", text: "저장했습니다" }]);
    expect(r.waited).toBeGreaterThanOrEqual(2_000);
    expect(r.waited).toBeLessThan(2_500);
    const failed = await session.pressButton(session.findButton("실패"), go);
    expect(failed.messages).toEqual([{ type: "error", text: "화면 처리 중 오류: 서버 오류" }]);
  });

  it("확인 뒤 누를 단추를 확인 없이, never 단추를 누르지 않는다", async () => {
    const run = vi.fn();
    const { session } = pressScreen([action({ label: "저장", kind: "confirm" }, run), action({ label: "초기화", kind: "never" }, run)]);
    await expect(session.pressButton(session.findButton("저장"), go)).rejects.toThrow("사용자 확인 뒤에만");
    await expect(session.pressButton(action({ label: "초기화", kind: "never" }, run), { confirmed: true, stillValid: () => true })).rejects.toThrow("누를 수 없습니다");
    expect(run).not.toHaveBeenCalled();
  });

  it("대신 답한 확인 창 뒤에는 답한 때부터 1.5초 더 보고, 그 사이 온 글은 담는다", async () => {
    const late = vi.fn(() => void setTimeout(() => screenMessages.note({ type: "success", text: "저장했습니다" }), 1_400));
    const silent = vi.fn();
    const { session } = pressScreen([
      action({ label: "저장", kind: "confirm" }, () => void screenMessages.note({ type: "confirm", text: "저장할까요?", answer: late })),
      action({ label: "적용", kind: "confirm" }, () => void screenMessages.note({ type: "confirm", text: "적용할까요?", answer: silent })),
    ]);
    const r = await session.pressButton(session.findButton("저장"), { confirmed: true, stillValid: () => true });
    expect(r.messages.map((m) => m.type)).toEqual(["confirm", "success"]);
    const quiet = await session.pressButton(session.findButton("적용"), { confirmed: true, stillValid: () => true });
    expect(silent).toHaveBeenCalledTimes(1);
    expect(quiet.messages).toEqual([{ type: "confirm", text: "적용할까요?", answered: "yes" }]);
    expect(quiet.waited).toBeGreaterThanOrEqual(1_500);
    expect(quiet.waited).toBeLessThan(2_000);
  });

  it("처리 함수의 Promise 가 끝나고 0.3초 뒤 뜬 확인 창에는 답하지 않는다", async () => {
    const answer = vi.fn();
    const { session } = pressScreen([
      action({ label: "저장", kind: "confirm" }, () => {
        setTimeout(() => screenMessages.note({ type: "confirm", text: "다른 확인", answer }), 600);
        return new Promise<void>((r) => setTimeout(r, 100));
      }),
    ]);
    const r = await session.pressButton(session.findButton("저장"), { confirmed: true, stillValid: () => true });
    await vi.advanceTimersByTimeAsync(10);
    expect(answer).not.toHaveBeenCalled();
    expect(r.messages).toEqual([{ type: "confirm", text: "다른 확인" }]);
  });

  it("누르기는 하나씩 — 누르는 중이면 다음 누름을 거절하고, 끝나면 듣기를 남기지 않는다", async () => {
    let release = () => {};
    const { session } = pressScreen([action({ label: "저장" }, () => new Promise<void>((r) => (release = r))), action({ label: "조회", kind: "direct" })]);
    const first = session.pressButton(session.findButton("저장"), { confirmed: true, stillValid: () => true });
    await expect(session.pressButton(session.findButton("조회"), go)).rejects.toThrow("다른 단추를 누르는 중입니다.");
    await expect(session.addRow("main")).rejects.toThrow("다른 단추를 누르는 중입니다.");
    setTimeout(() => release(), 100);
    await first;
    const answer = vi.fn();
    expect(screenMessages.note({ type: "confirm", text: "지울까요?", answer })).toBe(false);
    expect((await session.pressButton(session.findButton("조회"), go)).pressed).toBe(true);
  });

  it("사라졌거나 막힌 단추는 누르지 않고 읽을 수 있는 오류로 준다", async () => {
    const gone = vi.fn(() => {
      throw new Error("단추를 누를 수 없습니다(막힘 또는 사라짐)");
    });
    const { session } = pressScreen([action({ label: "저장", place: "상세" }, gone)]);
    const b = session.findButton("저장");
    await expect(session.pressButton(b, { confirmed: true, stillValid: () => true })).rejects.toThrow(
      "단추 「저장 (상세)」를 누르지 못했습니다: 단추를 누를 수 없습니다(막힘 또는 사라짐). buttons() 로 다시 보세요.",
    );
    expect(screenMessages.note({ type: "confirm", text: "x", answer: vi.fn() })).toBe(false);
    // 오류 뒤에도 다음 누름을 받는다.
    await expect(session.pressButton(b, go)).rejects.toThrow("누르지 못했습니다");
  });
});

describe("행 추가", () => {
  afterEach(() => vi.useRealTimers());

  /** 패널 둘 — 바깥 패널 안에 목록 패널이 있다. 각 패널 머리에 [행추가]. */
  function panels() {
    const outer = document.createElement("div");
    outer.className = "grid-panel";
    const outerAdd = document.createElement("button");
    const inner = document.createElement("div");
    inner.className = "grid-panel";
    const innerAdd = document.createElement("button");
    const gridEl = document.createElement("div");
    inner.append(innerAdd, gridEl);
    outer.append(outerAdd, inner);
    document.body.append(outer);
    return { outer, outerAdd, innerAdd, gridEl };
  }

  it("add_row_presses_grid_new_button: 그리드가 놓인 패널의 [행추가] 를 누르고 늘어난 행 수를 준다", async () => {
    const p = panels();
    const outerRun = vi.fn();
    let x: ReturnType<typeof pressScreen> | null = null;
    const innerRun = vi.fn(() => void setTimeout(() => x?.state.rows.push({ id: "3" }), 100));
    x = pressScreen([
      action({ id: "o", label: "행추가", kind: "direct", startsNew: true, el: () => p.outerAdd }, outerRun),
      action({ id: "i", label: "행추가", kind: "direct", startsNew: true, el: () => p.innerAdd }, innerRun),
    ]);
    x.grid.el = () => p.gridEl;
    expect(await x.session.addRow("main")).toEqual({ added: true, rowCount: 3 });
    expect(innerRun).toHaveBeenCalledTimes(1);
    expect(outerRun).not.toHaveBeenCalled();
    p.outer.remove();
  });

  it("add_row_skips_copy: 같은 패널에 [행복사]가 함께 켜져 있어도 addRow 는 [행추가] 만 누르고, 이름 없는 newForm 도 [행추가] 를 고른다", async () => {
    const p = panels();
    let x: ReturnType<typeof pressScreen> | null = null;
    const addRun = vi.fn(() => void setTimeout(() => x?.state.rows.push({ id: "3" }), 50));
    const copyRun = vi.fn();
    x = pressScreen([
      action({ id: "a", label: "행추가", kind: "direct", startsNew: true, el: () => p.innerAdd }, addRun),
      action({ id: "c", label: "행복사", kind: "direct", startsNew: true, el: () => p.innerAdd }, copyRun),
    ]);
    x.grid.el = () => p.gridEl;
    expect(await x.session.addRow("main")).toEqual({ added: true, rowCount: 3 });
    expect(addRun).toHaveBeenCalledTimes(1);
    expect(copyRun).not.toHaveBeenCalled();
    expect(x.session.describe()?.newButtons).toEqual(["행추가", "행복사"]);
    await x.session.newForm().catch(() => undefined);
    expect(addRun).toHaveBeenCalledTimes(2);
    expect(copyRun).not.toHaveBeenCalled();
    await x.session.newForm("행복사").catch(() => undefined);
    expect(copyRun).toHaveBeenCalledTimes(1);
    p.outer.remove();
  });

  it("add_row_without_button_throws: 패널에 행추가 단추가 없거나 막혔으면 던진다", async () => {
    const p = panels();
    const x = pressScreen([action({ label: "저장", el: () => p.innerAdd })]);
    x.grid.el = () => p.gridEl;
    await expect(x.session.addRow("main")).rejects.toThrow("행을 더하는 단추가 없습니다");
    x.setEntry({ ...x.getEntry(), actions: [action({ label: "행추가", kind: "direct", startsNew: true, disabled: true, el: () => p.innerAdd })] });
    await expect(x.session.addRow("main")).rejects.toThrow("막혀 있습니다");
    x.grid.el = undefined;
    await expect(x.session.addRow("main")).rejects.toThrow("단추가 없습니다");
    p.outer.remove();
  });

  it("확인이 필요한 새로 쓰기 단추는 addRow·newForm 이 누르지 않는다", async () => {
    const p = panels();
    const run = vi.fn();
    const x = pressScreen([action({ label: "행추가", kind: "confirm", startsNew: true, el: () => p.innerAdd }, run)]);
    x.grid.el = () => p.gridEl;
    await expect(x.session.addRow("main")).rejects.toThrow("「행추가」는 확인이 필요한 단추입니다. press 로 누르세요.");
    await expect(x.session.newForm("행추가")).rejects.toThrow("「행추가」는 확인이 필요한 단추입니다. press 로 누르세요.");
    await expect(x.session.newForm()).rejects.toThrow("확인이 필요한 단추");
    expect(run).not.toHaveBeenCalled();
    p.outer.remove();
  });

  it("눌러도 행이 늘지 않으면 added false", async () => {
    const p = panels();
    const x = pressScreen([action({ label: "행추가", kind: "direct", startsNew: true, el: () => p.innerAdd })]);
    x.grid.el = () => p.gridEl;
    expect(await x.session.addRow("main")).toEqual({ added: false, rowCount: 2 });
    p.outer.remove();
  });
});
