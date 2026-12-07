/** @vitest-environment happy-dom */

// 공통 입력 부품으로 만든 화면이 아무것도 적지 않아도 입력 폼으로 올라오고, 채우고 되돌릴 수 있는지.
import { act, createElement as h, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MantineProvider } from "@mantine/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Button, Checkbox, ComboBox, DatePicker, FormGroup, Input, MultiSelectComboBox, Radio, Select, Textarea } from "../../src/components/form";
import { AgDataGrid, GridPanel } from "../../src/components/grid";
import { ContentPanel, PageLayout } from "../../src/layout";
import { TabPageContext } from "../../src/portal-shell/tab-page-context";
import { SCREEN_TOOL_AREA, ScreenFillOff, createScreenSession, screenOpsStore, useFormScreenOps } from "../../src/screen-ops";
import { isNewButtonLabel } from "../../src/screen-ops/useScreenActions";
import { markPress } from "../../src/screen-ops/auto-form";

/** 그 탭 입력 폼의 사람 손 신호(handTouched). */
const handOf = (tab: string, title?: string) =>
  [...(screenOpsStore.get(tab)?.grids.values() ?? [])].find((g) => g.form && (title === undefined || g.title() === title))?.form?.handTouched?.();

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("../../src/portal-shell/use-user-button-rbac", () => ({ useUserButtonRbac: () => ({}), canDoButton: () => true, canDoAiButton: () => true }));

type F = { code: string; name: string; dim: string; base: string; use: boolean; kind: string; day: string; tags: string[]; memo: string; pw: string };
const A: F = { code: "A", name: "가", dim: "", base: "", use: true, kind: "1", day: "", tags: [], memo: "", pw: "비밀" };
let open: (f: F | null) => void;
let saved = 0;

const row = (label: string, ...cells: React.ReactNode[]) => h("tr", { key: label }, h("th", null, label), h("td", null, ...cells));

function Detail() {
  const [f, set] = useState<F | null>(null);
  const [dialog, setDialog] = useState(false);
  open = set;
  // 처리기가 앞 값을 펼쳐 쓴다(함수형 갱신이 아님).
  const change = (k: keyof F) => (v: unknown) => set({ ...(f as F), [k]: v });
  const off = !f;
  return h(
    PageLayout,
    {
      title: "시험",
      buttons: [
        { id: "n", label: "단위 등록", onClick: () => set({ ...A, code: "", name: "" }) },
        { id: "d", label: "추가", onClick: () => setDialog(true) },
        { id: "r", label: "등록", onClick: () => (saved += 1) },
      ],
    } as never,
    h(
      GridPanel,
      { title: "상세" } as never,
      h("table", null, h("tbody", null,
        row("코드 *", h(Input, { key: 1, value: f?.code ?? "", onChange: change("code"), disabled: off || f.code === "A", maxLength: 5 })),
        row("이름", h(Input, { key: 1, value: f?.name ?? "", onChange: change("name"), disabled: off })),
        row("차원", h(ComboBox, { key: 1, data: [{ value: "L", label: "길이", unit: "m" }], value: f?.dim ?? "", disabled: off, onChange: (v: string, item?: { unit: string }) => set({ ...(f as F), dim: v, base: item?.unit ?? "" }) })),
        row("기준 단위", h(Input, { key: 1, value: f?.base ?? "", readOnly: true })),
        row("옵션", h(Checkbox, { key: 1, label: "사용", checked: f?.use, onChange: change("use"), disabled: off }), h(Radio, { key: 2, "aria-label": "종류", value: f?.kind, options: [{ value: "1", label: "하나" }, { value: "2", label: "둘" }], onChange: change("kind"), disabled: off })),
        row("암호", h(Checkbox, { key: 2, label: "경고를 확인했습니다", checked: false, onChange: () => {} }), h(Input, { key: 1, type: "password", value: f?.pw ?? "", onChange: change("pw") })),
      )),
      h("p", { style: { fontWeight: 600 } }, "부가 정보"),
      h(FormGroup, { label: "시작일", children: h(DatePicker, { value: f?.day ?? "", onChange: change("day"), disabled: off }) }),
      h(FormGroup, { label: "태그", children: h(MultiSelectComboBox, { data: ["x", "y"], value: f?.tags ?? [], onChange: change("tags"), disabled: off }) }),
      h(FormGroup, { label: "메모", required: true, children: h(Textarea, { placeholder: "자유롭게", value: f?.memo ?? "", onChange: change("memo"), disabled: off }) }),
    ),
    h("div", { className: "search-area" }, h(Input, { "aria-label": "조회 조건", value: "", onChange: () => {} })),
    h(ScreenFillOff, null, h(Input, { "aria-label": "뺀 칸", value: "", onChange: () => {} })),
    dialog ? h("div", { role: "dialog", "aria-modal": "true", "aria-label": "새 항목" }, h(DialogBody)) : null,
  );
}
function DialogBody() {
  const [v, set] = useState("a");
  return h(FormGroup, { label: "구분", children: h(Select, { value: v, onChange: set, options: [{ value: "a", label: "에이" }, { value: "b", label: "비" }] }) });
}

