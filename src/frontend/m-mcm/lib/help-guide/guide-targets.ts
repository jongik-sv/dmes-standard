/**
 * 도움말 따라 하기 — 단계 글의 「X」·[X] 를 지금 화면에서 찾는다(설계 2026-12-18-help-guided-tasks §6).
 * 화면별 설정 없이 공통 부품의 표지로 찾는다: 조회 칸(.search-field), 폼 칸(.form-group), 목록(screen-ops 그리드 제목), 단추(screen-ops 단추 이름).
 * 찾는 범위는 지금 보이는 탭과 열린 대화 상자다.
 */
import type { ScreenEntry } from "@dk-oasis/shared/screen-ops";

import type { GuideStep } from "./guide-steps";

const norm = (s: string | null | undefined): string =>
  (s ?? "")
    .replace(/[*:：]/g, "")
    .replace(/\s+/g, " ")
    .trim();

/** 찾는 범위 — 지금 보이는 포털 탭과 열린 대화 상자. */
export function guideRoots(doc: Document = document): Element[] {
  const tab = doc.querySelector('.portal-shell__tab-page[data-active="true"]');
  return [...(tab ? [tab] : []), ...doc.querySelectorAll('[role="dialog"]')];
}

const INPUT = 'input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]), textarea, select';

/**
 * 입력 칸(조회 칸·폼 칸) 이름으로 찾는다 — 라벨과 입력을 함께 감싼 요소.
 * 순서: 조회 칸(SearchField) → 폼 칸(FormGroup) → 라벨-값 표(th·td 줄) → Mantine 라벨 칸.
 */
export function findField(name: string, roots: readonly Element[]): HTMLElement | null {
  const n = norm(name);
  for (const r of roots) {
    for (const f of r.querySelectorAll<HTMLElement>(".search-field")) if (norm(f.querySelector(".search-field__label")?.textContent) === n) return f;
    for (const f of r.querySelectorAll<HTMLElement>(".form-group")) if (norm(f.querySelector(".form-group-label")?.textContent) === n) return f;
    for (const th of r.querySelectorAll<HTMLElement>("tr > th")) {
      if (norm(th.textContent) !== n) continue;
      const tr = th.parentElement as HTMLElement;
      // 한 줄에 라벨·값 짝이 여럿이면 그 라벨 다음 칸만.
      const cell = tr.querySelectorAll("th").length > 1 ? (th.nextElementSibling as HTMLElement | null) : tr;
      if (cell?.querySelector(INPUT)) return cell;
    }
    for (const label of r.querySelectorAll<HTMLElement>(".mantine-InputWrapper-label")) {
      const wrap = label.closest<HTMLElement>(".mantine-InputWrapper-root");
      if (wrap && norm(label.textContent) === n && wrap.querySelector(INPUT)) return wrap;
    }
  }
  return null;
}

/** 칸 안 입력의 값(앞뒤 빈칸 그대로). 입력이 없으면 "". */
export function fieldValue(field: Element): string {
  const input = field.querySelector<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(INPUT);
  return input?.value ?? "";
}

/** 단추 이름으로 찾는다 — 화면 단추 등록소 먼저, 없으면 범위 안 button 글. */
export function findButton(label: string, entry: ScreenEntry | null, roots: readonly Element[]): HTMLElement | null {
  const n = norm(label);
  for (const a of entry?.actions ?? []) {
    if (norm(a.label) !== n) continue;
    const el = a.el();
    if (el) return el;
  }
  for (const r of roots) for (const b of r.querySelectorAll<HTMLElement>("button")) if (norm(b.textContent) === n) return b;
  return null;
}

const PANEL = ".grid-panel, .content-panel, fieldset, section";
const HEADING = '.grid-panel-header *, [class*="title"], label, legend, h1, h2, h3, h4, th';

/** 「X」 — 입력 칸, 목록(그리드 제목), 그 밖 제목 글의 패널 순으로 찾는다. */
export function findNamed(name: string, entry: ScreenEntry | null, roots: readonly Element[]): HTMLElement | null {
  const field = findField(name, roots);
  if (field) return field;
  const n = norm(name);
  for (const g of entry?.grids.values() ?? []) {
    if (norm(g.title()) !== n) continue;
    const el = g.el?.();
    if (el) return el.closest<HTMLElement>(".grid-panel") ?? el;
  }
  for (const r of roots)
    for (const h of r.querySelectorAll<HTMLElement>(HEADING)) {
      if (h.children.length > 2 || norm(h.textContent) !== n) continue;
      return h.closest<HTMLElement>(PANEL) ?? h;
    }
  return null;
}

