/**
 * 「이 화면 할 일」 — 채팅창 단추로 지금 화면에서 할 수 있는 일을 AI 에게 묻는다(설계 2026-12-18-ai-screen-tasks).
 * AI 는 지시문 [할 일 목록] 규칙대로 작은 화면 screen_tasks(PickList)로 답하고, 고른 일은 작은 화면 답으로 돌아온다.
 */
import { A2UI_CATALOG_ID, parseA2uiSurface, type A2uiAction, type A2uiSurface } from "@dk-oasis/shared/chat-panel";
import type { ScreenEntry } from "@dk-oasis/shared/screen-ops";
import type { GuideTask } from "@/lib/help-guide/guide-steps";
import { buttonBlockedBy, hasScreenButton, isConfirmButton } from "@/lib/help-guide/guide-targets";
import { uiActionValues } from "./ui-action";

export const SCREEN_TASKS_LABEL = "이 화면 할 일";
export const SCREEN_TASKS_TITLE = "지금 화면에서 할 수 있는 일을 보여 주고, 고르면 그 일을 진행합니다";
/** 채팅에 보일 질문. */
export const SCREEN_TASKS_SHOWN = "이 화면에서 할 수 있는 일";
/** AI 가 쓰는 작은 화면 id — 지시문(AiPanelPrompt)과 같아야 한다. */
export const SCREEN_TASKS_SURFACE = "screen_tasks";
/** 열린 화면이 AI 에 아무것도 알리지 않을 때. */
export const SCREEN_TASKS_NO_SCREEN = "이 화면은 AI 가 읽을 수 있는 목록·입력·단추가 없습니다. 하고 싶은 일을 직접 입력해 주세요.";

/** AI 에 보낼 질문 — 머리표 [할 일 목록] 으로 지시문의 규칙을 고른다. */
export function screenTasksQuestion(): string {
  return `[할 일 목록] 사용자가 「${SCREEN_TASKS_LABEL}」 단추를 눌렀다. 지금 화면에서 할 수 있는 일을 작은 화면 ${SCREEN_TASKS_SURFACE} 로 보여 준다.`;
}

/**
 * 작은 화면 답에서 「사용자가 고른 값」 으로 넘길 값. 할 일 목록에서 고른 것은 할 일 문장이지 칸 값이 아니므로 넘기지 않는다
 * — 넘기면 그 문장과 같은 값을 넣은 저장·삭제 확인 카드를 건너뛸 수 있다.
 */
export function pickedValuesFor(a: A2uiAction, surface?: A2uiSurface): string[] | undefined {
  return a.surfaceId === SCREEN_TASKS_SURFACE ? undefined : uiActionValues(a, surface);
}

/** 채팅에 남기는 한 줄 — 「권한 작업대 화면에서 할 수 있는 일」(2026-12-18 사용자 지시: 화면 이름을 넣는다). */
export function screenTasksShown(screen?: string | null): string {
  const name = screen?.trim();
  if (!name) return SCREEN_TASKS_SHOWN;
  return name.endsWith("화면") ? `${name}에서 할 수 있는 일` : `${name} 화면에서 할 수 있는 일`;
}

/** 도움말로 만든 목록의 머리 글. */
export const SCREEN_TASKS_FROM_HELP = "화면 도움말에 순서가 있는 일입니다. 하나를 선택하고 [이 일 하기]를 누르세요.";
/** 따라 하기 일이 든 목록의 머리 글(AI 가 값을 넣지 못하는 화면, AI 권한이 꺼진 단추). */
export const SCREEN_TASKS_WITH_GUIDE = "화면 도움말에 순서가 있는 일입니다. 「직접 따라 하기」 일은 AI 도우미가 대신 입력하지 않고, 입력할 곳을 밝게 표시하며 단계별로 안내합니다. 하나를 선택하고 [이 일 하기]를 누르세요.";
/** 도움말로 만든 목록의 최대 개수 — 시나리오별 따라 하기와 작업 순서가 함께 들어간다(선택 목록 상한 30 안). */
export const SCREEN_TASKS_MAX = 16;
const SAVE_WORDS = /저장|삭제|확정|승인|실행|등록/;
/** 따라 하기로 할 일의 값 머리 — 뒤에 「문서 주소#작업 순번」. */
const GUIDE_TASK_PREFIX = "따라 하기:";

