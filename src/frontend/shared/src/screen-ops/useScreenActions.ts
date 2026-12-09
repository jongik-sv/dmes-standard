"use client";

import { useEffect, useId, useRef } from "react";
import { useTabPage } from "../portal-shell/tab-page-context";
import { isVisible, placeTitle } from "./auto-form";
import { buttonKind, isNewButtonLabel, isSymbolOnly, type AiPress, type ButtonSource } from "./button-kind";
import { useScreenFillOff } from "./ScreenFillOff";
import { AI_DENIED_TEXT } from "./ai-denied";
import { screenOpsStore } from "./store";
import type { ScreenAction } from "./types";

export { isNewButtonLabel } from "./button-kind";

export interface ScreenActionButton {
  /** 단추를 가리키는 값. 없으면 순번. 단추가 그려져 있는 동안 같아야 한다. */
  id?: string;
  /** 화면에 보이는 단추 글. 비면 목록에서 뺀다. */
  label: string;
  disabled?: boolean;
  /** 사용자에게 이 단추의 권한이 없어 막혔다(PageLayout 의 버튼 권한, GridPanel usePermission). AI 에게 막힌 까닭으로 알린다. */
  denied?: boolean;
  /**
   * 사람은 누를 수 있지만 AI 도우미에게 누를 권한이 없다(D48, 역할 퍼미션 AI_PERM). 등록소 안의 값이다 — 단추 부품의 prop 이 아니다.
   * 도우미에게는 막힌 단추(disabledBy 「AI 권한」)로 보이고 누르지 않는다. 사람 권한 막힘(denied)이 먼저다.
   */
  aiDenied?: boolean;
  /** 새로 쓰기를 시작하는 단추인가. 없으면 이름으로 정한다. false 면 aiPress 가 없을 때 확인 뒤 누른다. */
  startsNew?: boolean;
  /** 권한 액션 코드(search·save 등). 단추 종류를 정할 때 쓴다. */
  action?: string;
  /** AI 가 누르는 방식을 화면이 정한다. 없으면 이름으로 정한다. */
  aiPress?: AiPress;
  /** 놓인 곳. 없으면 머리 단추(header). 본문 단추(body)는 새로 쓰기 이름으로 바로 누르지 않고 새로 쓰기 단추로도 치지 않는다. */
  source?: ButtonSource;
  /** 놓인 자리의 이름. 없으면 단추를 감싼 대화 상자·GridPanel·ContentPanel 의 제목(탭은 탭 묶음 이름을 준다). */
  place?: string;
  /** 이 단추의 요소. 없으면 등록한 상자를 단추로 본다. */
  el?: () => HTMLElement | null;
  /**
   * 「selected」 면 목록에서 고른(연) 행에 일하는 단추다(GridPanel [행삭제]·[행복사]). 체크한 행에는 일하지 않는다.
   * 등록소 안의 값이다 — 단추 부품의 prop 이 아니다. selectedRow 가 그 행의 키(그리드 행 이름)를 준다.
   */
  target?: "selected";
  /** target 이 selected 일 때 — 처리 함수가 지금 일할 행의 키(그리드 행 이름). 고른 행이 없거나 데이터에 없으면 null. */
  selectedRow?: () => string | null;
  /** Promise 를 주면 AI 가 누른 뒤 끝날 때까지 기다린다. */
  onClick: () => unknown;
}

const clean = (s: string | null | undefined): string => (s ?? "").replace(/\s+/g, " ").trim();

/** 툴팁 글 — aria-describedby 가 가리키는 요소의 글. */
function describedText(node: HTMLElement): string {
  const ids = node.getAttribute("aria-describedby");
  return ids ? clean(ids.split(/\s+/).map((id) => document.getElementById(id)?.textContent ?? "").join(" ")) : "";
}

/**
 * AI 에게 보일 단추 이름. 화면 글이 기호뿐(◀·▶ 등)이면 aria-label → title → 툴팁 글 순서로 쓴다.
 * 그래도 기호뿐이면 "" 다 — 사람이 확인 카드에서 알아볼 수 없는 단추는 목록에서 뺀다.
 */
export function actionName(label: string, node: HTMLElement | null): string {
  const text = clean(label);
  if (!isSymbolOnly(text)) return text;
  for (const alt of [node?.getAttribute("aria-label"), node?.getAttribute("title"), node ? describedText(node) : ""]) {
    const t = clean(alt);
    if (t && !isSymbolOnly(t)) return t;
  }
  return "";
}

/** 이름 없는 기호 단추를 알린 것 — 목록을 부를 때마다 알리지 않는다. */
const warned = new Set<string>();