let root: Root;
let box: HTMLDivElement;
const session = (blocked?: (n: number) => string | null) => createScreenSession(() => screenOpsStore.get("t9"), { blocked });
/** 기다림이 있는 조작은 act 밖에서 돈다. */
const during = async <T,>(p: () => Promise<T>): Promise<T> => {
  const g = globalThis as Record<string, unknown>;
  g.IS_REACT_ACT_ENVIRONMENT = false;
  try {
    return await p();
  } finally {
    g.IS_REACT_ACT_ENVIRONMENT = true;
  }
};
const values = (s: ReturnType<typeof session>) => Object.fromEntries((s.describe()?.forms[0].fields ?? []).map((f) => [f.key, f.value]));

beforeEach(async () => {
  saved = 0;
  box = document.createElement("div");
  document.body.appendChild(box);
  root = createRoot(box);
  await act(async () =>
    root.render(h(MantineProvider, null, h(TabPageContext.Provider, { value: { pageId: "mdm:x", serviceId: "", tabId: "t9" } }, h(Detail)))),
  );
});
afterEach(async () => {
  await act(async () => root.unmount());
  box.remove();
  expect(screenOpsStore.get("t9")).toBeNull();
});

describe("공통 입력 부품의 자동 입력 폼", () => {
  it("라벨로 칸 이름을 짓고 비밀번호·조회 영역·뺀 곳은 올리지 않는다", async () => {
    await act(async () => open(A));
    const d = session().describe();
    expect(d?.forms).toHaveLength(1);
    expect(d?.forms[0]).toMatchObject({ gridId: "form", title: "상세", key: "입력#2", canNew: false });
    expect(d?.forms[0].fields.map((f) => [f.key, f.type, f.editable, f.value])).toEqual([
      ["코드", "text", false, "A"],
      ["이름", "text", true, "가"],
      ["차원", "select", true, ""],
      ["기준 단위", "text", false, ""],
      ["옵션 사용", "select", true, "Y"],
      ["옵션 종류", "select", true, "1"],
      ["시작일", "date", true, ""],
      ["태그", "multi", true, ""],
      ["메모", "text", true, ""],
    ]);
    const by = Object.fromEntries(d?.forms[0].fields.map((f) => [f.key, [f.section, f.hint]]) ?? []);
    expect(by).toMatchObject({ 이름: [undefined, undefined], 시작일: ["부가 정보", undefined], 메모: ["부가 정보", "자유롭게"] });
    expect(d?.newButtons).toEqual(["단위 등록", "추가"]);
  });

  it("라벨에 * 가 붙은 필수 칸은 required 로 낸다 — 표의 th(「코드 *」)·FormGroup required(13e W3). 막힌 칸은 내지 않는다(fix1 Z4)", async () => {
    const req = () => (session().describe()?.forms[0].fields ?? []).filter((f) => f.required).map((f) => f.key);
    // 「코드 *」 는 건 A 에서 막혀 있다 — AI 가 채울 수 없는 칸은 필수로 알리지 않는다.
    await act(async () => open(A));
    expect(req()).toEqual(["메모"]);
    await act(async () => open({ ...A, code: "B" }));
    expect(req()).toEqual(["코드", "메모"]);
  });

  it("required·aria-required 가 붙은 입력도 required 로 낸다 — 라벨에 * 가 없어도(13e W3b)", async () => {
    const box4 = document.createElement("div");
    document.body.appendChild(box4);
    const root4 = createRoot(box4);
    await act(async () =>
      root4.render(
        h(
          MantineProvider,
          null,
          h(
            TabPageContext.Provider,
            { value: { pageId: "mdm:req", serviceId: "", tabId: "t11" } },
            h(ContentPanel, null, h(Input, { "aria-label": "표기", required: true, value: "", onChange: () => {} } as never), h(Input, { "aria-label": "약어", "aria-required": "true", value: "", onChange: () => {} } as never), h(Input, { "aria-label": "비고", value: "", onChange: () => {} })),
          ),
        ),
      ),
    );
    const fields = createScreenSession(() => screenOpsStore.get("t11")).describe()?.forms[0].fields ?? [];
    expect(fields.map((f) => [f.key, f.required])).toEqual([
      ["표기", true],
      ["약어", true],
      ["비고", undefined],
    ]);
    await act(async () => root4.unmount());
    box4.remove();
  });

  it("여러 종류의 칸을 한꺼번에 채우고 되돌린다", async () => {
    await act(async () => open(A));
    const s = session();
    for (const [k, v] of [["이름", "나"], ["차원", "길이"], ["옵션 사용", false], ["옵션 종류", "둘"], ["시작일", "2026-12-04"], ["태그", "x, y"], ["메모", "글"]] as const) s.fillCell("form", "입력#2", k, v);
    let r!: ReturnType<typeof s.commit>;
    await act(async () => void (r = s.commit()));
    expect(r.skipped).toEqual([]);
    expect(values(s)).toEqual({ 코드: "A", 이름: "나", 차원: "L", "기준 단위": "m", "옵션 사용": "N", "옵션 종류": "2", 시작일: "2026-12-04", 태그: "x,y", 메모: "글" });
    let u!: ReturnType<typeof s.undo>;
    await act(async () => void (u = s.undo(r.applied)));
    expect(u.left).toEqual([]);
    expect(values(s)).toMatchObject({ 이름: "가", 차원: "", "기준 단위": "", "옵션 사용": "Y", 태그: "", 메모: "" });
    expect(saved).toBe(0);
  });

  it("막힌 칸·없는 칸·틀린 값은 까닭을 알린다", async () => {
    const s = session();
    expect(() => s.fillCell("form", "입력", "이름", "나")).toThrow("막힌 칸");
    await act(async () => open(A));
    const t = session();
    const key = t.describe()?.forms[0].key as string;
    expect(() => t.fillCell("form", key, "기준 단위", "m")).toThrow("막힌 칸");
    expect(() => t.fillCell("form", key, "없음", "m")).toThrow("쓸 수 있는 칸");
    expect(() => t.fillCell("form", key, "차원", "무게")).toThrow("길이");
    expect(() => t.fillCell("form", key, "시작일", "2026-02-30")).toThrow("있는 날짜");
  });

  it("mark_clean: 저장한 뒤 깨끗함으로 보고, 그 뒤 다시 고치면 다시 고친 것으로 본다", async () => {
    await act(async () => open(A));
    const s = session();
    const key = s.describe()?.forms[0].key as string;
    s.fillCell("form", key, "이름", "나");
    await act(async () => void s.commit());
    expect(s.touched()).toBe(true);
    expect(s.describe()?.forms[0].edited).toBe(true);
    // 다른 자리의 단추는 이 폼을 건드리지 않는다.
    const other = document.body.appendChild(document.createElement("div"));
    other.className = "grid-panel";
    s.markClean({ el: other.appendChild(document.createElement("button")), place: "다른 목록" });
    expect(s.touched()).toBe(true);
    other.remove();
    // 같은 자리 단추는 이름과 상관없이 이 폼을 깨끗하게 한다 — 부를지는 부른 쪽(성공 글을 알아본 확인 단추)이 정한다(최종 검토 2 G9).
    const reg = s.findButton("등록");
    s.markClean({ el: reg.el(), place: reg.place });
    expect(s.touched()).toBe(false);
    expect(s.describe()?.forms[0].edited).toBeUndefined();
    s.fillCell("form", key, "메모", "다시");
    await act(async () => void s.commit());
    expect(s.touched()).toBe(true);
  });

  describe("touched: 화면이 불러온 값과 사람이 고친 값을 가른다(#1·#2·#30)", () => {
    /** 사람의 손 — 칸이나 펼친 목록을 누르거나 글쇠를 친다. AI 는 이 이벤트를 내지 않는다. */
    const hand = (el: Element, type = "keydown") => el.dispatchEvent(new Event(type, { bubbles: true }));
    const inputOf = (label: string) => Array.from(document.querySelectorAll("th")).find((t) => t.textContent === label)?.nextElementSibling?.querySelector("input") as HTMLInputElement;
    // 앞 시험의 손짓이 남지 않게 자리 밖을 한 번 누른다.
    beforeEach(() => hand(document.body, "pointerdown"));

    it("screen_load_not_touched: 화면이 상세를 나중에 한 칸만 채워도 고친 것으로 보지 않는다", async () => {
      await act(async () => open(A));
      const s = session();
      // 목록 값으로 연 뒤 상세 조회가 빠진 칸 하나를 채운다.
      await act(async () => open({ ...A, memo: "상세에서 온 값" }));
      expect(s.touched()).toBe(false);
      expect(s.describe()?.forms[0].edited).toBeUndefined();
      // 다른 자리(목록·도구 막대)를 누른 뒤에 온 값도 같다.
      const other = document.body.appendChild(document.createElement("div"));
      other.className = "grid-panel";
      hand(other, "pointerdown");
      await act(async () => open({ ...A, memo: "다시 읽음" }));
      expect(s.touched()).toBe(false);
      other.remove();
    });

    it("focus_in_box_touched: 손짓을 놓쳐도 입력 칸에 커서가 있는 자리의 한 칸 바뀜은 사람이 고친 것으로 본다(13c 검토 V1)", async () => {
      await act(async () => open(A));
      const s = session();
      // 글자 입력기·음성 입력처럼 글쇠 이벤트 없이 값이 들어오는 경우.
      inputOf("이름").focus();
      await act(async () => open({ ...A, name: "나" }));
      expect(s.touched()).toBe(true);
      inputOf("이름").blur();
    });

    it("human_edit_touched: 사람이 칸에서 고치면 고친 것으로 본다 — 칸 안 글쇠, 펼친 목록 고르기", async () => {
      await act(async () => open(A));
      const s = session();
      hand(inputOf("이름"));
      await act(async () => open({ ...A, name: "나" }));
      expect(s.touched()).toBe(true);
      s.markClean({ el: s.findButton("등록").el(), place: "" });
      expect(s.touched()).toBe(false);
      // 펼친 목록은 포털로 몸통 밑에 뜬다.
      const drop = document.body.appendChild(document.createElement("div"));
      drop.className = "mantine-Popover-dropdown";
      const option = drop.appendChild(document.createElement("div"));
      option.setAttribute("role", "option");
      hand(option, "pointerdown");
      drop.remove();
      await act(async () => open({ ...A, name: "나", kind: "2" }));
      expect(s.touched()).toBe(true);
      // 펼친 목록에서 고른 것도 사람 손이다(재검토 2).
      expect(handOf("t9")).toBe(true);
    });

    it("hand_edit_during_ai_press: AI 가 값 넣는 단추를 누르는 동안 사람이 한 칸을 고쳐도 사람 손으로 센다 — aiOnly 로 지우지 않는다(재검토 2)", async () => {
      await act(async () => open(A));
      const s = session();
      expect(handOf("t9")).toBe(false);
      const unmark = markPress("상세에 적용");
      try {
        hand(inputOf("이름"));
        await act(async () => open({ ...A, name: "나" }));
      } finally {
        unmark();
      }
      expect(s.touched()).toBe(true);
      expect(handOf("t9")).toBe(true);
      s.markClean({ el: s.findButton("등록").el(), place: "" }, { aiOnly: true });
      expect(s.touched()).toBe(true);
    });

    it("ai_press_after_side_panel_click: 확인 카드 [계속] 처럼 화면 밖 옆 칸을 누른 뒤 AI 가 누른 단추의 값은 사람 손이 아니다(재검토 2)", async () => {
      await act(async () => open(A));
      const s = session();
      const aside = document.createElement("aside");
      aside.className = "portal-shell__side-panel";
      const go = document.createElement("button");
      aside.appendChild(go);
      document.body.appendChild(aside);
      try {
        hand(go);
        const unmark = markPress("역할그룹등록");
        try {
          await act(async () => open({ ...A, name: "나" }));
        } finally {
          unmark();
        }
        expect(s.touched()).toBe(true);
        expect(handOf("t9")).toBe(false);
      } finally {
        aside.remove();
      }
    });

    it("ai_only_mark_clean: aiOnly 로 부르면 AI 가 넣기만 한 폼은 깨끗해지고, 사람이 손으로 고친 폼은 그대로 고친 것이다(최종 검토 2 G9 좁힘)", async () => {
      await act(async () => open(A));
      const s = session();
      const reg = () => ({ el: s.findButton("등록").el(), place: "" });
      const key = () => s.describe()?.forms[0].key as string;
      s.fillCell("form", key(), "이름", "나");
      await act(async () => void s.commit());
      expect(s.touched()).toBe(true);
      s.markClean(reg(), { aiOnly: true });
      expect(s.touched()).toBe(false);
      // 사람이 손으로 고친 뒤 AI 가 더 넣어도 aiOnly 로는 지우지 않는다.
      hand(inputOf("이름"));
      await act(async () => open({ ...A, name: "다" }));
      hand(document.body, "pointerdown");
      s.fillCell("form", key(), "메모", "AI 메모");
      await act(async () => void s.commit());
      s.markClean(reg(), { aiOnly: true });
      expect(s.touched()).toBe(true);
      // 그냥 부르면(저장 단추) 사람이 고친 것까지 깨끗해지고, 그 뒤 AI 만 넣으면 다시 aiOnly 로 지운다.
      s.markClean(reg());
      expect(s.touched()).toBe(false);
      s.fillCell("form", key(), "메모", "AI 메모 2");
      await act(async () => void s.commit());
      s.markClean(reg(), { aiOnly: true });
      expect(s.touched()).toBe(false);
    });

    it("human_typing_real_input: 공통 Input 에 실제로 글을 치면(input 이벤트 → onChange) 고친 것이다", async () => {
      await act(async () => open(A));
      const s = session();
      const el = inputOf("이름");
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(el, "나");
        el.dispatchEvent(new Event("input", { bubbles: true }));
      });
      expect(values(s)["이름"]).toBe("나");
      expect(s.touched()).toBe(true);
    });

    it("human_edit_old_gesture: 오래전 손짓 뒤에 온 값은 화면이 불러온 값이다", async () => {
      await act(async () => open(A));
      const s = session();
      const now = Date.now();
      const clock = vi.spyOn(Date, "now").mockReturnValue(now);
      try {
        hand(inputOf("이름"));
        clock.mockReturnValue(now + 5_000);
        await act(async () => open({ ...A, memo: "늦게 온 값" }));
        expect(s.touched()).toBe(false);
      } finally {
        clock.mockRestore();
      }
    });

    it("save_then_reload_clean: 저장 뒤 화면이 다시 읽어 한 칸이 바뀌어도 깨끗하다(#1)", async () => {
      await act(async () => open(A));
      const s = session();
      s.fillCell("form", s.describe()?.forms[0].key as string, "이름", "나");
      await act(async () => void s.commit());
      expect(s.touched()).toBe(true);
      s.markClean({ el: s.findButton("등록").el(), place: "" });
      // 서버가 채운 시작일을 다시 읽는다.
      await act(async () => open({ ...A, name: "나", day: "2026-12-04" }));
      expect(s.touched()).toBe(false);
    });
  });

  it("다른 건이 열리면 행 키가 바뀌어 앞 건의 되돌리기가 새 건을 건드리지 않는다", async () => {
    await act(async () => open(A));
    const s = session();
    const key = s.describe()?.forms[0].key as string;
    s.fillCell("form", key, "이름", "나");
    let r!: ReturnType<typeof s.commit>;
    await act(async () => void (r = s.commit()));
    await act(async () => open({ ...A, code: "B", name: "나", memo: "다른 건" }));
    expect(s.describe()?.forms[0].key).not.toBe(key);
    let u!: ReturnType<typeof s.undo>;
    await act(async () => void (u = s.undo(r.applied)));
    expect(u).toMatchObject({ undone: 0 });
    expect(values(s)["이름"]).toBe("나");
  });

  it("신규 단추로 새로 쓰기를 열고, 저장일 수 있는 [등록]은 누르지 못한다", async () => {
    await act(async () => open(A));
    const s = session();
    await expect(during(() => s.newForm())).rejects.toThrow("단위 등록, 추가");
    await expect(during(() => s.newForm("등록"))).rejects.toThrow("단위 등록");
    const r = await during(() => s.newForm("단위 등록"));
    expect(r.key).toBe(s.describe()?.forms[0].key);
    s.fillCell("form", r.key, "코드", "NEW");
    await act(async () => void s.commit());
    expect(values(s)["코드"]).toBe("NEW");
    expect(saved).toBe(0);
  });

  it("대화 상자가 열리면 그 안의 폼만 보이고 채울 수 있다", async () => {
    const dialogs = () => document.querySelectorAll('[aria-modal="true"]').length;
    const s = session((n) => (dialogs() > n ? "대화 상자" : null));
    const r = await during(() => s.newForm("추가"));
    expect(r.forms).toEqual([{ gridId: "dialog", key: "입력" }]);
    expect(s.describe()?.forms[0]).toMatchObject({ title: "새 항목", fields: [{ key: "구분", value: "a" }] });
    s.fillCell("dialog", "입력", "구분", "비");
    let c!: ReturnType<typeof s.commit>;
    await act(async () => void (c = s.commit()));
    expect(c.skipped).toEqual([]);
    expect(values(s)).toEqual({ 구분: "b" });
  });
});

