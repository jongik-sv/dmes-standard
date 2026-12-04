import type { ScreenFormDescription } from "@dk-oasis/shared/screen-ops";

/** 확인 카드에 싣는 폼 값 줄 수. */
const FORM_LINES_MAX = 12;
/** 목록 하나에서 싣는 고친 칸 줄 수. */
const GRID_LINES_MAX = 10;
/** 칸 값 글자 수 — 긴 글은 앞만 싣는다. */
const VALUE_MAX = 60;

export interface PressCardInput {
  /** 화면 이름(탭 제목). */
  screen: string;
  /** 누를 단추. 행 안의 단추면 row 에 행 키. */
  button: { label: string; place: string; row?: string };
  /** 단추와 같은 자리의 폼. 없으면 화면의 폼 전부. */
  forms: readonly ScreenFormDescription[];
  /** 이번 대화에서 AI 가 넣은 칸 — `${gridId}|${column}`. */
  aiFilled: ReadonlySet<string>;
  /** 고친 행이 있는 목록. cells 는 「행 키 열 이름: 값」 글. */
  gridEdits: readonly { title: string; rows: number; cells: readonly string[] }[];
  /** AI 가 적은 까닭 한 줄. 없으면 "". */
  why: string;
}

const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();
const clip = (s: string) => (s.length > VALUE_MAX ? `${s.slice(0, VALUE_MAX)}…` : s);

/**
 * 확인이 필요한 단추를 누르기 전에 채팅창에 띄우는 글.
 * 화면이 채운 칸도 저장되므로 폼의 지금 값을 모두 보인다(빈 칸 뺌). AI 가 넣은 칸은 ● 를 붙인다.
 */
export function pressCardText({ screen, button, forms, aiFilled, gridEdits, why }: PressCardInput): string {
  const head = [screen, button.place, `[${button.label}]`].filter(Boolean).join(" › ") + (button.row === undefined ? "" : ` (행 ${button.row})`);
  const lines = [head];

  const values = forms.flatMap((f) =>
    f.fields.flatMap((c) => {
      const value = oneLine(c.value);
      return value ? [`- ${c.label || c.key}: ${clip(value)}${aiFilled.has(`${f.gridId}|${c.key}`) ? " ●" : ""}`] : [];
    }),
  );
  lines.push(...values.slice(0, FORM_LINES_MAX));
  if (values.length > FORM_LINES_MAX) lines.push(`- … 외 ${values.length - FORM_LINES_MAX}칸`);

  for (const g of gridEdits) {
    lines.push(`- 목록${g.title ? ` 「${g.title}」` : ""} 고친 행 ${g.rows}개`);
    lines.push(...g.cells.slice(0, GRID_LINES_MAX).map((c) => `· ${c}`));
    if (g.cells.length > GRID_LINES_MAX) lines.push(`· … 외 ${g.cells.length - GRID_LINES_MAX}칸`);
  }

  const reason = oneLine(why);
  if (reason) lines.push(`까닭: ${reason}`);
  return lines.join("\n");
}
