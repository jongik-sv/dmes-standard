"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Popover } from "@mantine/core";
import { IconAlertTriangle, IconBell, IconCircleCheck, IconCircleX, IconInfoCircle } from "@tabler/icons-react";
import {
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

export interface NotificationBellProps {
  /** 포털 저장 키 — 뒤에 사용자 ID 를 붙여 지난 알림을 둔다. */
  storageKey: string;
  /** 탭 이름. tabId 가 없으면 지금 보고 있는 탭. */
  getScreenTitle: (tabId?: string) => string | undefined;
}

/**
 * 포털 머리 종 단추 — 화면에 떴다 사라진 알림을 다시 본다. 안 읽은 건수를 붙이고, 열면 읽음으로 바꾼다.
 * 패키지 공개 export 가 아니다(portal-shell.tsx 만 쓴다). 저장 범위는 ./notification-history 참고.
 */
export function NotificationBell({ storageKey, getScreenTitle }: NotificationBellProps) {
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
          aria-label={unread > 0 ? `알림, 안 읽음 ${unread}건` : "알림"}
          title="지난 알림을 확인합니다"
          data-testid="portal-notifications"
        >
          <IconBell size={16} stroke={2} aria-hidden="true" />
          {unread > 0 && (
            <span className="portal-shell__bell-count" aria-hidden="true" data-testid="portal-notifications-count">
              {unread}
            </span>
          )}
        </button>
      </Popover.Target>
      <Popover.Dropdown p={0} aria-label="지난 알림" data-testid="portal-notifications-panel">
        <div className="portal-shell__bell-head">
          <strong>알림</strong>
          <button type="button" className="portal-shell__bell-clear" disabled={entries.length === 0} onClick={() => change(() => [])} data-testid="portal-notifications-clear">
            모두 지우기
          </button>
        </div>
        {entries.length === 0 ? (
          <p className="portal-shell__bell-empty">지난 알림이 없습니다</p>
        ) : (
          <ul className="portal-shell__bell-list" tabIndex={0} aria-label="지난 알림 목록">
            {entries.map((n) => {
              const Icon = KIND_ICON[n.kind] ?? IconInfoCircle;
              return (
                <li key={n.id} className="portal-shell__bell-item" data-kind={n.kind} data-new={fresh.has(n.id) || undefined}>
                  <Icon size={16} stroke={2} role="img" aria-label={KIND_LABEL[n.kind] ?? "안내"} />
                  <div className="portal-shell__bell-body">
                    {n.title && <strong>{n.title}</strong>}
                    <span className="portal-shell__bell-message">{n.message}</span>
                    <span className="portal-shell__bell-meta">{[n.screen, notificationTime(n.at)].filter(Boolean).join(" · ")}</span>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Popover.Dropdown>
    </Popover>
  );
}
