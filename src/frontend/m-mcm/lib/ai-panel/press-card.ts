import type { A2uiComponent, A2uiSurface } from "@dk-oasis/shared/chat-panel";
import type { ScreenFormDescription, ScreenOption } from "@dk-oasis/shared/screen-ops";

/** 확인 카드에 싣는 폼 값 줄 수. */
const FORM_LINES_MAX = 12;
/** 목록 하나에서 싣는 고친 칸 줄 수. */
const GRID_LINES_MAX = 10;
/** 체크된 행 줄에 싣는 행 이름 수. 나머지는 「외 n개」. */
const CHECKED_NAMES_MAX = 5;
/** 칸 값 글자 수 — 긴 글은 앞만 싣는다. */
const VALUE_MAX = 60;

/** 목록 하나의 저장 전 변경. cells 는 「행 이름 열 이름: 값」 글(보이는 행만). 행 이름은 code-runner 의 rowName. */
export type PressCardGridEdit =
  | { title: string; inserted: number; updated: number; deleted: number; hidden: number; cells: readonly string[] }
  /** 행을 읽지 못한 목록 — 빼지 않고 알린다. */
  | { title: string; unreadable: true };

/** 체크가 남은 목록. 단추가 체크한 행에 일할 수 있어 사람이 보게 한다. keys 는 보이는 행의 이름(rowName), hidden 은 걸러져 숨은 체크 수. */
export type PressCardChecked =
  | { title: string; keys: readonly string[]; hidden: number }
  /** 행을 읽지 못한 목록 — 빼지 않고 알린다. */
  | { title: string; unreadable: true };

export interface PressCardInput {
  /** 화면 이름(탭 제목). */
  screen: string;
  /** 누를 단추. 행 안의 단추면 row 에 행 키. */
  button: { label: string; place: string; row?: string };
  /** 단추와 같은 자리의 폼. 없으면 화면의 폼 전부. */
  forms: readonly ScreenFormDescription[];
  /** 폼마다 이름·건 줄을 먼저 싣는다 — 자리 없는 머리 단추처럼 어느 폼에 일하는지 모를 때. */
  formHeads?: boolean;
  /** 이번 대화에서 AI 가 넣은 칸 — `${gridId}|${행 키}|${column}`. 폼의 행 키는 그 건의 키다. */
  aiFilled: ReadonlySet<string>;
  /** 저장 전 변경이 있는 목록. */
  gridEdits: readonly PressCardGridEdit[];
  /** 체크가 남은 목록. 없으면 줄을 싣지 않는다. */
  checked?: readonly PressCardChecked[];
  /**
   * 고른 행에 일하는 단추([행삭제]·[행복사])가 일할 행 — 목록 제목과 행 이름(rowName). 있으면 머리 바로 아래 싣고 체크된 행은 싣지 않는다
   * (이 단추는 체크한 행에 일하지 않는다, 13i).
   */
  target?: { title: string; name: string };
  /** AI 가 적은 까닭 한 줄(카드에는 「AI 설명:」 으로 나온다). 없으면 "". */
  why: string;
  /** 머리 바로 아래 싣는 경고 한 줄(저장한 단추를 바뀐 것 없이 다시 누를 때 등). 없으면 싣지 않는다. */
  warning?: string;
}

const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();
const clip = (s: string) => (s.length > VALUE_MAX ? `${s.slice(0, VALUE_MAX)}…` : s);

/** 카드에 보일 칸 값 — 선택지가 있으면 값 대신 이름(쉼표로 이은 여러 값도). 모르는 값은 그대로. 빈 값은 "". */
export function cardValue(raw: unknown, options?: readonly ScreenOption[]): string {
  const value = oneLine(raw == null ? "" : String(raw));
  if (!value || !options || options.length === 0) return clip(value);
  const name = (v: string) => options.find((o) => o.value === v)?.label;
  const one = name(value);
  if (one !== undefined) return clip(oneLine(one));
  const parts = value.split(",").map((v) => v.trim());
  const names = parts.map(name);
  return clip(names.every((n) => n !== undefined) ? names.join(", ") : value);
}

