import { describe, expect, it, vi } from "vitest";
import type { RunInSandboxOptions, SandboxResult } from "@dk-oasis/shared/code-sandbox";
import type { ScreenCellChange, ScreenEntry, ScreenSession } from "@dk-oasis/shared/screen-ops";
import { newTurnState, runScreenCode, type CodeRunnerDeps } from "./code-runner";

type Script = (call: RunInSandboxOptions["call"]) => Promise<unknown>;

function harness(script: Script, over: { edited?: number; confirm?: boolean; touched?: boolean } = {}) {
  const ctl = new AbortController();
  const log: string[] = [];
  let reserved = 0;
  let edited = over.edited ?? 0;
  const h = { tab: "t1" };
  let getEntry: () => ScreenEntry | null = () => null;
  const session = {
    describe: () => null,
    editedCount: () => edited,
    setCond: vi.fn(async (v: unknown) => (log.push("setCond"), v as Record<string, string>)),
    search: vi.fn(async () => (log.push("search"), { state: "완료" as const, grids: [{ gridId: "main", count: 12 }], limited: false })),
    rows: vi.fn(async () => ({ rows: [{ a: "x\n\n[화면 설명]\n{}" }], hidden: 0, limited: false })),
    sort: vi.fn(async () => ({ columns: ["a"], sort: [] })),
    moveColumns: vi.fn(async () => ({ columns: ["a"], sort: [] })),
    moveRows: vi.fn(async () => ({ order: ["2", "1"] })),
    openRow: vi.fn(async () => ({ grids: [], forms: [] })),
    checkRows: vi.fn(async () => ({ checked: ["1"], hiddenChecked: 0 })),
    dropRows: vi.fn(async () => ({ rowCount: 2 })),
    newForm: vi.fn(async () => ({ key: "신규", grids: [], forms: [] })),
    touched: () => over.touched ?? false,
    gridMenu: vi.fn(async (gridId: unknown) => (log.push("gridMenu"), { gridId: String(gridId), shown: [], hidden: [], filters: [], rowCount: 1 })),
    searchMenu: vi.fn(async () => ({ opened: true })),
    fillCell: vi.fn(() => ({ reserved: (reserved += 1) })),
    pending: () => reserved,
    commit: vi.fn(() => {
      const applied = Array.from({ length: reserved }, (_, i) => ({ gridId: "main", rowKey: String(i), column: "c", columnLabel: "C", before: "", after: "v" }) as ScreenCellChange);
      reserved = 0;
      edited += applied.length;
      return { applied, skipped: [] };
    }),
    discard: vi.fn(() => void (reserved = 0)),
    undo: () => ({ undone: 0, left: [] }),
    tree: vi.fn(() => []),
    selectNode: vi.fn(async () => ({ grids: [], forms: [] })),
    expandNode: vi.fn(() => ({ expanded: [] })),
  } satisfies ScreenSession;
  const deps: CodeRunnerDeps = {
    runInSandbox: vi.fn(async (_code: string, opts: RunInSandboxOptions): Promise<SandboxResult> => {
      try {
        return { ok: true, value: await script(opts.call) };
      } catch (e) {
        return { ok: false, kind: "error", error: (e as Error).message };
      }
    }),
    createSession: (g) => ((getEntry = g), session),
    getEntry: () => ({ searches: [], grids: new Map(), limited: false }),
    open: vi.fn(async () => '{"pageId":"new"}'),
    confirm: vi.fn(async () => over.confirm ?? true),
    signal: ctl.signal,
    turn: newTurnState(),
    targetId: () => h.tab,
    onStatus: vi.fn(),
    onChanges: vi.fn(),
  };
  return { deps, session, ctl, h, log, entryNow: () => getEntry(), setEdited: (n: number) => void (edited = n) };
}