describe("폼 제목과 자리 — 그 폼이 놓인 자리의 제목만 쓴다(#6·#17)", () => {
  /** 컬럼 사전처럼 내용 패널 안에 목록 패널이 든 화면. */
  function Nested() {
    return h(
      PageLayout,
      { title: "사전", buttons: [] } as never,
      h(
        ContentPanel,
        null,
        h("p", { style: { fontWeight: 600 } }, "이름 만들기"),
        h(Input, { "aria-label": "논리명", value: "설비", onChange: () => {} }),
        h(GridPanel, { title: "분해 토큰" } as never, h("div", null, "표")),
      ),
      h(
        ContentPanel,
        null,
        h(Input, { "aria-label": "물리명", value: "EQP", onChange: () => {} }),
        h(Button, { onClick: () => {} }, "찾기"),
        h(GridPanel, { title: "실제 필드명" } as never, h("div", null, "표")),
      ),
      h(
        GridPanel,
        { title: "놓지 않은 것", titleExtra: h(Checkbox, { label: "놓인 것도 보기", checked: false, onChange: () => {} }) } as never,
        h("div", null, "표"),
      ),
    );
  }
  let root2: Root;
  let box2: HTMLDivElement;
  beforeEach(async () => {
    box2 = document.createElement("div");
    document.body.appendChild(box2);
    root2 = createRoot(box2);
    await act(async () =>
      root2.render(h(MantineProvider, null, h(TabPageContext.Provider, { value: { pageId: "mdm:y", serviceId: "", tabId: "t8" } }, h(Nested)))),
    );
  });
  afterEach(async () => {
    await act(async () => root2.unmount());
    box2.remove();
  });
  const describeT8 = () => createScreenSession(() => screenOpsStore.get("t8")).describe();

  it("own_title: 안에 든 목록의 제목을 빌리지 않는다 — 자리의 굵은 제목 글, 없으면 「입력」", () => {
    const forms = describeT8()?.forms ?? [];
    expect(forms.map((f) => [f.title, f.fields.map((c) => c.key)])).toEqual([
      ["이름 만들기", ["논리명"]],
      ["입력", ["물리명"]],
      ["놓지 않은 것", ["놓인 것도 보기"]],
    ]);
    // 단추 자리도 같은 규칙 — 제목 없는 자리의 단추는 이웃 목록 이름을 받지 않는다.
    expect(describeT8()?.buttons.find((b) => b.label === "찾기")?.place).toBe("");
    // 본문 단추는 놓인 곳을 알린다 — 자리 없는 본문 단추의 카드는 열린 폼 전부로 넓히지 않는다(#34).
    expect(createScreenSession(() => screenOpsStore.get("t8")).findButton("찾기").source).toBe("body");
  });

  it("forms_around_button: 제목 없는 자리의 단추도 같은 자리의 폼과 짝짓는다(13d 수정 1회 X2)", () => {
    const s = createScreenSession(() => screenOpsStore.get("t8"));
    const forms = s.describe()?.forms ?? [];
    const ids = s.formsAround(s.findButton("찾기").el());
    expect(ids.map((id) => forms.find((f) => f.gridId === id)?.fields.map((c) => c.key))).toEqual([["물리명"]]);
    expect(s.formsAround(null)).toEqual([]);
  });

  it("list_toolbar: 목록 머리(제목 줄)에만 놓인 칸은 건이 아니라 목록 도구라고 알린다", () => {
    const forms = describeT8()?.forms ?? [];
    expect(forms.map((f) => f.toolbar ?? false)).toEqual([false, false, true]);
  });
});