/** 자동 폼의 키(「입력」「입력#2」)는 사람에게 뜻이 없어 싣지 않는다. */
const AUTO_FORM_KEY = /^입력(#\d+)?$/;
/** 공통 입력 부품이 스스로 만든 폼의 키인가 — 화면이 건 이름을 준 폼이 아니다. */
export const isAutoFormKey = (key: string | null): boolean => key !== null && AUTO_FORM_KEY.test(key);

/** 폼 머리 줄 — 「- 입력 폼 「용어 상세」 (건 T001)」. 새로 쓰는 건은 「(신규)」. */
function formHead(f: ScreenFormDescription): string {
  const key = f.key && !AUTO_FORM_KEY.test(f.key) ? (f.key === "신규" ? " (신규)" : ` (건 ${clip(oneLine(f.key))})`) : "";
  return `- 입력 폼${f.title ? ` 「${f.title}」` : ""}${key}`;
}

/** 폼 칸 한 줄. ai 는 이번 대화에서 AI 가 넣은 칸. */
export interface PressCardRow {
  label: string;
  value: string;
  ai: boolean;
}

/** 카드의 목록 한 덩어리. 읽지 못한 목록은 cells 가 비고 unreadable 이다. */
export interface PressCardGridBlock {
  line: string;
  cells: readonly string[];
  unreadable?: true;
}

/**
 * 확인 카드에 싣는 것 — 글(pressCardText)과 작은 화면(pressCardSurface)이 같은 모델에서 나온다.
 * 사람이 본 카드와 누르기 앞 카드를 견줄 때는 이 모델 전체를 견준다(글은 줄 수를 잘라 싣기 때문).
 */
export interface PressCardModel {
  head: string;
  warning?: string;
  /** 고른 행 줄(「- 」 뺌). */
  target?: string;
  forms: readonly { head: string | null; title: string; rows: readonly PressCardRow[] }[];
  grids: readonly PressCardGridBlock[];
  /** 체크된 행 줄(「- 」 뺌). */
  checked: readonly string[];
  why: string;
}

export function pressCardModel({ screen, button, forms, formHeads = false, aiFilled, gridEdits, checked = [], target, why, warning }: PressCardInput): PressCardModel {
  const head = [screen, button.place, `[${button.label}]`].filter(Boolean).join(" › ") + (button.row === undefined ? "" : ` (행 ${button.row})`);
  const formBlocks = forms.flatMap((f) => {
    const rows = f.fields.flatMap((c) => {
      const value = cardValue(c.value, c.options);
      return value ? [{ label: c.label || c.key, value, ai: aiFilled.has(`${f.gridId}|${f.key}|${c.key}`) }] : [];
    });
    // 값이 하나도 없는 자동 폼(건 키 없음)은 머리 줄도 싣지 않는다 — 고르고 [넣기] 한 뒤 빈 고르기 칸 같은 것(#35).
    // 건 키가 있는 폼은 값이 비어도 머리 「(건 X)」 를 싣는다 — 단추가 그 건에 일할 수 있다(fix1 Z9).
    if (rows.length === 0 && (f.key === null || AUTO_FORM_KEY.test(f.key))) return [];
    return [{ head: formHeads ? formHead(f) : null, title: formHead(f).slice(2), rows }];
  });

  const grids = gridEdits.map((g): PressCardGridBlock => {
    const name = `목록${g.title ? ` 「${g.title}」` : ""}`;
    if ("unreadable" in g) return { line: `${name}: 바뀐 내용을 읽지 못함`, cells: [], unreadable: true };
    const parts = [g.inserted > 0 ? `추가 ${g.inserted}행` : "", g.deleted > 0 ? `삭제 ${g.deleted}행` : "", g.updated > 0 ? `바뀐 행 ${g.updated}개` : ""].filter(Boolean);
    return { line: `${name} ${parts.join(" · ")}${g.hidden > 0 ? ` (걸러 숨은 행 ${g.hidden}개 포함)` : ""}`, cells: g.cells };
  });

  // 체크된 행은 목록 하나에 한 줄. 행 이름은 5개까지 싣고 나머지는 센다. 고른 행에 일하는 단추는 체크를 싣지 않는다.
  const checkedLines = (target ? [] : checked.slice(0, GRID_LINES_MAX)).flatMap((c) => {
    const name = `체크된 행${c.title ? ` (${c.title})` : ""}`;
    if ("unreadable" in c) return [`${name}: 읽지 못함`];
    const total = c.keys.length + c.hidden;
    if (total === 0) return [];
    const shown = c.keys.slice(0, CHECKED_NAMES_MAX);
    const rest = total - shown.length;
    const names = shown.length > 0 ? `: ${shown.join(", ")}${rest > 0 ? ` 외 ${rest}개` : ""}` : "";
    return [`${name} ${total}개${names}${c.hidden > 0 ? ` (걸러 숨은 행 ${c.hidden}개 포함)` : ""}`];
  });

  return {
    head,
    ...(warning ? { warning } : {}),
    ...(target ? { target: `고른 행${target.title ? ` (${target.title})` : ""}: ${clip(oneLine(target.name))}` } : {}),
    forms: formBlocks,
    grids,
    checked: checkedLines,
    why: oneLine(why),
  };
}

/** 카드 글 — 칸 줄은 폼을 합쳐 12줄, 목록 칸은 목록마다 10줄까지 싣는다. AI 가 넣은 칸은 ● 를 붙인다. */
export function pressCardModelText(m: PressCardModel): string {
  const lines = m.warning ? [m.head, m.warning] : [m.head];
  // 단추가 일할 행을 맨 먼저 보인다 — 사람이 카드에서 가장 먼저 견줄 것이다.
  if (m.target) lines.push(`- ${m.target}`);
  let shown = 0;
  let rest = 0;
  for (const f of m.forms) {
    if (f.head) lines.push(f.head);
    const values = f.rows.map((r) => `${f.head ? "·" : "-"} ${r.label}: ${r.value}${r.ai ? " ●" : ""}`);
    const take = values.slice(0, Math.max(0, FORM_LINES_MAX - shown));
    lines.push(...take);
    shown += take.length;
    rest += values.length - take.length;
  }
  if (rest > 0) lines.push(`- … 외 ${rest}칸`);
  for (const g of m.grids) {
    lines.push(`- ${g.line}`);
    lines.push(...g.cells.slice(0, GRID_LINES_MAX).map((c) => `· ${c}`));
    if (g.cells.length > GRID_LINES_MAX) lines.push(`· … 외 ${g.cells.length - GRID_LINES_MAX}칸`);
  }
  lines.push(...m.checked.map((c) => `- ${c}`));
  // 단추 이름은 화면의 등록 이름 그대로 머리에 둔다. AI 가 쓴 글은 따로 「AI 설명」으로 나눠 사람이 둘을 견줘 보게 한다.
  if (m.why) lines.push(`AI 설명: ${m.why}`);
  return lines.join("\n");
}

/** 확인이 필요한 단추를 누르기 전에 채팅창에 띄우는 글. 화면이 채운 칸도 저장되므로 폼의 지금 값을 모두 보인다(빈 칸 뺌). */
export function pressCardText(input: PressCardInput): string {
  return pressCardModelText(pressCardModel(input));
}

/** 카드 화면에 AI 가 넣은 칸 표시. */
export const AI_MARK = "AI 넣음";

/**
 * 확인 카드의 작은 화면(A2UI) — 보이기만 하고 단추는 없다([계속]·[아니요] 는 채팅창 확인 카드 단추다).
 * AI 출력이 아니므로 parseA2uiSurface·normalizeSurface 를 거치지 않고 바로 만든다. 값은 글자 그대로 보인다(숫자 꼴 바꾸지 않음).
 */
export function pressCardSurface(m: PressCardModel): A2uiSurface {
  const components: Record<string, A2uiComponent> = {};
  const children: string[] = [];
  const add = (c: A2uiComponent) => {
    components[c.id] = c;
    children.push(c.id);
  };
  const text = (id: string, t: string, variant?: "caption") => add({ id, component: "Text", text: t, ...(variant ? { variant } : {}) });
  text("head", m.head);
  if (m.warning) text("warning", `⚠ ${m.warning}`);
  if (m.target) text("target", m.target);
  m.forms.forEach((f, i) => {
    if (f.rows.length === 0) {
      text(`form${i}`, `${f.title} — 넣은 값 없음`);
      return;
    }
    // AI 가 넣은 칸을 먼저 보인다 — 사람이 가장 먼저 볼 것이다.
    const rows = [...f.rows.filter((r) => r.ai), ...f.rows.filter((r) => !r.ai)].map((r) => ({ label: r.label, value: r.value, ai: r.ai ? AI_MARK : "" }));
    add({
      id: `form${i}`,
      component: "ResultTable",
      title: f.title,
      columns: [
        { key: "label", label: "칸", format: "text" },
        { key: "value", label: "값", format: "text" },
        { key: "ai", label: "", format: "text", align: "center" },
      ],
      rows,
    });
  });
  m.grids.forEach((g, i) => {
    if (g.cells.length === 0) {
      text(`grid${i}`, g.line);
      return;
    }
    add({ id: `grid${i}`, component: "ResultTable", title: g.line, columns: [{ key: "cell", label: "바뀐 칸", format: "text" }], rows: g.cells.map((cell) => ({ cell })) });
  });
  m.checked.forEach((c, i) => text(`checked${i}`, c));
  if (m.why) text("why", `AI 설명: ${m.why}`, "caption");
  components.root = { id: "root", component: "Column", children };
  return { surfaceId: "press_card", components, dataModel: {} };
}
