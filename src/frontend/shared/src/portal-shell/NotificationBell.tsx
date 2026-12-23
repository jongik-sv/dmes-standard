"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Popover } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { IconAlertTriangle, IconBell, IconCircleCheck, IconCircleX, IconInfoCircle } from "@tabler/icons-react";
import {
  NOTIFICATION_SKIP_ATTR,
  notificationStorageKey,
  notificationTime,
  prependNotifications,
  readNotificationHistory,
  watchNotifications,
  writeNotificationHistory,
  type NotificationEntry,
  type NotificationKind,
} from "./notification-history";
import { useCurrentUserId } from "./use-current-user-id";

const KIND_ICON = { success: IconCircleCheck, info: IconInfoCircle, warning: IconAlertTriangle, error: IconCircleX } as const;
const KIND_LABEL: Record<NotificationKind, string> = { success: "완료", info: "안내", warning: "경고", error: "오류" };

const KIND_COLOR: Record<NotificationKind, string> = { success: "green", info: "dmes", warning: "orange", error: "danger" };
/** 새 서버 알림을 알리는 토스트가 떠 있는 시간. */
const INBOX_TOAST_MS = 8000;
/** 토스트로 알린 서버 알림을 기억하는 최대 건수. */
const TOLD_MAX = 300;

/** 서버가 관리하는 알림 한 건(예: AI 예약 결과). 눌러서 연 뒤에 화면이 `read` 를 바꾼다. */
export interface PortalInboxItem {
  id: string;
  /** 나온 시각(ms). */
  at: number;
  kind: NotificationKind;
  title: string;
  message: string;
  /** 알림을 만든 기능 이름. */
  source: string;
  read: boolean;
}

/** 종 목록에 함께 보이는 서버 알림. 바뀔 때만 새 객체를 넘긴다(포털 셸이 다시 그려진다). */
export interface PortalShellInbox {
  /** 최신순. */
  items: readonly PortalInboxItem[];
  onOpen: (id: string) => void;
  /** 「모두 지우기」 — 읽은 것만 넘긴다. 읽지 않은 것은 지우지 않는다. */
  onClear?: (readIds: string[]) => void;
}

const NO_ITEMS: readonly PortalInboxItem[] = [];