/** 단추를 등록소에 올린다. 렌더를 일으키지 않는다. 이름·자리·막힘은 목록을 부를 때 읽는다. */
export function useScreenActions(el: () => HTMLElement | null, buttons: readonly ScreenActionButton[]): void {
  const { tabId, pageId } = useTabPage();
  const off = useScreenFillOff();
  const key = off ? "" : tabId || pageId;
  const owner = useId();
  const ref = useRef({ el, buttons });
  ref.current = { el, buttons };
  useEffect(() => {
    if (!key) return undefined;
    const nodeOf = (b: ScreenActionButton) => (b.el ? b.el() : ref.current.el());
    const nameOf = (b: ScreenActionButton) => actionName(b.label, nodeOf(b));
    // id 가 없으면 순번과 이름으로 가리킨다 — 앞에 단추가 끼어들어도 다른 이름의 단추를 가리키지 않는다.
    const keyOf = (b: ScreenActionButton, i: number) => b.id ?? `${i}:${nameOf(b)}`;
    const disabledOf = (b: ScreenActionButton, node: HTMLElement) => !!b.disabled || (node instanceof HTMLButtonElement && node.disabled);
    return screenOpsStore.registerAction(key, owner, {
      list() {
        const box = ref.current.el();
        if (!box || !isVisible(box)) return [];
        const all = ref.current.buttons;
        const labels = all.map((b) => b.label);
        return all.flatMap((b, i): ScreenAction[] => {
          const label = nameOf(b);
          const node = nodeOf(b);
          if (!node || !isVisible(node)) return [];
          if (!label) {
            const text = clean(b.label);
            const at = `${owner}:${b.id ?? i}:${text}`;
            if (isSymbolOnly(text) && !warned.has(at) && process.env.NODE_ENV !== "production") {
              warned.add(at);
              console.warn(`[screen-ops] 단추 「${text}」는 기호뿐이라 AI 목록에서 뺐습니다. aria-label 이나 title 로 이름을 붙이세요.`);
            }
            return [];
          }
          const kind = buttonKind(label, {
            action: b.action,
            aiPress: b.aiPress ?? (b.startsNew === false ? "confirm" : undefined),
            siblings: labels,
            source: b.source,
            // 모달 대화 상자 안 「… 닫기」 는 그 창을 닫는 단추다 — 창·목록 닫기 금지에서 뺀다.
            inDialog: !!node.closest('[aria-modal="true"]'),
          });
          if (kind === "never") return [];
          const row = node.closest(".ag-row")?.getAttribute("row-id") ?? undefined;
          const at = keyOf(b, i);
          // 지금 그려진 같은 단추 — 확인을 기다리는 동안 화면이 다시 그려져도 옛 처리기를 쓰지 않는다. 이름이 바뀌었으면 다른 단추다.
          const latest = () => ref.current.buttons.find((x, j) => keyOf(x, j) === at && nameOf(x) === label);
          return [
            {
              id: `${owner}:${at}`,
              label,
              place: b.place ?? placeTitle(node),
              kind,
              ...(b.source === "body" ? { source: "body" as const } : {}),
              // 행 안 단추는 행마다 같은 이름이라, 본문 단추는 저장일 수 있어 새로 쓰기 단추로 치지 않는다(newForm 이 확인 없이 누른다).
              startsNew: row === undefined && b.source !== "body" && (b.startsNew ?? isNewButtonLabel(label, labels)),
              ...(row === undefined ? {} : { row }),
              ...(b.action ? { action: b.action } : {}),
              // 고른 행에 일하는 단추 — 지금 그려진 단추의 처리 함수가 일할 행을 읽는다(확인을 기다리는 사이 고른 행이 바뀔 수 있다).
              ...(b.target === "selected"
                ? {
                    target: "selected" as const,
                    selectedRow() {
                      return latest()?.selectedRow?.() ?? null;
                    },
                  }
                : {}),
              // AI 권한이 없는 단추는 도우미에게 막힌 단추다 — 새로 쓰기·행 추가·누르기가 모두 막힘으로 거른다. 사람 권한 막힘이 먼저다.
              disabled: disabledOf(b, node) || !!b.aiDenied,
              ...(b.denied && disabledOf(b, node) ? { disabledBy: "권한" as const } : b.aiDenied ? { disabledBy: "AI 권한" as const } : {}),
              el() {
                const cur = latest();
                return cur ? nodeOf(cur) : null;
              },
              // 사람이 누를 수 없는 단추(사라짐·숨음·막힘)는 누르지 않는다.
              run() {
                const cur = latest();
                const now = cur && ref.current.el() ? nodeOf(cur) : null;
                if (!cur || !now || !isVisible(now) || disabledOf(cur, now)) throw new Error("단추를 누를 수 없습니다(막힘 또는 사라짐)");
                // 확인 카드를 보는 사이 AI 권한이 꺼졌을 수 있다 — 누르기 바로 앞에서 다시 본다(마지막 방어, D48).
                if (cur.aiDenied) throw new Error(AI_DENIED_TEXT);
                return cur.onClick();
              },
            },
          ];
        });
      },
    });
  }, [key, owner]);
}
