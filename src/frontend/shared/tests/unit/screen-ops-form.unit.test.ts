/** @vitest-environment happy-dom */

// 입력 폼(useFormScreenOps)이 등록소에 올라와 새로 쓰기·값 넣기·되돌리기가 되는지.
import { act, createElement, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { TabPageContext } from "../../src/portal-shell/tab-page-context";
import { createScreenSession, screenOpsStore, useFormScreenOps, type FormScreenField } from "../../src/screen-ops";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const FIELDS: FormScreenField[] = [
  { key: "TITLE", label: "제목", maxLength: 5 },
  { key: "KIND", label: "분류", type: "select", options: [{ value: "A", label: "가" }, { value: "B", label: "나" }] },
  { key: "DT", label: "날짜", type: "date" },
  { key: "ROLES", label: "역할", readOnly: true },
];
type V = Record<string, string>;
let canNew = true;
let asks = false;
let setForm: (v: V | null) => void;

function Screen() {
  const [form, set] = useState<V | null>(null);
  setForm = set;
  useFormScreenOps({
    formId: "notice",
    title: "공지 입력",
    fields: FIELDS,
    values: form,
    recordKey: form?.ID || "신규",
    dirty: false,
    onChange: (k, v) => set((p) => (p ? { ...p, [k]: v } : p)),
    onNew: canNew ? () => !asks && set({ TITLE: "", KIND: "A", DT: "" }) : undefined,
  });
  return null;
}

let root: Root;
const during = async <T,>(p: () => Promise<T>): Promise<T> => {
  const g = globalThis as Record<string, unknown>;
  g.IS_REACT_ACT_ENVIRONMENT = false;
  try {
    return await p();
  } finally {
    g.IS_REACT_ACT_ENVIRONMENT = true;
  }
};
const session = (blocked?: () => string | null) => createScreenSession(() => screenOpsStore.get("t1"), { blocked });
const settle = () => act(async () => void (await new Promise((r) => setTimeout(r, 30))));

beforeEach(async () => {
  canNew = true;
  asks = false;
  root = createRoot(document.createElement("div"));
  await act(async () => root.render(createElement(TabPageContext.Provider, { value: { pageId: "mcm:lsh/x", serviceId: "", tabId: "t1" } }, createElement(Screen))));
});
afterEach(async () => act(async () => root.unmount()));

describe("useFormScreenOps", () => {
  it("목록과 따로 보이고, 열린 것이 없으면 key 가 null 이다", () => {
    const d = session().describe();
    expect(d?.grids).toEqual([]);
    expect(d?.forms[0]).toMatchObject({ gridId: "notice", key: null, canNew: true });
    expect(d?.forms[0].fields.map((f) => [f.key, f.editable, f.date])).toEqual([["TITLE", true, false], ["KIND", true, false], ["DT", true, true], ["ROLES", false, false]]);
  });

  it("새로 쓰기를 열고 여러 칸을 넣고 되돌린다", async () => {
    const s = session();
    expect(() => s.fillCell("notice", "신규", "TITLE", "가")).toThrow("newForm");
    expect(await during(() => s.newForm())).toEqual({ key: "신규" });
    s.fillCell("notice", "신규", "TITLE", "점검");
    s.fillCell("notice", "신규", "KIND", "B");
    s.fillCell("notice", "신규", "DT", "2026-12-04");
    let applied: ReturnType<typeof s.commit>["applied"] = [];
    act(() => void ({ applied } = s.commit()));
    expect(applied).toHaveLength(3);
    expect((await s.rows("notice")).rows[0]).toMatchObject({ __key: "신규", TITLE: "점검", KIND: "B", DT: "2026-12-04" });
    act(() => void s.undo(applied));
    expect((await s.rows("notice")).rows[0]).toMatchObject({ TITLE: "", KIND: "A", DT: "" });
  });

  it("틀린 값·막힌 칸·다른 건은 거절한다", async () => {
    const s = session();
    await during(() => s.newForm("notice"));
    expect(() => s.fillCell("notice", "신규", "KIND", "나")).toThrow('"B"(나)');
    expect(() => s.fillCell("notice", "신규", "DT", "2026-02-30")).toThrow("YYYY-MM-DD");
    expect(() => s.fillCell("notice", "신규", "TITLE", "여섯글자이상")).toThrow("5자");
    expect(() => s.fillCell("notice", "신규", "ROLES", "x")).toThrow("직접");
    s.fillCell("notice", "신규", "TITLE", "가");
    act(() => setForm({ ID: "N1", TITLE: "다른 공지", KIND: "A", DT: "" }));
    await settle();
    expect(s.commit()).toMatchObject({ applied: [], skipped: [{ reason: "지금 폼은 N1 입니다." }] });
  });

  it("권한이 없으면 열지 않고, 확인 창이 뜨면 멈춘다", async () => {
    asks = true;
    let shown = false;
    const s = session(() => (shown ? "대화 상자" : null));
    setTimeout(() => (shown = true), 60);
    await expect(during(() => s.newForm())).rejects.toThrow("확인 창");
    canNew = false;
    act(() => setForm({ ID: "N1" }));
    await settle();
    await expect(session().newForm()).rejects.toThrow("권한");
    expect(session().describe()?.forms[0].canNew).toBe(false);
  });
});