describe("컬럼 사전 「컬럼명 자동 생성」 자리 — 제목 있는 그리드를 품은 도구 자리(13e W4 #6·#8)", () => {
  /** columnMng 모양: 굵은 제목 글 · 도구 칸(생성 방향·바꿀 이름) · [분해] · 머리줄을 스스로 그리는 그리드 「분해 토큰」, 옆 자리 「컬럼 상세」. */
  function ColumnLike() {
    return h(
      PageLayout,
      { title: "컬럼 사전", buttons: [{ id: "btn_save", label: "저장", onClick: () => {} }] } as never,
      h(
        ContentPanel,
        null,
        h(
          "div",
          SCREEN_TOOL_AREA,
          h("p", { style: { fontWeight: 600 } }, "컬럼명 자동 생성"),
          h(Select, { "aria-label": "생성 방향", value: "FORWARD", options: [{ value: "FORWARD", label: "한국어 → 물리명" }], onChange: () => {} }),
          h(Input, { "aria-label": "바꿀 이름", value: "라인 상태 코드", onChange: () => {} }),
          h(Button, { aiPress: "direct", onClick: () => {} }, "분해"),
          h(AgDataGrid, { gridId: "nameTokens", title: "분해 토큰", columns: [{ key: "seq", header: "순번" }], data: [{ seq: 1 }], rowKey: "seq", height: "auto" } as never),
        ),
      ),
      h(ContentPanel, null, h("p", { style: { fontWeight: 600 } }, "컬럼 상세"), h(Input, { "aria-label": "논리명", value: "라인 상태 코드", onChange: () => {} })),
    );
  }
  let root3: Root;
  let box3: HTMLDivElement;
  beforeEach(async () => {
    box3 = document.createElement("div");
    document.body.appendChild(box3);
    root3 = createRoot(box3);
    await act(async () =>
      root3.render(h(MantineProvider, null, h(TabPageContext.Provider, { value: { pageId: "mdm:dma/columnMng", serviceId: "", tabId: "t10" } }, h(ColumnLike)))),
    );
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
  });
  afterEach(async () => {
    await act(async () => root3.unmount());
    box3.remove();
  });
  const describeT10 = () => createScreenSession(() => screenOpsStore.get("t10")).describe();

  it("own_title_self_header_grid: 머리줄을 스스로 그리는 그리드의 제목도 자리 제목으로 빌리지 않는다", () => {
    expect(box3.querySelector(".cm-grid-with-header .grid-panel-title-text")?.textContent).toBe("분해 토큰");
    const forms = describeT10()?.forms ?? [];
    expect(forms.map((f) => f.title)).toEqual(["컬럼명 자동 생성", "컬럼 상세"]);
    expect(describeT10()?.buttons.find((b) => b.label === "분해")?.place).toBe("컬럼명 자동 생성");
  });

  it("tool_area: 도구 자리(SCREEN_TOOL_AREA)의 칸은 건이 아니라 도구라고 알린다 — 다른 자리 단추의 확인 카드에 싣지 않는다", () => {
    const forms = describeT10()?.forms ?? [];
    expect(forms.map((f) => [f.title, f.toolbar ?? false])).toEqual([
      ["컬럼명 자동 생성", true],
      ["컬럼 상세", false],
    ]);
  });
});

