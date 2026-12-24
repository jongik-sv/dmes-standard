/**
 * 포털 머리 종 단추의 지난 알림 — 화면에 떴다 사라진 알림(Mantine notifications)을 모아 이 브라우저에 둔다.
 *
 * <p>서버에는 저장하지 않는다. 다른 PC·다른 브라우저에서는 보이지 않고, 로그아웃하면 지운다(공용 단말).
 * 사용자를 아직 모르면(확인 전) 저장하지 않고 메모리에만 둔다.
 */
import { notificationsStore, type NotificationData } from "@mantine/notifications";
import { readSecureJson, removeSecureValue, writeSecureJson } from "../secure-storage";
import { nodeText } from "./record-overlay";

/** 남기는 최대 건수. 넘으면 오래된 것부터 버린다. */
export const NOTIFICATION_HISTORY_MAX = 50;
/** 알림이 나온 탭 — `useMessage` 가 토스트에 붙인다. 없으면 지금 보고 있는 탭으로 본다. */
export const NOTIFICATION_TAB_ATTR = "data-tab-id";
/** 지난 알림에 모으지 않는 알림 — 종 목록에 서버 알림({@link PortalInboxItem})으로 이미 있다. */
export const NOTIFICATION_SKIP_ATTR = "data-skip-history";
const STORAGE_PART = ".notifications.";

export type NotificationKind = "success" | "info" | "warning" | "error";

export interface NotificationEntry {
  id: string;
  /** 뜬 시각(ms). */
  at: number;
  kind: NotificationKind;
  title: string;
  message: string;
  /** 알림이 나온 화면 이름. 모르면 "". */
  screen: string;
  read: boolean;
}

const KIND_BY_COLOR: Record<string, NotificationKind> = {
  red: "error",
  danger: "error",
  error: "error",
  orange: "warning",
  yellow: "warning",
  green: "success",
  teal: "success",
};

export function notificationKind(color: unknown): NotificationKind {
  return KIND_BY_COLOR[String(color ?? "")] ?? "info";
}

/** 사용자별 저장 키. 사용자를 모르면 null(저장하지 않는다). */
export function notificationStorageKey(storageKey: string, userId: string): string | null {
  return userId ? `${storageKey}${STORAGE_PART}${userId}` : null;
}

export function readNotificationHistory(key: string): NotificationEntry[] {
  const saved = readSecureJson<NotificationEntry[]>(key);
  if (!Array.isArray(saved)) return [];
  return saved.filter((n) => n && typeof n.id === "string" && typeof n.at === "number" && typeof n.message === "string");
}

export function writeNotificationHistory(key: string, entries: NotificationEntry[]): void {
  try {
    if (entries.length === 0) removeSecureValue(key);
    else writeSecureJson(key, entries);
  } catch {
    // 저장 공간이 없으면 이 화면에서만 보인다.
  }
}

/** 이 포털의 지난 알림을 모두 지운다(로그아웃). */
export function clearNotificationHistory(storageKey: string): void {
  if (typeof window === "undefined" || !window.localStorage) return;
  const prefix = `${storageKey}${STORAGE_PART}`;
  const keys: string[] = [];
  for (let i = 0; i < localStorage.length; i += 1) {
    const key = localStorage.key(i);
    if (key?.startsWith(prefix)) keys.push(key);
  }
  keys.forEach((key) => localStorage.removeItem(key));
}

/** 새 알림을 앞에 붙이고 최대 건수로 자른다. */
export function prependNotifications(list: NotificationEntry[], added: NotificationEntry[]): NotificationEntry[] {
  const ids = new Set(added.map((n) => n.id));
  return [...added, ...list.filter((n) => !ids.has(n.id))].slice(0, NOTIFICATION_HISTORY_MAX);
}

let sequence = 0;

/**
 * 지금부터 뜨는 알림을 하나씩 넘긴다. 동시에 3개까지만 보이고 나머지는 줄을 서므로 줄 선 것도 뜬 것으로 본다.
 * @returns 그만 듣기
 */
export function watchNotifications(onAdd: (entry: NotificationEntry, tabId: string | undefined) => void): () => void {
  const idsOf = (s: { notifications: NotificationData[]; queue: NotificationData[] }) => [...s.notifications, ...s.queue];
  // 떠 있는 동안만 기억한다 — 같은 id 로 나중에 다시 띄운 알림은 새 알림이다.
  let shown = new Set(idsOf(notificationsStore.getState()).map((n) => n.id));
  return notificationsStore.subscribe((state) => {
    const now = idsOf(state);
    const before = shown;
    shown = new Set(now.map((n) => n.id));
    for (const n of now) {
      if (before.has(n.id) || n[NOTIFICATION_SKIP_ATTR]) continue;
      const title = nodeText(n.title).trim();
      const message = nodeText(n.message).trim();
      if (!title && !message) continue;
      const at = Date.now();
      sequence += 1;
      onAdd(
        { id: `${at}-${sequence}-${Math.random().toString(36).slice(2, 7)}`, at, kind: notificationKind(n.color), title: message ? title : "", message: message || title, screen: "", read: false },
        n[NOTIFICATION_TAB_ATTR] as string | undefined
      );
    }
  });
}

/** 오늘이면 「14:05」, 아니면 「12-22 14:05」. */
export function notificationTime(at: number, now: number = Date.now()): string {
  const d = new Date(at);
  const p = (v: number) => String(v).padStart(2, "0");
  const time = `${p(d.getHours())}:${p(d.getMinutes())}`;
  return d.toDateString() === new Date(now).toDateString() ? time : `${p(d.getMonth() + 1)}-${p(d.getDate())} ${time}`;
}
