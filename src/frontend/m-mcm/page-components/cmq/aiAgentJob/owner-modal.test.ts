/** @vitest-environment happy-dom */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ searchOwners: vi.fn(), changeOwner: vi.fn(), showMessage: vi.fn(), lookup: {} as Record<string, unknown> }));
type P = Record<string, unknown> & { children?: unknown };
vi.mock("@dk-oasis/shared/form", async () => {
  const { createElement: el } = await import("react");
  return { Button: (p: P) => el("button", { type: "button", disabled: !!p.disabled, onClick: p.onClick as () => void }, p.children as never), NoticeBox: (p: P) => el("div", null, p.children as never) };
});
vi.mock("@dk-oasis/shared/modal", async () => {
  const { createElement: el } = await import("react");
  return { Modal: (p: P) => el("div", null, p.children as never, p.footer as never) };
});
vi.mock("@dk-oasis/shared/layout", () => ({ DETAIL_TABLE_STYLE: {}, DETAIL_LABEL_CELL: {}, DETAIL_VALUE_CELL: {} }));
vi.mock("@dk-oasis/shared/message-provider", () => ({ useMessage: () => ({ showMessage: mocks.showMessage }) }));
vi.mock("@dk-oasis/shared/lookup", async () => {
  const { createElement: el } = await import("react");
  return {
    LookupTextField: (p: P) => el("input", { "aria-label": "새 담당자", value: p.value as string, readOnly: true, onClick: p.onOpenPopup as () => void }),
    LookupModal: (p: P) => {
      mocks.lookup = p;
      return null;
    },
  };
});
vi.mock("./api", () => ({ searchOwners: mocks.searchOwners, changeOwner: mocks.changeOwner }));

import { OwnerModal } from "./OwnerModal";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const onClose = vi.fn();
const onChanged = vi.fn();
let host: HTMLDivElement;
let root: Root;
type Fetch = (q: { keyword: string; page: number; size: number }) => Promise<{ rows: { code: string; name: string }[]; totalElements: number }>;
const find = (keyword: string, page = 0, size = 20) => (mocks.lookup.fetchFn as Fetch)({ keyword, page, size });
const button = () => [...host.querySelectorAll("button")].find((b) => b.textContent === "변경")!;
const choose = () => act(async () => (mocks.lookup.onSelect as (r: unknown) => void)({ code: "U2", name: "이두리" }));

beforeEach(async () => {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root.render(createElement(OwnerModal, { job: { jobId: "a", jobNm: "아침 보고서", ownerNm: "김하나", ver: 3 }, onClose, onChanged })));
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.resetAllMocks();
});

describe("담당자 변경 창", () => {
  it("2자 이상일 때만 찾고, 받은 목록을 쪽으로 나눈다. 실패하면 서버 문구를 보인다", async () => {
    expect(await find("이")).toEqual({ rows: [], totalElements: 0 });
    expect(mocks.searchOwners).not.toHaveBeenCalled();
    mocks.searchOwners.mockResolvedValue([{ userId: "U2", userNm: "이두리", deptCd: "D1" }, { userId: "U3", userNm: "", deptCd: "" }]);
    expect(await find(" 이두 ", 1, 1)).toEqual({ rows: [{ code: "U3", name: "U3" }], totalElements: 2 });
    expect(mocks.searchOwners).toHaveBeenCalledWith("a", "이두");
    mocks.searchOwners.mockRejectedValue(new Error("예약을 찾을 수 없습니다"));
    expect((await find("이두")).rows).toEqual([]);
    expect(mocks.showMessage).toHaveBeenCalledWith(expect.objectContaining({ message: "예약을 찾을 수 없습니다", alertType: "error" }));
  });

  it("고르기만 해서는 바뀌지 않고 [변경] 을 눌러야 바뀐다", async () => {
    mocks.changeOwner.mockResolvedValue(undefined);
    expect(button().disabled).toBe(true);
    await choose();
    expect(host.querySelector<HTMLInputElement>('input[aria-label="새 담당자"]')?.value).toBe("이두리 (U2)");
    expect(mocks.changeOwner).not.toHaveBeenCalled();
    await act(async () => button().click());
    expect(mocks.changeOwner).toHaveBeenCalledWith("a", "U2", 3);
    expect(onChanged).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("서버가 거절하면 까닭을 보이고 창을 닫지 않는다", async () => {
    mocks.changeOwner.mockRejectedValue(new Error("새 담당자의 예약이 이미 5개입니다"));
    await choose();
    await act(async () => button().click());
    expect(mocks.showMessage).toHaveBeenCalledWith(expect.objectContaining({ message: expect.stringContaining("5개"), alertType: "error" }));
    expect(onClose).not.toHaveBeenCalled();
    expect(button().disabled).toBe(false);
  });
});