/** 접힌 영역(inert) 안의 요소면 그 영역을 펴는 단추(aria-controls), 아니면 그대로. 보이지 않는 칸을 강조하지 않게 한다. */
function openerOf(el: HTMLElement): HTMLElement {
  const id = el.closest("[inert][id]")?.id;
  return (id && [...document.querySelectorAll<HTMLElement>("[aria-controls]")].find((b) => b.getAttribute("aria-controls") === id)) || el;
}

/** 단계에서 강조할 요소(겹침 없음). 접힌 조회조건 안의 칸은 펼치기 단추를 대신 강조한다. */
export function stepTargets(step: GuideStep, entry: ScreenEntry | null, roots: readonly Element[]): HTMLElement[] {
  const found = [...step.names.map((n) => findNamed(n, entry, roots)), ...step.buttons.map((b) => findButton(b, entry, roots))];
  return [...new Set(found.filter((x): x is HTMLElement => !!x).map(openerOf))];
}

/** 누른 곳이 단계의 꼭 누를 단추면 그 이름. */
/** AI 가 누른 단추 이름이 이 단계의 꼭 누를 단추면 그 이름(단계 글 그대로). */
export function stepPressOf(label: string, step: GuideStep): string | null {
  const n = norm(label);
  return step.presses.find((p) => norm(p) === n) ?? null;
}

/** 확인 창을 거치는 단추(저장·삭제 등, kind confirm)인가 — 눌러도 확인 창에서 취소할 수 있어 저절로 확인하지 않는다. */
export function isConfirmButton(label: string, entry: ScreenEntry | null): boolean {
  const n = norm(label);
  return (entry?.actions ?? []).some((a) => norm(a.label) === n && a.kind === "confirm");
}

/** AI 도우미가 누를 수 있게 화면이 올린 단추인가(막혔어도 이름이 있으면 참). 화면에 없으면 false. */
export function hasScreenButton(label: string, entry: ScreenEntry | null): boolean {
  const n = norm(label);
  return (entry?.actions ?? []).some((a) => norm(a.label) === n);
}

/** 단추를 막은 권한 — 사람 권한 「권한」, 도우미 권한 「AI 권한」. 막히지 않았거나 화면에 없으면 null. */
export function buttonBlockedBy(label: string, entry: ScreenEntry | null): "권한" | "AI 권한" | null {
  const n = norm(label);
  const a = (entry?.actions ?? []).find((x) => norm(x.label) === n && x.disabled && (x.disabledBy === "권한" || x.disabledBy === "AI 권한"));
  return a?.disabledBy === "권한" || a?.disabledBy === "AI 권한" ? a.disabledBy : null;
}

/** 이 단계에서 누를 단추 가운데 지금 화면에서 흐린(비활성) 단추. 아직 화면에 없는 단추(열리지 않은 창의 단추)는 넣지 않는다. */
export function disabledPresses(step: GuideStep, entry: ScreenEntry | null, roots: readonly Element[]): string[] {
  return step.presses.filter((label) => {
    const el = findButton(label, entry, roots);
    return !!el && ((el instanceof HTMLButtonElement && el.disabled) || el.getAttribute("aria-disabled") === "true");
  });
}

/** 강조 층이 어둡게 하지 않는 곳 — AI 칸, 열린 대화 상자·드롭다운 목록·알림(선택 목록·확인 창을 읽을 수 있게). */
export const GUIDE_KEEP_SELECTOR = [
  '[data-testid="portal-side-panel"]',
  '[role="dialog"]',
  '[role="listbox"]',
  '[role="menu"]',
  ".mantine-Popover-dropdown",
  ".mantine-Combobox-dropdown",
  ".mantine-Notifications-root",
].join(", ");

export function guideKeep(doc: Document = document): Element[] {
  return [...doc.querySelectorAll(GUIDE_KEEP_SELECTOR)];
}

export function pressedButton(target: EventTarget | null, step: GuideStep, entry: ScreenEntry | null, roots: readonly Element[]): string | null {
  if (!(target instanceof Node)) return null;
  for (const label of step.presses) if (findButton(label, entry, roots)?.contains(target)) return label;
  return null;
}
