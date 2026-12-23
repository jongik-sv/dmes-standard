/**
 * 도움말 따라 하기 — 단계 카드(AI 창 작은 화면), 화면 규칙 확인, AI 에 보낼 질문·답 판정(순수 함수, 설계 2026-12-18-help-guided-tasks §4·§7).
 */
import type { A2uiComponent, A2uiSurface } from "@dk-oasis/shared/chat-panel";

import type { GuideStep, GuideTask } from "./guide-steps";

/** 단계 카드의 작은 화면 이름 — AiPanelHost 가 이 이름의 단추는 AI 에 보내지 않고 따라 하기로 넘긴다. */
export const GUIDE_SURFACE = "help_guide";
export const GUIDE_ACTION = { check: "guide_check", auto: "guide_auto", skip: "guide_skip" } as const;
export type GuideActionName = (typeof GUIDE_ACTION)[keyof typeof GUIDE_ACTION];
export const GUIDE_CHECK_PREFIX = "[따라 하기 확인]";
export const GUIDE_DO_PREFIX = "[따라 하기 대신]";

/** 「X」·[X] 를 굵게(코드 표시 안은 그대로). */
export function stepMarkdown(text: string): string {
  return text
    .split(/(`[^`]*`)/)
    .map((part) => (part.startsWith("`") ? part : part.replace(/「[^」]+」|\[[^\]]+\]/g, (m) => `**${m}**`)))
    .join("");
}

/** 카드 아래 안내 한 줄 — 언제 확인하는지. */
export function stepHint(step: GuideStep): string {
  if (step.presses.length > 0) return `${step.presses.map((b) => `[${b}]`).join(", ")} 단추를 누르면 바로 확인합니다. 다른 방법으로 했으면 [확인]을 누르세요.`;
  return "다 했으면 [확인]을 누르세요.";
}

export interface GuideNote {
  ok: boolean;
  text: string;
  /** 머리말(확인됨·다시 확인해 주세요) 없이 안내만. */
  plain?: boolean;
}

const text = (id: string, t: string, variant?: "caption"): A2uiComponent => ({ id, component: "Text", text: t, ...(variant ? { variant } : {}) });
const button = (id: string, label: string, name: GuideActionName, primary = false): A2uiComponent[] => [
  { id, component: "Button", child: `${id}_t`, ...(primary ? { variant: "primary" } : {}), action: { event: { name } } },
  text(`${id}_t`, label),
];

/** 단계 카드. note 는 앞선 확인 결과(같은 단계를 다시 보일 때). */
/**
 * 단계 카드. auto 가 false 면 [AI가 대신 하기] 를 뺀다 — AI 가 그 일의 단추를 누를 수 없을 때(값 넣기 끔 화면, AI 권한 없음).
 */
export function guideCard(task: GuideTask, index: number, note?: GuideNote, auto = true): A2uiSurface {
  const step = task.steps[index];
  const parts: A2uiComponent[] = [
    text("title", `**${task.title}** · ${index + 1} / ${task.steps.length}단계`),
    text("body", stepMarkdown(step.text)),
    text("hint", stepHint(step), "caption"),
    ...(note ? [text("note", note.plain ? note.text : `${note.ok ? "확인됨" : "다시 확인해 주세요"}: ${note.text}`)] : []),
  ];
  const buttons = [
    ...button("b_check", "확인", GUIDE_ACTION.check, true),
    ...(auto ? button("b_auto", "AI가 대신 하기", GUIDE_ACTION.auto) : []),
    ...button("b_skip", "건너뛰기", GUIDE_ACTION.skip),
  ];
  const root: A2uiComponent = { id: "root", component: "Column", children: [...parts.map((p) => p.id), ...(auto ? ["b_check", "b_auto", "b_skip"] : ["b_check", "b_skip"])] };
  return { surfaceId: GUIDE_SURFACE, components: Object.fromEntries([root, ...parts, ...buttons].map((c) => [c.id, c])), dataModel: {} };
}

/** 화면에서 읽은 것 — 칸은 못 찾으면 found false(검사하지 않는다). */
export interface GuideProbe {
  field: (name: string) => { found: boolean; value: string };
  pressed: ReadonlySet<string>;
}

export interface GuideLocalResult {
  ok: boolean;
  /** 어긋난 것. */
  problems: string[];
  /** 맞은 것(AI 질문에 붙인다). */
  passed: string[];
}

/** 화면 규칙 — 꼭 채울 칸이 비어 있지 않은가, 꼭 누를 단추를 눌렀는가. */
export function localCheck(step: GuideStep, probe: GuideProbe): GuideLocalResult {
  const problems: string[] = [];
  const passed: string[] = [];
  for (const name of step.fills) {
    const f = probe.field(name);
    if (!f.found) continue;
    if (f.value.trim()) passed.push(`「${name}」 입력됨(${f.value.trim().slice(0, 40)})`);
    else problems.push(`「${name}」 칸이 비어 있습니다.`);
  }
  for (const b of step.presses) {
    if (probe.pressed.has(b)) passed.push(`[${b}] 누름`);
    else problems.push(`[${b}] 단추를 아직 누르지 않았습니다.`);
  }
  return { ok: problems.length === 0, problems, passed };
}

const head = (docName: string, task: GuideTask, index: number) => `「${docName}」 화면 「${task.title}」 ${index + 1}/${task.steps.length}단계`;

/** 판단이 필요한 단계 — AI 가 화면을 보고 통과·다시를 답한다(화면을 바꾸지 않는다). */
export function checkQuestion(docName: string, task: GuideTask, index: number, passed: readonly string[]): string {
  return [
    `${GUIDE_CHECK_PREFIX} ${head(docName, task, index)}`,
    `단계: ${task.steps[index].text}`,
    `화면 규칙으로 확인한 것: ${passed.length > 0 ? passed.join(", ") : "없음"}`,
    "지금 화면을 보고 사용자가 이 단계를 맞게 했는지 판단한다.",
  ].join("\n");
}

/** [AI가 대신 하기] — 그 단계만 시킨다. */
export function doQuestion(docName: string, task: GuideTask, index: number): string {
  return [`${GUIDE_DO_PREFIX} ${head(docName, task, index)}만 한다.`, `단계: ${task.steps[index].text}`].join("\n");
}

/** AI 답의 첫 말 — 「통과」·「다시」. 그 밖은 unknown(넘어간다). */
export function verdictOf(answer: string): "pass" | "retry" | "unknown" {
  const t = answer.replace(/^[\s*#>_\-·:「『"'“‘[(]+/, "");
  if (t.startsWith("다시")) return "retry";
  if (t.startsWith("통과")) return "pass";
  return "unknown";
}
