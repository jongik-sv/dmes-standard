/** @vitest-environment happy-dom */
/** 포털 머리 종 단추 — 화면에 떴다 사라진 알림을 모아 다시 보인다. */
import { act, createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { notifications, notificationsStore } from "@mantine/notifications";
import { MessageProvider, useMessage } from "../../src/components/message-provider";
import { TabPageContext } from "../../src/portal-shell/tab-page-context";
import { NotificationBell, type PortalInboxItem, type PortalShellInbox } from "../../src/portal-shell/NotificationBell";
import {
  NOTIFICATION_HISTORY_MAX,
  clearNotificationHistory,
  notificationKind,
  notificationTime,
  readNotificationHistory,
} from "../../src/portal-shell/notification-history";
import { renderWithMantine, rerender, type Rendered } from "./mantine-test-utils";

if (typeof globalThis.localStorage === "undefined") {
  const store = new Map<string, string>();
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, String(value)),
      removeItem: (key: string) => void store.delete(key),
      clear: () => store.clear(),
      key: (index: number) => [...store.keys()][index] ?? null,
      get length() {
        return store.size;
      },
    },
  });
}

const user = vi.hoisted(() => ({ id: "u1" }));
vi.mock("../../src/portal-shell/use-current-user-id", () => ({ useCurrentUserId: () => user.id }));

const KEY = "t.notifications.u1";
const titles: Record<string, string> = { t1: "기존 컬럼 관리" };
const bell = () => createElement(NotificationBell, { storageKey: "t", getScreenTitle: (id?: string) => (id ? titles[id] : "지금 화면") });
const tid = (id: string) => document.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
const count = () => tid("portal-notifications-count")?.textContent ?? null;
const items = () => [...document.querySelectorAll<HTMLElement>(".portal-shell__bell-item")];
const click = (id: string) => act(() => void tid(id)?.dispatchEvent(new MouseEvent("click", { bubbles: true })));
const toast = (data: Parameters<typeof notifications.show>[0]) => act(() => void notifications.show(data));

let r: Rendered | null = null;
beforeEach(() => {
  user.id = "u1";
  localStorage.clear();
  sessionStorage.clear();
});
afterEach(() => {
  r?.unmount();
  r = null;
  act(() => notifications.clean());
  act(() => notifications.cleanQueue());
});

describe("NotificationBell", () => {
  it("떴다 사라진 알림을 최신순으로 모으고, 열면 읽음으로 바꾼다", () => {
    r = renderWithMantine(bell());
    expect(count()).toBeNull();
    toast({ message: "저장했습니다", color: "green" });
    toast({ title: "오류", message: "연결 실패", color: "danger" });
    act(() => notifications.clean());
    expect(count()).toBe("2");
    expect(tid("portal-notifications")?.getAttribute("aria-label")).toBe("알림, 안 읽음 2건");
    click("portal-notifications");
    expect(items().map((i) => i.dataset.kind)).toEqual(["error", "success"]);
    expect(items()[0].textContent).toContain("오류연결 실패지금 화면 · ");
    expect(items().every((i) => i.dataset.new === "true")).toBe(true);
    expect(count()).toBeNull();
    expect(readNotificationHistory(KEY).every((n) => n.read)).toBe(true);
    click("portal-notifications");
    click("portal-notifications");
    expect(items().some((i) => i.dataset.new)).toBe(false);
  });

  it("줄 서서 아직 안 보인 알림도 한 번만 모은다", () => {
    r = renderWithMantine(bell());
    for (let i = 0; i < 8; i++) toast({ message: `알림 ${i}` });
    act(() => notifications.clean());
    expect(count()).toBe("8");
  });

  it("다시 열어도 남아 있고, 최대 건수를 넘으면 오래된 것을 버린다", () => {
    r = renderWithMantine(bell());
    for (let i = 0; i < NOTIFICATION_HISTORY_MAX + 3; i++) toast({ message: `알림 ${i}` });
    r.unmount();
    r = renderWithMantine(bell());
    expect(count()).toBe(String(NOTIFICATION_HISTORY_MAX));
    expect(readNotificationHistory(KEY)[0].message).toBe(`알림 ${NOTIFICATION_HISTORY_MAX + 2}`);
  });

  it("사용자 확인 전 알림은 저장하지 않다가 확인되면 저장하고, 다른 사용자에게는 보이지 않는다", () => {
    user.id = "";
    r = renderWithMantine(bell());
    toast({ message: "먼저 뜬 알림" });
    expect(count()).toBe("1");
    expect(localStorage.length).toBe(0);
    user.id = "u1";
    rerender(r, bell());
    expect(readNotificationHistory(KEY)).toHaveLength(1);
    user.id = "u2";
    rerender(r, bell());
    expect(count()).toBeNull();
    expect(readNotificationHistory(KEY)).toHaveLength(1);
  });

  it("다른 브라우저 탭에서 바뀐 것을 따라간다", () => {
    r = renderWithMantine(bell());
    toast({ message: "하나" });
    localStorage.removeItem(KEY);
    act(() => void window.dispatchEvent(Object.assign(new Event("storage"), { key: KEY })));
    expect(count()).toBeNull();
  });

  it("모두 지우기·로그아웃은 저장한 것도 지운다", () => {
    r = renderWithMantine(bell());
    toast({ message: "하나" });
    click("portal-notifications");
    click("portal-notifications-clear");
    expect(items()).toHaveLength(0);
    expect(document.body.textContent).toContain("지난 알림이 없습니다");
    expect(localStorage.getItem(KEY)).toBeNull();
    toast({ message: "둘" });
    localStorage.setItem("other", "1");
    clearNotificationHistory("t");
    expect(localStorage.getItem(KEY)).toBeNull();
    expect(localStorage.getItem("other")).toBe("1");
  });

  it("showMessage 토스트에는 띄운 탭의 화면 이름을 붙인다", () => {
    let show: ReturnType<typeof useMessage>["showMessage"] = () => undefined;
    const Page = () => {
      show = useMessage().showMessage;
      return null;
    };
    const tab = { pageId: "p", serviceId: "", tabId: "t1" };
    r = renderWithMantine(createElement(MessageProvider, null, bell(), createElement(TabPageContext.Provider, { value: tab }, createElement(Page))));
    act(() => show({ message: "유추를 마쳤습니다", alertType: "success", toast: true }));
    expect(readNotificationHistory(KEY)[0]).toMatchObject({ screen: "기존 컬럼 관리", kind: "success", message: "유추를 마쳤습니다" });
  });

  it("색으로 종류를, 날짜로 시각 모양을 정한다", () => {
    expect([notificationKind("teal"), notificationKind("orange"), notificationKind("red"), notificationKind("dmes"), notificationKind(undefined)]).toEqual(["success", "warning", "error", "info", "info"]);
    const at = new Date(2026, 11, 23, 9, 5).getTime();
    expect(notificationTime(at, new Date(2026, 11, 23, 20).getTime())).toBe("09:05");
    expect(notificationTime(at, new Date(2026, 11, 24, 1).getTime())).toBe("12-23 09:05");
  });
});

