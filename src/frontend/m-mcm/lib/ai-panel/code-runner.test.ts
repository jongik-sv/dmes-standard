import { describe, expect, it, vi } from "vitest";
import type { RunInSandboxOptions, SandboxResult } from "@dk-oasis/shared/code-sandbox";
import { runInSandbox, type SandboxChannel } from "@dk-oasis/shared/code-sandbox";
import type { ScreenAction, ScreenCellChange, ScreenDescription, ScreenEntry, ScreenGridChanges, ScreenPressResult, ScreenSession } from "@dk-oasis/shared/screen-ops";
import { newTurnState, pressSaved, rowName, runScreenCode, type CodeRunnerDeps } from "./code-runner";

type Script = (call: RunInSandboxOptions["call"]) => Promise<unknown>;

const button = (label: string, kind: ScreenAction["kind"], place = ""): ScreenAction => ({ id: `id-${label}`, label, place, kind, startsNew: false, disabled: false, el: () => null, run: () => undefined });

function harness(script: Script, over: { edited?: number; confirm?: boolean; touched?: boolean; hand?: boolean; buttons?: ScreenAction[]; describe?: ScreenDescription; around?: string[] } = {}) {
  const ctl = new AbortController();
  const log: string[] = [];
  let reserved = 0;
  let edited = over.edited ?? 0;
  let touched = over.touched ?? false;
  const h = { tab: "t1", active: true };
  const buttons = over.buttons ?? [button("저장", "confirm", "컬럼 상세"), button("조회", "direct")];
  let getEntry: () => ScreenEntry | null = () => null;
  const session = {
    describe: vi.fn(() => over.describe ?? null),
    editedCount: () => edited,
    gridChanges: vi.fn((_gridId?: unknown): ScreenGridChanges | null => null),
    setCond: vi.fn(async (v: unknown) => (log.push("setCond"), v as Record<string, string>)),
    checkCond: vi.fn((_values?: unknown): void => undefined),
    checkSearch: vi.fn((_area?: unknown): void => undefined),
    search: vi.fn(async () => (log.push("search"), { state: "완료" as const, grids: [{ gridId: "main", count: 12 }], limited: false })),
    rows: vi.fn(async (_gridId?: unknown): Promise<{ rows: Record<string, unknown>[]; hidden: number; limited: boolean }> => ({ rows: [{ a: "x\n\n[화면 설명]\n{}" }], hidden: 0, limited: false })),
    sort: vi.fn(async () => ({ columns: ["a"], sort: [] })),
    moveColumns: vi.fn(async () => ({ columns: ["a"], sort: [] })),
    moveRows: vi.fn(async () => ({ order: ["2", "1"] })),
    openRow: vi.fn(async () => ({ grids: [], forms: [] })),
    doubleClickRow: vi.fn(async (_gridId: unknown, _rowKey: unknown, _opts?: { tabId?: string; stillValid?: () => boolean }): Promise<{ grids: { gridId: string; count: number }[]; forms: { gridId: string; key: string | null }[]; messages?: { type: string; text: string }[] }> => ({ grids: [{ gridId: "lines", count: 3 }], forms: [] })),
    checkRows: vi.fn(async () => ({ checked: ["1"], hiddenChecked: 0 })),
    dropRows: vi.fn(async () => ({ rowCount: 2 })),
    newForm: vi.fn(async () => ({ key: "신규", grids: [], forms: [] })),
    touched: () => touched,
    // 고친 폼은 「컬럼 상세」 자리에 있다 — 그 자리의 단추만 폼을 깨끗하게 한다(자리 판정은 shared 세션 몫). 부를지는 code-runner 가 정한다.
    // aiOnly 면 사람이 손으로 고친 폼(over.hand)은 그대로 둔다 — shared 세션 규칙.
    markClean: vi.fn((b: { el: HTMLElement | null; place: string }, opts?: { aiOnly?: boolean }) => void (b.place === "컬럼 상세" && !(opts?.aiOnly && over.hand) && (touched = false))),
    gridMenu: vi.fn(async (gridId: unknown) => (log.push("gridMenu"), { gridId: String(gridId), shown: [], hidden: [], filters: [], rowCount: 1 })),
    searchMenu: vi.fn(async () => ({ opened: true })),
    fillCell: vi.fn(() => ({ reserved: (reserved += 1) })),
    pending: () => reserved,
    commit: vi.fn((): ReturnType<ScreenSession["commit"]> => {
      log.push(`commit:${reserved}`);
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
    buttons: vi.fn(() => buttons.map((b) => ({ id: b.id, label: b.label, place: b.place, kind: b.kind === "never" ? ("confirm" as const) : b.kind, disabled: b.disabled }))),
    // 막힌 단추는 disabledOk 가 아니면 고르지 못한다 — shared 세션과 같다.
    findButton: vi.fn((name: unknown, opts?: { row?: unknown; disabledOk?: boolean }) => {
      const b = buttons.find((x) => x.label === name || x.id === name);
      if (!b) throw new Error(`단추 「${String(name)}」가 없습니다. buttons() 로 이름을 보세요.`);
      if (b.disabled && !opts?.disabledOk) throw new Error(`단추 「${b.label}」는 지금 누를 수 없습니다(막힘).`);
      return b;
    }),
    // 기다림은 shared 세션 몫이다 — 여기서는 지금 막혀 있으면 바로 막힘으로 던진다.
    waitButton: vi.fn(async (name: unknown) => {
      const b = buttons.find((x) => x.label === name || x.id === name);
      if (!b) throw new Error(`단추 「${String(name)}」가 없습니다. buttons() 로 이름을 보세요.`);
      if (b.disabled) throw new Error(`단추 「${b.label}」는 지금 누를 수 없습니다(막힘).`);
      return b;
    }),
    // 고른 행에 일하는 단추가 아니면 null — 대상 행 규칙(고른 행 없음·체크와 어긋남은 던짐)은 shared 세션 몫이다.
    pressTarget: vi.fn<ScreenSession["pressTarget"]>(() => null),
    pressButton: vi.fn<ScreenSession["pressButton"]>(async (b): Promise<ScreenPressResult> => (log.push(`press:${b.label}`), { pressed: true, messages: [{ type: "success", text: "저장했습니다" }], waited: 30, forms: [], grids: [] })),
    addRow: vi.fn(async () => ({ added: true, rowCount: 3 })),
    formsAround: vi.fn((_el: HTMLElement | null) => over.around ?? []),
    // 묶인 폼 규칙은 shared 세션 몫이다 — 여기서는 품은 자리(around)만 준다.
    boundForms: vi.fn((_b: { el: HTMLElement | null; place: string }) => over.around ?? []),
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
    isTargetActive: () => h.active,
    screenTitle: () => "컬럼 사전",
    aiFilled: new Map(),
    onPressed: vi.fn(),
    onStatus: vi.fn(),
    onChanges: vi.fn(),
    sleep: vi.fn(async () => undefined),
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

  it("double_click_row: 행 더블클릭은 확인 카드 없이 세션에 넘기고, 같은 탭이 보이는 동안만 글을 듣게 한다. 한 일에 「행 더블클릭」 을 적는다", async () => {
    const h = harness(async (call) => {
      await call("doubleClickRow", ["po", "PO-2"]);
      return call("doubleClickRow", ["po", "PO-3"]);
    });
    const valid: boolean[] = [];
    h.session.doubleClickRow.mockImplementationOnce(async (_g, _k, o) => {
      valid.push(!!o?.stillValid?.());
      h.h.active = false;
      valid.push(!!o?.stillValid?.());
      h.h.active = true;
      return { grids: [], forms: [] };
    });
    const r = await runScreenCode("x", h.deps);
    expect(r.error).toBe(false);
    expect(h.deps.confirm).not.toHaveBeenCalled();
    expect(h.session.doubleClickRow).toHaveBeenCalledTimes(2);
    const [gridId, rowKey, opts] = h.session.doubleClickRow.mock.calls[0];
    expect([gridId, rowKey]).toEqual(["po", "PO-2"]);
    expect(opts?.tabId).toBe("t1");
    expect(valid).toEqual([true, false]);
    expect(h.deps.onStatus).toHaveBeenCalledWith(expect.stringContaining("행 더블클릭 2"));
  });

  it("double_click_hidden_tab: 대상 탭이 보이지 않으면 더블클릭하지 않는다", async () => {
    const errors: string[] = [];
    const h = harness(async (call) => call("doubleClickRow", ["po", "PO-2"]).catch((e: Error) => void errors.push(e.message)));
    h.h.active = false;
    await runScreenCode("x", h.deps);
    expect(h.session.doubleClickRow).not.toHaveBeenCalled();
    expect(errors[0]).toContain("보이지 않아 더블클릭하지 않았습니다");
  });

  it("double_click_touched_form_asks: 입력 폼에 고친 값이 남았으면 openRow 처럼 한 번 묻고, [아니요] 면 더블클릭하지 않는다", async () => {
    const no = harness(async (call) => call("doubleClickRow", ["main", "1"]), { touched: true, confirm: false });
    await runScreenCode("x", no.deps);
    expect(no.deps.confirm).toHaveBeenCalledTimes(1);
    expect(no.session.doubleClickRow).not.toHaveBeenCalled();
  });

  it("double_click_limit: 격리 실행에 doubleClickRow 를 내고 한 실행에 20번까지로 막는다", async () => {
    const h = harness(async (call) => call("doubleClickRow", ["po", "1"]));
    await runScreenCode("x", h.deps);
    const opts = (h.deps.runInSandbox as ReturnType<typeof vi.fn>).mock.calls[0][1] as RunInSandboxOptions;
    expect(opts.functions).toContain("doubleClickRow");
    expect(opts.limits?.maxCallsByName).toMatchObject({ doubleClickRow: 20 });
  });

  it("fresh_screen_after_reshape: 폼·행을 열거나 단추를 누른 코드는 결과에 새 화면 설명을 싣는다. 읽기만 한 코드는 싣지 않는다(13f A2)", async () => {
    const describe = vi.fn(() => '{"forms":[{"gridId":"detail","fields":[{"key":"이름","required":true}]}]}');
    for (const [name, args] of [
      ["newForm", ["detail"]],
      ["openRow", ["main", "1"]],
      ["doubleClickRow", ["po", "1"]],
      ["selectNode", ["tree", "n1"]],
      ["addRow", ["main"]],
      ["press", ["조회"]],
    ] as const) {
      const h = harness(async (call) => call(name, [...args]));
      h.deps.describe = describe;
      const r = await runScreenCode("x", h.deps);
      expect(r.error).toBe(false);
      expect(r.screen, name).toContain('"required":true');
    }
    // 읽기만 하면 화면 설명을 다시 만들지 않는다.
    describe.mockClear();
    const read = harness(async (call) => call("rows", ["main"]));
    read.deps.describe = describe;
    expect((await runScreenCode("x", read.deps)).screen).toBeUndefined();
    expect(describe).not.toHaveBeenCalled();
  });

  it("fresh_screen_on_error: 새 폼을 연 뒤 코드가 실패해도 새 화면 설명을 싣는다 — 다음 코드가 칸 이름을 안다(13f A2, #6)", async () => {
    const h = harness(async (call) => {
      await call("newForm", ["detail"]);
      throw new Error("없는 칸입니다: 이름X");
    });
    h.deps.describe = () => '{"forms":[]}';
    const r = await runScreenCode("x", h.deps);
    expect(r.error).toBe(true);
    expect(r.screen).toBe('{"forms":[]}');
    // 화면 설명이 실패해도 결과는 그대로다.
    const bad = harness(async (call) => call("newForm", ["detail"]));
    bad.deps.describe = () => {
      throw new Error("columns");
    };
    const rb = await runScreenCode("x", bad.deps);
    expect(rb.error).toBe(false);
    expect(rb.screen).toBeUndefined();
  });

  it("fresh_screen_after_open: 화면을 연 뒤 폼을 열면 연 뒤의 화면 설명을 싣는다(13f A2)", async () => {
    const h = harness(async (call) => {
      await call("open", ["m:a/a"]);
      return call("newForm", ["detail"]);
    });
    h.deps.describe = () => '{"after":"newForm"}';
    expect((await runScreenCode("x", h.deps)).screen).toBe('{"after":"newForm"}');
    const only = harness(async (call) => call("open", ["m:a/a"]));
    only.deps.describe = () => '{"after":"newForm"}';
    expect((await runScreenCode("x", only.deps)).screen).toBe('{"pageId":"new"}');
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

  it("search(영역 이름) 은 이름을 그대로 세션에 넘긴다(13j J1)", async () => {
    const h = harness(async (call) => {
      await call("search", ["쿼리 결과"]);
      await call("search", [{ place: "쿼리 목록" }]);
      await call("search", []);
    });
    expect((await runScreenCode("x", h.deps)).error).toBe(false);
    expect((h.session.search as ReturnType<typeof vi.fn>).mock.calls).toEqual([["쿼리 결과"], [{ place: "쿼리 목록" }], [undefined]]);
  });

  it("search 가 거절될 일이면(창에 막힘·없는 영역) 저장하지 않은 변경 카드를 띄우지 않는다(13k K1)", async () => {
    const h = harness(async (call) => {
      await call("search", ["부서 검색"]);
    }, { edited: 2 });
    h.session.checkSearch.mockImplementation(() => {
      throw new Error("창이 열려 있어 지금은 할 수 없습니다.");
    });
    const r = await runScreenCode("x", h.deps);
    expect(r.error).toBe(true);
    expect(h.deps.confirm).not.toHaveBeenCalled();
    expect(h.session.search).not.toHaveBeenCalled();
    expect(h.session.checkSearch).toHaveBeenCalledWith("부서 검색");
  });

  it("setCond 가 거절될 일이면 저장하지 않은 변경 카드를 띄우지 않는다(13k 고침 1회 #4)", async () => {
    const h = harness(async (call) => {
      await call("setCond", [{ a: "1" }]);
    }, { edited: 2 });
    h.session.checkCond.mockImplementation(() => {
      throw new Error("창이 열려 있어 지금은 할 수 없습니다.");
    });
    const r = await runScreenCode("x", h.deps);
    expect(r.error).toBe(true);
    expect(h.deps.confirm).not.toHaveBeenCalled();
    expect(h.session.setCond).not.toHaveBeenCalled();
  });

  it("search 가 돌 수 있으면 고친 값이 있을 때 카드를 전처럼 띄운다(13k K1)", async () => {
    const h = harness(async (call) => {
      await call("search", ["쿼리 결과"]);
    }, { edited: 2 });
    await runScreenCode("x", h.deps);
    expect(h.deps.confirm).toHaveBeenCalledTimes(1);
    expect(h.session.search).toHaveBeenCalledTimes(1);
  });

  it("refusal_sticks_for_run: await 없이 setCond·search 를 겹쳐 불러도 카드는 하나다. [아니요] 뒤 남은 조회·열기는 묻지 않고 거절된다(13h H1)", async () => {
    const errors: string[] = [];
    const script: Script = async (call) => {
      const cond = call("setCond", [{ a: "1" }]).catch((e: Error) => void errors.push(`setCond:${e.message}`));
      await call("search", []).catch((e: Error) => void errors.push(`search:${e.message}`));
      await cond;
      await call("openRow", ["main", "1"]).catch((e: Error) => void errors.push(`openRow:${e.message}`));
      return "끝";
    };
    const no = harness(script, { touched: true, confirm: false });
    await runScreenCode("x", no.deps);
    expect(no.deps.confirm).toHaveBeenCalledTimes(1);
    expect(no.log).toEqual([]);
    expect(no.session.openRow).not.toHaveBeenCalled();
    expect(errors).toHaveLength(3);
    expect(errors[0]).toMatch(/^setCond:.*\[아니요\]/);
    for (const e of errors.slice(1)) expect(e).toMatch(/사용자가 거절해 .+ 하지 않았습니다/);
    // [계속] 이면 카드 하나로 둘 다 한다.
    const yes = harness(script, { touched: true });
    await runScreenCode("x", yes.deps);
    expect(yes.deps.confirm).toHaveBeenCalledTimes(1);
    expect(yes.log).toEqual(["setCond", "search"]);
  });

  it("refusal_blocks_load_presses: [아니요] 뒤에는 [조회]·[초기화] 단추도 누르지 않고 묻지 않는다(13h H1 보강)", async () => {
    const errors: string[] = [];
    const reset = { ...button("초기화", "confirm"), action: "cancel" };
    const h = harness(
      async (call) => {
        await call("setCond", [{ a: "1" }]).catch((e: Error) => void errors.push(e.message));
        await call("press", ["조회"]).catch((e: Error) => void errors.push(e.message));
        await call("press", ["초기화"]).catch((e: Error) => void errors.push(e.message));
        await call("press", ["주문 취소"]).catch((e: Error) => void errors.push(e.message));
        return "끝";
      },
      { touched: true, confirm: false, buttons: [button("조회", "direct"), reset, { ...button("주문 취소", "confirm"), action: "cancel" }] },
    );
    await runScreenCode("x", h.deps);
    expect(h.deps.confirm).toHaveBeenCalledTimes(1);
    expect(h.session.pressButton).not.toHaveBeenCalled();
    // 단추는 조회 말이 아니라 그 단추를 누르지 않았다고 알린다(13h 고침 1회 #4).
    expect(errors.slice(1).map((e) => e.split(".")[0])).toEqual(["사용자가 거절해 [조회]을 누르지 않았습니다", "사용자가 거절해 [초기화]을 누르지 않았습니다", "사용자가 거절해 [주문 취소]을 누르지 않았습니다"]);
  });

  it("edited_and_touched_one_card: 목록에 고친 칸도, 폼에 고친 값도 있으면 카드 하나에 둘 다 적는다(13h 고침 1회 #3)", async () => {
    const h = harness(async (call) => call("search", []), { edited: 2, touched: true });
    await runScreenCode("x", h.deps);
    expect(h.deps.confirm).toHaveBeenCalledTimes(1);
    const text = (h.deps.confirm as ReturnType<typeof vi.fn>).mock.calls[0][0] as string;
    expect(text).toContain("2개");
    expect(text).toContain("입력 폼");
    expect(h.log).toEqual(["search"]);
    // [계속] 뒤 같은 질문에서는 둘 다 다시 묻지 않는다.
    await runScreenCode("x", h.deps);
    expect(h.deps.confirm).toHaveBeenCalledTimes(1);
  });

  it("refusal_blocks_quiet_loads: [아니요] 뒤에는 물을 것이 없는 조회도 하지 않는다(13h H1)", async () => {
    const errors: string[] = [];
    const h = harness(
      async (call) => {
        await call("press", ["저장"]).catch((e: Error) => void errors.push(e.message));
        h.setEdited(0);
        await call("search", []).catch((e: Error) => void errors.push(e.message));
        return "끝";
      },
      { confirm: false },
    );
    await runScreenCode("x", h.deps);
    expect(h.deps.confirm).toHaveBeenCalledTimes(1);
    expect(h.log).toEqual([]);
    expect(errors[1]).toMatch(/사용자가 거절해 .+ 하지 않았습니다/);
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

  it("picker_open_row_keeps_form: 찾기 창 목록(place 있음)의 행 누르기는 묻지 않고 폼의 ● 표시도 지우지 않는다(13f-C 수정 2)", async () => {
    const picker: ScreenDescription = {
      conditions: [], canSearch: false, forms: [], searchMenu: [], newButtons: [], buttons: [], limited: false, trees: [],
      grids: [{ gridId: "modal-pick", title: "", place: "부서 검색", rowKey: "code", rowCount: 2, columns: [], canFill: false, canReorder: false }],
    };
    const script: Script = async (call) => {
      await call("openRow", ["modal-pick", "D10"]);
      await call("press", ["확인"]);
    };
    const h = harness(script, { touched: true, describe: picker, buttons: [{ ...button("확인", "direct", "부서 검색"), source: "body" }] });
    h.deps.aiFilled?.set("t1", new Set(["form|입력|이메일"]));
    expect((await runScreenCode("x", h.deps)).error).toBe(false);
    expect(h.deps.confirm).not.toHaveBeenCalled();
    expect(h.session.openRow).toHaveBeenCalledWith("modal-pick", "D10");
    expect([...(h.deps.aiFilled?.get("t1") ?? [])]).toEqual(["form|입력|이메일"]);
  });

  it("dialog_detail_open_row_asks: 창 안 목록이라도 같은 창에 고친 상세 폼이 있으면(목록+상세 창) 다른 행을 열기 전에 묻는다(13f-C 수정 2회차 4)", async () => {
    const both = (edited: boolean) =>
      ({
        conditions: [], canSearch: false, searchMenu: [], newButtons: [], buttons: [], limited: false, trees: [],
        grids: [{ gridId: "modal-user", title: "", place: "사용자 관리", rowKey: "id", rowCount: 2, columns: [], canFill: false, canReorder: false }],
        forms: [
          { gridId: "dialog", key: "입력", title: "사용자 관리", canNew: false, ...(edited ? { edited: true } : {}), fields: [] },
          { gridId: "tool", key: "입력", title: "사용자 관리", canNew: false, toolbar: true, edited: true, fields: [] },
        ],
      }) as unknown as ScreenDescription;
    const script: Script = async (call) => {
      await call("openRow", ["modal-user", "2"]);
    };
    const asked = harness(script, { touched: true, describe: both(true) });
    asked.deps.aiFilled?.set("t1", new Set(["dialog|입력|이름"]));
    expect((await runScreenCode("x", asked.deps)).error).toBe(false);
    expect(asked.deps.confirm).toHaveBeenCalledTimes(1);
    expect(asked.deps.aiFilled?.has("t1")).toBe(false);
    // 고친 것이 도구 폼(검색 줄)뿐이면 묻지 않는다.
    const quiet = harness(script, { touched: true, describe: both(false) });
    quiet.deps.aiFilled?.set("t1", new Set(["dialog|입력|이름"]));
    expect((await runScreenCode("x", quiet.deps)).error).toBe(false);
    expect(quiet.deps.confirm).not.toHaveBeenCalled();
    expect(quiet.deps.aiFilled?.has("t1")).toBe(true);
  });

  it("toolbar_fill_not_unsaved: 찾기 창 검색어(도구 폼)를 채운 것은 「저장 안 됨」·● 표시·확인 되살리기에 넣지 않는다(13f-C 수정 2회차 3)", async () => {
    const picker = {
      conditions: [], canSearch: false, grids: [], searchMenu: [], newButtons: [], buttons: [], limited: false, trees: [],
      forms: [{ gridId: "main", key: "입력", title: "부서 검색", canNew: false, toolbar: true, fields: [{ key: "검색어", label: "검색어", editable: true, value: "", type: "text" }] }],
    } as unknown as ScreenDescription;
    const script: Script = async (call) => {
      await call("fillCell", ["main", "입력", "검색어", "설비"]);
      await call("rows", ["modal-pick"]);
      await call("openRow", ["modal-pick", "D99"]);
    };
    const h = harness(script, { describe: picker });
    h.deps.turn.editedConfirmed.add("t1");
    const r = await runScreenCode("x", h.deps);
    expect(r.error).toBe(false);
    expect(r.content).not.toContain("저장 안 됨");
    expect(h.deps.confirm).not.toHaveBeenCalled();
    expect(h.deps.aiFilled?.get("t1") ?? new Set()).toEqual(new Set());
    expect(h.deps.turn.editedConfirmed.has("t1")).toBe(true);
  });

  it("outcome_done: 한 일을 결과의 done 에 한 줄로 싣는다. 실패해도 그 앞에 한 일은 싣는다", async () => {
    const ok = harness(async (call) => {
      await call("sort", ["main", [{ column: "a", dir: "desc" }]]);
      return call("press", ["조회"]);
    });
    expect((await runScreenCode("x", ok.deps)).done).toBe("정렬 · [조회] 누름");
    const bad = harness(async (call) => {
      await call("press", ["조회"]);
      throw new Error("뒤에서 실패");
    });
    expect(await runScreenCode("x", bad.deps)).toMatchObject({ error: true, done: "[조회] 누름" });
    const twice = harness(async (call) => {
      await call("press", ["조회"]);
      await call("press", ["조회"]);
      return call("press", ["저장"]);
    }, { confirm: true });
    expect((await runScreenCode("x", twice.deps)).done).toBe("[조회] 누름 ×2 · [저장] 누름");
    expect((await runScreenCode("x", harness(async (call) => call("rows", ["main"])).deps)).done).toBeUndefined();
  });

  it("saved_press_marks_clean: 확인받은 [저장]이 성공하면 폼을 깨끗함으로 보고 다음 openRow 에서 묻지 않는다", async () => {
    for (const messages of [[{ type: "success" as const, text: "저장했습니다" }], [{ type: "confirm" as const, text: "저장하시겠습니까?", answered: "yes" as const }, { type: "info" as const, text: "1건 저장 되었습니다." }]]) {
      const h = harness(async (call) => call("press", ["저장"]), { touched: true });
      h.session.pressButton.mockImplementationOnce(async () => ({ pressed: true, messages, waited: 30, forms: [], grids: [] }));
      expect((await runScreenCode("x", h.deps)).error).toBe(false);
      expect(h.session.markClean).toHaveBeenCalledTimes(1);
      h.deps.turn = newTurnState();
      h.deps.runInSandbox = vi.fn(async (_c: string, opts: RunInSandboxOptions): Promise<SandboxResult> => ({ ok: true, value: await opts.call("openRow", ["main", "2"]) }));
      expect((await runScreenCode("y", h.deps)).error).toBe(false);
      expect(h.deps.confirm).toHaveBeenCalledTimes(1);
      expect(h.session.openRow).toHaveBeenCalledTimes(1);
    }
  });

  it("failed_press_keeps_touched: 저장이 실패했거나 결과가 저장 성공 글이 아니면 그대로 묻는다", async () => {
    const cases = [
      [{ type: "error" as const, text: "사용자ID 는 필수입니다." }],
      [{ type: "info" as const, text: "1건 저장 되었습니다." }, { type: "warning" as const, text: "메일을 보내지 못했습니다." }],
      [{ type: "info" as const, text: "사용자ID 를 입력하세요." }],
      [],
    ];
    for (const messages of cases) {
      const h = harness(async (call) => {
        await call("press", ["저장"]);
        return call("openRow", ["main", "2"]);
      }, { touched: true });
      h.session.pressButton.mockImplementationOnce(async () => ({ pressed: true, messages, waited: 30, forms: [], grids: [] }));
      await runScreenCode("x", h.deps);
      expect(h.session.markClean).not.toHaveBeenCalled();
      expect(h.deps.confirm).toHaveBeenCalledTimes(2);
      expect(h.deps.confirm).toHaveBeenLastCalledWith(expect.stringContaining("입력 폼에 저장하지 않은 값"), expect.anything());
    }
  });

  it("other_place_press_keeps_touched: 다른 자리의 확인 단추가 성공해도 고친 폼은 그대로 묻는다", async () => {
    const h = harness(async (call) => {
      await call("press", ["역할그룹등록"]);
      return call("openRow", ["main", "2"]);
    }, { touched: true, buttons: [button("저장", "confirm", "컬럼 상세"), button("역할그룹등록", "confirm", "보유 역할그룹")] });
    h.session.pressButton.mockImplementationOnce(async () => ({ pressed: true, messages: [{ type: "info", text: "역할그룹이 1건 저장 되었습니다." }], waited: 30, forms: [], grids: [] }));
    await runScreenCode("x", h.deps);
    expect(h.session.markClean).toHaveBeenCalledWith({ el: null, place: "보유 역할그룹", label: "역할그룹등록" }, { aiOnly: true });
    expect(h.deps.confirm).toHaveBeenCalledTimes(2);
    expect(h.deps.confirm).toHaveBeenLastCalledWith(expect.stringContaining("입력 폼에 저장하지 않은 값"), expect.anything());
  });

  it("same_place_non_save_success_marks_clean: 같은 자리의 [역할그룹등록] 이 성공 글로 끝나면 AI 만 고친 묶인 폼을 깨끗함으로 보고 다음 openRow 에서 묻지 않는다. 사람이 손으로 고쳤거나 결과를 모르면 그대로 묻는다(최종 검토 2 G9 좁힘, Haiku-6 R-3)", async () => {
    const ok = [{ type: "info" as const, text: "역할그룹이 1건 저장 되었습니다." }];
    for (const [messages, hand, asks] of [
      [ok, false, 1],
      [ok, true, 2],
      [[], false, 2],
    ] as const) {
      const h = harness(async (call) => {
        await call("press", ["역할그룹등록"]);
        return call("openRow", ["main", "2"]);
      }, { touched: true, hand, buttons: [button("저장", "confirm", "컬럼 상세"), button("역할그룹등록", "confirm", "컬럼 상세")] });
      h.session.pressButton.mockImplementationOnce(async () => ({ pressed: true, messages: [...messages], waited: 30, forms: [], grids: [] }));
      await runScreenCode("x", h.deps);
      expect(h.deps.confirm, `hand=${hand} messages=${messages.length}`).toHaveBeenCalledTimes(asks);
      if (messages.length > 0) expect(h.session.markClean).toHaveBeenCalledWith({ el: null, place: "컬럼 상세", label: "역할그룹등록" }, { aiOnly: true });
      else expect(h.session.markClean).not.toHaveBeenCalled();
    }
  });

  it("save_marks_clean_even_hand_edit: [저장] 이 성공하면 사람이 손으로 고친 폼도 깨끗함으로 본다 — 그 값을 저장했다(최종 검토 2 G9 좁힘)", async () => {
    const h = harness(async (call) => {
      await call("press", ["저장"]);
      return call("openRow", ["main", "2"]);
    }, { touched: true, hand: true });
    await runScreenCode("x", h.deps);
    expect(h.session.markClean).toHaveBeenCalledWith({ el: null, place: "컬럼 상세", label: "저장" }, undefined);
    expect(h.deps.confirm).toHaveBeenCalledTimes(1);
  });

  it("saved_text_negative: 저장하지 못했다는 글은 성공으로 보지 않는다", () => {
    for (const text of ["저장하지 못했습니다.", "저장되지 않았습니다.", "저장에 실패했습니다.", "미완료 1건이 남았습니다.", "먼저 조회를 완료하세요."])
      expect(pressSaved([{ type: "info", text }]), text).toBe(false);
    for (const text of ["1건 저장 되었습니다.", "저장했습니다.", "처리 완료"]) expect(pressSaved([{ type: "info", text }]), text).toBe(true);
    // 넓힌 성공 글(13d 수정 1회 X3) — 「n건 저장」, 「…되었습니다」, 성공 말 뒤의 안내 「하세요」.
    for (const text of ["3건 저장", "저장되었습니다", "삭제되었습니다", "처리되었습니다", "저장되었습니다. 반영은 다시 로그인하세요."])
      expect(pressSaved([{ type: "info", text }]), text).toBe(true);
  });

  it("direct_press_not_clean: 바로 누르는 단추는 성공 글이 와도 깨끗함으로 보지 않는다", async () => {
    const h = harness(async (call) => {
      await call("press", ["조회"]);
      return call("openRow", ["main", "2"]);
    }, { touched: true });
    await runScreenCode("x", h.deps);
    expect(h.session.markClean).not.toHaveBeenCalled();
    expect(h.deps.confirm).toHaveBeenCalledTimes(1);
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
    // 노드를 고르면 목록을 다시 읽을 수 있다 — 그리드에 저장하지 않은 변경이 있으면 조회처럼 묻는다.
    const edited = harness(script, { edited: 1 });
    expect((await runScreenCode("x", edited.deps)).error).toBe(false);
    expect(edited.deps.confirm).toHaveBeenCalledTimes(1);
    expect((edited.deps.confirm as ReturnType<typeof vi.fn>).mock.calls[0][0]).toContain("저장하지 않은 변경이 1개");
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
    expect((h.deps.confirm as ReturnType<typeof vi.fn>).mock.calls[0][0]).toContain("저장하지 않은 변경이 1개");
  });

  it("그리드 설정 메뉴를 부르고 한 일을 알린다", async () => {
    const h = harness((call) => call("gridMenu", ["main", "excel"]));
    expect((await runScreenCode("x", h.deps)).error).toBe(false);
    expect(h.session.gridMenu).toHaveBeenCalledWith("main", "excel", undefined);
    expect(h.deps.onStatus).toHaveBeenCalledWith(expect.stringContaining("엑셀 출력"));
  });

  it("엑셀 작업 지시서로 내려받으면 결과 줄에 한 일을 적는다", async () => {
    const order = { totalRow: true, pivots: [{ rows: ["a"], values: [{ column: "b" }] }] };
    const h = harness((call) => call("gridMenu", ["main", "excel", order]));
    (h.session.gridMenu as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      gridId: "main", shown: [], hidden: [], filters: [], rowCount: 3,
      work: { fileName: "f.xlsx", rows: 3, shownRows: 3, formulas: 1, filters: 0, sorted: false, totalRow: true, pivots: [{ sheet: "피벗1", rowItems: 3, columnItems: 1 }] },
    });
    expect((await runScreenCode("x", h.deps)).error).toBe(false);
    expect(h.session.gridMenu).toHaveBeenCalledWith("main", "excel", order);
    expect(h.deps.onStatus).toHaveBeenCalledWith(expect.stringContaining("엑셀 출력(피벗 1·수식 1·합계 행)"));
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

describe("단추 누르기", () => {
  const confirmText = (h: ReturnType<typeof harness>, i = 0) => (h.deps.confirm as ReturnType<typeof vi.fn>).mock.calls[i][0] as string;
  const detail: ScreenDescription = {
    conditions: [],
    canSearch: false,
    grids: [],
    forms: [
      {
        gridId: "form",
        title: "컬럼 상세",
        key: "신규",
        canNew: true,
        fields: [
          { key: "logical", label: "논리명", editable: true, value: "설비 상태 코드", type: "text" },
          { key: "domain", label: "도메인", editable: true, value: "", type: "select" },
        ],
      },
      { gridId: "calc", title: "계산기", key: "x", canNew: false, fields: [{ key: "n", label: "수", editable: true, value: "3", type: "text" }] },
    ],
    searchMenu: [],
    newButtons: [],
    buttons: [],
    limited: false,
    trees: [],
  };

  /** 「컬럼 상세」 자리 단추에 그 제목의 폼(form)이 묶인다 — 세션 규칙(제목이 자리와 같은 폼)을 흉내 낸다. */
  const bindDetail = (h: ReturnType<typeof harness>) => h.session.boundForms.mockImplementation(({ place }) => (place === "컬럼 상세" ? ["form"] : []));

  it("press_direct_does_not_ask: 바로 누르는 단추는 묻지 않고 누른다", async () => {
    const h = harness(async (call) => call("press", ["조회"]));
    const r = await runScreenCode("x", h.deps);
    expect(h.deps.confirm).not.toHaveBeenCalled();
    expect(h.session.pressButton).toHaveBeenCalledWith(expect.objectContaining({ label: "조회" }), expect.objectContaining({ confirmed: false }));
    expect(JSON.parse(r.content)).toMatchObject({ pressed: true, messages: [{ type: "success", text: "저장했습니다" }] });
    expect(h.deps.onStatus).toHaveBeenCalledWith(expect.stringContaining("[조회] 누름"));
    expect(h.deps.onPressed).not.toHaveBeenCalled();
  });

  it("pick_skips_card_once: 작은 화면에서 고른 값만 AI 가 넣은 단추는 한 번 묻지 않고 누른다", async () => {
    const h = harness(async (call) => {
      await call("press", ["저장", { why: "저장" }]);
      return call("press", ["저장", { why: "다시" }]);
    }, { describe: detail });
    h.deps.aiFilled?.set("t1", new Set(["form|신규|logical"]));
    const onSkipped = vi.fn();
    h.deps.confirmPolicy = { approved: new Set(), auto: () => false, onSkipped };
    h.deps.picked = { values: new Set(["설비 상태 코드"]), used: false };
    const r = await runScreenCode("x", h.deps);
    // 첫 [저장] 은 묻지 않고, 두 번째는 고르기를 이미 써서 묻는다.
    expect(h.deps.confirm).toHaveBeenCalledTimes(1);
    expect(h.deps.picked.used).toBe(true);
    expect(onSkipped).toHaveBeenCalledWith("컬럼 사전 › 컬럼 상세 › [저장]", "picked");
    expect(h.deps.onPressed).toHaveBeenCalledWith("저장", expect.any(Date), "picked");
    expect(r.content).toContain("확인 카드 없이 진행했습니다(사용자가 작은 화면에서 고른 값)");
  });

  it("pick_other_value_asks: 고른 값과 다른 값이 들어 있으면 카드로 묻는다", async () => {
    const h = harness(async (call) => call("press", ["저장"]), { describe: detail });
    h.deps.aiFilled?.set("t1", new Set(["form|신규|logical"]));
    h.deps.picked = { values: new Set(["다른 값"]), used: false };
    await runScreenCode("x", h.deps);
    expect(h.deps.confirm).toHaveBeenCalledTimes(1);
    expect(h.deps.picked.used).toBe(false);
  });

  it("press_confirm_asks_then_presses: 확인 카드에서 [계속] 뒤 다시 찾아 누르고, 같은 탭이 보이는 동안만 확인 창 답을 허락한다", async () => {
    const h = harness(async (call) => call("press", ["저장", { why: "새 컬럼을\n저장합니다" }]), { describe: detail });
    h.deps.aiFilled?.set("t1", new Set(["form|신규|logical"]));
    const valid: boolean[] = [];
    h.session.pressButton.mockImplementationOnce(async (_b, o) => {
      valid.push(o.stillValid());
      h.h.active = false;
      valid.push(o.stillValid());
      h.h.active = true;
      h.h.tab = "t2";
      valid.push(o.stillValid());
      return { pressed: true, messages: [], waited: 0, forms: [], grids: [] };
    });
    await runScreenCode("x", h.deps);
    expect(h.deps.confirm).toHaveBeenCalledTimes(1);
    // 단추와 같은 자리의 폼만 싣는다(계산기 폼은 뺀다).
    expect(confirmText(h)).toBe("컬럼 사전 › 컬럼 상세 › [저장]\n- 논리명: 설비 상태 코드 ●\nAI 설명: 새 컬럼을 저장합니다");
    expect(h.session.findButton).toHaveBeenLastCalledWith("id-저장", { row: undefined });
    const [, opts] = (h.session.pressButton as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(opts.confirmed).toBe(true);
    // 확인 창은 대상 탭이 띄운 것에만 답한다.
    expect(opts.tabId).toBe("t1");
    expect(valid).toEqual([true, false, false]);
    // 코드가 끝나면 답하지 않는다.
    h.h.tab = "t1";
    expect(opts.stillValid()).toBe(false);
    expect(h.deps.onPressed).toHaveBeenCalledWith("저장", expect.any(Date));
  });

  describe("save_again_warning (13h H2, 고침 1회)", () => {
    const WARN = "바뀐 칸이 보이지 않습니다. 이미 저장했을 수 있습니다 — 다시 저장할 것이 없으면 [아니요]를 누르세요.";
    const AI_WARN = "바뀐 칸이 보이지 않아 카드에 경고를 붙였습니다. 사람이 직접 고친 것이 없으면 다시 누르지 마세요.";
    const warned = (h: ReturnType<typeof harness>, i: number) => confirmText(h, i).split("\n")[1] === WARN;
    const zero = { cellRows: 0, inserted: 0, updated: 0, deleted: 0, hidden: 0 };
    const term = (edited = false): ScreenDescription => ({
      conditions: [],
      canSearch: true,
      grids: [{ gridId: "termList", title: "용어 목록", rowKey: "TERM_ID", rowCount: 1, columns: [{ key: "TERM_NM", label: "표기", editable: false }], canFill: true, canReorder: false }],
      forms: [{ gridId: "form", title: "용어 상세", key: "입력", canNew: false, ...(edited ? { edited: true } : {}), fields: [{ key: "표기", label: "표기", editable: true, value: "시험로", type: "text" }] }],
      searchMenu: [],
      newButtons: [],
      buttons: [],
      limited: false,
      trees: [],
    });
    const setup = (script: Script, d: () => ScreenDescription) => {
      const h = harness(script, { buttons: [button("저장", "confirm"), button("조회", "direct")] });
      h.session.describe.mockImplementation(d);
      h.session.gridChanges.mockImplementation(() => zero);
      h.session.rows.mockImplementation(async () => ({ rows: [{ TERM_ID: "T1", TERM_NM: "시험로" }], hidden: 0, limited: false }));
      h.deps.saved = new Map();
      return h;
    };

    it("턴 사이에 같은 이름 본문 단추가 생겨 머리 [저장] 이 화면 제목을 자리로 빌려도 다시 저장 경고가 붙는다(13j 고침 1회 #2)", async () => {
      let edited = true;
      const buttons = [button("저장", "confirm"), button("조회", "direct")];
      const h = harness(async (call) => call("press", ["저장"]), { buttons });
      h.session.describe.mockImplementation(() => term(edited));
      h.session.gridChanges.mockImplementation(() => zero);
      h.session.rows.mockImplementation(async () => ({ rows: [{ TERM_ID: "T1", TERM_NM: "시험로" }], hidden: 0, limited: false }));
      h.deps.saved = new Map();
      h.session.pressButton.mockImplementation(async (b) => {
        h.log.push(`press:${b.label}`);
        edited = false;
        return { pressed: true, messages: [{ type: "success", text: "1건 저장 되었습니다." }], waited: 10, forms: [], grids: [] };
      });
      await runScreenCode("x", h.deps);
      expect(warned(h, 0)).toBe(false);
      // 다음 질문 — 상세 패널의 [저장] 이 새로 그려져 머리 [저장] 이 화면 제목을 자리로 빌렸다.
      buttons[0] = { ...button("저장", "confirm", "컬럼 사전"), ownPlace: "" };
      buttons.push(button("저장", "confirm", "용어 상세"));
      h.deps.turn = newTurnState();
      await runScreenCode("x", h.deps);
      expect(warned(h, 1)).toBe(true);
    });

    it("save_again_beats_policy: 다시 저장 경고가 붙을 때는 확인한 작업이어도 다시 묻고, 자동 처리면 누르지 않고 AI 에게 알린다", async () => {
      let edited = true;
      const h = setup(async (call) => call("press", ["저장"]), () => term(edited));
      h.session.pressButton.mockImplementation(async (b) => {
        h.log.push(`press:${b.label}`);
        edited = false;
        return { pressed: true, messages: [{ type: "success", text: "1건 저장 되었습니다." }], waited: 10, forms: [], grids: [] };
      });
      let auto = false;
      const onSkipped = vi.fn();
      h.deps.confirmPolicy = { approved: new Set(), auto: () => auto, onSkipped };
      await runScreenCode("x", h.deps);
      expect(h.deps.confirmPolicy.approved.size).toBe(1);
      // 바뀐 것 없이 또 — 확인한 작업이어도 경고 카드를 띄운다. 이때 [계속] 은 다음에도 묻지 않게 하지 않는다(안내 줄 없음).
      h.deps.turn = newTurnState();
      await runScreenCode("x", h.deps);
      expect(h.deps.confirm).toHaveBeenCalledTimes(2);
      expect(warned(h, 1)).toBe(true);
      expect((h.deps.confirm as ReturnType<typeof vi.fn>).mock.calls[1][2]?.remember).toBeUndefined();
      // 자동 처리 — 묻지도 누르지도 않는다.
      auto = true;
      h.deps.turn = newTurnState();
      const r = await runScreenCode("x", h.deps);
      expect(h.deps.confirm).toHaveBeenCalledTimes(2);
      expect(h.log.filter((x) => x === "press:저장")).toHaveLength(2);
      expect(r.content).toContain("자동 처리라 누르지 않았습니다");
      expect(onSkipped).not.toHaveBeenCalled();
    });

    it("save_twice_warns: 저장한 뒤 바뀐 것 없이 [저장] 을 또 누르면 카드는 뜨고 맨 위에 경고 줄이 붙는다. AI 에게도 알린다", async () => {
      let edited = true;
      const h = setup(async (call) => call("press", ["저장"]), () => term(edited));
      h.session.pressButton.mockImplementation(async (b) => {
        h.log.push(`press:${b.label}`);
        edited = false;
        return { pressed: true, messages: [{ type: "success", text: "1건 저장 되었습니다." }], waited: 10, forms: [], grids: [] };
      });
      const first = await runScreenCode("x", h.deps);
      expect(warned(h, 0)).toBe(false);
      expect(first.content).not.toContain(AI_WARN);
      // 다음 질문(새 TurnState) — 이미 저장한 건에 [저장] 을 또 누른다.
      h.deps.turn = newTurnState();
      const r = await runScreenCode("x", h.deps);
      expect(h.deps.confirm).toHaveBeenCalledTimes(2);
      expect(warned(h, 1)).toBe(true);
      expect(r.content).toContain(AI_WARN);
      // [아니요] 여도 AI 는 경고를 본다.
      h.deps.confirm = vi.fn(async () => false);
      const no = await runScreenCode("x", h.deps);
      expect(no.content).toContain(AI_WARN);
      // 칸을 고친 뒤면 경고가 없다.
      edited = true;
      h.deps.confirm = vi.fn(async () => true);
      const after = await runScreenCode("x", h.deps);
      expect(warned(h, 0)).toBe(false);
      expect(after.content).not.toContain(AI_WARN);
    });

    /**
     * 실제 흐름(Haiku-6 #10) — 첫 실행은 AI 가 폼에 값을 넣고 [저장], 다음 실행은 [저장] 만. 넣은 칸에 ● 가 붙는다.
     * after 는 누른 뒤 폼이 고친 채로 읽히는가(용어 관리는 저장 뒤 다시 조회해 깨끗해진다).
     */
    const fillThenSave = (result: { messages: ScreenPressResult["messages"]; alerts?: string[] }, after: { edited: boolean } = { edited: false }) => {
      let edited = false;
      let runs = 0;
      const h = setup(async (call) => (runs++ === 0 && (await call("fillCell", ["form", "입력", "표기", "새 용어"])), call("press", ["저장"])), () => term(edited));
      const commit = h.session.commit.getMockImplementation();
      h.session.commit.mockImplementation(() => {
        const out = commit?.() ?? { applied: [], skipped: [] };
        edited = true;
        return { ...out, applied: out.applied.map((c) => ({ ...c, gridId: "form", rowKey: "입력", column: "표기" })) };
      });
      h.session.pressButton.mockImplementation(async (b) => {
        h.log.push(`press:${b.label}`);
        edited = after.edited;
        if (!after.edited) h.setEdited(0);
        return { pressed: true, messages: [...result.messages], ...(result.alerts ? { alerts: result.alerts } : {}), waited: 400, forms: [], grids: [] };
      });
      return h;
    };

    it("alert_only_save_arms_warning: AI 가 넣고 누른 [저장] 에 자리 알림만 떴고(결과 모름) 폼이 깨끗해졌으면, 다시 누를 때 카드에 경고가 붙는다(최종 검토 2 G1)", async () => {
      const h = fillThenSave({ messages: [], alerts: ["적용 시작 일시를 입력하세요"] });
      const first = await runScreenCode("x", h.deps);
      expect(first.content).toContain("[저장] 을 눌렀지만 완료 글을 알아보지 못했습니다");
      expect(confirmText(h, 0)).toContain("●");
      expect(warned(h, 0)).toBe(false);
      h.deps.turn = newTurnState();
      const r = await runScreenCode("x", h.deps);
      expect(warned(h, 1)).toBe(true);
      expect(r.content).toContain(AI_WARN);
    });

    it("silent_save_arms_warning: AI 가 넣고 누른 [저장] 이 아무 글도 없어도(용어 관리처럼 성공 글을 띄우지 않는 화면) 다시 누르면 카드에 경고가 붙는다. 오류 글이 있으면 걸지 않는다(최종 검토 2 G1 넓힘, Haiku-6 R-1)", async () => {
      for (const [messages, warns] of [
        [[], true],
        [[{ type: "info" as const, text: "입력 내용을 확인하세요" }], true],
        [[{ type: "error" as const, text: "저장하지 못했습니다" }], false],
      ] as const) {
        const h = fillThenSave({ messages: [...messages] });
        await runScreenCode("x", h.deps);
        h.deps.turn = newTurnState();
        await runScreenCode("x", h.deps);
        expect(warned(h, 1), JSON.stringify(messages)).toBe(warns);
      }
    });

    it("unknown_save_marks: 결과를 모르는 [저장] 뒤 폼이 깨끗하게 읽히면 ● 를 지우고, 고친 채면 ● 를 두고 경고도 없다(최종 검토 2 G1, Haiku-6 R-1)", async () => {
      const clean = fillThenSave({ messages: [] });
      await runScreenCode("x", clean.deps);
      expect(clean.deps.aiFilled?.get("t1")?.has("form|입력|표기")).toBe(false);
      expect(clean.deps.saved?.get("t1")?.has("저장\n")).toBe(true);
      const dirty = fillThenSave({ messages: [] }, { edited: true });
      await runScreenCode("x", dirty.deps);
      expect(dirty.deps.aiFilled?.get("t1")?.has("form|입력|표기")).toBe(true);
      dirty.deps.turn = newTurnState();
      await runScreenCode("x", dirty.deps);
      expect(warned(dirty, 1)).toBe(false);
    });

    it("unknown_save_keeps_screen_form_marks: 결과를 모르는 [저장] 은 자동 폼이 아닌 폼(화면이 준 폼 — 고친 것을 믿을 수 없음)의 ● 를 지우지 않는다. 성공이면 지운다(재검토 3)", async () => {
      const screenForm = (): ScreenDescription => ({ ...term(), forms: [{ ...term().forms[0], key: "N001" }] });
      for (const [messages, kept] of [
        [[], true],
        [[{ type: "success" as const, text: "1건 저장 되었습니다." }], false],
      ] as const) {
        const h = setup(async (call) => call("press", ["저장"]), screenForm);
        h.deps.aiFilled?.set("t1", new Set(["form|N001|표기"]));
        h.session.pressButton.mockImplementation(async () => ({ pressed: true, messages: [...messages], waited: 400, forms: [], grids: [] }));
        await runScreenCode("x", h.deps);
        expect(h.deps.aiFilled?.get("t1")?.has("form|N001|표기"), JSON.stringify(messages)).toBe(kept);
        expect(h.deps.saved?.get("t1")?.has("저장\n")).toBe(true);
      }
    });

    /**
     * G9 + R-1 차례(재검토 7) — 정한 동작:
     * 1) AI 만 넣은 폼에 [역할그룹등록] 이 성공하면 폼은 깨끗해지고(aiOnly markClean) ● 는 남는다 — ● 는 저장 단추만 지운다.
     *    그래서 뒤의 [저장] 카드에는 그 칸이 ● 로 실려 사람이 AI 값을 본다.
     * 2) 그 뒤 결과를 모르는 [저장] 은 단추를 기억하고, 깨끗하게 읽히는 자동 폼의 ● 를 지운다.
     * 3) 바뀐 것 없이 [저장] 을 또 누르면 카드에 경고가 붙는다.
     */
    it("register_then_unknown_save: AI 만 넣은 폼 → [역할그룹등록] 성공 → 결과 모르는 [저장] → 다시 [저장] 의 ● 와 경고(재검토 7)", async () => {
      let edited = false;
      const steps = [
        async (call: RunInSandboxOptions["call"]) => (await call("fillCell", ["form", "입력", "표기", "새 용어"]), call("press", ["역할그룹등록"])),
        async (call: RunInSandboxOptions["call"]) => call("press", ["저장"]),
        async (call: RunInSandboxOptions["call"]) => call("press", ["저장"]),
      ];
      let run = 0;
      const h = harness(async (call) => steps[run++](call), { buttons: [button("저장", "confirm"), button("역할그룹등록", "confirm", "용어 상세")] });
      h.session.describe.mockImplementation(() => term(edited));
      h.session.gridChanges.mockImplementation(() => zero);
      h.session.rows.mockImplementation(async () => ({ rows: [{ TERM_ID: "T1", TERM_NM: "시험로" }], hidden: 0, limited: false }));
      h.deps.saved = new Map();
      const commit = h.session.commit.getMockImplementation();
      h.session.commit.mockImplementation(() => {
        const out = commit?.() ?? { applied: [], skipped: [] };
        edited = true;
        return { ...out, applied: out.applied.map((c) => ({ ...c, gridId: "form", rowKey: "입력", column: "표기" })) };
      });
      // 세션 규칙 흉내 — aiOnly 여도 사람 손이 없으면 깨끗해진다.
      h.session.markClean.mockImplementation(() => void ((edited = false), h.setEdited(0)));
      const ok = { pressed: true as const, messages: [{ type: "info" as const, text: "역할그룹이 1건 저장 되었습니다." }], waited: 30, forms: [], grids: [] };
      const silent = { pressed: true as const, messages: [], waited: 10_000, forms: [], grids: [] };
      h.session.pressButton.mockImplementationOnce(async () => ok).mockImplementation(async () => silent);
      await runScreenCode("x", h.deps);
      expect(h.session.markClean).toHaveBeenCalledWith(expect.objectContaining({ label: "역할그룹등록" }), { aiOnly: true });
      expect(edited).toBe(false);
      expect(h.deps.aiFilled?.get("t1")?.has("form|입력|표기")).toBe(true);
      expect(h.deps.saved?.get("t1")?.size ?? 0).toBe(0);
      await runScreenCode("y", h.deps);
      // 뒤 [저장] 카드에는 AI 가 넣은 칸이 ● 로 실렸다.
      expect(confirmText(h, 1)).toContain("●");
      expect(warned(h, 1)).toBe(false);
      expect(h.deps.aiFilled?.get("t1")?.has("form|입력|표기")).toBe(false);
      expect(h.deps.saved?.get("t1")?.has("저장\n")).toBe(true);
      h.deps.turn = newTurnState();
      await runScreenCode("z", h.deps);
      expect(warned(h, 2)).toBe(true);
    });

    it("ai_fill_after_save_no_warning: 저장 뒤 AI 가 칸을 넣으면 경고가 없다 — 저장 전 ● 는 저장되면 지운다", async () => {
      let edited = true;
      const h = setup(async (call) => call("press", ["저장"]), () => term(edited));
      h.deps.aiFilled?.set("t1", new Set(["form|입력|표기"]));
      h.session.pressButton.mockImplementation(async () => ((edited = false), { pressed: true, messages: [{ type: "success", text: "1건 저장 되었습니다." }], waited: 10, forms: [], grids: [] }));
      await runScreenCode("x", h.deps);
      expect(h.deps.aiFilled?.get("t1")?.has("form|입력|표기")).toBe(false);
      await runScreenCode("x", h.deps);
      expect(warned(h, 1)).toBe(true);
      // AI 가 같은 건에 값을 넣으면(auto-form 이 touched 로 알리지 못해도) ● 가 있어 경고하지 않는다.
      h.deps.aiFilled?.get("t1")?.add("form|입력|표기");
      await runScreenCode("x", h.deps);
      expect(warned(h, 2)).toBe(false);
    });

    it("no_warning_when_unsure: 저장한 적이 없거나, 바뀜을 알 수 없는 폼·목록·체크·창이 있으면 경고 없이 카드를 띄운다", async () => {
      const saved = () => new Map([["t1", new Set(["저장\n"])]]);
      const cases: [string, () => ScreenDescription, ((h: ReturnType<typeof setup>) => void)?][] = [
        ["저장한 적 없음", () => term(), (h) => void (h.deps.saved = new Map())],
        ["화면이 준 폼(바뀜 정보를 믿을 수 없음)", () => ({ ...term(), forms: [{ ...term().forms[0], key: "N001" }] })],
        ["세지 못하는 목록", () => term(), (h) => h.session.gridChanges.mockImplementation(() => null)],
        ["읽지 못하는 목록", () => term(), (h) => h.session.gridChanges.mockImplementation(() => { throw new Error("x"); })],
        ["목록 변경", () => term(), (h) => h.session.gridChanges.mockImplementation(() => ({ ...zero, updated: 1, cellRows: 1 }))],
        ["고친 칸 수", () => term(), (h) => h.setEdited(1)],
        ["체크된 행", () => ({ ...term(), grids: [{ ...term().grids[0], checkable: true }] }), (h) => h.session.rows.mockImplementation(async () => ({ rows: [{ TERM_ID: "T1", __checked: true }], hidden: 0, limited: false }))],
        ["열린 창", () => ({ ...term(), forms: [{ ...term().forms[0], gridId: "dialog" }] })],
        ["창 안 목록", () => ({ ...term(), grids: [{ ...term().grids[0], place: "찾기" }] })],
        ["볼 것이 없음", () => ({ ...term(), grids: [], forms: [] })],
        ["화면 설명 없음", () => null as unknown as ScreenDescription],
      ];
      for (const [name, d, tweak] of cases) {
        const h = setup(async (call) => call("press", ["저장"]), d);
        h.deps.saved = saved();
        tweak?.(h);
        await runScreenCode("x", h.deps);
        expect(h.deps.confirm, name).toHaveBeenCalledTimes(1);
        expect(warned(h, 0), name).toBe(false);
      }
      // 「저장」 이 없는 단추는 그대로 카드를 띄운다.
      const del = harness(async (call) => call("press", ["삭제"]), { buttons: [button("삭제", "confirm")] });
      del.session.describe.mockImplementation(() => term());
      del.session.gridChanges.mockImplementation(() => zero);
      del.deps.saved = new Map([["t1", new Set(["삭제\n"])]]);
      await runScreenCode("x", del.deps);
      expect(warned(del, 0)).toBe(false);
    });
  });

  it("press_wrong_name_keeps_fills: 이름이 틀린 단추를 누르려 해도 예약한 값은 넣고 그렇다고 알린다 — 값을 버리지 않는다(13g A2, #31)", async () => {
    const h = harness(async (call) => {
      await call("fillCell", ["main", "1", "c", "a"]);
      await call("fillCell", ["main", "2", "c", "b"]);
      return call("press", ["저장 (확인)"]);
    });
    const r = await runScreenCode("x", h.deps);
    expect(r.error).toBe(true);
    expect(h.session.commit).toHaveBeenCalledTimes(1);
    expect(h.session.pressButton).not.toHaveBeenCalled();
    expect(r.content).toContain("단추 「저장 (확인)」가 없습니다");
    expect(r.content).toContain("예약한 칸은 넣었습니다(저장 안 됨). 단추 이름을 buttons() 로 확인하고 press 만 다시 하세요");
    expect(r.content).toContain("칸 2개를 바꿨습니다(저장 안 됨).");
    expect(r.done).toContain("칸 2개 넣음(저장 안 됨)");
    // 예약한 값이 없으면 오류 글은 그대로다.
    const plain = harness(async (call) => call("press", ["저장 (확인)"]));
    const p = await runScreenCode("x", plain.deps);
    expect(p.content).toContain("단추 「저장 (확인)」가 없습니다");
    expect(p.content).not.toContain("예약한 칸");
    // 20칸을 넘겨 묻는 카드에서 [아니요] 면 하나도 넣지 않았다고 알린다.
    const many = harness(async (call) => {
      for (let i = 0; i < 21; i++) await call("fillCell", ["main", String(i), "c", "v"]);
      return call("press", ["없는 단추"]);
    }, { confirm: false });
    const m = await runScreenCode("x", many.deps);
    expect(many.session.commit).not.toHaveBeenCalled();
    expect(m.content).toContain("값을 하나도 넣지 않았습니다");
  });

  it("press_wrong_name_tool_fills: 도구 칸(검색어)만 넣고 단추를 못 고르면 「이미 같은 값」 이 아니라 도구 칸을 넣었다고 알린다(13g fix 2)", async () => {
    const picker = {
      conditions: [], canSearch: false, grids: [], searchMenu: [], newButtons: [], buttons: [], limited: false, trees: [],
      forms: [{ gridId: "main", key: "입력", title: "부서 검색", canNew: false, toolbar: true, fields: [{ key: "검색어", label: "검색어", editable: true, value: "", type: "text" }] }],
    } as unknown as ScreenDescription;
    const h = harness(async (call) => (await call("fillCell", ["main", "입력", "검색어", "설비"]), call("press", ["없는 단추"])), { describe: picker });
    const r = await runScreenCode("x", h.deps);
    expect(r.content).toContain("도구 칸 1개를 채웠습니다");
    expect(r.content).toContain("단추는 누르지 않았습니다. 예약한 칸은 도구 칸(검색 등)에 넣었습니다.");
    expect(r.content).not.toContain("이미 같은 값");
  });

  it("press_ai_denied: AI 권한 막힘 단추는 확인 카드 없이 거절하고 누르지 않는다 — 예약한 값은 권한 막힘처럼 넣고 다시 누르라 하지 않는다(D48)", async () => {
    const excel: ScreenAction = { ...button("엑셀", "confirm"), disabled: true, disabledBy: "AI 권한" };
    // 세션이 disabledOk 로 단추를 주어도(값 예약 뒤) code-runner 가 카드 앞에서 거절한다.
    const plain = harness(async (call) => call("press", ["엑셀"]), { buttons: [excel] });
    plain.session.findButton.mockImplementationOnce(() => excel);
    const r = await runScreenCode("x", plain.deps);
    expect(r.error).toBe(true);
    expect(r.content).toContain("AI 권한이 없어 누를 수 없습니다. 직접 눌러 주세요.");
    expect(plain.deps.confirm).not.toHaveBeenCalled();
    expect(plain.session.pressButton).not.toHaveBeenCalled();
    const filling = harness(async (call) => (await call("fillCell", ["main", "1", "c", "a"]), call("press", ["엑셀"])), { buttons: [excel] });
    const f = await runScreenCode("x", filling.deps);
    expect(f.content).toContain("(막힘: AI 권한)");
    expect(f.content).toContain("예약한 칸은 넣었습니다(저장 안 됨)");
    expect(f.content).not.toContain("press 만 다시 하세요");
    expect(filling.session.pressButton).not.toHaveBeenCalled();
  });

  it("press_blocked_fills_message: 권한 막힘·대화 상자 뒤 단추면 다시 누르라 하지 않고, 넣지 못한 칸이 있으면 그대로 알린다(13g A2·A5)", async () => {
    const denied = harness(async (call) => (await call("fillCell", ["main", "1", "c", "a"]), call("press", ["저장"])));
    denied.session.findButton.mockImplementationOnce(() => {
      throw new Error("단추 「저장」는 권한이 없어 누를 수 없습니다(막힘: 권한). 사용자에게 권한 때문에 누를 수 없다고 알리세요.");
    });
    const d = await runScreenCode("x", denied.deps);
    expect(d.content).toContain("권한이 없어 누를 수 없습니다");
    expect(d.content).toContain("예약한 칸은 넣었습니다(저장 안 됨)");
    expect(d.content).not.toContain("press 만 다시 하세요");
    // 예약한 칸을 하나도 넣지 못했으면(대화 상자 뒤 등) 넣었다고 하지 않는다.
    const behind = harness(async (call) => (await call("fillCell", ["main", "1", "c", "a"]), call("press", ["저장"])));
    behind.session.findButton.mockImplementationOnce(() => {
      throw new Error("단추 「저장」는 열린 대화 상자 뒤에 있어 지금 누를 수 없습니다. 대화 상자의 단추: [닫기]. 대화 상자 일을 마치거나 닫은 뒤 누르세요.");
    });
    behind.session.commit.mockImplementationOnce(() => (behind.session.discard(), { applied: [], skipped: [{ gridId: "main", rowKey: "1", column: "c", reason: "대화 상자 뒤" }] }));
    const b = await runScreenCode("x", behind.deps);
    expect(b.content).toContain("예약한 칸도 넣지 못했습니다");
    expect(b.content).toContain("넣지 못한 칸 1개");
    expect(b.content).not.toContain("예약한 칸은 넣었습니다");
    expect(b.content).not.toContain("칸 0개");
    expect(b.content).not.toContain("press 만 다시 하세요");
    // 이름이 여럿에 맞으면 이름을 고쳐 다시 누를 수 있다 — session 오류 글이 바뀌면 여기서 걸린다.
    const two = harness(async (call) => (await call("fillCell", ["main", "1", "c", "a"]), call("press", ["저장"])));
    two.session.findButton.mockImplementationOnce(() => {
      throw new Error("단추 「저장」가 2개입니다: [목록 › 저장], [상세 › 저장] 중 하나로 부르세요.");
    });
    expect((await runScreenCode("x", two.deps)).content).toContain("press 만 다시 하세요");
  });

  it("apply_press_mark_needs_same_form: 누른 뒤 폼 번호가 다른 폼으로 밀리면(제목이 다름) ● 를 붙이지 않는다(13g A1)", async () => {
    const f = (gridId: string, title: string, value: string) => ({ gridId, title, key: "입력", canNew: false, fields: [{ key: "v", label: "값", editable: true, value, type: "text" as const }] });
    let now: ScreenDescription = { ...detail, forms: [f("form#2", "상세", "")] };
    const apply = button("상세에 적용", "direct");
    const h = harness(async (call) => call("press", ["상세에 적용"]), { buttons: [apply] });
    h.session.describe.mockImplementation(() => now);
    // 누른 뒤 앞에 패널이 하나 나타나 form#2 가 다른 폼(제목 「거르기」)이 됐다.
    h.session.pressButton.mockImplementationOnce(async () => ((now = { ...detail, forms: [f("form#2", "거르기", "LOG"), f("form#3", "상세", "")] }), { pressed: true, messages: [], waited: 0, forms: [], grids: [] }));
    await runScreenCode("x", h.deps);
    expect([...(h.deps.aiFilled?.get("t1") ?? [])]).toEqual([]);
  });

  it("refill_same_value_presses: 이미 같은 값인 칸은 넣지 못한 칸이 아니다 — 누르기를 막지 않고 그대로 두었다고 알린다(13g A3, #22)", async () => {
    const h = harness(async (call) => {
      await call("fillCell", ["dataItems", "CHK_K1", "alterName", "시험별칭"]);
      return call("press", ["저장"]);
    });
    h.session.commit.mockImplementationOnce(() => (h.session.discard(), { applied: [], skipped: [], unchanged: [{ gridId: "dataItems", rowKey: "CHK_K1", column: "alterName" }] }));
    const r = await runScreenCode("x", h.deps);
    expect(r.error).toBe(false);
    expect(h.session.pressButton).toHaveBeenCalledWith(expect.objectContaining({ label: "저장" }), expect.anything());
    expect(r.content).toContain("칸 1개는 이미 같은 값이라 그대로 두었습니다.");
    expect(r.content).not.toContain("칸 0개");
  });

  it("apply_press_marks_filled: AI 가 누른 바로 단추([상세에 적용])가 같은 건에 넣은 칸은 다음 [저장] 카드에 ● 가 붙는다(13g A1)", async () => {
    const form = (logical: string, key = "신규"): ScreenDescription => ({ ...detail, forms: [{ ...detail.forms[0], key, fields: [{ ...detail.forms[0].fields[0], value: logical }, detail.forms[0].fields[1]] }] });
    const run = async (first: ScreenAction, after: ScreenDescription) => {
      let now = form("");
      const h = harness(async (call) => (await call("press", [first.label]), call("press", ["저장"])), { buttons: [first, button("저장", "confirm", "컬럼 상세")] });
      h.session.describe.mockImplementation(() => now);
      h.session.pressButton.mockImplementationOnce(async () => ((now = after), { pressed: true, messages: [], waited: 0, forms: [], grids: [] }));
      // 카드를 띄운 때의 ● 표시 — 저장이 성공하면 깨끗해진 건의 표시는 지운다(13h H2).
      let marks: string[] = [];
      h.deps.confirm = vi.fn(async () => ((marks = [...(h.deps.aiFilled?.get("t1") ?? [])]), true));
      await runScreenCode("x", h.deps);
      return { text: confirmText(h), marks };
    };
    const apply = run(button("상세에 적용", "direct", "컬럼명 자동 생성"), form("설비 번호"));
    expect((await apply).text).toBe("컬럼 사전 › 컬럼 상세 › [저장]\n- 논리명: 설비 번호 ●");
    expect((await apply).marks).toEqual(["form|신규|logical"]);
    // 건을 여는 단추([신규]), 다른 건이 열린 것(키가 바뀜), 확인받고 누른 단추는 ● 를 붙이지 않는다.
    expect((await run({ ...button("신규", "direct"), startsNew: true }, form("설비 번호"))).marks).toEqual([]);
    expect((await run(button("상세에 적용", "direct", "컬럼명 자동 생성"), form("설비 번호", "입력#3"))).marks).toEqual([]);
    expect((await run(button("적용", "confirm", "컬럼명 자동 생성"), form("설비 번호"))).marks).toEqual([]);
  });

  it("자리가 있는데 같은 자리의 폼이 없으면 고친 폼과 AI 가 넣은 폼만 싣는다", async () => {
    const forms: ScreenDescription = {
      ...detail,
      forms: [
        { ...detail.forms[0], edited: true },
        detail.forms[1],
        { gridId: "memo", title: "메모", key: "k", canNew: false, fields: [{ key: "t", label: "글", editable: true, value: "안녕", type: "text" }] },
      ],
    };
    const h = harness(async (call) => call("press", ["저장"]), { describe: forms, buttons: [button("저장", "confirm", "목록")] });
    h.deps.aiFilled?.set("t1", new Set(["memo|k|t"]));
    await runScreenCode("x", h.deps);
    expect(confirmText(h)).toBe("컬럼 사전 › 목록 › [저장]\n- 논리명: 설비 상태 코드\n- 글: 안녕 ●");
  });

  it("header_press_lists_open_records: 자리 없는 머리 단추는 건이 열린 폼을 모두 싣는다(고치지 않았어도) — 폼 이름과 건 키를 붙인다", async () => {
    const term: ScreenDescription = {
      ...detail,
      forms: [
        { gridId: "termForm", title: "용어 상세", key: "T001", canNew: true, fields: [{ key: "word", label: "표기", editable: true, value: "설비", type: "text" }, { key: "no", label: "의미 번호", editable: true, value: "1", type: "text" }] },
        { gridId: "auto", title: "", key: "입력", canNew: false, fields: [{ key: "memo", label: "메모", editable: true, value: "", type: "text" }, { key: "def", label: "정의", editable: true, value: "기계 장치", type: "text" }] },
        { gridId: "closed", title: "닫힌 폼", key: null, canNew: true, fields: [{ key: "x", label: "엑스", editable: true, value: "남은 값", type: "text" }] },
      ],
    };
    const h = harness(async (call) => call("press", ["삭제"]), { describe: term, buttons: [button("삭제", "confirm")] });
    h.deps.screenTitle = () => "용어 관리";
    await runScreenCode("x", h.deps);
    expect(confirmText(h)).toBe("용어 관리 › [삭제]\n- 입력 폼 「용어 상세」 (건 T001)\n· 표기: 설비\n· 의미 번호: 1\n- 입력 폼\n· 정의: 기계 장치");
  });

  it("화면 제목을 자리로 빌린 머리 단추(같은 이름 본문 단추가 있음)도 머리 단추로 보고 열린 건을 싣는다(13j 고침 1회 #2)", async () => {
    const term: ScreenDescription = {
      ...detail,
      forms: [{ gridId: "termForm", title: "용어 상세", key: "T001", canNew: true, fields: [{ key: "word", label: "표기", editable: true, value: "설비", type: "text" }] }],
    };
    const head: ScreenAction = { ...button("삭제", "confirm", "용어 관리"), ownPlace: "" };
    const h = harness(async (call) => call("press", ["삭제"]), { describe: term, buttons: [head, button("삭제", "confirm", "동의어")] });
    h.deps.screenTitle = () => "용어 관리";
    await runScreenCode("x", h.deps);
    expect(confirmText(h)).toBe("용어 관리 › [삭제]\n- 입력 폼 「용어 상세」 (건 T001)\n· 표기: 설비");
  });

  it("press_no_save_message_noted: 저장 글이 없는 누름은 사실대로 적는다 — 화면에만 넣은 [추가], 완료 글을 못 알아본 확인 단추(#4·X3)", async () => {
    const add: ScreenAction = { ...button("역할추가", "direct"), startsNew: true };
    const h = harness(async (call) => {
      await call("press", ["역할추가"]);
      return call("press", ["저장"]);
    }, { buttons: [add, button("저장", "confirm", "컬럼 상세"), button("조회", "direct")] });
    h.session.pressButton.mockImplementation(async () => ({ pressed: true, messages: [], waited: 30, forms: [], grids: [] }));
    const r = await runScreenCode("x", h.deps);
    // 두 사실을 다른 말로 — 화면에만 넣는 단추와, 눌렀지만 완료 글을 못 알아본 단추(13d 수정 1회 X3).
    expect(r.content).toContain("[역할추가] 는 화면에만 넣는 단추입니다. 아직 저장하지 않았습니다. 저장까지 부탁받았으면 저장 단추를 누르세요.");
    expect(r.content).toContain('[저장] 을 눌렀지만 완료 글을 알아보지 못했습니다(됐을 수도 있음). 같은 단추를 다시 누르지 마세요. 목록을 다시 읽어 확인하거나 "눌렀고 완료 글은 없었다" 고 말하세요.');
    expect(r.content).not.toContain("저장 알림 없음");
    // 읽기만 하는 단추([조회])와 저장 글이 온 누름에는 붙이지 않는다.
    const ok = harness(async (call) => (await call("press", ["조회"]), call("press", ["저장"])));
    expect((await runScreenCode("x", ok.deps)).content).not.toContain("완료 글을 알아보지 못했습니다");
    // 다른 화면으로 옮기기만 하는 단추와 오류 글이 온 누름에도 붙이지 않는다.
    const nav = harness(async (call) => (await call("press", ["용어 관리에서 보기"]), call("press", ["삭제"])), {
      buttons: [button("용어 관리에서 보기", "confirm"), button("삭제", "confirm")],
    });
    nav.session.pressButton.mockImplementationOnce(async () => ({ pressed: true, messages: [], waited: 30, forms: [], grids: [] }));
    nav.session.pressButton.mockImplementationOnce(async () => ({ pressed: true, messages: [{ type: "error", text: "쓰는 곳이 있어 지울 수 없습니다." }], waited: 30, forms: [], grids: [] }));
    expect((await runScreenCode("x", nav.deps)).content).not.toContain("완료 글을 알아보지 못했습니다");
    // 옮기기만 하는 단추는 「…에서 보기」 뿐이다 — 「일괄 이동」·「위로 이동」 은 일을 하는 단추다(13d 수정 2회 Y2).
    for (const label of ["일괄 이동", "위로 이동", "용어 관리로 이동", "선택 열기", "미리보기"]) {
      const move = harness(async (call) => call("press", [label]), { buttons: [button(label, "confirm")] });
      move.session.pressButton.mockImplementationOnce(async () => ({ pressed: true, messages: [], waited: 30, forms: [], grids: [] }));
      expect((await runScreenCode("x", move.deps)).content, label).toContain(`[${label}] 을 눌렀지만 완료 글을 알아보지 못했습니다`);
    }
    const go = harness(async (call) => call("press", ["컬럼 사전에서 보기"]), { buttons: [button("컬럼 사전에서 보기", "confirm")] });
    go.session.pressButton.mockImplementationOnce(async () => ({ pressed: true, messages: [], waited: 30, forms: [], grids: [] }));
    expect((await runScreenCode("x", go.deps)).content).not.toContain("완료 글을 알아보지 못했습니다");
  });

  it("set_cond_asks_touched: 조건 넣기도 폼에 고친 값이 남았으면 묻는다 — 조건이 상세를 다시 불러오는 화면(13c 검토 V3)", async () => {
    const h = harness(async (call) => call("setCond", [{ maru: "CHK_CD1" }]), { touched: true });
    await runScreenCode("x", h.deps);
    expect(h.deps.confirm).toHaveBeenCalledWith("입력 폼에 저장하지 않은 값이 있으면 사라질 수 있습니다. 계속할까요?", expect.anything());
    const no = harness(async (call) => call("setCond", [{ maru: "CHK_CD1" }]), { touched: true, confirm: false });
    const r = await runScreenCode("x", no.deps);
    expect(no.session.setCond).not.toHaveBeenCalled();
    expect(r.content).toContain("사용자 거절");
  });

  it("reset_head_skips_untouched_records: 머리 [초기화] 카드는 고치지 않은 열린 건을 싣지 않는다 — 고친 건만(13h H3b, b3)", async () => {
    const menu: ScreenDescription = {
      ...detail,
      forms: [{ gridId: "form#2", title: "상세 정보", key: "입력", canNew: false, fields: [{ key: "id", label: "메뉴 ID", editable: false, value: "sampleMenu", type: "text" }] }],
    };
    const reset = { ...button("초기화", "confirm"), action: "cancel" };
    const h = harness(async (call) => call("press", ["초기화"]), { describe: menu, buttons: [reset] });
    h.deps.screenTitle = () => "메뉴 관리";
    await runScreenCode("x", h.deps);
    expect(confirmText(h)).toBe("메뉴 관리 › [초기화]");
    // 고친 건은 사라질 수 있어 싣는다.
    const edited: ScreenDescription = { ...menu, forms: [{ ...menu.forms[0], edited: true }] };
    const t = harness(async (call) => call("press", ["초기화"]), { describe: edited, buttons: [reset] });
    t.deps.screenTitle = () => "메뉴 관리";
    await runScreenCode("x", t.deps);
    expect(confirmText(t)).toBe("메뉴 관리 › [초기화]\n- 입력 폼 「상세 정보」\n· 메뉴 ID: sampleMenu");
    // 이름이 불러오기·되돌리기가 아닌 단추(action 만 cancel)는 열린 건을 그대로 싣는다 — 건에 일할 수 있다.
    const cancelOrder = { ...button("주문 취소", "confirm"), action: "cancel" };
    const c = harness(async (call) => call("press", ["주문 취소"]), { describe: menu, buttons: [cancelOrder] });
    c.deps.screenTitle = () => "메뉴 관리";
    await runScreenCode("x", c.deps);
    expect(confirmText(c)).toBe("메뉴 관리 › [주문 취소]\n- 입력 폼 「상세 정보」\n· 메뉴 ID: sampleMenu");
  });

  it("confirm_new_word_head_keeps_record: 화면이 확인으로 정한 머리 「… 등록」 단추는 열린 건을 그대로 싣는다(13h H3b 보강)", async () => {
    const d: ScreenDescription = {
      ...detail,
      forms: [{ gridId: "form", title: "상세 정보", key: "입력", canNew: false, fields: [{ key: "no", label: "결재 번호", editable: false, value: "A-01", type: "text" }] }],
    };
    const h = harness(async (call) => call("press", ["결재 등록"]), { describe: d, buttons: [button("결재 등록", "confirm")] });
    h.deps.screenTitle = () => "결재";
    await runScreenCode("x", h.deps);
    expect(confirmText(h)).toBe("결재 › [결재 등록]\n- 입력 폼 「상세 정보」\n· 결재 번호: A-01");
  });

  it("header_press_skips_list_tools_and_empty_auto_forms: 머리 단추도 목록 머리 도구 칸과 값 없는 자동 폼은 싣지 않는다(#17·#35)", async () => {
    const menu: ScreenDescription = {
      ...detail,
      forms: [
        // 목록 머리의 「놓인 것도 보기」 — 목록 도구라 [저장] 이 쓰지 않는다.
        { gridId: "form", title: "놓지 않은 것", key: "입력", canNew: false, toolbar: true, fields: [{ key: "show", label: "놓인 것도 보기", editable: true, value: "N", type: "select", options: [{ value: "Y", label: "예" }, { value: "N", label: "아니요" }] }] },
        // 고르고 [넣기] 한 뒤 빈 고르기 칸.
        { gridId: "form#2", title: "팀 표준 역할 그룹", key: "입력", canNew: false, fields: [{ key: "pick", label: "그룹 고르기", editable: true, value: "", type: "select" }] },
        // 고친 상세 폼 — 머리 [저장] 은 고친 폼만 싣는다(13g A4).
        { gridId: "form#3", title: "상세 정보", key: "입력", canNew: false, edited: true, fields: [{ key: "parent", label: "상위 폴더", editable: true, value: "dma", type: "text" }] },
      ],
    };
    const h = harness(async (call) => call("press", ["저장"]), { describe: menu, buttons: [button("저장", "confirm")] });
    h.deps.screenTitle = () => "메뉴 관리";
    await runScreenCode("x", h.deps);
    expect(confirmText(h)).toBe("메뉴 관리 › [저장]\n- 입력 폼 「상세 정보」\n· 상위 폴더: dma");
    // 사람이 그 체크를 눌러 고친 것으로 잡혀도 목록 도구는 [저장] 이 쓰지 않는다.
    const touched: ScreenDescription = { ...menu, forms: menu.forms.map((f) => (f.toolbar ? { ...f, edited: true } : f)) };
    const t = harness(async (call) => call("press", ["저장"]), { describe: touched, buttons: [button("저장", "confirm")] });
    t.deps.screenTitle = () => "메뉴 관리";
    await runScreenCode("x", t.deps);
    expect(confirmText(t)).toBe("메뉴 관리 › [저장]\n- 입력 폼 「상세 정보」\n· 상위 폴더: dma");
    // 자리 있는 단추가 같은 자리 폼이 없어 고친 폼만 실을 때도 같다.
    const placed = harness(async (call) => call("press", ["저장"]), { describe: touched, buttons: [button("저장", "confirm", "메뉴 목록")] });
    placed.deps.screenTitle = () => "메뉴 관리";
    await runScreenCode("x", placed.deps);
    expect(confirmText(placed)).toBe("메뉴 관리 › 메뉴 목록 › [저장]\n- 상위 폴더: dma");
  });

  it("header_save_skips_untouched_records: 목록 변경을 싣는 머리 [저장] 은 고치지도 AI 가 넣지도 않은 열린 건을 싣지 않는다 — 목록 변경이 없거나 [삭제] 면 그대로 싣는다(13g A4, #14)", async () => {
    const forms: ScreenDescription = {
      ...detail,
      forms: [
        { gridId: "form", title: "상세 정보", key: "M1", canNew: false, fields: [{ key: "nm", label: "메뉴명", editable: true, value: "버전 확정", type: "text" }] },
        { gridId: "form#2", title: "폴더", key: "F1", canNew: false, fields: [{ key: "fn", label: "폴더명", editable: true, value: "마스터코드", type: "text" }] },
        { gridId: "form#3", title: "메모", key: "N1", canNew: false, fields: [{ key: "t", label: "글", editable: true, value: "밤 작업", type: "text" }] },
      ],
    };
    const withList: ScreenDescription = { ...forms, grids: [{ gridId: "menuList", title: "메뉴 목록", rowKey: "ID", rowCount: 1, columns: [{ key: "ID", label: "메뉴 ID", editable: false }], canFill: true, canReorder: false }] };
    const press = async (label: string, listChanged = false) => {
      const h = harness(async (call) => call("press", [label]), { describe: listChanged ? withList : forms, buttons: [button(label, "confirm")], around: ["form#3"] });
      h.deps.screenTitle = () => "메뉴 관리";
      h.deps.aiFilled?.set("t1", new Set(["form#2|F1|fn"]));
      if (listChanged) {
        h.session.gridChanges.mockReturnValue({ cellRows: 0, inserted: 0, updated: 1, deleted: 0, hidden: 0 });
        h.session.rows.mockImplementation(async () => ({ rows: [{ ID: "m1", __status: "updated" }], hidden: 0, limited: false }));
      }
      await runScreenCode("x", h.deps);
      return confirmText(h);
    };
    // 목록 변경이 있으면 AI 가 넣은 폼과 단추를 품은 자리의 폼만 싣는다.
    expect(await press("저장", true)).toBe("메뉴 관리 › [저장]\n- 입력 폼 「폴더」 (건 F1)\n· 폴더명: 마스터코드 ●\n- 입력 폼 「메모」 (건 N1)\n· 글: 밤 작업\n- 목록 「메뉴 목록」 바뀐 행 1개\n· m1 (바뀜)");
    // 목록 변경이 없는 [저장] 은 열린 건을 저장할 수 있다 — 사람이 [상세에 적용] 으로 채운 폼처럼 표시가 없는 폼도 싣는다(빠뜨리지 않는다).
    expect(await press("저장")).toBe("메뉴 관리 › [저장]\n- 입력 폼 「상세 정보」 (건 M1)\n· 메뉴명: 버전 확정\n- 입력 폼 「폴더」 (건 F1)\n· 폴더명: 마스터코드 ●\n- 입력 폼 「메모」 (건 N1)\n· 글: 밤 작업");
    expect(await press("삭제")).toBe("메뉴 관리 › [삭제]\n- 입력 폼 「상세 정보」 (건 M1)\n· 메뉴명: 버전 확정\n- 입력 폼 「폴더」 (건 F1)\n· 폴더명: 마스터코드 ●\n- 입력 폼 「메모」 (건 N1)\n· 글: 밤 작업");
  });

  it("body_press_without_place_lists_touched_only: 자리 없는 본문 단추(셔틀)는 넓히지 않는다 — 고친 폼만(#34)", async () => {
    const role: ScreenDescription = {
      ...detail,
      forms: [{ gridId: "form", title: "전체 역할", key: "입력", canNew: false, fields: [{ key: "f", label: "ROLE_ID 거르기", editable: true, value: "LOG", type: "text" }] }],
    };
    const shuttle: ScreenAction = { ...button("선택 역할 빼기", "confirm"), source: "body" };
    const h = harness(async (call) => call("press", ["선택 역할 빼기"]), { describe: role, buttons: [shuttle] });
    h.deps.screenTitle = () => "역할 그룹 관리";
    await runScreenCode("x", h.deps);
    expect(confirmText(h)).toBe("역할 그룹 관리 › [선택 역할 빼기]");
  });

  it("body_press_pairs_form_by_box: 제목 없는 내용 패널의 본문 단추는 같은 패널의 폼을 건 이름과 함께 싣는다(13d 수정 1회 X2)", async () => {
    const job: ScreenDescription = {
      ...detail,
      forms: [
        { gridId: "form", title: "입력", key: "입력", canNew: false, fields: [{ key: "id", label: "작업 ID", editable: false, value: "JOB_A", type: "text" }, { key: "nm", label: "작업명", editable: true, value: "밤 정산", type: "text" }] },
        { gridId: "form#2", title: "작업 목록", key: "입력", canNew: false, fields: [{ key: "q", label: "검색", editable: true, value: "정산", type: "text" }] },
      ],
    };
    const del: ScreenAction = { ...button("삭제", "confirm"), source: "body" };
    const h = harness(async (call) => call("press", ["삭제"]), { describe: job, buttons: [del], around: ["form"] });
    h.deps.screenTitle = () => "작업 일정";
    await runScreenCode("x", h.deps);
    expect(confirmText(h)).toBe("작업 일정 › [삭제]\n- 입력 폼 「입력」\n· 작업 ID: JOB_A\n· 작업명: 밤 정산");
  });

  it("header_press_keeps_all_records_with_box_form: 머리 단추가 화면 바탕 폼 안에 있어도 다른 패널의 열린 건을 빼지 않는다(13d 수정 2회 Y1)", async () => {
    const page: ScreenDescription = {
      ...detail,
      forms: [
        { gridId: "form", title: "입력", key: "입력", canNew: false, fields: [{ key: "memo", label: "메모", editable: true, value: "밤 작업", type: "text" }] },
        { gridId: "form#2", title: "작업 상세", key: "JOB_A", canNew: false, fields: [{ key: "nm", label: "작업명", editable: true, value: "밤 정산", type: "text" }] },
      ],
    };
    // 패널 없는 폼의 자리는 화면 바탕(.page-layout)이라 머리 [삭제] 도 그 안에 있다.
    const h = harness(async (call) => call("press", ["삭제"]), { describe: page, buttons: [button("삭제", "confirm")], around: ["form"] });
    h.deps.screenTitle = () => "작업 일정";
    await runScreenCode("x", h.deps);
    expect(confirmText(h)).toBe("작업 일정 › [삭제]\n- 입력 폼 「입력」\n· 메모: 밤 작업\n- 입력 폼 「작업 상세」 (건 JOB_A)\n· 작업명: 밤 정산");
  });

  describe("목록 변경", () => {
    const list: ScreenDescription = {
      ...detail,
      forms: [],
      grids: [{ gridId: "main", title: "컬럼 상세", rowKey: "id", rowCount: 2, columns: [{ key: "st", label: "상태", editable: true, options: [{ value: "Y", label: "사용" }] }], canFill: true, canReorder: false }],
    };
    const changes = (c: Partial<ScreenGridChanges>): ScreenGridChanges => ({ cellRows: 0, inserted: 0, updated: 0, deleted: 0, hidden: 0, ...c });
    const card = async (c: ScreenGridChanges | null, rows: Record<string, unknown>[] | Error, marks: string[] = []) => {
      const h = harness(async (call) => call("press", ["저장"]), { describe: list });
      h.deps.aiFilled?.set("t1", new Set(marks));
      h.session.gridChanges.mockReturnValue(c);
      h.session.rows.mockImplementation(async () => {
        if (rows instanceof Error) throw rows;
        return { rows, hidden: 0, limited: false };
      });
      await runScreenCode("x", h.deps);
      return { h, text: confirmText(h) };
    };

    it("고친 칸을 선택지 이름으로 싣고, AI 가 넣은 행의 칸에만 ● 를 붙인다", async () => {
      const { h, text } = await card(changes({ cellRows: 2, updated: 2 }), [{ id: "1", st: "Y", __edited: ["st"] }, { id: "2", st: "N", __edited: ["st"] }, { id: "3", st: "x" }], ["main|1|st"]);
      expect(h.session.rows).toHaveBeenCalledWith("main");
      expect(text).toBe("컬럼 사전 › 컬럼 상세 › [저장]\n- 목록 「컬럼 상세」 바뀐 행 2개\n· 1 상태: 사용 ●\n· 2 상태: N");
    });

    it("card_moved_row_names_menu: 폴더를 옮긴 행은 메뉴명으로 부르고 바뀐 칸을 「이전 → 새」 로 싣는다 — 상세 폼은 싣지 않는다(13g A4·13h H3a, #14)", async () => {
      const cols = [{ key: "MENU_SEQ", label: "순서", editable: false }, { key: "MENU_ID", label: "메뉴 ID", editable: false }, { key: "MENU_NM", label: "메뉴명", editable: true }, { key: "PARENT_MENU_ID", label: "상위 폴더", editable: true }];
      const menu: ScreenDescription = {
        ...detail,
        forms: [{ gridId: "form", title: "상세 정보", key: "입력", canNew: false, fields: [{ key: "nm", label: "메뉴명", editable: true, value: "버전 확정", type: "text" }] }],
        grids: [{ gridId: "menuList", title: "메뉴 목록", rowKey: "__rowId", rowCount: 3, columns: cols, canFill: true, canReorder: true }],
      };
      const h = harness(async (call) => call("press", ["저장"]), { describe: menu, buttons: [button("저장", "confirm")] });
      h.deps.screenTitle = () => "메뉴 관리";
      h.session.gridChanges.mockReturnValue(changes({ updated: 2 }));
      h.session.rows.mockImplementation(async () => ({
        rows: [
          { __key: "r-25-a", __rowId: "r-25-a", MENU_SEQ: "00000010", MENU_ID: "cacheMng", MENU_NM: "캐시 관리", PARENT_MENU_ID: "csa", __status: "updated", __edited: ["MENU_SEQ"], __was: { MENU_SEQ: "00000020" } },
          { __key: "r-26-b", __rowId: "r-26-b", MENU_SEQ: "00000015", MENU_ID: "sampleMng", MENU_NM: "샘플", PARENT_MENU_ID: "dma", __status: "updated", __edited: ["MENU_SEQ", "PARENT_MENU_ID"], __was: { MENU_SEQ: "00000070", PARENT_MENU_ID: "csa" } },
          { __key: "r-27-c", __rowId: "r-27-c", MENU_SEQ: "00000030", MENU_ID: "other", MENU_NM: "그대로", PARENT_MENU_ID: "csa" },
        ],
        hidden: 0,
        limited: false,
      }));
      await runScreenCode("x", h.deps);
      expect(confirmText(h)).toBe("메뉴 관리 › [저장]\n- 목록 「메뉴 목록」 바뀐 행 2개\n· 캐시 관리 · cacheMng 순서: 00000020 → 00000010\n· 샘플 · sampleMng 순서: 00000070 → 00000015\n· 샘플 · sampleMng 상위 폴더: csa → dma");
    });

    it("card_shows_deleted_only: 지움 표시만 있는 목록도 싣는다", async () => {
      const { text } = await card(changes({ deleted: 2 }), [{ id: "1", st: "Y" }]);
      expect(text).toBe("컬럼 사전 › 컬럼 상세 › [저장]\n- 목록 「컬럼 상세」 삭제 2행");
    });

    it("card_shows_inserted_empty_row: 빈 행을 추가만 해도 싣는다", async () => {
      const { text } = await card(changes({ inserted: 1 }), [{ id: "", st: "" }]);
      expect(text).toBe("컬럼 사전 › 컬럼 상세 › [저장]\n- 목록 「컬럼 상세」 추가 1행");
    });

    it("card_counts_filtered_hidden: 걸러져 숨은 행의 변경도 센다", async () => {
      const { text } = await card(changes({ cellRows: 2, updated: 2, hidden: 1 }), [{ id: "1", st: "Y", __edited: ["st"] }]);
      expect(text).toBe("컬럼 사전 › 컬럼 상세 › [저장]\n- 목록 「컬럼 상세」 바뀐 행 2개 (걸러 숨은 행 1개 포함)\n· 1 상태: 사용");
    });

    it("card_rows_failure_line: 행을 읽지 못하면 빼지 않고 알린다. 변경이 없는 목록은 싣지 않는다", async () => {
      const { text } = await card(changes({ updated: 1 }), new Error("조회 중"));
      expect(text).toBe("컬럼 사전 › 컬럼 상세 › [저장]\n- 목록 「컬럼 상세」: 바뀐 내용을 읽지 못함");
      const none = await card(changes({}), new Error("조회 중"));
      expect(none.text).toBe("컬럼 사전 › 컬럼 상세 › [저장]");
      expect(none.h.session.rows).not.toHaveBeenCalled();
    });

    it("card_edit_temp_key_readable_name: 키가 아직 없는 새 행(__key)은 첫 보이는 글 열 값으로 부르고 ● 는 행 키로 본다", async () => {
      const named: ScreenDescription = { ...list, grids: [{ ...list.grids[0], columns: [{ key: "nm", label: "이름", editable: true }, ...list.grids[0].columns] }] };
      const h = harness(async (call) => call("press", ["저장"]), { describe: named });
      h.deps.aiFilled?.set("t1", new Set(["main|tmp-1|st"]));
      h.session.gridChanges.mockReturnValue(changes({ inserted: 1, cellRows: 1 }));
      h.session.rows.mockResolvedValue({ rows: [{ __key: "tmp-1", id: "", nm: "설비", st: "Y", __edited: ["st"] }], hidden: 0, limited: false });
      await runScreenCode("x", h.deps);
      expect(confirmText(h)).toBe("컬럼 사전 › 컬럼 상세 › [저장]\n- 목록 「컬럼 상세」 추가 1행\n· 설비 상태: 사용 ●");
    });

    it("card_lists_row_status_by_name: 칸은 그대로인 추가·지운 행도 행 이름으로 싣는다(사용자 권한 일괄 등록 셔틀)", async () => {
      const cols = ["USER_ID", "USER_EMP_NO", "USER_NM", "DEPT_NM"].map((key) => ({ key, label: key, editable: false }));
      const target: ScreenDescription = { ...list, grids: [{ gridId: "copyTargetUser", title: "권한 복사 받을 대상자", rowKey: "__rowId", rowCount: 3, columns: cols, canFill: false, canReorder: false }] };
      const h = harness(async (call) => call("press", ["저장"]), { describe: target, buttons: [button("저장", "confirm")] });
      h.deps.screenTitle = () => "사용자 권한 일괄 등록";
      h.session.gridChanges.mockReturnValue(changes({ inserted: 2, deleted: 1 }));
      h.session.rows.mockResolvedValue({
        rows: [
          { __rowId: "ut-0-U0003", USER_ID: "U0003", USER_NM: "김철수", __status: "inserted" },
          { __rowId: "ut-1-U0004", USER_ID: "U0004", USER_NM: "이영희", __status: "inserted" },
          { __rowId: "ut-2-U0005", USER_ID: "U0005", USER_NM: "박민수", __status: "deleted" },
        ],
        hidden: 0,
        limited: false,
      });
      await runScreenCode("x", h.deps);
      expect(confirmText(h)).toBe("사용자 권한 일괄 등록 › [저장]\n- 목록 「권한 복사 받을 대상자」 추가 2행 · 삭제 1행\n· 김철수 · U0003 (추가)\n· 이영희 · U0004 (추가)\n· 박민수 · U0005 (삭제)");
    });

    it("dialog_save_card_lists_dialog_grid: 창 안 [저장] 카드는 그 창 목록(place = 창 제목)의 고친 칸만 싣는다 — 뒤 화면 목록은 싣지 않는다(13f-C #16)", async () => {
      const cols = [{ key: "MENU_NM", label: "메뉴명", editable: true }];
      const twoGrids: ScreenDescription = {
        ...list,
        grids: [
          { gridId: "main", title: "메뉴 목록", rowKey: "id", rowCount: 2, columns: cols, canFill: false, canReorder: false },
          { gridId: "modal-menuField", title: "메뉴 필드 목록", place: "메뉴 필드 관리", rowKey: "rid", rowCount: 3, columns: cols, canFill: true, canReorder: false },
        ],
      };
      const h = harness(async (call) => call("press", ["저장"]), { describe: twoGrids, buttons: [{ ...button("저장", "confirm", "메뉴 필드 관리"), source: "body" }] });
      h.deps.screenTitle = () => "메뉴 관리";
      h.deps.aiFilled?.set("t1", new Set(["modal-menuField|tmp-1|MENU_NM"]));
      h.session.gridChanges.mockImplementation((id: unknown) => (id === "main" ? changes({ updated: 1, cellRows: 1 }) : changes({ inserted: 1, cellRows: 1 })));
      h.session.rows.mockImplementation(async (id: unknown) => ({
        rows: id === "main" ? [{ id: "1", MENU_NM: "생산", __edited: ["MENU_NM"] }] : [{ __key: "tmp-1", rid: "", MENU_NM: "품질", __status: "inserted", __edited: ["MENU_NM"] }],
        hidden: 0,
        limited: false,
      }));
      await runScreenCode("x", h.deps);
      expect(confirmText(h)).toBe("메뉴 관리 › 메뉴 필드 관리 › [저장]\n- 목록 「메뉴 필드 목록」 추가 1행\n· 품질 메뉴명: 품질 ●");
    });

    it("변경 수를 셀 수 없는 목록은 고친 칸이 있는 행만 센다", async () => {
      const { text } = await card(null, [{ id: "1", st: "Y", __edited: ["st"] }, { id: "2", st: "x" }]);
      expect(text).toBe("컬럼 사전 › 컬럼 상세 › [저장]\n- 목록 「컬럼 상세」 바뀐 행 1개\n· 1 상태: 사용");
    });
  });

  describe("체크된 행", () => {
    const grid = (gridId: string, title: string, over: Partial<ScreenDescription["grids"][number]> = {}) => ({
      gridId, title, rowKey: "id", rowCount: 3, columns: [], canFill: false, canReorder: false, checkable: true as const, ...over,
    });
    const shuttle: ScreenDescription = { ...detail, forms: [], grids: [grid("from", "전체 사용자"), grid("to", "대상자"), grid("log", "기록", { checkable: undefined })] };
    const card = async (rowsOf: Record<string, Record<string, unknown>[]>, b = button("선택 사용자를 대상자로 넣기", "confirm"), describe = shuttle) => {
      const h = harness(async (call) => call("press", [b.label]), { describe, buttons: [b] });
      // 저장 전 변경은 없다 — 체크 줄만 본다.
      h.session.gridChanges.mockReturnValue({ cellRows: 0, inserted: 0, updated: 0, deleted: 0, hidden: 0 });
      h.session.rows.mockImplementation(async (id: unknown) => ({ rows: rowsOf[String(id)] ?? [], hidden: 0, limited: false }));
      await runScreenCode("x", h.deps);
      return { h, text: confirmText(h) };
    };

    it("card_lists_checked_rows: 자리 없는 단추는 체크 칸이 있는 목록 전부에서 남은 체크를 싣는다", async () => {
      const { h, text } = await card({ from: [{ id: "U0001", __checked: true }, { id: "U0002" }, { id: "U0003", __checked: true }], to: [{ id: "U0009" }], log: [{ id: "L1", __checked: true }] });
      expect(text).toBe("컬럼 사전 › [선택 사용자를 대상자로 넣기]\n- 체크된 행 (전체 사용자) 2개: U0001, U0003");
      // 체크 칸이 없는 목록은 읽지 않는다.
      expect(h.session.rows).not.toHaveBeenCalledWith("log");
    });

    it("card_no_checked_no_line: 체크가 없으면 줄을 싣지 않는다", async () => {
      const { text } = await card({ from: [{ id: "U0001" }], to: [] });
      expect(text).toBe("컬럼 사전 › [선택 사용자를 대상자로 넣기]");
    });

    it("card_checked_same_place_caps_names: 같은 자리의 목록만 보고, 이름은 5개까지 싣고 숨은 체크도 센다", async () => {
      const many = Array.from({ length: 7 }, (_, i) => ({ id: `U000${i + 1}`, __checked: true }));
      const describe: ScreenDescription = { ...shuttle, grids: [grid("from", "전체 사용자"), grid("to", "대상자", { checkedHidden: 2 })] };
      const { text } = await card({ from: [{ id: "A", __checked: true }], to: many }, button("삭제", "confirm", "대상자"), describe);
      expect(text).toBe("컬럼 사전 › 대상자 › [삭제]\n- 체크된 행 (대상자) 9개: U0001, U0002, U0003, U0004, U0005 외 4개 (걸러 숨은 행 2개 포함)");
    });

    it("card_synthetic_key_readable_name: 만든 행 키(__rowId)인 목록은 첫 보이는 글 열 값으로 행을 부른다", async () => {
      const cols = [{ key: "USER_ID", label: "사용자ID", editable: false }, { key: "USER_NM", label: "사용자명", editable: false }];
      const describe: ScreenDescription = { ...shuttle, grids: [grid("from", "전체 사용자", { rowKey: "__rowId", columns: cols })] };
      const { text } = await card({ from: [{ __rowId: "uf-3-U0003", USER_ID: "U0003", USER_NM: "김철수", __checked: true }, { __rowId: "uf-4-U0004", USER_ID: "", USER_NM: "이영희", __checked: true }] }, undefined, describe);
      expect(text).toBe("컬럼 사전 › [선택 사용자를 대상자로 넣기]\n- 체크된 행 (전체 사용자) 2개: 김철수 · U0003, 이영희");
    });

    it("card_checked_unreadable: 행을 읽지 못한 목록은 빼지 않고 알린다", async () => {
      const h = harness(async (call) => call("press", ["저장"]), { describe: { ...shuttle, grids: [grid("from", "전체 사용자")] }, buttons: [button("저장", "confirm")] });
      h.session.gridChanges.mockReturnValue({ cellRows: 0, inserted: 0, updated: 0, deleted: 0, hidden: 0 });
      h.session.rows.mockRejectedValue(new Error("조회 중"));
      await runScreenCode("x", h.deps);
      expect(confirmText(h)).toBe("컬럼 사전 › [저장]\n- 체크된 행 (전체 사용자): 읽지 못함");
    });
  });

  describe("고른 행에 일하는 단추(13i)", () => {
    const cols = [
      { key: "MENU_ID", label: "메뉴 ID", editable: false },
      { key: "MENU_NM", label: "메뉴명", editable: false },
    ];
    const menu: ScreenDescription = {
      ...detail,
      forms: [],
      grids: [{ gridId: "list", title: "메뉴 목록", rowKey: "__rowId", rowCount: 3, columns: cols, canFill: false, canReorder: false, checkable: true }],
    };
    const del = { ...button("행삭제", "confirm", "메뉴 목록"), target: "selected" as const };
    const rowA = { __key: "r-1-A", __rowId: "r-1-A", MENU_ID: "A", MENU_NM: "메뉴 A" };
    const rowB = { __key: "r-2-B", __rowId: "r-2-B", MENU_ID: "B", MENU_NM: "메뉴 B" };
    const target = (row: Record<string, unknown>) => ({ gridId: "list", title: "메뉴 목록", rowKey: String(row.__key), row });
    const setup = (rows: Record<string, unknown>[]) => {
      const h = harness(async (call) => call("press", ["행삭제"]), { describe: menu, buttons: [del] });
      h.deps.screenTitle = () => "메뉴 관리";
      h.session.gridChanges.mockReturnValue({ cellRows: 0, inserted: 0, updated: 0, deleted: 0, hidden: 0 });
      h.session.rows.mockImplementation(async () => ({ rows, hidden: 0, limited: false }));
      return h;
    };

    it("card_names_selected_row: 카드는 고른 행을 싣고 체크된 행은 싣지 않는다", async () => {
      const h = setup([{ ...rowA }, { ...rowB, __checked: true }]);
      h.session.pressTarget.mockReturnValue(target(rowA));
      await runScreenCode("x", h.deps);
      expect(confirmText(h)).toBe("메뉴 관리 › 메뉴 목록 › [행삭제]\n- 고른 행 (메뉴 목록): 메뉴 A · A");
      expect(h.session.pressButton).toHaveBeenCalledTimes(1);
    });

    it("refused_no_card: 고른 행이 없거나 체크와 어긋나 세션이 거절하면 카드를 띄우지 않고 누르지 않는다", async () => {
      const h = setup([{ ...rowA, __checked: true }, { ...rowB }]);
      h.session.findButton.mockImplementation(() => {
        throw new Error("체크한 행과 고른 행이 다릅니다 — openRow 로 [행삭제] 가 일할 행을 고르고, 다른 행 체크는 checkRows(…, false) 로 푸세요.");
      });
      const r = await runScreenCode("x", h.deps);
      expect(r.error).toBe(true);
      expect(r.content).toContain("체크한 행과 고른 행이 다릅니다 — openRow 로 [행삭제] 가 일할 행을 고르고, 다른 행 체크는 checkRows(…, false) 로 푸세요.");
      expect(h.deps.confirm).not.toHaveBeenCalled();
      expect(h.session.pressButton).not.toHaveBeenCalled();
    });

    it("target_row_result_note: 누른 뒤 고른 행이 지움 표시되거나 빠졌으면 결과에 알린다. 바뀌지 않았으면 알리지 않는다(I2)", async () => {
      for (const [after, want] of [
        [[{ ...rowA, __status: "deleted", __deleted: true }, rowB], "[행삭제] 뒤 고른 행 「메뉴 A · A」 에 지움 표시가 붙었습니다(rows() 의 __deleted). 저장 전이라 목록에 남아 있습니다."],
        [[rowB], "[행삭제] 뒤 고른 행 「메뉴 A · A」 이 목록에서 빠졌습니다(저장 전)."],
        [[rowA, rowB], null],
      ] as const) {
        const h = setup([rowA, rowB]);
        h.session.pressTarget.mockReturnValue(target(rowA));
        h.session.pressButton.mockImplementation(async () => {
          h.session.rows.mockImplementation(async () => ({ rows: after.map((r) => ({ ...r })), hidden: 0, limited: false }));
          return { pressed: true, messages: [], waited: 30, forms: [], grids: [] };
        });
        const r = await runScreenCode("x", h.deps);
        if (want) expect(r.content).toContain(want);
        else expect(r.content).not.toContain("고른 행 「");
      }
    });

    it("selection_changed_during_recheck: [계속] 뒤 다시 만든 카드는 같아도, 그 사이(행 읽기 await) 고른 행이 바뀌면 누르지 않는다(고침 1회 #1)", async () => {
      const h = setup([rowA, rowB]);
      let sel: Record<string, unknown> = rowA;
      let confirmed = false;
      h.session.pressTarget.mockImplementation(() => target(sel));
      (h.deps.confirm as ReturnType<typeof vi.fn>).mockImplementation(async () => ((confirmed = true), true));
      // [계속] 뒤 카드를 다시 만들며 행을 읽는 사이 사람이 다른 행을 고른다.
      h.session.rows.mockImplementation(async () => {
        if (confirmed) sel = rowB;
        return { rows: [rowA, rowB], hidden: 0, limited: false };
      });
      const r = await runScreenCode("x", h.deps);
      expect(confirmText(h)).toContain("- 고른 행 (메뉴 목록): 메뉴 A · A");
      expect(r.error).toBe(true);
      expect(r.content).toContain("확인 뒤 고른 행이 바뀌어 누르지 않았습니다");
      expect(h.session.pressButton).not.toHaveBeenCalled();
    });

    it("card_row_state_and_key: 이름이 같은 행(원본·[행복사] 사본)은 키를 붙이고, 새 행은 (신규) 를 붙인다(고침 1회 #1)", async () => {
      const copy = { __key: "__new_1", __rowId: "__new_1", MENU_ID: "A", MENU_NM: "메뉴 A", __status: "inserted" };
      for (const [row, want] of [
        [copy, "- 고른 행 (메뉴 목록): 메뉴 A · A (신규) [키 __new_1]"],
        [rowA, "- 고른 행 (메뉴 목록): 메뉴 A · A [키 r-1-A]"],
        [rowB, "- 고른 행 (메뉴 목록): 메뉴 B · B"],
      ] as const) {
        const h = setup([rowA, rowB, copy]);
        h.session.pressTarget.mockReturnValue(target(row));
        await runScreenCode("x", h.deps);
        expect(confirmText(h).split("\n")[1]).toBe(want);
      }
    });

    it("original_to_copy_after_card: 카드는 원본인데 [계속] 사이 사본을 고르면 누르지 않는다(고침 1회 #1)", async () => {
      const copy = { __key: "__new_1", __rowId: "__new_1", MENU_ID: "A", MENU_NM: "메뉴 A", __status: "inserted" };
      const h = setup([rowA, rowB, copy]);
      h.session.pressTarget.mockReturnValueOnce(target(rowA)).mockReturnValue(target(copy));
      const r = await runScreenCode("x", h.deps);
      expect(r.error).toBe(true);
      expect(h.session.pressButton).not.toHaveBeenCalled();
    });

    it("press_target_throws_in_card: findButton 은 됐지만 카드를 만들 때 pressTarget 이 던지면 카드도 누름도 없다(고침 1회 #5)", async () => {
      const h = setup([rowA, rowB]);
      h.session.pressTarget.mockImplementation(() => {
        throw new Error("[행삭제] 는 목록에서 고른(연) 행에 일합니다.");
      });
      const r = await runScreenCode("x", h.deps);
      expect(r.error).toBe(true);
      expect(r.content).toContain("[행삭제] 는 목록에서 고른(연) 행에 일합니다.");
      expect(h.deps.confirm).not.toHaveBeenCalled();
      expect(h.session.pressButton).not.toHaveBeenCalled();
    });

    it("press_target_throws_before_press: [계속] 과 다시 만든 카드 뒤, 누르기 바로 앞 pressTarget 이 던지면 누르지 않는다(고침 1회 #5)", async () => {
      const h = setup([rowA, rowB]);
      const mismatch = "체크한 행과 고른 행이 다릅니다 — openRow 로 [행삭제] 가 일할 행을 고르고, 다른 행 체크는 checkRows(…, false) 로 푸세요.";
      h.session.pressTarget
        .mockReturnValueOnce(target(rowA))
        .mockReturnValueOnce(target(rowA))
        .mockImplementation(() => {
          throw new Error(mismatch);
        });
      const r = await runScreenCode("x", h.deps);
      expect(h.deps.confirm).toHaveBeenCalledTimes(1);
      expect(h.session.pressTarget).toHaveBeenCalledTimes(3);
      expect(r.error).toBe(true);
      expect(r.content).toContain(mismatch);
      expect(h.session.pressButton).not.toHaveBeenCalled();
    });

    it("press_target_throws_direct_copy: 카드 없이 바로 누르는 [행복사] 도 누르기 앞 pressTarget 이 던지면 누르지 않는다(고침 1회 #5)", async () => {
      const copyBtn = { ...button("행복사", "direct", "메뉴 목록"), target: "selected" as const, startsNew: true };
      const h = harness(async (call) => call("press", ["행복사"]), { describe: menu, buttons: [copyBtn] });
      h.session.pressTarget.mockImplementation(() => {
        throw new Error("[행복사] 는 목록에서 고른(연) 행에 일합니다.");
      });
      const r = await runScreenCode("x", h.deps);
      expect(r.error).toBe(true);
      expect(h.deps.confirm).not.toHaveBeenCalled();
      expect(h.session.pressButton).not.toHaveBeenCalled();
    });

    it("selection_changed_after_card: 카드를 보는 사이 고른 행이 바뀌면 누르지 않는다", async () => {
      const h = setup([{ ...rowA }, { ...rowB }]);
      h.session.pressTarget.mockReturnValueOnce(target(rowA)).mockReturnValue(target(rowB));
      const r = await runScreenCode("x", h.deps);
      expect(confirmText(h)).toContain("- 고른 행 (메뉴 목록): 메뉴 A · A");
      expect(r.content).toContain("확인 뒤 화면이 바뀌어 누르지 않았습니다");
      expect(h.session.pressButton).not.toHaveBeenCalled();
    });
  });

  it("다른 건을 열면(newForm·openRow·selectNode) 그 탭의 ● 표시를 지운다", async () => {
    for (const [name, args] of [["newForm", ["추가"]], ["openRow", ["main", "1"]], ["selectNode", ["menuTree", "A"]]] as const) {
      const h = harness(async (call) => call(name, [...args]));
      h.deps.aiFilled?.set("t1", new Set(["form|logical"]));
      h.deps.aiFilled?.set("t2", new Set(["form|logical"]));
      await runScreenCode("x", h.deps);
      expect(h.deps.aiFilled?.has("t1")).toBe(false);
      expect(h.deps.aiFilled?.has("t2")).toBe(true);
    }
  });

  it("press_confirm_no_refuses: [아니요] 면 누르지 않는다", async () => {
    const h = harness(async (call) => call("press", ["저장"]), { confirm: false });
    const r = await runScreenCode("x", h.deps);
    expect(h.session.pressButton).not.toHaveBeenCalled();
    expect(r).toMatchObject({ error: true, content: expect.stringContaining("사용자 거절") });
    expect(r.content).toContain("[아니요]를 눌렀습니다");
    expect(h.deps.onPressed).not.toHaveBeenCalled();
  });

  it("press_refuses_after_tab_change: 카드를 보는 사이 탭이 바뀌거나 대상 탭이 가려지면 누르지 않는다", async () => {
    const h = harness(async (call) => call("press", ["저장"]));
    h.deps.confirm = vi.fn(async () => ((h.h.tab = "t2"), true));
    const r = await runScreenCode("x", h.deps);
    expect(h.session.pressButton).not.toHaveBeenCalled();
    expect(r.content).toContain("화면이 바뀌어 멈췄습니다. 누르지 않았습니다.");
    const hidden = harness(async (call) => call("press", ["저장"]));
    hidden.deps.confirm = vi.fn(async () => ((hidden.h.active = false), true));
    expect((await runScreenCode("x", hidden.deps)).content).toContain("화면이 바뀌어 멈췄습니다. 누르지 않았습니다.");
    expect(hidden.session.pressButton).not.toHaveBeenCalled();
  });

  it("press_tab_change_tells_user: 탭이 바뀌어 멈추면 코드 오류가 아니다 — 알리고 다시 시킬지 묻게 한다(#27)", async () => {
    const h = harness(async (call) => call("press", ["저장"]));
    h.deps.confirm = vi.fn(async () => ((h.h.tab = "t2"), true));
    const r = await runScreenCode("x", h.deps);
    expect(r.error).toBe(true);
    expect(r.content.startsWith("누르지 않음: 화면이 바뀌어 멈췄습니다. 누르지 않았습니다.")).toBe(true);
    expect(r.content).toContain("이 사실을 사용자에게 알리고 다시 시킬지 물으세요. 같은 단추를 곧바로 다시 누르지 마세요.");
    expect(h.deps.onStatus).toHaveBeenCalledWith("화면이 바뀌어 누르지 않았습니다");
    expect(h.deps.onStatus).not.toHaveBeenCalledWith("코드 오류 — 다시 시도");
    // 확인 뒤 단추가 막혀도 같다.
    const b = harness(async (call) => call("press", ["저장"]));
    b.deps.confirm = vi.fn(async () => {
      b.session.findButton.mockImplementationOnce(() => {
        throw new Error("단추 「저장」는 지금 누를 수 없습니다(막힘).");
      });
      return true;
    });
    const rb = await runScreenCode("x", b.deps);
    expect(rb.content).toMatch(/^누르지 않음: 화면이 바뀌어 멈췄습니다\. 누르지 않았습니다\(단추 「저장」는 지금 누를 수 없습니다\(막힘\)\.\)\. 이 사실을/);
  });

  it("screen_moved_swallowed_still_told: 코드가 멈춤 오류를 삼켜도 결과에 알리고, 같은 실행의 다음 press 는 거부한다(13c 검토 V2)", async () => {
    const h = harness(async (call) => {
      try {
        await call("press", ["저장"]);
      } catch {
        // AI 코드가 오류를 삼킨다.
      }
      try {
        await call("press", ["저장"]);
      } catch (e) {
        return `다음: ${(e as Error).message}`;
      }
      return "다음: 눌림";
    });
    h.deps.confirm = vi.fn(async () => ((h.h.active = false), true));
    const r = await runScreenCode("x", h.deps);
    expect(h.session.pressButton).not.toHaveBeenCalled();
    expect(h.deps.confirm).toHaveBeenCalledTimes(1);
    expect(r.content).toContain("다음: 화면이 바뀌어 멈췄습니다");
    expect(r.content).toContain("화면이 바뀌어 멈췄습니다. 누르지 않았습니다. 이 사실을 사용자에게 알리고 다시 시킬지 물으세요.");
    expect(h.deps.onStatus).toHaveBeenCalledWith("화면이 바뀌어 누르지 않았습니다");
  });

  it("user_stop_keeps_stop_head: 화면이 바뀌어 멈춘 뒤 사용자가 멈추면 머리는 「실행 중단」 그대로다(13c 검토 V2)", async () => {
    const h = harness(async () => undefined);
    h.deps.confirm = vi.fn(async () => ((h.h.active = false), true));
    h.deps.runInSandbox = vi.fn(async (_code: string, opts: RunInSandboxOptions): Promise<SandboxResult> => {
      await opts.call("press", ["저장"]).catch(() => undefined);
      return { ok: false, kind: "aborted", error: "멈췄습니다." };
    });
    const r = await runScreenCode("x", h.deps);
    // 머리만 남는다 — 화면 멈춤 안내도 붙이지 않는다(13d 수정 1회 X4).
    expect(r.content).toBe("실행 중단: 멈췄습니다.");
  });

  it("확인 뒤 단추가 막혔으면 누르지 않는다. never 단추는 누르지 않는다", async () => {
    const h = harness(async (call) => call("press", ["저장"]));
    h.deps.confirm = vi.fn(async () => {
      h.session.findButton.mockImplementationOnce(() => {
        throw new Error("단추 「저장」는 지금 누를 수 없습니다(막힘).");
      });
      return true;
    });
    expect((await runScreenCode("x", h.deps)).content).toContain("화면이 바뀌어 멈췄습니다");
    expect(h.session.pressButton).not.toHaveBeenCalled();
    const never = harness(async (call) => call("press", ["초기화"]), { buttons: [button("초기화", "never")] });
    expect((await runScreenCode("x", never.deps)).content).toContain("누를 수 없습니다");
    expect(never.session.pressButton).not.toHaveBeenCalled();
    expect(never.deps.confirm).not.toHaveBeenCalled();
  });

  describe("card_still_true: 확인한 카드가 누르는 순간에도 맞아야 누른다", () => {
    const STALE = "확인 뒤 화면이 바뀌어 누르지 않았습니다. 다시 확인을 받으세요";
    const checkGrid: ScreenDescription = {
      ...detail,
      forms: [],
      grids: [{ gridId: "from", title: "전체 사용자", rowKey: "id", rowCount: 2, columns: [], canFill: false, canReorder: false, checkable: true }],
    };

    it("card_changed_checked_rows_refused: 카드를 보는 사이 체크가 바뀌면 누르지 않는다", async () => {
      const h = harness(async (call) => call("press", ["저장"]), { describe: checkGrid, buttons: [button("저장", "confirm")] });
      h.session.gridChanges.mockReturnValue({ cellRows: 0, inserted: 0, updated: 0, deleted: 0, hidden: 0 });
      let rows: Record<string, unknown>[] = [{ id: "U1", __checked: true }, { id: "U2" }];
      h.session.rows.mockImplementation(async () => ({ rows, hidden: 0, limited: false }));
      h.deps.confirm = vi.fn(async () => ((rows = [{ id: "U1", __checked: true }, { id: "U2", __checked: true }]), true));
      const r = await runScreenCode("x", h.deps);
      expect(h.session.pressButton).not.toHaveBeenCalled();
      expect(r.error).toBe(true);
      expect(r.content).toContain(STALE);
      expect(h.deps.onStatus).toHaveBeenCalledWith(STALE);
      expect(h.deps.onStatus).not.toHaveBeenCalledWith("코드 오류 — 다시 시도");
      expect(h.deps.onPressed).not.toHaveBeenCalled();
    });

    it("card_changed_unchecked_refused: 체크를 풀어도 누르지 않는다", async () => {
      const h = harness(async (call) => call("press", ["저장"]), { describe: checkGrid, buttons: [button("저장", "confirm")] });
      h.session.gridChanges.mockReturnValue({ cellRows: 0, inserted: 0, updated: 0, deleted: 0, hidden: 0 });
      let rows: Record<string, unknown>[] = [{ id: "U1", __checked: true }];
      h.session.rows.mockImplementation(async () => ({ rows, hidden: 0, limited: false }));
      h.deps.confirm = vi.fn(async () => ((rows = [{ id: "U1" }]), true));
      expect((await runScreenCode("x", h.deps)).content).toContain(STALE);
      expect(h.session.pressButton).not.toHaveBeenCalled();
    });

    it("card_changed_record_refused: 카드를 보는 사이 다른 건이 열리거나 값이 바뀌면 누르지 않는다", async () => {
      let value = "설비 상태 코드";
      const h = harness(async (call) => call("press", ["저장"]), { describe: detail });
      h.session.describe.mockImplementation(() => ({ ...detail, forms: [{ ...detail.forms[0], fields: [{ ...detail.forms[0].fields[0], value }] }] }));
      h.deps.confirm = vi.fn(async () => ((value = "설비 코드"), true));
      expect((await runScreenCode("x", h.deps)).content).toContain(STALE);
      expect(h.session.pressButton).not.toHaveBeenCalled();
    });

    it("card_rebuild_tab_hidden_refused: 카드를 다시 만드는 사이(행 읽기 대기) 대상 탭이 가려지면 누르지 않는다", async () => {
      const h = harness(async (call) => call("press", ["저장"]), { describe: checkGrid, buttons: [button("저장", "confirm")] });
      h.session.gridChanges.mockReturnValue({ cellRows: 0, inserted: 0, updated: 0, deleted: 0, hidden: 0 });
      let confirmed = false;
      h.session.rows.mockImplementation(async () => {
        // [확인] 뒤 다시 읽는 동안 사람이 다른 탭으로 간다.
        if (confirmed) h.h.active = false;
        return { rows: [{ id: "U1", __checked: true }], hidden: 0, limited: false };
      });
      h.deps.confirm = vi.fn(async () => ((confirmed = true), true));
      const r = await runScreenCode("x", h.deps);
      expect(h.session.pressButton).not.toHaveBeenCalled();
      expect(r.content).toContain("화면이 바뀌어 멈췄습니다. 누르지 않았습니다.");
    });

    it("card_unchanged_pressed: 그대로면 누른다", async () => {
      const h = harness(async (call) => call("press", ["저장"]), { describe: checkGrid, buttons: [button("저장", "confirm")] });
      h.session.gridChanges.mockReturnValue({ cellRows: 0, inserted: 0, updated: 0, deleted: 0, hidden: 0 });
      h.session.rows.mockImplementation(async () => ({ rows: [{ id: "U1", __checked: true }], hidden: 0, limited: false }));
      const r = await runScreenCode("x", h.deps);
      expect(r.error).toBe(false);
      expect(h.session.pressButton).toHaveBeenCalledTimes(1);
      expect(h.deps.onPressed).toHaveBeenCalledWith("저장", expect.any(Date));
    });
  });

  it("확인 뒤 다시 찾은 단추가 확인한 단추와 다르면 누르지 않는다", async () => {
    const h = harness(async (call) => call("press", ["저장"]));
    h.deps.confirm = vi.fn(async () => {
      h.session.findButton.mockImplementationOnce(() => button("삭제", "confirm", "컬럼 상세"));
      return true;
    });
    const r = await runScreenCode("x", h.deps);
    expect(r.content).toContain("화면이 바뀌어 멈췄습니다. 누르지 않았습니다.");
    expect(h.session.pressButton).not.toHaveBeenCalled();
  });

  it("행 단추는 확인 카드에 행을 적고 같은 행으로 다시 찾는다", async () => {
    const row = { ...button("삭제", "confirm"), row: "T2" };
    const h = harness(async (call) => call("press", ["삭제", { row: "T2" }]), { buttons: [row] });
    await runScreenCode("x", h.deps);
    expect(confirmText(h)).toBe("컬럼 사전 › [삭제] (행 T2)");
    expect(h.session.findButton).toHaveBeenLastCalledWith("id-삭제", { row: "T2" });
    expect(h.session.pressButton).toHaveBeenCalledTimes(1);
  });

  it("press_flushes_pending_first: 예약한 값을 먼저 넣고 누른다. 카드는 넣은 뒤 값을 보인다", async () => {
    const h = harness(async (call) => {
      await call("fillCell", ["form", "신규", "logical", "설비 상태 코드"]);
      return call("press", ["저장"]);
    });
    h.session.describe.mockImplementation(() => (h.log.includes("commit:1") ? detail : null));
    bindDetail(h);
    const commit = h.session.commit.getMockImplementation();
    h.session.commit.mockImplementationOnce(() => {
      const out = commit?.() ?? { applied: [], skipped: [] };
      return { ...out, applied: out.applied.map((c) => ({ ...c, gridId: "form", rowKey: "신규", column: "logical" })) };
    });
    const r = await runScreenCode("x", h.deps);
    expect(h.log).toEqual(["commit:1", "press:저장"]);
    expect(confirmText(h)).toContain("- 논리명: 설비 상태 코드 ●");
    // 저장이 성공해 깨끗해진 건의 ● 표시는 지운다 — 저장된 값이다(13h H2).
    expect(h.deps.aiFilled?.get("t1")).toEqual(new Set());
    expect(h.deps.onChanges).toHaveBeenCalledTimes(1);
    // 뒤이은 [저장] 이 성공했다 — 「(저장 안 됨)」 이라 하지 않는다(13d 수정 1회 X3, Haiku #10).
    expect(r.content).toContain("칸 1개를 넣었습니다. 그 뒤 [저장] 이 저장했습니다.");
    expect(r.content).not.toContain("저장 안 됨");
    // 넣은 값도 저장 전 값이다 — 다시 조회하려면 다시 묻는다.
    expect(h.deps.turn.filled).toBe(1);
  });

  it("press_disabled_until_fill: 값이 켜는 단추는 예약한 값을 넣은 뒤 막힘을 본다 — 한 코드로 넣고 누른다(13f A1, #6·#35)", async () => {
    const split = { ...button("분해", "direct", "컬럼명 자동 생성"), disabled: true };
    const h = harness(
      async (call) => {
        await call("fillCell", ["form", "신규", "logical", "설비 상태"]);
        return call("press", ["분해"]);
      },
      { buttons: [split] },
    );
    // 화면이 값을 받으면 [분해] 가 풀린다.
    const commit = h.session.commit.getMockImplementation();
    h.session.commit.mockImplementationOnce(() => {
      const out = commit?.() ?? { applied: [], skipped: [] };
      split.disabled = false;
      return out;
    });
    const r = await runScreenCode("x", h.deps);
    expect(r.error).toBe(false);
    expect(h.log).toEqual(["commit:1", "press:분해"]);
    expect(h.session.findButton).toHaveBeenCalledWith("분해", { row: undefined, disabledOk: true });
    // 값을 넣은 뒤에 단추를 다시 본다.
    expect(h.session.waitButton).toHaveBeenCalledWith("id-분해", { row: undefined });
    expect(h.session.commit.mock.invocationCallOrder[0]).toBeLessThan(h.session.waitButton.mock.invocationCallOrder[0]);
    expect(r.content).not.toContain("막힘");
    // 넣어도 풀리지 않으면 값은 넣었고 단추는 누르지 않았다고 알린다.
    const still = { ...button("분해", "direct", "컬럼명 자동 생성"), disabled: true };
    const s = harness(
      async (call) => {
        await call("fillCell", ["form", "신규", "logical", "설비 상태"]);
        return call("press", ["분해"]);
      },
      { buttons: [still] },
    );
    const rs = await runScreenCode("x", s.deps);
    expect(rs.error).toBe(true);
    expect(rs.content).toContain("값은 넣었지만 단추를 누르지 않았습니다(단추 「분해」는 지금 누를 수 없습니다(막힘).)");
    expect(s.session.pressButton).not.toHaveBeenCalled();
    // 값은 들어갔다 — 다음 걸음이 바뀐 화면을 본다(13f 수정 4).
    s.deps.describe = () => '{"after":"fill"}';
    expect((await runScreenCode("x", s.deps)).screen).toBe('{"after":"fill"}');
    // 넣을 값이 없으면 막힌 단추는 곧바로 막힘이다 — 기다리지 않는다.
    const none = harness(async (call) => call("press", ["분해"]), { buttons: [{ ...still }] });
    expect((await runScreenCode("x", none.deps)).content).toContain("단추 「분해」는 지금 누를 수 없습니다(막힘).");
    expect(none.session.waitButton).not.toHaveBeenCalled();
  });

  it("press_confirm_after_fill_enables: 값이 켠 확인 단추도 카드까지 간다(13f A1, #30)", async () => {
    const retire = { ...button("퇴직 처리", "confirm", "퇴직 처리"), disabled: true };
    const h = harness(
      async (call) => {
        await call("fillCell", ["form", "신규", "reason", "퇴사"]);
        return call("press", ["퇴직 처리"]);
      },
      { buttons: [retire] },
    );
    const commit = h.session.commit.getMockImplementation();
    h.session.commit.mockImplementationOnce(() => {
      const out = commit?.() ?? { applied: [], skipped: [] };
      retire.disabled = false;
      return out;
    });
    const r = await runScreenCode("x", h.deps);
    expect(h.deps.confirm).toHaveBeenCalledTimes(1);
    expect(h.log).toEqual(["commit:1", "press:퇴직 처리"]);
    expect(r.content).not.toContain("막힘");
  });

  it("place_alert_success_wins: 성공 글과 자리 알림이 함께 오면 저장 성공이고, 알림은 오류가 아니라 알림 줄로만 적는다(13f 수정 2c)", async () => {
    const h = harness(async (call) => {
      await call("fillCell", ["form", "신규", "logical", "1"]);
      return call("press", ["저장"]);
    });
    h.session.pressButton.mockImplementation(async (b) => (h.log.push(`press:${b.label}`), { pressed: true, messages: [{ type: "success", text: "저장했습니다" }], alerts: ["직전 버전과 겹칩니다"], waited: 30, forms: [], grids: [] }));
    const r = await runScreenCode("x", h.deps);
    expect(r.error).toBe(false);
    const value = JSON.parse(r.content.split("\n")[0]) as { messages: { type: string }[]; alerts?: unknown };
    expect(value.messages).toEqual([{ type: "success", text: "저장했습니다" }]);
    expect(value.alerts).toBeUndefined();
    // 성공으로 본다 — 「완료 글을 알아보지 못했습니다」 도, 폼을 깨끗이 하지 않는 일도 없다.
    expect(r.content).not.toContain("완료 글을 알아보지 못했습니다");
    expect(h.session.markClean).toHaveBeenCalledTimes(1);
    expect(r.content).toContain("[저장] 뒤 같은 자리에 알림 글이 있었지만 성공 글이 있어 오류로 보지 않았습니다: 직전 버전과 겹칩니다");
  });

  it("place_alert_only_failure: 성공 글이 없고 자리 오류 글만 있으면 오류 글로 보인다. 「저장」 단추는 다시 누르지 말라는 줄을 둔다(13f 수정 2d)", async () => {
    const pressWith = (h: ReturnType<typeof harness>) =>
      h.session.pressButton.mockImplementation(async (b) => (h.log.push(`press:${b.label}`), { pressed: true, messages: [], alerts: ["적용 시작 일시를 입력하세요"], waited: 400, forms: [], grids: [] }));
    const save = harness(async (call) => {
      await call("fillCell", ["form", "신규", "logical", "1"]);
      return call("press", ["저장"]);
    });
    pressWith(save);
    const r = await runScreenCode("x", save.deps);
    const value = JSON.parse(r.content.split("\n")[0]) as { messages: { type: string; text: string }[] };
    // 「저장」 단추의 자리 알림은 실패 신호가 아니다 — error 가 아닌 alert 로 보인다(최종 검토 2 G1).
    expect(value.messages).toEqual([{ type: "alert", text: "적용 시작 일시를 입력하세요" }]);
    expect(value.messages.some((m) => m.type === "error")).toBe(false);
    expect(r.content).toContain("[저장] 을 눌렀지만 완료 글을 알아보지 못했습니다(됐을 수도 있음). 같은 단추를 다시 누르지 마세요.");
    expect(r.content).toContain("칸 1개를 넣은 뒤 [저장] 을 눌렀습니다(완료 글 없음).");
    // 저장 단추가 아니면 오류 글뿐이다 — 「됐을 수도 있음」 이라 하지 않는다.
    const check = harness(async (call) => call("press", ["검사"]), { buttons: [button("검사", "confirm", "확정 폼")] });
    pressWith(check);
    const rc = await runScreenCode("x", check.deps);
    expect(JSON.parse(rc.content.split("\n")[0]).messages).toEqual([{ type: "error", text: "적용 시작 일시를 입력하세요" }]);
    expect(rc.content).not.toContain("완료 글을 알아보지 못했습니다");
  });

  it("unknown_done_no_unsaved_line: 넣고 누른 [저장] 의 완료 글이 없으면 「저장 안 됨」 대신 눌렀다고만 적는다(13e W5, Haiku-2 #10)", async () => {
    const h = harness(async (call) => {
      await call("fillCell", ["form", "신규", "logical", "1"]);
      return call("press", ["저장"]);
    });
    h.session.pressButton.mockImplementation(async (b) => (h.log.push(`press:${b.label}`), { pressed: true, messages: [], waited: 10_000, forms: [], grids: [] }));
    const r = await runScreenCode("x", h.deps);
    expect(r.content).not.toContain("저장 안 됨");
    expect(r.content).toContain("칸 1개를 넣은 뒤 [저장] 을 눌렀습니다(완료 글 없음).");
    expect(r.content).toContain("[저장] 을 눌렀지만 완료 글을 알아보지 못했습니다");
  });

  it("dialog_fill_then_save_card_settles: 창 목록에 칸 3개를 넣고 같은 실행에서 [저장] 하면 화면이 다시 그려진 뒤 카드를 만든다 — 첫 카드에 고친 칸 3줄과 ● 가 있고 [계속] 뒤 그대로 누른다(최종 검토 2 G8, Haiku-6 R-2)", async () => {
    const cols = ["MENU_ID", "MENU_SEQ", "MENU_NM"];
    const dialog: ScreenDescription = {
      ...detail,
      forms: [],
      grids: [{ gridId: "modal-menuField", title: "메뉴 필드", place: "메뉴 필드 관리", rowKey: "__rowId", rowCount: 18, columns: cols.map((key) => ({ key, label: key, editable: true })), canFill: true, canReorder: false }],
    };
    const h = harness(
      async (call) => {
        await call("fillCell", ["modal-menuField", "__new_1", "MENU_ID", "TEST_FLD_A"]);
        await call("fillCell", ["modal-menuField", "__new_1", "MENU_SEQ", "900"]);
        await call("fillCell", ["modal-menuField", "__new_1", "MENU_NM", "시험 필드"]);
        return call("press", ["저장"]);
      },
      { buttons: [button("저장", "confirm", "메뉴 필드 관리")], describe: dialog },
    );
    // 넣은 값은 화면이 다시 그려진 뒤(한 번 기다린 뒤)에야 목록 변경으로 읽힌다.
    let committed = false;
    let drawn = false;
    h.deps.sleep = vi.fn(async () => void (committed && (drawn = true)));
    const values = ["TEST_FLD_A", "900", "시험 필드"];
    h.session.commit.mockImplementation(() => {
      committed = true;
      return { applied: cols.map((column, i) => ({ gridId: "modal-menuField", rowKey: "__new_1", column, columnLabel: column, before: "", after: values[i] }) as ScreenCellChange), skipped: [] };
    });
    h.session.gridChanges.mockImplementation(() => ({ cellRows: drawn ? 1 : 0, inserted: 1, updated: 0, deleted: 0, hidden: 0 }));
    h.session.rows.mockImplementation(async () => ({
      rows: [{ __key: "__new_1", __rowId: "", __status: "inserted", ...(drawn ? { MENU_ID: "TEST_FLD_A", MENU_SEQ: "900", MENU_NM: "시험 필드", __edited: cols } : {}) }],
      hidden: 0,
      limited: false,
    }));
    const r = await runScreenCode("x", h.deps);
    const card = confirmText(h);
    expect(card).toContain("MENU_ID: TEST_FLD_A ●");
    expect(card).toContain("MENU_SEQ: 900 ●");
    expect(card).toContain("MENU_NM: 시험 필드 ●");
    expect(r.content).not.toContain("확인 뒤 화면이 바뀌어 누르지 않았습니다");
    expect(h.log).toContain("press:저장");
  });

  it("screen_only_row_delete: 확인받은 [행삭제] 뒤 그 자리 목록에 저장 전 변경이 늘면 「화면에서만 바꿨습니다」 로 알린다. 「완료 글을 알아보지 못했습니다」 는 붙이지 않는다(최종 검토 2 G2)", async () => {
    const list: ScreenDescription = {
      ...detail,
      forms: [],
      grids: [{ gridId: "users", title: "사용자 목록", rowKey: "USER_ID", rowCount: 2, columns: [{ key: "USER_NM", label: "이름", editable: false }], canFill: true, canReorder: false }],
    };
    const NOTE = "[행삭제] 은 화면에서만 바꿨습니다. 아직 저장하지 않았습니다. 저장까지 부탁받았으면 저장 단추를 누르세요.";
    const run = async (after: (pressed: boolean) => ScreenGridChanges | null | "throw") => {
      let pressed = false;
      const h = harness(async (call) => call("press", ["행삭제"]), { buttons: [button("행삭제", "confirm", "사용자 목록")], describe: list });
      h.session.gridChanges.mockImplementation(() => {
        const ch = after(pressed);
        if (ch === "throw") throw new Error("못 읽음");
        return ch;
      });
      h.session.rows.mockImplementation(async () => ({ rows: [{ USER_ID: "U1", USER_NM: "가" }], hidden: 0, limited: false }));
      h.session.pressButton.mockImplementation(async (b) => (h.log.push(`press:${b.label}`), (pressed = true), { pressed: true, messages: [], waited: 10_000, forms: [], grids: [] }));
      return runScreenCode("x", h.deps);
    };
    const zero = { cellRows: 0, inserted: 0, updated: 0, deleted: 0, hidden: 0 };
    const r = await run((p) => (p ? { ...zero, deleted: 1 } : zero));
    expect(r.content).toContain(NOTE);
    expect(r.content).not.toContain("완료 글을 알아보지 못했습니다");
    // 변경이 늘지 않았거나 읽지 못하면 그대로 「완료 글을 알아보지 못했습니다」.
    for (const after of [() => zero, (p: boolean) => (p ? ("throw" as const) : zero)]) {
      const same = await run(after);
      expect(same.content).not.toContain(NOTE);
      expect(same.content).toContain("[행삭제] 을 눌렀지만 완료 글을 알아보지 못했습니다");
    }
  });

  it("unknown_done_non_save_keeps_unsaved: 이름에 「저장」 이 없는 확인 단추는 완료 글이 없어도 「저장 안 됨」 줄을 그대로 둔다(fix1 Z2)", async () => {
    for (const label of ["역할그룹등록", "삭제"]) {
      const h = harness(
        async (call) => {
          await call("fillCell", ["form", "신규", "logical", "1"]);
          return call("press", [label]);
        },
        { buttons: [button(label, "confirm", "컬럼 상세")] },
      );
      h.session.pressButton.mockImplementation(async (b) => (h.log.push(`press:${b.label}`), { pressed: true, messages: [], waited: 10_000, forms: [], grids: [] }));
      const r = await runScreenCode("x", h.deps);
      expect(r.content).toContain("칸 1개를 바꿨습니다(저장 안 됨).");
      expect(r.content).not.toContain("(완료 글 없음)");
      expect(r.content).toContain(`[${label}] 을 눌렀지만 완료 글을 알아보지 못했습니다`);
    }
  });

  it("done_lists_fills: 한 일에 넣은 칸 수와 저장됐는지를 적는다(fix1 Z3)", async () => {
    const only = harness(async (call) => {
      await call("fillCell", ["main", "1", "c", "v"]);
      await call("fillCell", ["main", "2", "c", "v"]);
      return "ok";
    });
    expect((await runScreenCode("x", only.deps)).done).toBe("칸 2개 넣음(저장 안 됨)");
    const saved = harness(
      async (call) => {
        await call("fillCell", ["form", "신규", "logical", "1"]);
        return call("press", ["저장"]);
      },
      { describe: detail },
    );
    commitsToForm(saved);
    expect((await runScreenCode("x", saved.deps)).done).toBe("칸 1개 넣음(저장됨) · [저장] 누름");
    const unknown = harness(
      async (call) => {
        await call("fillCell", ["form", "신규", "logical", "1"]);
        return call("press", ["저장"]);
      },
      { describe: detail },
    );
    commitsToForm(unknown);
    unknown.session.pressButton.mockImplementation(async () => ({ pressed: true, messages: [], waited: 10_000, forms: [], grids: [] }));
    expect((await runScreenCode("x", unknown.deps)).done).toBe("칸 1개 넣음(누른 뒤 완료 글 없음) · [저장] 누름");
  });

  it("in_run_non_save_success_keeps_unsaved: 폼을 채운 뒤 확인받은 [역할그룹등록] 이 성공해도 넣은 칸은 「저장 안 됨」 이다(fix2)", async () => {
    const h = harness(
      async (call) => {
        await call("fillCell", ["form", "신규", "copy", "u1"]);
        return call("press", ["역할그룹등록"]);
      },
      { describe: detail, touched: true, buttons: [button("역할그룹등록", "confirm", "컬럼 상세")] },
    );
    commitsToForm(h);
    h.session.pressButton.mockImplementation(async (b) => (h.log.push(`press:${b.label}`), { pressed: true, messages: [{ type: "success", text: "역할그룹이 1건 등록되었습니다." }], waited: 30, forms: [], grids: [] }));
    const r = await runScreenCode("x", h.deps);
    expect(r.content).toContain("칸 1개를 바꿨습니다(저장 안 됨).");
    expect(r.content).not.toContain("이 저장했습니다");
    expect(r.done).toBe("칸 1개 넣음(저장 안 됨) · [역할그룹등록] 누름");
  });

  it("in_run_save_other_form_touched: 창 [저장 실행] 이 저장에 성공하면 창 칸은 저장됐다고 한다 — 다른 폼이 고친 채여도(13h H3c, #35b)", async () => {
    const page = { gridId: "form", title: "팀 표준 역할 그룹", key: "입력", canNew: false, edited: true, fields: [{ key: "pick", label: "그룹 고르기", editable: true, value: "G1", type: "select" }] };
    const dialog = { gridId: "dialog", title: "팀 표준 저장", key: "입력", canNew: false, fields: [{ key: "사유", label: "사유", editable: true, value: "", type: "text" }] };
    let open = true;
    const h = harness(
      async (call) => {
        await call("fillCell", ["dialog", "입력", "사유", "시험 사유 적기"]);
        return call("press", ["저장 실행"]);
      },
      { touched: true, buttons: [button("저장 실행", "confirm", "팀 표준 저장")] },
    );
    h.session.describe.mockImplementation(() => ({ ...detail, forms: open ? [page, { ...dialog, edited: h.log.some((x) => x.startsWith("commit")) }] : [page] }));
    const toDialog = (x: ReturnType<typeof harness>) => {
      const commit = x.session.commit.getMockImplementation();
      x.session.commit.mockImplementation(() => {
        const out = commit?.() ?? { applied: [], skipped: [] };
        return { ...out, applied: out.applied.map((c) => ({ ...c, gridId: "dialog", rowKey: "입력", column: "사유" })) };
      });
    };
    // 창 제목이 단추 자리와 같아 창 폼이 묶인다(세션 규칙).
    const dialogBound = (x: ReturnType<typeof harness>) => x.session.boundForms.mockImplementation(({ place }) => (place === "팀 표준 저장" ? ["dialog"] : []));
    dialogBound(h);
    toDialog(h);
    h.session.pressButton.mockImplementation(async (b) => (h.log.push(`press:${b.label}`), (open = false), { pressed: true, messages: [{ type: "success", text: "1건 저장" }], waited: 30, forms: [], grids: [] }));
    const r = await runScreenCode("x", h.deps);
    expect(r.content).toContain("칸 1개를 넣었습니다. 그 뒤 [저장 실행] 이 저장했습니다.");
    expect(r.done).toBe("칸 1개 넣음(저장됨) · [저장 실행] 누름");
    // 저장 뒤에도 그 창이 남아 고친 채면 저장됐다고 하지 않는다.
    const keep = harness(async (call) => (await call("fillCell", ["dialog", "입력", "사유", "시험 사유 적기"]), call("press", ["저장 실행"])), { touched: true, buttons: [button("저장 실행", "confirm", "팀 표준 저장")] });
    keep.session.describe.mockImplementation(() => ({ ...detail, forms: [page, { ...dialog, edited: true }] }));
    toDialog(keep);
    dialogBound(keep);
    const r2 = await runScreenCode("x", keep.deps);
    expect(r2.done).toBe("칸 1개 넣음(저장 안 됨) · [저장 실행] 누름");
  });

  it("unbound_form_no_saved_claim: 누른 [저장] 에 묶이지 않은 폼은 저장 뒤 고친 것이 없어 보여도(다시 불러옴) 저장됐다고 하지 않는다(최종 검토 2 G5)", async () => {
    const formDesc = { gridId: "form", title: "상세 정보", key: "입력", canNew: false, fields: [{ key: "이름", label: "이름", editable: true, value: "", type: "text" as const }] };
    const make = (bound: string[]) => {
      const h = harness(async (call) => (await call("fillCell", ["form", "입력", "이름", "시험"]), call("press", ["저장"])), { buttons: [button("저장", "confirm", "목록")] });
      h.session.describe.mockImplementation(() => ({ ...detail, forms: [formDesc] }));
      h.session.boundForms.mockImplementation(() => bound);
      const commit = h.session.commit.getMockImplementation();
      h.session.commit.mockImplementation(() => {
        const out = commit?.() ?? { applied: [], skipped: [] };
        return { ...out, applied: out.applied.map((c) => ({ ...c, gridId: "form", rowKey: "입력", column: "이름" })) };
      });
      return h;
    };
    const r = await runScreenCode("x", make([]).deps);
    expect(r.content).toContain("칸 1개를 바꿨습니다(저장 안 됨).");
    expect(r.done).toBe("칸 1개 넣음(저장 안 됨) · [저장] 누름");
    // 묶인 폼이면 저장됐다고 한다.
    const ok = await runScreenCode("x", make(["form"]).deps);
    expect(ok.done).toBe("칸 1개 넣음(저장됨) · [저장] 누름");
  });

  it("header_save_bound_by_session: 머리 [저장] 이 성공하고 상세 폼이 사라지면 「저장됨」 — 묶인 폼은 세션의 markClean 규칙으로 고른다(13h 고침 1회 #2)", async () => {
    let open = true;
    const formDesc = { gridId: "form", title: "상세 정보", key: "입력", canNew: false, edited: true, fields: [{ key: "이름", label: "이름", editable: true, value: "", type: "text" }] };
    const h = harness(async (call) => (await call("fillCell", ["form", "입력", "이름", "시험"]), call("press", ["저장"])), { touched: true, buttons: [button("저장", "confirm")] });
    h.session.describe.mockImplementation(() => ({ ...detail, forms: open ? [formDesc] : [] }));
    // 화면 위 머리 단추는 대화 상자가 아닌 폼 전부를 가진다(세션 규칙).
    h.session.boundForms.mockImplementation(({ place }) => (place === "" && open ? ["form"] : []));
    const commit = h.session.commit.getMockImplementation();
    h.session.commit.mockImplementation(() => {
      const out = commit?.() ?? { applied: [], skipped: [] };
      return { ...out, applied: out.applied.map((c) => ({ ...c, gridId: "form", rowKey: "입력", column: "이름" })) };
    });
    h.session.pressButton.mockImplementation(async (b) => (h.log.push(`press:${b.label}`), (open = false), { pressed: true, messages: [{ type: "success", text: "1건 저장 되었습니다." }], waited: 30, forms: [], grids: [] }));
    const r = await runScreenCode("x", h.deps);
    expect(h.session.boundForms).toHaveBeenCalled();
    expect(r.done).toBe("칸 1개 넣음(저장됨) · [저장] 누름");
  });

  it("in_run_save_grid_dirty: [저장] 뒤에도 그 목록에 저장 전 변경이 남으면 목록 칸은 저장됐다고 하지 않는다(fix2)", async () => {
    const h = harness(
      async (call) => {
        await call("fillCell", ["main", "1", "c", "v"]);
        await call("fillCell", ["main", "2", "c", "v"]);
        return call("press", ["저장"]);
      },
      { describe: detail },
    );
    h.session.gridChanges.mockImplementation(() => ({ inserted: 0, updated: 2, deleted: 0, hidden: 0, cellRows: 2 }));
    const r = await runScreenCode("x", h.deps);
    expect(r.content).toContain("칸 2개를 바꿨습니다(저장 안 됨).");
    expect(r.done).toBe("칸 2개 넣음(저장 안 됨) · [저장] 누름");
    // 목록이 깨끗하게 읽히면 저장됐다고 한다.
    const ok = harness(
      async (call) => {
        await call("fillCell", ["main", "1", "c", "v"]);
        return call("press", ["저장"]);
      },
      { describe: detail },
    );
    ok.session.gridChanges.mockImplementation(() => ({ inserted: 0, updated: 0, deleted: 0, hidden: 0, cellRows: 0 }));
    const r2 = await runScreenCode("x", ok.deps);
    expect(r2.content).toContain("칸 1개를 넣었습니다. 그 뒤 [저장] 이 저장했습니다.");
    expect(r2.done).toBe("칸 1개 넣음(저장됨) · [저장] 누름");
  });

  /** 넣은 칸을 폼(form)이 받았다고 돌려준다. 그 폼은 「컬럼 상세」 자리 단추에 묶인다. */
  const commitsToForm = (h: ReturnType<typeof harness>) => {
    bindDetail(h);
    const commit = h.session.commit.getMockImplementation();
    h.session.commit.mockImplementation(() => {
      const out = commit?.() ?? { applied: [], skipped: [] };
      return { ...out, applied: out.applied.map((c) => ({ ...c, gridId: "form", rowKey: "신규", column: "name" })) };
    });
  };

  it("saved_later_run: 앞 실행에서 「저장 안 됨」 으로 알린 칸을 같은 질문의 뒤 실행 [저장] 이 저장하면 그렇게 알린다(13e W5, Haiku-2 #1)", async () => {
    let step = 0;
    const h = harness(async (call) => (step++ === 0 ? call("fillCell", ["form", "신규", "name", "가"]).then(() => "ok") : call("press", ["저장"])), { describe: detail });
    commitsToForm(h);
    const first = await runScreenCode("x", h.deps);
    expect(first.content).toContain("칸 1개를 바꿨습니다(저장 안 됨).");
    const second = await runScreenCode("y", h.deps);
    expect(second.content).toContain("앞서 「저장 안 됨」 으로 알린 칸 1개도 [저장] 이 저장했습니다.");
    // 한 번만 알린다.
    const third = await runScreenCode("z", h.deps);
    expect(third.content).not.toContain("앞서 「저장 안 됨」");
  });

  it("saved_later_run_grid_dirty: 앞 실행에서 목록에 넣은 칸은 목록에 저장 전 변경이 남았으면 저장됐다고 하지 않는다(fix1 Z1)", async () => {
    let step = 0;
    const h = harness(
      async (call) => {
        if (step++ > 0) return call("press", ["저장"]);
        for (const r of ["1", "2", "3"]) await call("fillCell", ["main", r, "c", "v"]);
        return "ok";
      },
      { describe: detail },
    );
    await runScreenCode("x", h.deps);
    h.session.gridChanges.mockImplementation(() => ({ inserted: 0, updated: 3, deleted: 0, hidden: 0, cellRows: 3 }));
    const second = await runScreenCode("y", h.deps);
    expect(second.content).not.toContain("앞서 「저장 안 됨」");
    // 목록 변경을 읽지 못해도(null) 저장됐다고 하지 않는다.
    h.session.gridChanges.mockImplementation(() => null);
    expect((await runScreenCode("z", h.deps)).content).not.toContain("앞서 「저장 안 됨」");
  });

  it("saved_later_run_grid_clean: 저장 뒤 그 목록에 저장 전 변경이 없으면 목록 칸도 저장됐다고 알린다(fix1 Z1)", async () => {
    let step = 0;
    const h = harness(
      async (call) => {
        if (step++ > 0) return call("press", ["저장"]);
        for (const r of ["1", "2"]) await call("fillCell", ["main", r, "c", "v"]);
        return "ok";
      },
      { describe: detail },
    );
    await runScreenCode("x", h.deps);
    h.session.gridChanges.mockImplementation(() => ({ inserted: 0, updated: 0, deleted: 0, hidden: 0, cellRows: 0 }));
    expect((await runScreenCode("y", h.deps)).content).toContain("앞서 「저장 안 됨」 으로 알린 칸 2개도 [저장] 이 저장했습니다.");
  });

  it("saved_later_run_still_touched: 저장 뒤에도 고친 폼이 남았으면 앞 칸이 저장됐다고 하지 않는다", async () => {
    let step = 0;
    const h = harness(async (call) => (step++ === 0 ? call("fillCell", ["form", "신규", "name", "가"]).then(() => "ok") : call("press", ["저장"])), {
      touched: true,
      buttons: [button("저장", "confirm", "다른 자리")],
    });
    await runScreenCode("x", h.deps);
    const second = await runScreenCode("y", h.deps);
    expect(second.content).not.toContain("앞서 「저장 안 됨」");
  });

  it("stale_mark_other_record: AI 가 넣은 뒤 사람이 다른 건을 열었으면 같은 칸이라도 ● 를 붙이지 않는다", async () => {
    const h = harness(async (call) => {
      await call("fillCell", ["form", "A", "logical", "설비 상태 코드"]);
      return call("press", ["저장"]);
    });
    const commit = h.session.commit.getMockImplementation();
    h.session.commit.mockImplementationOnce(() => {
      const out = commit?.() ?? { applied: [], skipped: [] };
      return { ...out, applied: out.applied.map((c) => ({ ...c, gridId: "form", rowKey: "A", column: "logical" })) };
    });
    // 값을 넣은 뒤 사람이 다른 건(B)을 열었다 — 같은 칸 이름이지만 다른 건의 값이다.
    h.session.describe.mockImplementation(() => ({ ...detail, forms: [{ ...detail.forms[0], key: h.session.commit.mock.calls.length > 0 ? "B" : "A" }] }));
    await runScreenCode("x", h.deps);
    expect(h.deps.aiFilled?.get("t1")).toEqual(new Set(["form|A|logical"]));
    expect(confirmText(h)).toBe("컬럼 사전 › 컬럼 상세 › [저장]\n- 논리명: 설비 상태 코드");
  });

  it("넣은 뒤 카드에서 [아니요] 를 눌러도 넣은 값을 결과에 알린다", async () => {
    const h = harness(async (call) => {
      await call("fillCell", ["main", 1, "c", "v"]);
      return call("press", ["저장"]);
    });
    h.deps.confirm = vi.fn(async () => false);
    const r = await runScreenCode("x", h.deps);
    expect(r.error).toBe(true);
    expect(r.content).toContain("칸 1개를 바꿨습니다(저장 안 됨)");
    expect(h.session.pressButton).not.toHaveBeenCalled();
  });

  it("20칸 넘는 값 넣기를 거절하면 누르지 않는다", async () => {
    const h = harness(async (call) => {
      for (let i = 0; i < 21; i++) await call("fillCell", ["main", i, "c", "v"]);
      return call("press", ["조회"]);
    });
    h.deps.confirm = vi.fn(async () => false);
    const r = await runScreenCode("x", h.deps);
    expect(h.deps.confirm).toHaveBeenCalledTimes(1);
    expect(confirmText(h)).toContain("칸 21개의 값을 바꿉니다");
    expect(h.session.commit).not.toHaveBeenCalled();
    expect(h.session.pressButton).not.toHaveBeenCalled();
    expect(r).toMatchObject({ error: true, content: expect.stringContaining("사용자 거절") });
    expect(r.content).toContain("누르지 않았습니다");
  });

  it("넣지 못한 칸이 있으면 누르지 않는다", async () => {
    const h = harness(async (call) => {
      await call("fillCell", ["main", 1, "c", "v"]);
      return call("press", ["조회"]);
    });
    h.session.commit.mockImplementationOnce(() => ({ applied: [], skipped: [{ gridId: "main", rowKey: "1", column: "c", reason: "고칠 수 없는 칸" }] }));
    const r = await runScreenCode("x", h.deps);
    expect(r.error).toBe(true);
    expect(r.content).toContain("넣지 못한 칸 1개");
    expect(r.content).toContain("누르지 않았습니다");
    expect(h.session.pressButton).not.toHaveBeenCalled();
  });

  it("buttons·addRow 를 넘기고 호출 상한을 준다", async () => {
    const h = harness(async (call) => {
      const list = await call("buttons", []);
      const added = await call("addRow", ["main"]);
      return { list, added };
    });
    const r = JSON.parse((await runScreenCode("x", h.deps)).content);
    expect(r.list.map((b: { label: string }) => b.label)).toEqual(["저장", "조회"]);
    expect(r.added).toEqual({ added: true, rowCount: 3 });
    expect(h.session.addRow).toHaveBeenCalledWith("main");
    expect(h.deps.onStatus).toHaveBeenCalledWith(expect.stringContaining("행 추가 1"));
    const opts = (h.deps.runInSandbox as ReturnType<typeof vi.fn>).mock.calls[0][1] as RunInSandboxOptions;
    expect(opts.functions).toEqual(expect.arrayContaining(["buttons", "press", "addRow"]));
    expect(opts.limits?.maxCallsByName).toMatchObject({ buttons: 10, press: 20, addRow: 20 });
  });

  it("press_limit_20: 스물한 번째 press 는 격리 실행이 끊고 누르지 않는다(위젯 여러 개 넣기, 2026-12-11 5→20)", async () => {
    const h = harness(async () => undefined);
    // 실제 runInSandbox 에 가짜 통로를 단다 — 코드 대신 press 를 한 번씩 부르고 답을 받으면 다음을 부른다.
    let emit: (m: unknown) => void = () => {};
    let id = 0;
    const press = () => emit({ t: "call", id: (id += 1), name: "press", args: ["조회"] });
    const channel: SandboxChannel = {
      post: (m) => {
        const msg = m as { t: string };
        if (msg.t === "run" || msg.t === "ret") setTimeout(press, 0);
      },
      onMessage: (cb) => void (emit = cb),
      close: () => undefined,
    };
    h.deps.runInSandbox = (code, opts) => runInSandbox(code, { ...opts, openChannel: async () => channel });
    const r = await runScreenCode("x", h.deps);
    expect(h.session.pressButton).toHaveBeenCalledTimes(20);
    expect(r).toMatchObject({ error: true, content: expect.stringContaining("screen.press 을 20번 넘게 불렀습니다") });
  });
});

describe("rowName", () => {
  const g = (columns: { key: string; label: string; editable: boolean; hidden?: boolean }[]) =>
    ({ gridId: "g", title: "목록", rowKey: "__rowId", rowCount: 1, columns, canFill: true, canReorder: true }) as ScreenDescription["grids"][number];
  it("numeric_only_falls_back: 보이는 글 열이 모두 숫자면 숨은 키가 아니라 첫 숫자 값으로 부른다(13g fix 3)", () => {
    const grid = g([{ key: "SEQ", label: "순서", editable: false }, { key: "LVL", label: "단계", editable: false }]);
    expect(rowName(grid, { __rowId: "r-25-a", SEQ: "00000010", LVL: "2" })).toBe("00000010");
  });
  it("own_key_kept: 모든 행에 __key 가 붙어도 그리드 키 칸과 같으면 그 키를 쓴다. 다르면(새 행) 보이는 글 값을 쓴다(13h H5)", () => {
    const grid = { gridId: "t", title: "용어", rowKey: "TERM_ID", rowCount: 1, columns: [{ key: "TERM_NM", label: "표기", editable: true }], canFill: true, canReorder: false } as ScreenDescription["grids"][number];
    expect(rowName(grid, { __key: "T001", TERM_ID: "T001", TERM_NM: "시험로" })).toBe("T001");
    expect(rowName(grid, { __key: "r-3", TERM_ID: "", TERM_NM: "새 용어" })).toBe("새 용어");
  });
  it("name_column_first: 이름 열(_NM·「…명」)이 있으면 「이름 · ID」 로 부른다. 「설명」 은 이름 열이 아니다(13h H3a)", () => {
    const grid = g([{ key: "SEQ", label: "순서", editable: false }, { key: "ID", label: "메뉴 ID", editable: false }, { key: "DESC", label: "메뉴설명", editable: false }, { key: "MENU_NM", label: "메뉴명 *", editable: false }]);
    expect(rowName(grid, { __rowId: "r-1", SEQ: "00000010", ID: "cacheMng", DESC: "캐시를 비운다", MENU_NM: "캐시 관리" })).toBe("캐시 관리 · cacheMng");
    // 이름 칸이 비었으면 앞의 글 값.
    expect(rowName(grid, { __rowId: "r-1", SEQ: "00000010", ID: "cacheMng", DESC: "캐시를 비운다", MENU_NM: "" })).toBe("cacheMng");
    // ID 같은 열(…_ID·코드·번호)을 첫 글 열보다 먼저 쓴다(13h 고침 1회 #6).
    const idLater = g([{ key: "DEPT", label: "부서", editable: false }, { key: "USER_NM", label: "이름", editable: false }, { key: "USER_ID", label: "사용자 ID", editable: false }]);
    expect(rowName(idLater, { __rowId: "r-1", DEPT: "품질팀", USER_NM: "시험 사용자", USER_ID: "U02" })).toBe("시험 사용자 · U02");
    const byLabel = g([{ key: "CODE", label: "코드", editable: false }, { key: "X1", label: "사용자명", editable: false }]);
    expect(rowName(byLabel, { __rowId: "r-1", CODE: "U01", X1: "시험 사용자" })).toBe("시험 사용자 · U01");
  });
  it("text_wins_over_number: 글 열이 있으면 숫자 값보다 글을 쓴다", () => {
    const grid = g([{ key: "SEQ", label: "순서", editable: false }, { key: "ID", label: "메뉴 ID", editable: false }]);
    expect(rowName(grid, { __rowId: "r-25-a", SEQ: "00000010", ID: "cacheMng" })).toBe("cacheMng");
  });
});

describe("저장 앞 필수 칸 검사 (13j J2)", () => {
  type Field = ScreenDescription["forms"][number]["fields"][number];
  const field = (key: string, value: string, more: Partial<Field> = {}): Field => ({ key, label: key, editable: true, value, type: "text", ...more });
  const desc = (fields: Field[], more: Partial<ScreenDescription["forms"][number]> = {}): ScreenDescription => ({
    conditions: [],
    canSearch: false,
    grids: [],
    forms: [{ gridId: "form", title: "용어 상세", key: "신규", canNew: false, fields, ...more }],
    searchMenu: [],
    newButtons: [],
    buttons: [],
    limited: false,
    trees: [],
  });
  const REFUSED = "필수 칸이 비었습니다: 정의 — 먼저 채우거나 사용자에게 물으세요";
  const setup = (label: string, d: () => ScreenDescription, script?: Script) => {
    const h = harness(script ?? (async (call) => call("press", [label])), { buttons: [button(label, "confirm"), button("조회", "direct")], around: ["form"] });
    h.session.describe.mockImplementation(d);
    return h;
  };

  it("필수 칸이 빈 채 [저장] 을 누르면 카드 없이 거절하고 라벨을 알린다", async () => {
    const h = setup("저장", () => desc([field("표기", "설비"), field("정의", "", { required: true }), field("메모", "")]));
    const r = await runScreenCode("x", h.deps);
    expect(r).toMatchObject({ error: true, content: expect.stringContaining(REFUSED) });
    expect(h.deps.confirm).not.toHaveBeenCalled();
    expect(h.session.pressButton).not.toHaveBeenCalled();
  });

  it("필수 칸을 채우면 카드가 뜬다", async () => {
    const h = setup("저장", () => desc([field("표기", "설비"), field("정의", "생산 설비", { required: true })]));
    expect((await runScreenCode("x", h.deps)).error).toBe(false);
    expect(h.deps.confirm).toHaveBeenCalledTimes(1);
    expect(h.session.pressButton).toHaveBeenCalledTimes(1);
  });

  it("같은 실행에서 fillCell 로 채운 필수 칸은 넣은 뒤에 보므로 카드가 뜬다", async () => {
    let value = "";
    const h = setup(
      "저장",
      () => desc([field("정의", value, { required: true })]),
      async (call) => {
        await call("fillCell", ["form", "신규", "정의", "생산 설비"]);
        return call("press", ["저장"]);
      },
    );
    h.session.commit.mockImplementation(() => {
      value = "생산 설비";
      return { applied: [{ gridId: "form", rowKey: "신규", column: "정의", columnLabel: "정의", before: "", after: "생산 설비" }], skipped: [] };
    });
    expect((await runScreenCode("x", h.deps)).error).toBe(false);
    expect(h.deps.confirm).toHaveBeenCalled();
    expect(h.session.pressButton).toHaveBeenCalledTimes(1);
  });

  it("막힌(읽기 전용)·숨은 필수 칸, 도구 폼, 열린 건이 없는 폼, 단추에 묶이지 않은 폼은 세지 않는다", async () => {
    const cases: [string, () => ScreenDescription, string[]?][] = [
      ["막힌 칸", () => desc([field("정의", "", { required: true, editable: false })])],
      ["숨은 칸", () => desc([field("정의", "", { required: true, hidden: true })])],
      ["도구 폼", () => desc([field("정의", "", { required: true })], { toolbar: true })],
      ["열린 건 없음", () => desc([field("정의", "", { required: true })], { key: null })],
      ["묶이지 않은 폼", () => desc([field("정의", "", { required: true })]), []],
    ];
    for (const [, d, around] of cases) {
      const h = setup("저장", d);
      if (around) h.session.boundForms.mockImplementation(() => around);
      expect((await runScreenCode("x", h.deps)).error).toBe(false);
      expect(h.deps.confirm).toHaveBeenCalledTimes(1);
    }
  });

  it("[삭제]·[실행] 처럼 저장이 아닌 확인 단추는 막지 않는다", async () => {
    for (const label of ["삭제", "지금 실행"]) {
      const h = setup(label, () => desc([field("정의", "", { required: true })]));
      expect((await runScreenCode("x", h.deps)).error).toBe(false);
      expect(h.deps.confirm).toHaveBeenCalledTimes(1);
      expect(h.session.pressButton).toHaveBeenCalledTimes(1);
    }
  });

  it("빈 필수 칸이 여럿이면 라벨을 모두 알린다", async () => {
    const h = setup("저장", () => desc([field("정의", "  ", { required: true }), field("단위", "", { required: true, label: "단위 코드" })]));
    const r = await runScreenCode("x", h.deps);
    expect(r.content).toContain("필수 칸이 비었습니다: 정의, 단위 코드 — 먼저 채우거나 사용자에게 물으세요");
  });
});

describe("confirm_policy — 같은 작업 한 번만 확인·자동 처리", () => {
  const pressSave: Script = async (call) => call("press", ["저장"]);
  const policy = (auto = false) => ({ approved: new Set<string>(), auto: () => auto, onSkipped: vi.fn() });

  it("once_per_action: 같은 화면·같은 단추는 처음 한 번만 묻고, 다음부터는 묻지 않고 누른다(다음 질문에도)", async () => {
    const h = harness(pressSave);
    const p = policy();
    h.deps.confirmPolicy = p;
    h.deps.screenId = () => "mdm/columnMng";
    await runScreenCode("x", h.deps);
    expect(h.deps.confirm).toHaveBeenCalledTimes(1);
    // 카드에 「다시 묻지 않음」 안내를 붙이라고 알린다.
    expect((h.deps.confirm as ReturnType<typeof vi.fn>).mock.calls[0][2]).toEqual({ remember: true, surface: expect.objectContaining({ surfaceId: "press_card" }) });
    expect([...p.approved]).toEqual(["press\nmdm/columnMng\n저장\n컬럼 상세"]);
    h.deps.turn = newTurnState();
    const r = await runScreenCode("x", h.deps);
    expect(h.deps.confirm).toHaveBeenCalledTimes(1);
    expect(h.log.filter((x) => x === "press:저장")).toHaveLength(2);
    expect(p.onSkipped).toHaveBeenCalledWith("컬럼 사전 › 컬럼 상세 › [저장]", "again");
    // 누른 단추 줄은 묻지 않았어도 남는다.
    expect(h.deps.onPressed).toHaveBeenCalledTimes(2);
    expect(h.deps.onPressed).toHaveBeenLastCalledWith("저장", expect.any(Date), "again");
    expect(r.content).toContain("확인 카드 없이 진행했습니다(이 대화에서 사용자가 확인한 같은 작업)");
  });

  it("refusal_not_remembered: [아니요] 는 기억하지 않아 다음에 또 묻는다", async () => {
    const h = harness(pressSave, { confirm: false });
    const p = policy();
    h.deps.confirmPolicy = p;
    await runScreenCode("x", h.deps);
    expect(p.approved.size).toBe(0);
    h.deps.turn = newTurnState();
    await runScreenCode("x", h.deps);
    expect(h.deps.confirm).toHaveBeenCalledTimes(2);
    expect(h.log).not.toContain("press:저장");
  });

  it("different_action_asks: 다른 단추·다른 화면은 따로 묻는다", async () => {
    const h = harness(async (call) => call("press", ["삭제"]), { buttons: [button("저장", "confirm", "컬럼 상세"), button("삭제", "confirm", "컬럼 상세")] });
    const p = policy();
    p.approved.add("press\nt1\n저장\n컬럼 상세");
    h.deps.confirmPolicy = p;
    await runScreenCode("x", h.deps);
    expect(h.deps.confirm).toHaveBeenCalledTimes(1);
    const other = harness(pressSave);
    other.deps.confirmPolicy = p;
    other.deps.screenId = () => "mcm/menuMng";
    await runScreenCode("x", other.deps);
    expect(other.deps.confirm).toHaveBeenCalledTimes(1);
  });

  it("exact_button: 글이 바뀌는 단추(「… 닫기 (29건)」 ↔ 「… 보기 (29건)」)는 다른 작업이라 따로 묻는다(2026-12-09)", async () => {
    const h = harness(async (call) => call("press", ["서비스 목록 보기 (29건)"]), {
      buttons: [button("서비스 목록 보기 (29건)", "confirm", "")],
    });
    const p = policy();
    // 앞서 확인한 것은 「닫기」 — 「보기」 를 건너뛰지 않는다.
    p.approved.add("press\nt1\n서비스 목록 닫기 (29건)\n");
    h.deps.confirmPolicy = p;
    await runScreenCode("x", h.deps);
    expect(h.deps.confirm).toHaveBeenCalledTimes(1);
    expect(p.onSkipped).not.toHaveBeenCalled();
  });

  it("no_policy_always_asks: 규칙이 없으면 전처럼 늘 묻고 안내 줄도 없다", async () => {
    const h = harness(pressSave);
    await runScreenCode("x", h.deps);
    h.deps.turn = newTurnState();
    await runScreenCode("x", h.deps);
    expect(h.deps.confirm).toHaveBeenCalledTimes(2);
    // 기억 안내(remember)는 없고, 카드 화면만 넘긴다.
    expect((h.deps.confirm as ReturnType<typeof vi.fn>).mock.calls[0][2]).toEqual({ surface: expect.objectContaining({ surfaceId: "press_card" }) });
  });

  it("fill_once: 20칸 넘는 값 넣기도 같은 화면에서 한 번만 묻는다", async () => {
    const fill: Script = async (call) => {
      for (let i = 0; i < 21; i++) await call("fillCell", ["main", i, "c", "v"]);
    };
    const h = harness(fill);
    const p = policy();
    h.deps.confirmPolicy = p;
    await runScreenCode("x", h.deps);
    h.deps.turn = newTurnState();
    await runScreenCode("x", h.deps);
    expect(h.deps.confirm).toHaveBeenCalledTimes(1);
    expect(h.session.commit).toHaveBeenCalledTimes(2);
    expect(p.onSkipped).toHaveBeenCalledWith("칸 21개의 값을 바꿉니다. 계속할까요?", "again");
  });

  it("auto_skips_all_cards: 자동 처리면 저장 단추·많은 칸·조회 전 확인을 묻지 않고 하고 채팅·AI 에 알린다", async () => {
    const h = harness(
      async (call) => {
        for (let i = 0; i < 21; i++) await call("fillCell", ["main", i, "c", "v"]);
        await call("search", []);
        await call("press", ["저장"]);
      },
      { edited: 1 },
    );
    const p = policy(true);
    h.deps.confirmPolicy = p;
    const r = await runScreenCode("x", h.deps);
    expect(h.deps.confirm).not.toHaveBeenCalled();
    expect(h.log).toEqual(expect.arrayContaining(["search", "press:저장"]));
    expect(p.onSkipped).toHaveBeenCalledWith("컬럼 사전 › 컬럼 상세 › [저장]", "auto");
    expect(p.onSkipped.mock.calls.every((c) => c[1] === "auto")).toBe(true);
    // 자동 처리는 확인을 기억하지 않는다 — 끄면 다시 묻는다.
    expect(p.approved.size).toBe(0);
    expect(r.content).toContain("확인 카드 없이 진행했습니다(자동 처리)");
  });

  it("auto_keeps_safety: 자동 처리여도 보이지 않는 탭의 단추는 누르지 않는다", async () => {
    const h = harness(pressSave);
    h.h.active = false;
    h.deps.confirmPolicy = policy(true);
    await runScreenCode("x", h.deps);
    expect(h.log).not.toContain("press:저장");
  });
});