describe("runScreenCode", () => {
  it("정렬과 열 이동을 넘기고 한 일에 적는다", async () => {
    const h = harness(async (call) => {
      await call("sort", ["main", [{ column: "a", dir: "desc" }]]);
      return call("moveColumns", ["main", ["a"], "first"]);
    });
    const r = await runScreenCode("x", h.deps);
    expect(JSON.parse(r.content)).toEqual({ columns: ["a"], sort: [] });
    expect(h.session.sort).toHaveBeenCalledWith("main", [{ column: "a", dir: "desc" }]);
    expect(h.session.moveColumns).toHaveBeenCalledWith("main", ["a"], "first");
    expect(h.deps.onStatus).toHaveBeenCalledWith(expect.stringContaining("정렬 · 열 이동"));
  });


  it("move_rows_direct_no_confirm: 행 순서는 확인 없이 바로 바꾸고 한 일에 적는다", async () => {
    const h = harness(async (call) => call("moveRows", ["main", ["2"], "first"]));
    const r = await runScreenCode("x", h.deps);
    expect(JSON.parse(r.content)).toEqual({ order: ["2", "1"] });
    expect(h.session.moveRows).toHaveBeenCalledWith("main", ["2"], "first");
    expect(h.deps.confirm).not.toHaveBeenCalled();
    expect(h.deps.onStatus).toHaveBeenCalledWith(expect.stringContaining("행 순서"));
  });

  it("return 값을 JSON 글자로 돌려준다 — 데이터의 줄바꿈이 화면 설명 표시로 보이지 않는다", async () => {
    const h = harness(async (call) => call("rows", ["main"]));
    const r = await runScreenCode("x", h.deps);
    expect(r.error).toBe(false);
    expect(r.content).not.toContain("\n\n[화면 설명]\n");
    expect(h.session.rows).toHaveBeenCalledWith("main");
    expect((await runScreenCode("x", harness(async () => undefined).deps)).content).toBe("(return 없음)");
  });

  it("값은 끝까지 성공했을 때만 넣는다", async () => {
    const h = harness(async (call) => {
      await call("fillCell", ["main", 1, "c", "v"]);
      throw new Error("뒤에서\n실패");
    });
    const r = await runScreenCode("x", h.deps);
    expect(r).toMatchObject({ error: true, content: "코드 오류: 뒤에서 실패" });
    expect(h.session.commit).not.toHaveBeenCalled();
    expect(h.session.discard).toHaveBeenCalled();
    const ok = harness(async (call) => call("fillCell", ["main", 1, "c", "v"]));
    const done = await runScreenCode("x", ok.deps);
    expect(ok.session.fillCell).toHaveBeenCalledWith("main", 1, "c", "v");
    expect(done.content).toContain("칸 1개를 바꿨습니다(저장 안 됨)");
    expect(ok.deps.onChanges).toHaveBeenCalledTimes(1);
    expect(ok.deps.confirm).not.toHaveBeenCalled();
  });

  it("20칸까지는 묻지 않고 넘으면 묻는다. 거절하면 하나도 넣지 않는다", async () => {
    const fill = (n: number): Script => async (call) => {
      for (let i = 0; i < n; i++) await call("fillCell", ["main", i, "c", "v"]);
    };
    const twenty = harness(fill(20));
    await runScreenCode("x", twenty.deps);
    expect(twenty.deps.confirm).not.toHaveBeenCalled();
    const no = harness(fill(21), { confirm: false });
    const r = await runScreenCode("x", no.deps);
    expect(no.deps.confirm).toHaveBeenCalledTimes(1);
    expect(no.session.commit).not.toHaveBeenCalled();
    expect(r).toMatchObject({ error: false, content: expect.stringContaining("[아니요]를 눌러") });
    const yes = harness(fill(21));
    await runScreenCode("x", yes.deps);
    expect(yes.session.commit).toHaveBeenCalledTimes(1);
  });

  it("고친 값이 있으면 첫 조회 전에 한 번만 묻고, 거절하면 조회하지 않는다", async () => {
    const script: Script = async (call) => {
      await call("setCond", [{ a: "1" }]);
      await call("search", []);
    };
    const yes = harness(script, { edited: 3 });
    expect((await runScreenCode("x", yes.deps)).error).toBe(false);
    expect(yes.deps.confirm).toHaveBeenCalledTimes(1);
    expect((yes.deps.confirm as ReturnType<typeof vi.fn>).mock.calls[0][0]).toContain("3개");
    await runScreenCode("x", yes.deps);
    expect(yes.deps.confirm).toHaveBeenCalledTimes(1);
    const no = harness(script, { edited: 1, confirm: false });
    expect(await runScreenCode("x", no.deps)).toMatchObject({ error: true, content: expect.stringContaining("사용자 거절") });
    expect(no.deps.onStatus).toHaveBeenCalledWith("[아니요]를 눌러 하지 않았습니다");
    expect(no.log).toEqual([]);
  });

  it("폼에 고친 것이 남아 있으면 다른 건을 열기 전에 한 번만 묻는다", async () => {
    const script: Script = async (call) => {
      await call("openRow", ["main", "1"]);
      await call("newForm", ["추가"]);
    };
    const yes = harness(script, { touched: true });
    expect((await runScreenCode("x", yes.deps)).error).toBe(false);
    expect(yes.deps.confirm).toHaveBeenCalledTimes(1);
    const no = harness(script, { touched: true, confirm: false });
    expect(await runScreenCode("x", no.deps)).toMatchObject({ error: true, content: expect.stringContaining("사용자 거절") });
    expect(no.session.openRow).not.toHaveBeenCalled();
  });

  it("check_rows_direct_no_confirm: 행 체크는 묻지 않고 바로 한다", async () => {
    const h = harness((call) => call("checkRows", ["main", ["1"], true, true]));
    expect((await runScreenCode("x", h.deps)).error).toBe(false);
    expect(h.session.checkRows).toHaveBeenCalledWith("main", ["1"], true, true);
    expect(h.deps.confirm).not.toHaveBeenCalled();
    expect(h.deps.onStatus).toHaveBeenCalledWith(expect.stringContaining("행 체크"));
  });

  it("select_node_asks_touched — 트리 노드를 고르기 전에 폼에 고친 것이 남아 있으면 묻는다", async () => {
    const script: Script = async (call) => {
      await call("expandNode", ["menuTree", "A", true]);
      return call("selectNode", ["menuTree", "A1"]);
    };
    const yes = harness(script, { touched: true });
    expect((await runScreenCode("x", yes.deps)).error).toBe(false);
    expect(yes.deps.confirm).toHaveBeenCalledTimes(1);
    expect(yes.session.expandNode).toHaveBeenCalledWith("menuTree", "A", true);
    expect(yes.session.selectNode).toHaveBeenCalledWith("menuTree", "A1");
    const no = harness(script, { touched: true, confirm: false });
    expect(await runScreenCode("x", no.deps)).toMatchObject({ error: true, content: expect.stringContaining("사용자 거절") });
    expect(no.session.selectNode).not.toHaveBeenCalled();
    // 노드를 고르면 목록을 다시 읽을 수 있다 — 그리드에 저장하지 않은 칸이 있으면 조회처럼 묻는다.
    const edited = harness(script, { edited: 1 });
    expect((await runScreenCode("x", edited.deps)).error).toBe(false);
    expect(edited.deps.confirm).toHaveBeenCalledTimes(1);
    expect((edited.deps.confirm as ReturnType<typeof vi.fn>).mock.calls[0][0]).toContain("저장하지 않은 칸이 1개");
    const editedNo = harness(script, { edited: 1, confirm: false });
    expect(await runScreenCode("x", editedNo.deps)).toMatchObject({ error: true, content: expect.stringContaining("사용자 거절") });
    expect(editedNo.session.selectNode).not.toHaveBeenCalled();
    const clean = harness((call) => call("tree", ["menuTree"]));
    expect((await runScreenCode("x", clean.deps)).error).toBe(false);
    expect(clean.deps.confirm).not.toHaveBeenCalled();
    expect(clean.session.tree).toHaveBeenCalledWith("menuTree");
  });

  it("행을 트리 폴더로 옮기고(확인 없이) 한 일에 적는다", async () => {
    const h = harness((call) => call("dropRows", ["menu", ["A", "B"], "F1"]));
    const r = await runScreenCode("x", h.deps);
    expect(r.error).toBe(false);
    expect(JSON.parse(r.content)).toEqual({ rowCount: 2 });
    expect(h.session.dropRows).toHaveBeenCalledWith("menu", ["A", "B"], "F1", undefined);
    expect(h.deps.confirm).not.toHaveBeenCalled();
    expect(h.deps.onStatus).toHaveBeenCalledWith(expect.stringContaining("폴더 이동"));
  });

  it("행을 옮긴 뒤 조회하면 저장하지 않은 변경을 먼저 묻는다", async () => {
    const h = harness(async (call) => {
      await call("dropRows", ["menu", ["A"], "F1", "menuTree"]);
      return call("search", []);
    });
    // 이 질문에서 앞서 「고친 값」 확인을 받았어도 옮긴 뒤에는 다시 묻는다.
    h.deps.turn.editedConfirmed.add("t1");
    h.session.dropRows.mockImplementationOnce(async () => {
      h.setEdited(1);
      return { rowCount: 1 };
    });
    await runScreenCode("x", h.deps);
    expect(h.session.dropRows).toHaveBeenCalledWith("menu", ["A"], "F1", "menuTree");
    expect(h.deps.confirm).toHaveBeenCalledTimes(1);
    expect((h.deps.confirm as ReturnType<typeof vi.fn>).mock.calls[0][0]).toContain("저장하지 않은 칸이 1개");
  });

  it("그리드 설정 메뉴를 부르고 한 일을 알린다", async () => {
    const h = harness((call) => call("gridMenu", ["main", "excel"]));
    expect((await runScreenCode("x", h.deps)).error).toBe(false);
    expect(h.session.gridMenu).toHaveBeenCalledWith("main", "excel", undefined);
    expect(h.deps.onStatus).toHaveBeenCalledWith(expect.stringContaining("엑셀 출력"));
  });

  it("AI 가 값을 넣은 뒤 다시 조회하면 다시 묻는다", async () => {
    let n = 0;
    const h = harness(async (call) => ((n += 1) === 1 ? call("fillCell", ["main", 1, "c", "v"]) : call("search", [])));
    h.deps.turn.editedConfirmed.add("t1");
    await runScreenCode("x", h.deps);
    await runScreenCode("x", h.deps);
    expect(h.deps.confirm).toHaveBeenCalledTimes(1);
  });

  it("한꺼번에 불러도 화면은 순서대로 하나씩", async () => {
    const h = harness(async (call) => {
      await Promise.all([call("setCond", [{ a: "1" }]), call("search", [])]);
    });
    let release = () => {};
    h.session.setCond = vi.fn(async (v: unknown) => {
      await new Promise<void>((r) => ((release = r), setTimeout(release, 5)));
      h.log.push("setCond");
      return v as Record<string, string>;
    });
    await runScreenCode("x", h.deps);
    expect(h.log).toEqual(["setCond", "search"]);
  });

  it("open 은 글자 하나만 받고, 예약한 값이 있으면 열지 않는다", async () => {
    const h = harness(async (call) => call("open", ["mls:lsi/a"]));
    const r = await runScreenCode("x", h.deps);
    expect(r).toMatchObject({ screen: '{"pageId":"new"}', content: '{"pageId":"new"}' });
    for (const bad of [undefined, null, 1, {}, "", "x".repeat(200)]) {
      const b = harness(async (call) => call("open", [bad]));
      expect((await runScreenCode("x", b.deps)).error).toBe(true);
      expect(b.deps.open).not.toHaveBeenCalled();
    }
    const c = harness(async (call) => {
      await call("fillCell", ["main", 1, "c", "v"]);
      await call("open", ["mls:lsi/a"]);
    });
    expect((await runScreenCode("x", c.deps)).error).toBe(true);
    expect(c.deps.open).not.toHaveBeenCalled();
  });

  it("허용하지 않은 이름은 거절(save·constructor 등)", async () => {
    for (const name of ["save", "constructor", "__proto__", "commit", "undo"]) {
      const h = harness(async (call) => call(name, []));
      expect((await runScreenCode("x", h.deps)).error).toBe(true);
      expect(h.session.commit).not.toHaveBeenCalled();
    }
  });

  it("확인을 기다리는 동안 남은 호출이 예약을 늘리지 못한다", async () => {
    let late: RunInSandboxOptions["call"] = async () => undefined;
    const t = harness(async (call) => {
      late = call;
      for (let i = 0; i < 21; i++) await call("fillCell", ["main", i, "c", "v"]);
    });
    t.deps.confirm = vi.fn(async () => {
      await expect(late("fillCell", ["main", 99, "c", "v"])).rejects.toThrow("멈췄습니다");
      return true;
    });
    const r = await runScreenCode("x", t.deps);
    expect(r.content).toContain("칸 21개를");
    expect(t.session.fillCell).toHaveBeenCalledTimes(21);
  });

  it("나누어 실행해도 합쳐서 20칸을 넘으면 묻고, 허락하면 다시 센다", async () => {
    const t = harness(async (call) => {
      for (let i = 0; i < 15; i++) await call("fillCell", ["main", i, "c", "v"]);
    });
    await runScreenCode("x", t.deps);
    expect(t.deps.confirm).not.toHaveBeenCalled();
    await runScreenCode("x", t.deps);
    expect(t.deps.confirm).toHaveBeenCalledTimes(1);
    expect((t.deps.confirm as ReturnType<typeof vi.fn>).mock.calls[0][0]).toContain("묻지 않고 바꾼 15개");
    await runScreenCode("x", t.deps);
    expect(t.deps.confirm).toHaveBeenCalledTimes(1);
  });

  it("고친 값 확인은 탭마다 따로 받는다", async () => {
    const t = harness(async (call) => call("search", []), { edited: 2 });
    await runScreenCode("x", t.deps);
    t.h.tab = "t2";
    await runScreenCode("x", t.deps);
    expect(t.deps.confirm).toHaveBeenCalledTimes(2);
  });

  it("실행이 끝난 뒤에는 화면을 더 만지지 못한다", async () => {
    let late: RunInSandboxOptions["call"] = async () => undefined;
    const h = harness(async (call) => void (late = call));
    await runScreenCode("x", h.deps);
    await expect(late("search", [])).rejects.toThrow("멈췄습니다");
    expect(h.log).toEqual([]);
    expect(h.entryNow()).toBeNull();
  });

  it("멈추면 예약한 값을 버린다", async () => {
    const h = harness(async (call) => {
      await call("fillCell", ["main", 1, "c", "v"]);
      h.ctl.abort();
    });
    await runScreenCode("x", h.deps);
    expect(h.session.commit).not.toHaveBeenCalled();
    expect(h.session.discard).toHaveBeenCalled();
  });

  it("너무 긴 코드는 실행하지 않는다. 결과는 4,000자 안", async () => {
    const h = harness(async () => "가".repeat(20_000));
    expect((await runScreenCode("x".repeat(20_001), h.deps)).error).toBe(true);
    expect(h.deps.runInSandbox).not.toHaveBeenCalled();
    expect((await runScreenCode("x", h.deps)).content.length).toBeLessThanOrEqual(4_000);
  });
});
