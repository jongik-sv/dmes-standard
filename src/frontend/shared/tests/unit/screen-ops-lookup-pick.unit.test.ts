/** @vitest-environment happy-dom */

// 찾기 창(LookupModal)에서 AI 가 행을 고르고 [확인] 을 눌러 값을 폼에 돌려준다(13f-C).
// 고르기는 화면의 길 그대로 — 행 누르기(openRow) 뒤 [확인]. [확인] 은 값만 돌려주므로 확인 카드 없이 누른다.
// 창 위에 겹쳐 뜬 찾기 창(퇴직 처리 → 받을 사람 검색)에서도 같다.
import { act, createElement, useState, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { MantineProvider } from "@mantine/core";
import { Button } from "../../src/components/form/Button";
import { Input } from "../../src/components/form";
import { LookupModal, type LookupFetchFn } from "../../src/components/lookup";
import { Modal } from "../../src/components/modal";
import { MessageProvider, useMessage } from "../../src/components/message-provider";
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

const DEPTS = [
  { code: "D10", name: "생산팀" },
  { code: "D20", name: "품질팀" },
];
const fetchDepts: LookupFetchFn = async () => ({ rows: DEPTS, totalElements: DEPTS.length });

/** 화면처럼 읽기 전용 칸 + [찾기] → 찾기 창. 고르면 칸에 이름이 들어간다. */
function Picker({ title }: { title: string }) {
  const [value, setValue] = useState("");
  const [open, setOpen] = useState(false);
  return h(
    "div",
    null,
    h("label", { htmlFor: `pick-${title}` }, "부서"),
    h(Input, { id: `pick-${title}`, value, onChange: setValue, readOnly: true }),
    h(Button, { onClick: () => setOpen(true) }, "찾기"),
    h(LookupModal, { open, title, gridId: "modal-pick", fetchFn: fetchDepts, searchOnOpen: true, onSelect: (r: { code: string; name: string }) => setValue(`${r.name} (${r.code})`), onClose: () => setOpen(false) }),
  );
}

/** 찾기 창을 열고 목록이 뜨기를 기다린다. */
async function openPicker() {
  const s = session();
  const find = s.findButton("찾기");
  expect(find.kind).toBe("direct");
  await during(() => s.pressButton(find, { confirmed: false, stillValid: () => true }));
  await settle(400);
}

async function pick(rowKey: string) {
  const s = session();
  const grid = s.describe()?.grids.find((g) => g.gridId === "modal-pick");
  expect(grid).toMatchObject({ place: expect.any(String) });
  await during(() => s.openRow("modal-pick", rowKey));
  const ok = session().findButton("확인");
  // 값만 돌려주는 [확인] — 확인 카드 없이 누른다.
  expect(ok.kind).toBe("direct");
  expect(ok.disabled).toBe(false);
  await during(() => session().pressButton(ok, { confirmed: false, stillValid: () => true }));
  await settle(400);
}

/** 검색어·구분으로 거르는 부서 찾기 — 첫 쪽에 없는 부서를 검색해 고른다(#31). */
const MANY = [...DEPTS, { code: "D99", name: "설비보전팀" }];
const searchDepts: LookupFetchFn = async ({ keyword, filters }) => {
  const rows = MANY.filter((d) => (!keyword || d.name.includes(keyword)) && (!filters.kind || d.code.startsWith(filters.kind)));
  return { rows: keyword ? rows : rows.slice(0, 2), totalElements: rows.length };
};

function SearchPicker() {
  const [value, setValue] = useState("");
  const [open, setOpen] = useState(false);
  return h(
    "div",
    null,
    h("label", { htmlFor: "pick-search" }, "부서"),
    h(Input, { id: "pick-search", value, onChange: setValue, readOnly: true }),
    h(Button, { onClick: () => setOpen(true) }, "찾기"),
    h(LookupModal, {
      open,
      title: "부서 검색",
      gridId: "modal-pick",
      fetchFn: searchDepts,
      searchOnOpen: true,
      filters: [{ key: "kind", label: "구분", options: [{ value: "", label: "전체" }, { value: "D9", label: "설비" }] }],
      onSelect: (r: { code: string; name: string }) => setValue(`${r.name} (${r.code})`),
      onClose: () => setOpen(false),
    }),
  );
}

const fieldValue = () => document.querySelector<HTMLInputElement>("input[id^=pick-]")?.value;

describe("찾기 창에서 고르기", () => {
  it("부서 검색 — 행을 누르고 [확인] 을 누르면 폼 칸에 값이 들어가고 창이 닫힌다", async () => {
    await render(h(Picker, { title: "부서 검색" }));
    await openPicker();
    expect(session().describe()?.grids.find((g) => g.gridId === "modal-pick")?.place).toBe("부서 검색");
    // 고르기 전 [확인] 은 막혀 있다(사람과 같다).
    expect(() => session().findButton("확인")).toThrow("막힘");
    await pick("D20");
    expect(fieldValue()).toBe("품질팀 (D20)");
    expect(session().describe()?.grids.find((g) => g.gridId === "modal-pick")).toBeUndefined();
  }, 20_000);

  it("검색어를 넣고 [조회] 를 눌러 첫 쪽에 없던 부서를 찾아 고른다(#31)", async () => {
    await render(h(SearchPicker));
    await openPicker();
    expect((await session().rows("modal-pick")).rows.map((r) => r.code)).toEqual(["D10", "D20"]);
    const form = session().describe()?.forms.find((f) => f.title === "부서 검색");
    expect(form?.fields.map((f) => [f.key, f.editable, f.options?.map((o) => o.label)])).toEqual([
      ["구분", true, ["전체", "설비"]],
      ["검색어", true, undefined],
    ]);
    // 검색 칸은 저장할 건이 아니라 도구 입력이다 — 도구 폼이고, 채워도 「고친 폼」 이 아니다.
    expect(form).toMatchObject({ toolbar: true });
    const s = session();
    s.fillCell(form!.gridId, form!.key, "검색어", "설비");
    let c!: ReturnType<typeof s.commit>;
    await act(async () => void (c = s.commit()));
    expect(c.skipped).toEqual([]);
    await settle(50);
    expect(s.touched()).toBe(false);
    expect(session().describe()?.forms.find((f) => f.title === "부서 검색")?.edited).toBeUndefined();
    const search = session().findButton("조회");
    expect(search.kind).toBe("direct");
    await during(() => session().pressButton(search, { confirmed: false, stillValid: () => true }));
    await settle(200);
    expect((await session().rows("modal-pick")).rows.map((r) => r.code)).toEqual(["D99"]);
    await pick("D99");
    expect(fieldValue()).toBe("설비보전팀 (D99)");
  }, 20_000);

  it("찾기 창 위에 알림이 뜨면 검색어 칸은 값을 받지 않는다", async () => {
    let show: ReturnType<typeof useMessage>["showMessage"] = () => {};
    function Grab() {
      show = useMessage().showMessage;
      return null;
    }
    await render(h(MessageProvider, null, h(Grab), h(SearchPicker)));
    await openPicker();
    await act(async () => show({ title: "알림", message: "조회 실패", alertType: "info" } as never));
    await settle(400);
    const s = session();
    const form = s.describe()?.forms.find((f) => f.title === "부서 검색");
    // 막힌 폼은 목록처럼 싣는다 — 모든 칸 editable false, required 없음, canNew false(13f-C 수정 2회차 5).
    expect(form?.fields.length).toBeGreaterThan(0);
    expect(form?.fields.every((f) => f.editable === false && f.required === undefined)).toBe(true);
    expect(form?.canNew).toBe(false);
    expect(() => s.fillCell(form!.gridId, form!.key, "검색어", "설비")).toThrow("대화 상자가 열려 있습니다");
  }, 20_000);

  it("창 위에 겹쳐 뜬 찾기 창(퇴직 처리 → 받을 사람 검색) — 맨 위 창의 목록·단추만 쓰고 고른 값이 아래 창 칸에 들어간다", async () => {
    function Screen() {
      const [open, setOpen] = useState(false);
      return h(
        "div",
        null,
        h(Button, { onClick: () => setOpen(true) }, "퇴직 처리"),
        h(Modal, { open, title: "퇴직 처리 · 사용자", onClose: () => setOpen(false), footer: h(Button, { onClick: () => setOpen(false) }, "취소") } as never, h(Picker, { title: "받을 사람 검색" })),
      );
    }
    await render(h(Screen));
    await during(() => session().pressButton(session().findButton("퇴직 처리"), { confirmed: true, stillValid: () => true }));
    await settle(400);
    await openPicker();
    // 아래 창 단추는 가려져 있다 — 맨 위 찾기 창의 단추만 보인다.
    expect(session().buttons().map((b) => [b.label, b.place])).toEqual([
      ["조회", "받을 사람 검색"],
      ["취소", "받을 사람 검색"],
      ["확인", "받을 사람 검색"],
    ]);
    await pick("D10");
    expect(fieldValue()).toBe("생산팀 (D10)");
    // 찾기 창이 닫히면 아래 창 단추가 다시 보인다.
    expect(session().buttons().map((b) => b.place)).toContain("퇴직 처리 · 사용자");
  }, 20_000);
});
