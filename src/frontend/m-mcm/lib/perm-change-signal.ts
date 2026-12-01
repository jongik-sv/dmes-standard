"use client";

/**
 * 권한 자료 바뀜 알림 — 메뉴·폴더·오브젝트·역할·역할 그룹·사용자 역할·퍼미션을 저장한 화면이 알리고,
 * 같은 자료를 보이는 다른 화면이 **다음에 보일 때** 한 번 다시 읽게 한다.
 *
 * 왜 필요한가: 포털 탭은 숨겨도 언마운트되지 않는다. 그래서 「역할 관리」 탭을 열어 둔 채 「권한 작업대」에서 적용하고
 * 돌아오면, 역할 관리는 앞서 읽은 퍼미션·건수를 그대로 보인다(같은 역할 행을 다시 눌러도 선택이 같아 다시 읽지 않는다).
 * 분리 창(새 창으로 분리)은 문서가 달라 탭 활성화 이벤트도 오지 않는다.
 *
 * - 알림({@link notifyPermChanged}): 같은 문서는 window 이벤트 {@link PERM_CHANGE_EVENT}, 다른 창(분리 창·같은 브라우저의
 *   다른 탭)은 localStorage {@link PERM_CHANGE_STORAGE_KEY} 의 storage 이벤트로 간다. 저장소를 못 쓰면 같은 문서만 간다.
 * - 받기({@link usePermChangeRefresh}): 알림을 받으면 「낡음」 표시만 한다. 그 화면이 다시 보일 때 — 자기 포털 탭이
 *   활성화될 때(`portal-tab-activated` 의 tabId 비교, 성능 가이드 R10), 또는 창이 focus·visible 이 될 때(그 탭이 앞에 있을 때) —
 *   refresh 를 한 번 부른다. 보이는 중에 바로 다시 읽지 않는다(입력 중인 화면이 바뀌지 않게).
 * - refresh 가 `false` 를 돌려주면(저장하지 않은 변경이 있어 다시 읽지 않음) 낡음 표시를 둔다. 다음 복귀 때 다시 본다.
 *   화면이 스스로 조회하면 {@link PermChangeHandle.markFresh} 로 표시를 지운다.
 * - 자기 화면(같은 인스턴스)이 낸 알림은 받지 않는다 — 저장한 화면은 저장 뒤 스스로 다시 읽는다.
 *   같은 화면을 두 탭에 열면(allowDuplicateTabs) 다른 탭은 받는다.
 *
 * 다른 사용자·다른 브라우저의 변경은 알림이 오지 않는다 — 그때는 조회 단추가 새 값을 읽는다.
 * 서버 캐시(PermBenchMenuCache·MenuCatalog·UserPermCache)는 서버 이벤트(MenuChangedEvent·RoleChangedEvent)가 비운다.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useTabPage } from "@dk-oasis/shared/portal-shell";

/** 알림을 내는 화면(csa 권한 화면). */
export type PermChangeScreen =
  | "commMenuMng"
  | "commObjMng"
  | "commRoleMng"
  | "commRoleGrpMng"
  | "commUserMng"
  | "commUserRoleCopy"
  | "commPermMng"
  | "commPermBench"
  | "commTeamStdMng";

export const PERM_CHANGE_EVENT = "dmes:perm-changed";
export const PERM_CHANGE_STORAGE_KEY = "dmes:perm-changed";

export interface PermChangeDetail {
  /** 저장한 화면. */
  from: PermChangeScreen;
  /** 알림을 낸 인스턴스(받는 쪽이 자기 알림을 거른다). */
  source: string;
  at: number;
}

let seq = 0;
/** 이 문서 안에서 유일한 인스턴스 id. 창마다 다르게 시각·난수를 붙인다. */
function newInstanceId(): string {
  seq += 1;
  return `pc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}-${seq}`;
}

/**
 * 권한 자료를 저장했다고 알린다. 저장이 성공한 뒤에 부른다.
 * source 는 알림을 낸 인스턴스 — 받는 훅이 자기 알림을 거를 때 쓴다(훅의 notify 가 채운다).
 */
