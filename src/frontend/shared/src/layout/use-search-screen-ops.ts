"use client";

import { useEffect, useId, useRef, type RefObject } from "react";
import { useTabPage } from "../portal-shell/tab-page-context";
import { isVisible, placeTitle, screenTitleOf } from "../screen-ops/auto-form";
import { screenOpsKey } from "../screen-ops/hooks";
import { useScreenFillOff } from "../screen-ops/ScreenFillOff";
import { screenOpsStore } from "../screen-ops/store";
import type { ScreenSearchHandle, ScreenSearchMenu } from "../screen-ops/types";
import type { SearchDefaultsAreaApi, SearchDefaultsFieldInfo } from "./search-defaults/area";
import { emitSearch } from "./search-history-bus";

/** 글 입력. */
const TEXT_INPUT = 'input:not([type]), input[type="text"], input[type="search"], input[type="number"], textarea';
/** 값을 고르는 요소 — 단추(찾기 팝업을 여는 것)는 고르는 칸이 아니다. */
const CHOICE = 'select, input:not([type="hidden"]):not([type="button"]):not([type="submit"]), [role="combobox"], [role="checkbox"], [role="radio"]';
const isOff = (el: Element) => el.matches(':disabled, [data-disabled], [aria-disabled="true"]');
/** 읽기 전용 — 체크·라디오가 아닌 입력의 readOnly 와 aria-readonly. */
const isReadOnly = (el: Element) =>
  el.getAttribute("aria-readonly") === "true" || (el instanceof HTMLInputElement && el.readOnly && el.type !== "checkbox" && el.type !== "radio");

/**
 * 화면이 직접 그린 칸(children)에 값을 넣을 수 있는가. 화면이 `value`·`onChange` 를 함께 줬으므로 조회 기본값처럼 onChange 로 넣는다.
 * 날짜 칸은 날짜 글자, 선택 칸은 선택지가 있고 막히지 않은·읽기 전용이 아닌 고르는 요소(select·입력·콤보·체크·라디오)가 있을 때,
 * 글 칸은 막히지 않은 글 입력이 하나뿐일 때 넣는다. 찾기 단추만 살아 있는 칸은 사람도 팝업으로만 고르므로 넣지 않는다.
 * 읽기 전용 칸(찾기 팝업 등)과 화면이 막은 칸은 사람처럼 못 넣는다.
 */
function customSettable(f: SearchDefaultsFieldInfo): boolean {
  if (f.valueType === "date") return true;
  const root = f.root?.();
  if (!root) return false;
  if (f.valueType === "select" || f.valueType === "radio") {
    return (f.options?.length ?? 0) > 0 && Array.from(root.querySelectorAll(CHOICE)).some((el) => !isOff(el) && !isReadOnly(el));
  }
  const inputs = Array.from(root.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(TEXT_INPUT));
  return inputs.filter((i) => !i.readOnly && !isOff(i)).length === 1;
}

/** SearchArea 를 화면 조작 등록소(screen-ops)에 올린다. 포털 탭 밖·대화 상자 안·ScreenFillOff 안은 올리지 않는다(그 안의 칸도). 렌더를 일으키지 않는다. */
export function useSearchScreenOps(opts: {
  api: SearchDefaultsAreaApi;
  onSearch?: () => unknown;
  rootRef: RefObject<HTMLElement | null>;
  /** 조회 영역 설정 메뉴. */
  menuRef: RefObject<ScreenSearchMenu | null>;
}): void {
  const { api, rootRef, menuRef } = opts;
  const { tabId, pageId } = useTabPage();
  const owner = useId();
  // ScreenFillOff 안의 조회 영역은 올리지 않는다.
  const off = useScreenFillOff();
  const key = off ? "" : screenOpsKey(tabId, pageId);
  const onSearchRef = useRef(opts.onSearch);
  onSearchRef.current = opts.onSearch;

  useEffect(() => {
    if (!key || rootRef.current?.closest('[role="dialog"]')) return undefined;
    const listAll = () => api.listScreenFields?.() ?? api.listFields();
    const readAll = () => api.readScreenValues?.() ?? api.readValues();
    const handle: ScreenSearchHandle = {
      fields() {
        // 기본값 대상이 아닌 칸(시작·종료 일시처럼 defaultable={false})도 화면에 보이는 칸이라 도우미가 넣을 수 있다.
        const values = readAll();
        return listAll().filter((f) => !f.fillOff).map((f) => ({
          key: f.storageKey,
          // 기간 끝 칸의 이름은 "~" 뿐이라 뜻을 풀어 준다.
          label: f.label === "~" ? "(앞 칸의) 끝" : f.label,
          valueType: f.valueType as "text" | "select" | "radio" | "date",
          options: f.options,
          dependsOn: f.dependsOn ? (api.scope ? `${api.scope}.${f.dependsOn}` : f.dependsOn) : undefined,
          // 화면이 직접 그린 칸은 읽기 전용(찾기 팝업 등)이 아닐 때만 넣는다. setCond 가 날짜·선택지를 검사한다.
          settable: !f.disabled && (!f.custom || customSettable(f)),
          value: values[f.storageKey] ?? "",
        }));
      },
      getValue: (k) => readAll()[k],
      setValue: (k, v) => api.setFieldValue(k, v),
      canSearch: () => !!onSearchRef.current,
      search() {
        // 사람이 Enter 로 조회한 것과 같게 최근 입력값·마지막 조회값도 남긴다.
        emitSearch(pageId);
        return onSearchRef.current?.();
      },
      menu: () => menuRef.current,
      // 조회 영역이 여럿이면 자리 이름으로 고른다(단추 place 와 같은 규칙). 
      place: () => (rootRef.current ? placeTitle(rootRef.current) : ""),
      // 자리 이름이 없는 영역이 화면에 하나뿐이면 화면 제목이 이름이 된다(13k K2).
      screenTitle: () => (rootRef.current ? screenTitleOf(rootRef.current) : ""),
      // 숨은 탭 안의 영역은 사람도 조회하지 못한다.
      shown: () => !!rootRef.current && isVisible(rootRef.current),
    };
    return screenOpsStore.registerSearch(key, owner, handle);
  }, [api, key, owner, pageId, rootRef, menuRef]);
}