function readTold(key: string): string[] {
  try {
    const v: unknown = JSON.parse(sessionStorage.getItem(key) ?? "[]");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function writeTold(key: string, ids: string[]): void {
  try {
    sessionStorage.setItem(key, JSON.stringify(ids.slice(-TOLD_MAX)));
  } catch {
    // 저장하지 못하면 새로 고칠 때 한 번 더 알릴 뿐이다.
  }
}

export interface NotificationBellProps {
  /** 포털 저장 키 — 뒤에 사용자 ID 를 붙여 지난 알림을 둔다. */
  storageKey: string;
  /** 탭 이름. tabId 가 없으면 지금 보고 있는 탭. */
  getScreenTitle: (tabId?: string) => string | undefined;
  /** 서버가 관리하는 알림. */
  inbox?: PortalShellInbox;
}

/**
 * 포털 머리 종 단추 — 화면에 떴다 사라진 알림을 다시 본다. 안 읽은 건수를 붙이고, 열면 읽음으로 바꾼다.
 * 서버 알림({@link PortalShellInbox})도 한 목록에 보인다. 읽지 않은 서버 알림이 맨 위이고 나머지는 최신순이다. 서버 알림은 목록을 열어도
 * 읽음이 되지 않고, 눌러서 열어야 읽음이 된다. 새로 온 것은 토스트로 한 번 알린다(같은 브라우저 탭에서 다시 알리지 않는다).
 * 패키지 공개 export 가 아니다(portal-shell.tsx 만 쓴다). 저장 범위는 ./notification-history 참고.
 */
export function NotificationBell({ storageKey, getScreenTitle, inbox }: NotificationBellProps) {
  const userId = useCurrentUserId();
  const key = notificationStorageKey(storageKey, userId);
  const [entries, setEntries] = useState<NotificationEntry[]>([]);
  const [opened, setOpened] = useState(false);
  /** 이번에 열었을 때 안 읽은 상태였던 것 — 닫을 때까지 표시를 남긴다. */
  const [fresh, setFresh] = useState<ReadonlySet<string>>(new Set());
  const entriesRef = useRef(entries);
  const keyRef = useRef(key);
  const titleRef = useRef(getScreenTitle);
  titleRef.current = getScreenTitle;

  /** 저장된 것을 다시 읽어 고친다 — 포털을 여러 브라우저 탭에서 열어도 서로 덮지 않는다. */
  const change = useCallback((edit: (list: NotificationEntry[]) => NotificationEntry[]) => {
    const k = keyRef.current;
    const next = edit(k ? readNotificationHistory(k) : entriesRef.current);
    if (k) writeNotificationHistory(k, next);
    entriesRef.current = next;
    setEntries(next);
  }, []);

  // 사용자가 확인되면 저장된 것을 불러온다. 확인 전에 뜬 알림은 그 앞에 붙인다. 사용자가 바뀌면 앞 사람 것은 버린다.
  useEffect(() => {
    const early = keyRef.current == null ? entriesRef.current : [];
    keyRef.current = key;
    if (key) {
      change((saved) => prependNotifications(saved, early));
    } else {
      entriesRef.current = early;
      setEntries(early);
    }
    if (!key) return;
    const onStorage = (e: StorageEvent) => {
      if (e.key !== key && e.key !== null) return;
      entriesRef.current = readNotificationHistory(key);
      setEntries(entriesRef.current);
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [key, change]);

  useEffect(
    () => watchNotifications((entry, tabId) => change((list) => prependNotifications(list, [{ ...entry, screen: titleRef.current(tabId) ?? "" }]))),
    [change]
  );

  const unread = entries.filter((n) => !n.read).length;
  // 열려 있는 동안 온 알림도 바로 읽음이다.
  useEffect(() => {
    if (!opened || unread === 0) return;
    const ids = entriesRef.current.filter((n) => !n.read).map((n) => n.id);
    setFresh((prev) => new Set([...prev, ...ids]));
    change((list) => list.map((n) => (n.read ? n : { ...n, read: true })));
  }, [opened, unread, change]);

  const inboxItems = inbox?.items ?? NO_ITEMS;
  const inboxRef = useRef(inbox);
  inboxRef.current = inbox;
  const openInbox = useCallback((id: string) => {
    setOpened(false);
    inboxRef.current?.onOpen(id);
  }, []);

  useEffect(() => {
    const waiting = inboxItems.filter((n) => !n.read);
    if (!key || waiting.length === 0) return;
    const toldKey = `${key}.inbox-told`;
    const told = readTold(toldKey);
    const news = waiting.filter((n) => !told.includes(n.id));
    if (news.length === 0) return;
    writeTold(toldKey, [...told, ...news.map((n) => n.id)]);
    const [one] = news;
    const single = news.length === 1;
    const id = `portal-inbox-${one.id}`;
    notifications.show({
      id,
      title: single ? one.title : one.source,
      message: single ? one.message : `읽지 않은 알림이 ${news.length}건 있습니다. 종 단추에서 확인하세요.`,
      color: single ? KIND_COLOR[one.kind] : KIND_COLOR.info,
      autoClose: INBOX_TOAST_MS,
      style: { cursor: "pointer" },
      onClick: () => {
        notifications.hide(id);
        if (single) openInbox(one.id);
        else setOpened(true);
      },
      [NOTIFICATION_SKIP_ATTR]: "true",
    });
  }, [inboxItems, key, openInbox]);

  const inboxUnread = inboxItems.filter((n) => !n.read).length;
  const total = unread + inboxUnread;
  const rows = useMemo(() => {
    const past = [...entries.map((n) => ({ n, server: false as const })), ...inboxItems.filter((n) => n.read).map((n) => ({ n, server: true as const }))];
    return [...inboxItems.filter((n) => !n.read).map((n) => ({ n, server: true as const })), ...past.sort((a, b) => b.n.at - a.n.at)];
  }, [entries, inboxItems]);
  const clearable = entries.length > 0 || (!!inbox?.onClear && inboxItems.some((n) => n.read));
  const clear = () => {
    change(() => []);
    const readIds = inboxItems.filter((n) => n.read).map((n) => n.id);
    if (readIds.length > 0) inbox?.onClear?.(readIds);
  };

  const onOpenChange = (next: boolean) => {
    if (next) setFresh(new Set());
    setOpened(next);
  };

  return (
    <Popover opened={opened} onChange={onOpenChange} position="bottom-end" width={360} shadow="md" withinPortal trapFocus returnFocus transitionProps={{ duration: 0 }}>
      <Popover.Target>
        <button
          type="button"
          className="portal-shell__bell"
          onClick={() => onOpenChange(!opened)}
          aria-label={total > 0 ? `알림, 안 읽음 ${total}건` : "알림"}
          title="지난 알림을 확인합니다"
          data-testid="portal-notifications"
        >
          <IconBell size={16} stroke={2} aria-hidden="true" />
          {total > 0 && (
            <span className="portal-shell__bell-count" aria-hidden="true" data-testid="portal-notifications-count">
              {total}
            </span>
          )}
        </button>
      </Popover.Target>
      <Popover.Dropdown p={0} aria-label="지난 알림" data-testid="portal-notifications-panel">
        <div className="portal-shell__bell-head">
          <strong>알림</strong>
          <button type="button" className="portal-shell__bell-clear" disabled={!clearable} onClick={clear} data-testid="portal-notifications-clear">
            모두 지우기
          </button>
        </div>
        {rows.length === 0 ? (
          <p className="portal-shell__bell-empty">지난 알림이 없습니다</p>
        ) : (
          <ul className="portal-shell__bell-list" tabIndex={0} aria-label="지난 알림 목록">
            {rows.map(({ n, server }) => {
              const Icon = KIND_ICON[n.kind] ?? IconInfoCircle;
              const from = server ? n.source : n.screen;
              const content = (
                <>
                  <Icon size={16} stroke={2} role="img" aria-label={KIND_LABEL[n.kind] ?? "안내"} />
                  <span className="portal-shell__bell-body">
                    {n.title && <strong>{n.title}</strong>}
                    <span className="portal-shell__bell-message">{n.message}</span>
                    <span className="portal-shell__bell-meta">{[from, notificationTime(n.at), server && n.read ? "읽음" : ""].filter(Boolean).join(" · ")}</span>
                  </span>
                </>
              );
              if (!server) {
                return (
                  <li key={n.id} className="portal-shell__bell-item" data-kind={n.kind} data-new={fresh.has(n.id) || undefined}>
                    {content}
                  </li>
                );
              }
              return (
                <li key={`inbox-${n.id}`} className="portal-shell__bell-inbox">
                  <button type="button" className="portal-shell__bell-item" data-kind={n.kind} data-new={!n.read || undefined} data-read={n.read || undefined} onClick={() => openInbox(n.id)}>
                    {content}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </Popover.Dropdown>
    </Popover>
  );
}