describe("NotificationBell 서버 알림", () => {
  const T0 = new Date(2026, 11, 23, 9).getTime();
  const item = (id: string, min: number, over: Partial<PortalInboxItem> = {}): PortalInboxItem => ({ id, at: T0 + min * 60_000, kind: "success", title: `보고서 ${id}`, message: `${id} 결과`, source: "AI 예약", read: false, ...over });
  const withInbox = (items: PortalInboxItem[], over: Partial<PortalShellInbox> = {}) =>
    createElement(NotificationBell, { storageKey: "t", getScreenTitle: () => "지금 화면", inbox: { items, onOpen: vi.fn(), ...over } });
  const pressItem = (i: number) => act(() => void items()[i].dispatchEvent(new MouseEvent("click", { bubbles: true })));

  it("읽지 않은 서버 알림을 맨 위에, 나머지는 최신순으로 보인다. 목록을 열어도 읽음이 되지 않는다", () => {
    r = renderWithMantine(withInbox([item("a", 0), item("b", -60, { read: true, kind: "error" })]));
    toast({ message: "저장했습니다" });
    expect(count()).toBe("2");
    click("portal-notifications");
    expect(items().map((i) => i.querySelector(".portal-shell__bell-message")?.textContent)).toEqual(["a 결과", "저장했습니다", "b 결과"]);
    expect(items()[0].tagName).toBe("BUTTON");
    expect(items()[0].dataset.new).toBe("true");
    expect(items()[2].dataset.read).toBe("true");
    expect(items()[2].textContent).toContain("AI 예약 · ");
    expect(items()[2].textContent).toContain("읽음");
    expect(count()).toBe("1");
  });

  it("누르면 목록을 닫고 그 알림을 연다", () => {
    const onOpen = vi.fn();
    r = renderWithMantine(withInbox([item("a", 0), item("b", -1, { read: true })], { onOpen }));
    click("portal-notifications");
    pressItem(1);
    expect(onOpen).toHaveBeenCalledWith("b");
    expect(tid("portal-notifications-panel")).toBeNull();
  });

  it("새 서버 알림은 토스트로 한 번만 알리고 지난 알림에 따로 모으지 않는다", () => {
    r = renderWithMantine(withInbox([item("a", 0)]));
    expect(notificationsStore.getState().notifications.map((n) => n.title)).toEqual(["보고서 a"]);
    expect(readNotificationHistory(KEY)).toHaveLength(0);
    act(() => notifications.clean());
    rerender(r, withInbox([item("a", 0)]));
    r.unmount();
    r = renderWithMantine(withInbox([item("a", 0)]));
    expect(notificationsStore.getState().notifications).toHaveLength(0);
    rerender(r, withInbox([item("c", 2), item("b", 1), item("a", 0)]));
    expect(notificationsStore.getState().notifications.map((n) => n.message)).toEqual(["읽지 않은 알림이 2건 있습니다. 종 단추에서 확인하세요."]);
  });

  it("모두 지우기는 읽은 서버 알림만 넘기고 읽지 않은 것은 남긴다", () => {
    const onClear = vi.fn();
    r = renderWithMantine(withInbox([item("a", 0), item("b", -1, { read: true })], { onClear }));
    toast({ message: "저장했습니다" });
    click("portal-notifications");
    click("portal-notifications-clear");
    expect(onClear).toHaveBeenCalledWith(["b"]);
    expect(readNotificationHistory(KEY)).toHaveLength(0);
    rerender(r, withInbox([item("a", 0)], { onClear }));
    expect(items()).toHaveLength(1);
    expect(tid("portal-notifications-clear")?.hasAttribute("disabled")).toBe(true);
  });
});