describe("읽기 전용 카드 폼은 자동 폼을 밀어내지 않는다(13d 수정 1회 X1)", () => {
  const noop = () => {};
  /** 팀 기본 권한처럼 화면이 확인 카드용 읽기 전용 폼을 올리고, 고르기·사유는 공통 입력 부품인 화면. */
  function Card({ title, dialog }: { title: string; dialog?: boolean }) {
    useFormScreenOps({ formId: dialog ? "cardSave" : "card", title, fields: [{ key: "D7", label: "품질팀", readOnly: true }], values: { D7: "+ 그룹 A" }, recordKey: "팀 1곳", dirty: false, dialog, onChange: noop });
    return null;
  }
  function Reason() {
    const [memo, setMemo] = useState("");
    return h(FormGroup, { label: "사유 *", children: h(Textarea, { value: memo, onChange: setMemo }) });
  }
  let openSave: (on: boolean) => void;
  function TeamStd() {
    const [save, setSave] = useState(false);
    openSave = setSave;
    return h(
      PageLayout,
      { title: "팀 표준", buttons: [] } as never,
      h(Card, { title: "저장 안 한 변경" }),
      h(GridPanel, { title: "팀 표준" } as never, h(FormGroup, { label: "그룹 고르기", children: h(Select, { value: "", onChange: noop, options: [{ value: "A", label: "그룹 A" }] }) })),
      save ? h("div", { role: "dialog", "aria-modal": "true", "aria-label": "팀 표준 저장" }, h(Card, { title: "팀 표준 저장", dialog: true }), h(Reason)) : null,
    );
  }
  let root3: Root;
  let box3: HTMLDivElement;
  beforeEach(async () => {
    box3 = document.createElement("div");
    document.body.appendChild(box3);
    root3 = createRoot(box3);
    await act(async () => root3.render(h(MantineProvider, null, h(TabPageContext.Provider, { value: { pageId: "mcm:z", serviceId: "", tabId: "t7" } }, h(TeamStd)))));
  });
  afterEach(async () => {
    await act(async () => root3.unmount());
    box3.remove();
  });
  const s7 = () => createScreenSession(() => screenOpsStore.get("t7"));

  it("card_form_keeps_auto_forms: 화면의 고르기 칸과 대화 상자의 사유 칸이 그대로 오르고 채울 수 있다", async () => {
    expect(s7().describe()?.forms.map((f) => f.title)).toEqual(["저장 안 한 변경", "팀 표준"]);
    await act(async () => openSave(true));
    const s = s7();
    const forms = s.describe()?.forms ?? [];
    // 화면이 직접 올린 화면 쪽 폼은 대화 상자가 떠도 남는다(전과 같음). 화면 쪽 자동 폼은 대화 상자에 가려 빠진다.
    expect(forms.map((f) => [f.title, f.fields.map((c) => c.key)])).toEqual([
      ["저장 안 한 변경", ["D7"]],
      ["팀 표준 저장", ["D7"]],
      ["팀 표준 저장", ["사유"]],
    ]);
    const reason = forms[2];
    s.fillCell(reason.gridId, reason.key as string, "사유", "그룹 정리");
    let c!: ReturnType<typeof s.commit>;
    await act(async () => void (c = s.commit()));
    expect(c.skipped).toEqual([]);
    expect(s.describe()?.forms[2].fields[0].value).toBe("그룹 정리");
  });
});