/** 고른 값이 따라 하기 일이면 문서 주소와 작업 순번. 아니면 null. */
export function guideTaskOf(value: unknown): { ref: string; task: number } | null {
  if (typeof value !== "string" || !value.startsWith(GUIDE_TASK_PREFIX)) return null;
  const rest = value.slice(GUIDE_TASK_PREFIX.length);
  const at = rest.lastIndexOf("#");
  const task = Number(rest.slice(at + 1));
  return at > 0 && Number.isInteger(task) && task >= 0 ? { ref: rest.slice(0, at), task } : null;
}

/**
 * AI 도우미가 그 일을 시작할 수 있는가 — 일에 드는 단추 가운데 하나라도 화면이 AI 에 올렸으면 참.
 * 누를 단추가 없는 일은 화면이 AI 에 단추·조회 칸을 하나라도 올렸을 때만 참이다.
 * 값을 바꾸면 바로 저장되는 화면(ScreenFillOff, 권한 작업대)은 단추·칸을 올리지 않으므로 거짓 → 사람이 따라 한다.
 */
export function aiCanStartTask(task: GuideTask, entry: ScreenEntry | null): boolean {
  const presses = task.steps.flatMap((s) => s.presses);
  if (presses.length === 0) return (entry?.actions?.length ?? 0) > 0 || (entry?.searches.length ?? 0) > 0;
  return presses.some((p) => hasScreenButton(p, entry));
}

/**
 * AI 도우미가 그 일을 대신 할 수 있는가 — 시작할 수 있고, AI 권한으로 막힌 단추가 없을 때.
 * 거짓이면 「직접 따라 하기」 로 보이고, 따라 하기 카드에 [AI가 대신 하기] 를 넣지 않는다.
 */
export function aiCanDoTask(task: GuideTask, entry: ScreenEntry | null): boolean {
  return aiCanStartTask(task, entry) && !task.steps.some((s) => s.presses.some((p) => buttonBlockedBy(p, entry) === "AI 권한"));
}

export interface HelpTasksList {
  ui: A2uiSurface;
  /** 따라 하기로 하는 일 수(AI 가 시작할 수 없는 일). */
  guided: number;
  /** 목록의 일 수. */
  total: number;
}

/**
 * 도움말 「작업 순서」 의 작업으로 할 일 목록을 바로 만든다 — AI 를 부르지 않아 곧바로 보인다(2026-12-18 사용자 지적: 너무 늦게 나온다).
 * 내 권한으로 막힌 단추가 드는 일은 뺀다(사람도 할 수 없다). 저장·삭제 단추가 드는 일은 「저장 전 확인」 을 붙인다.
 * AI 가 할 수 있는 일의 값은 그 일을 시키는 요청 문장이다(AI 지시문 [할 일 목록] 규칙과 같다).
 * AI 가 대신 할 수 없는 일(권한 작업대처럼 AI 가 값을 넣지 않는 화면, AI 권한이 꺼진 단추)은 빼지 않고
 * 따라 하기 값(guideTaskOf)으로 「직접 따라 하기」 를 붙인다 — 값을 넣지 못해도 따라 하기는 안내할 수 있다(2026-12-18 사용자 지적).
 * 남는 일이 없으면 null.
 */
export function helpTasksSurface(ref: string, tasks: readonly GuideTask[], entry: ScreenEntry | null): HelpTasksList | null {
  let guided = 0;
  const options = tasks
    .filter((t) => !t.steps.some((s) => s.presses.some((p) => buttonBlockedBy(p, entry) === "권한")))
    .slice(0, SCREEN_TASKS_MAX)
    .map((t) => {
      if (!aiCanDoTask(t, entry)) {
        guided += 1;
        return { value: `${GUIDE_TASK_PREFIX}${ref}#${t.index}`, title: t.title, sub: `${t.steps.length}단계 · 직접 따라 하기` };
      }
      const presses = t.steps.flatMap((s) => s.presses);
      const saves = presses.some((p) => isConfirmButton(p, entry) || SAVE_WORDS.test(p));
      return { value: `도움말 「${t.title}」 순서대로 진행해줘`, title: t.title, sub: `${t.steps.length}단계${saves ? " · 저장 전 확인" : ""}` };
    });
  if (options.length === 0) return null;
  const r = parseA2uiSurface([
    {
      version: "1.0",
      createSurface: {
        surfaceId: SCREEN_TASKS_SURFACE,
        catalogId: A2UI_CATALOG_ID,
        components: [{ id: "root", component: "PickList", label: "할 수 있는 일", options, multiple: false, actionLabel: "이 일 하기", action: { event: { name: "pick_task" } } }],
      },
    },
  ]);
  return r.ok ? { ui: r.surface, guided, total: options.length } : null;
}