export function notifyPermChanged(from: PermChangeScreen, source: string = from): void {
  if (typeof window === "undefined") return;
  const detail: PermChangeDetail = { from, source, at: Date.now() };
  window.dispatchEvent(new CustomEvent<PermChangeDetail>(PERM_CHANGE_EVENT, { detail }));
  try {
    // 값이 매번 달라야 storage 이벤트가 난다(at + 난수).
    window.localStorage.setItem(PERM_CHANGE_STORAGE_KEY, JSON.stringify({ ...detail, n: Math.random() }));
  } catch {
    /* 저장 불가(사생활 보호 모드 등) — 같은 문서에만 알린다 */
  }
}

export interface PermChangeHandle {
  /** 이 화면이 저장했다고 알린다(자기 알림은 자기가 받지 않는다). */
  notify: () => void;
  /** 방금 스스로 다시 읽었다 — 낡음 표시를 지운다(조회 단추 등). */
  markFresh: () => void;
}

export interface PermChangeRefreshOptions {
  /** 참이면 자기 탭으로 돌아올 때마다(알림이 없어도) refresh 를 부른다 — 처음 활성은 건너뛴다. */
  refreshOnEveryReturn?: boolean;
}

/**
 * 다른 화면의 권한 자료 저장을 받아, 이 화면이 다시 보일 때 refresh 를 한 번 부른다(모듈 doc 참고).
 * refresh 는 ref 에 두어 구독을 다시 걸지 않는다. `false` 를 돌려주면 낡음 표시를 남긴다.
 */
export function usePermChangeRefresh(
  screenId: PermChangeScreen,
  refresh: () => boolean | void,
  opts: PermChangeRefreshOptions = {},
): PermChangeHandle {
  const { tabId } = useTabPage();
  const [instanceId] = useState(newInstanceId);
  const refreshRef = useRef(refresh);
  const staleRef = useRef(false);
  useLayoutEffect(() => {
    refreshRef.current = refresh;
  });
  const every = !!opts.refreshOnEveryReturn;

  useEffect(() => {
    if (typeof window === "undefined") return;
    /** 이 화면의 탭이 앞에 있는가. 포털 밖(tabId 없음)은 늘 앞이다. */
    let active = true;
    const run = (force: boolean) => {
      if (!force && !staleRef.current) return;
      if (refreshRef.current() !== false) staleRef.current = false;
    };
    const onLocal = (e: Event) => {
      const d = (e as CustomEvent<PermChangeDetail>).detail;
      if (!d || d.source === instanceId) return;
      staleRef.current = true;
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key !== PERM_CHANGE_STORAGE_KEY || !e.newValue) return;
      staleRef.current = true;
    };
    const onTab = (e: Event) => {
      if (!tabId) return;
      if ((e as CustomEvent<{ tabId?: string }>).detail?.tabId !== tabId) {
        active = false;
        return;
      }
      const wasAway = !active;
      active = true;
      run(every && wasAway);
    };
    const onShow = () => {
      if (!active || document.visibilityState === "hidden") return;
      run(false);
    };
    window.addEventListener(PERM_CHANGE_EVENT, onLocal);
    window.addEventListener("storage", onStorage);
    window.addEventListener("portal-tab-activated", onTab);
    window.addEventListener("focus", onShow);
    document.addEventListener("visibilitychange", onShow);
    return () => {
      window.removeEventListener(PERM_CHANGE_EVENT, onLocal);
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("portal-tab-activated", onTab);
      window.removeEventListener("focus", onShow);
      document.removeEventListener("visibilitychange", onShow);
    };
  }, [tabId, every, instanceId]);

  return useMemo<PermChangeHandle>(
    () => ({
      notify: () => notifyPermChanged(screenId, instanceId),
      markFresh: () => {
        staleRef.current = false;
      },
    }),
    [screenId, instanceId],
  );
}