describe("단추가 넣은 값은 고친 값이다 — 건 열기와 가른다(13g A1, 컬럼 사전 [상세에 적용])", () => {
  type R = { name: string; phys: string; label: string };
  let load: (r: R | null) => void;
  /** 컬럼 사전 모양: 머리 [신규] · 도구 자리의 [상세에 적용](세 칸을 한꺼번에 채움) · 상세 폼. */
  function ApplyLike() {
    const [r, set] = useState<R | null>(null);
    load = set;
    const change = (k: keyof R) => (v: string) => set((p) => ({ ...(p as R), [k]: v }));
    return h(
      PageLayout,
      {
        title: "사전",
        buttons: [
          { id: "btn_new", label: "신규", onClick: () => set({ name: "", phys: "", label: "" }) },
          // 지운 뒤 화면이 다음 건을 다시 읽는다.
          { id: "btn_delete", label: "삭제", action: "delete", onClick: () => set({ name: "다음 건", phys: "NEXT", label: "다음" }) },
          { id: "btn_clear", label: "초기화", onClick: () => set({ name: "", phys: "", label: "" }) },
          { id: "btn_back", label: "되돌리기", action: "cancel", onClick: () => set({ name: "원래", phys: "ORIG", label: "원래" }) },
        ],
      } as never,
      h(ContentPanel, null, h("div", SCREEN_TOOL_AREA, h("p", { style: { fontWeight: 600 } }, "자동 생성"), h(Button, { aiPress: "direct", onClick: () => set((p) => ({ ...(p as R), name: "설비 번호", phys: "EQP_NO", label: "설비번호" })) }, "상세에 적용"))),
      h(
        GridPanel,
        { title: "상세" } as never,
        h("table", null, h("tbody", null,
          row("논리명", h(Input, { key: 1, value: r?.name ?? "", onChange: change("name"), disabled: !r })),
          row("물리명", h(Input, { key: 1, value: r?.phys ?? "", onChange: change("phys"), disabled: !r })),
          row("표시명", h(Input, { key: 1, value: r?.label ?? "", onChange: change("label"), disabled: !r })),
        )),
      ),
    );
  }
  let root5: Root;
  let box5: HTMLDivElement;
  beforeEach(async () => {
    box5 = document.createElement("div");
    document.body.appendChild(box5);
    root5 = createRoot(box5);
    await act(async () => root5.render(h(MantineProvider, null, h(TabPageContext.Provider, { value: { pageId: "mdm:apply", serviceId: "", tabId: "t13" } }, h(ApplyLike)))));
  });
  afterEach(async () => {
    await act(async () => root5.unmount());
    box5.remove();
  });
  const s13 = () => createScreenSession(() => screenOpsStore.get("t13"));
  const detail = (s: ReturnType<typeof s13>) => s.describe()?.forms.find((f) => f.title === "상세");

  it("apply_press_touched: [신규] 뒤 AI 가 누른 [상세에 적용] 이 여러 칸을 채우면 고친 것이다 — 건 키는 그대로", async () => {
    const s = s13();
    const started = await during(() => s.newForm("신규"));
    const key = detail(s)?.key;
    expect(started.key).toBe(key);
    expect(s.touched()).toBe(false);
    const apply = s.findButton("상세에 적용");
    await during(() => s.pressButton(apply, { confirmed: false, stillValid: () => true }));
    const d = detail(s);
    expect(d?.fields.map((f) => f.value)).toEqual(["설비 번호", "EQP_NO", "설비번호"]);
    // 다른 건이 열린 것이 아니다 — 같은 건 키, 고친 폼(다른 건을 열기 전에 묻는다).
    expect(d?.key).toBe(key);
    expect(d?.edited).toBe(true);
    expect(s.touched()).toBe(true);
    // AI 가 누른 단추가 넣은 값은 사람 손이 아니다(재검토 2).
    expect(handOf("t13", "상세")).toBe(false);
  }, 20_000);

  it("real_load_after_apply: 그 뒤 화면이 다른 건을 불러오면(단추 없이 여러 칸 바뀜) 건 키가 바뀌고 고친 것이 아니다", async () => {
    const s = s13();
    await during(() => s.newForm("신규"));
    await during(() => s.pressButton(s.findButton("상세에 적용"), { confirmed: false, stillValid: () => true }));
    const key = detail(s)?.key;
    expect(s.touched()).toBe(true);
    await act(async () => load({ name: "주문 용도 명", phys: "ORD_USG_NM", label: "주문용도명" }));
    expect(detail(s)?.key).not.toBe(key);
    expect(s.touched()).toBe(false);
  }, 20_000);

  it("human_apply_touched: 사람이 누른 [상세에 적용] 도 여러 칸을 채우면 고친 것이다 — 건 키는 그대로(13g A1·A4)", async () => {
    const s = s13();
    await during(() => s.newForm("신규"));
    const key = detail(s)?.key;
    const el = s.findButton("상세에 적용").el() as HTMLElement;
    await act(async () => {
      el.dispatchEvent(new Event("pointerdown", { bubbles: true }));
      el.click();
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(detail(s)?.fields.map((f) => f.value)).toEqual(["설비 번호", "EQP_NO", "설비번호"]);
    expect(detail(s)?.key).toBe(key);
    expect(s.touched()).toBe(true);
    // 사람이 누른 값 넣는 단추(handApply)는 사람 손이다(재검토 2).
    expect(handOf("t13", "상세")).toBe(true);
  }, 20_000);

  it("confirmed_write_reload_is_load: AI 가 확인받고 누른 [삭제] 뒤 화면이 다시 읽은 값은 고친 것이 아니다(fix 1)", async () => {
    await act(async () => load({ name: "가", phys: "A", label: "가" }));
    const s = s13();
    const key = detail(s)?.key;
    await during(() => s.pressButton(s.findButton("삭제"), { confirmed: true, stillValid: () => true }));
    expect(detail(s)?.fields.map((f) => f.value)).toEqual(["다음 건", "NEXT", "다음"]);
    expect(detail(s)?.key).not.toBe(key);
    expect(s.touched()).toBe(false);
  }, 20_000);

  it("cancel_action_is_load: action cancel 단추가 되돌린 값은 고친 것이 아니다 — AI 가 눌러도(fix 1)", async () => {
    await act(async () => load({ name: "가", phys: "A", label: "가" }));
    const s = s13();
    const back = s.findButton("되돌리기");
    await during(() => s.pressButton(back, { confirmed: back.kind === "confirm", stillValid: () => true }));
    expect(detail(s)?.fields.map((f) => f.value)).toEqual(["원래", "ORIG", "원래"]);
    expect(s.touched()).toBe(false);
  }, 20_000);

  it("human_clear_is_load: 사람이 누른 [초기화] 가 칸을 비운 것은 고친 것이 아니다(fix 1)", async () => {
    await act(async () => load({ name: "가", phys: "A", label: "가" }));
    const s = s13();
    const el = s.findButton("초기화").el() as HTMLElement;
    await act(async () => {
      el.dispatchEvent(new Event("pointerdown", { bubbles: true }));
      el.click();
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(detail(s)?.fields.map((f) => f.value)).toEqual(["", "", ""]);
    expect(s.touched()).toBe(false);
  }, 20_000);

  it("confirm_modal_reload_is_load: 확인 대화 상자(입력 칸 없음) [확인] 직후 다시 읽은 값은 고친 것이 아니다(fix 1)", async () => {
    await act(async () => load({ name: "가", phys: "A", label: "가" }));
    const s = s13();
    const key = detail(s)?.key;
    const modal = document.createElement("div");
    modal.setAttribute("aria-modal", "true");
    modal.innerHTML = "<p>삭제할까요?</p><button>확인</button>";
    document.body.appendChild(modal);
    try {
      const ok = modal.querySelector("button") as HTMLElement;
      await act(async () => {
        ok.dispatchEvent(new Event("pointerdown", { bubbles: true }));
        ok.click();
        load({ name: "나", phys: "B", label: "나" });
      });
      await act(async () => {
        await new Promise((r) => setTimeout(r, 0));
      });
      expect(detail(s)?.key).not.toBe(key);
      expect(s.touched()).toBe(false);
    } finally {
      modal.remove();
    }
  }, 20_000);

  it("outside_button_not_apply: 화면 밖 단추(채팅 확인 카드 [확인])를 누른 직후 다른 건이 열리면 건 열기다 — 같은 화면 단추만 가른다", async () => {
    await act(async () => load({ name: "가", phys: "A", label: "가" }));
    const s = s13();
    const key = detail(s)?.key;
    const chat = document.createElement("button");
    chat.textContent = "확인";
    document.body.appendChild(chat);
    try {
      await act(async () => {
        chat.dispatchEvent(new Event("pointerdown", { bubbles: true }));
        chat.click();
        load({ name: "나", phys: "B", label: "나" });
      });
      await act(async () => {
        await new Promise((r) => setTimeout(r, 0));
      });
      expect(detail(s)?.key).not.toBe(key);
      expect(s.touched()).toBe(false);
    } finally {
      chat.remove();
    }
  }, 20_000);

  it("human_new_is_load: 사람이 누른 [신규] 는 전처럼 건 열기다", async () => {
    await act(async () => load({ name: "가", phys: "A", label: "가" }));
    const s = s13();
    const key = detail(s)?.key;
    const el = s.findButton("신규").el() as HTMLElement;
    await act(async () => {
      el.dispatchEvent(new Event("pointerdown", { bubbles: true }));
      el.click();
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(detail(s)?.key).not.toBe(key);
    expect(s.touched()).toBe(false);
  }, 20_000);

  it("new_press_is_load: AI 가 누른 [신규] 가 칸을 비우는 것은 건 열기다 — 고친 것이 아니다", async () => {
    await act(async () => load({ name: "가", phys: "A", label: "가" }));
    const s = s13();
    const key = detail(s)?.key;
    await during(() => s.pressButton(s.findButton("신규"), { confirmed: false, stillValid: () => true }));
    expect(detail(s)?.key).not.toBe(key);
    expect(s.touched()).toBe(false);
  }, 20_000);
});

it("새로 쓰기 단추 이름", () => {
  expect(["신규", "추가", "행추가", "행복사", "+ 항목 추가", "새 작업", "단위 등록"].every((l) => isNewButtonLabel(l))).toBe(true);
  expect(["등록", "저장", "재등록", "삭제", "만들기", "조회", "확정", "새 버전(major)"].some((l) => isNewButtonLabel(l))).toBe(false);
  expect(isNewButtonLabel("등록", ["조회", "등록", "저장"])).toBe(true);
  expect(isNewButtonLabel("등록", ["조회", "등록"])).toBe(false);
});
