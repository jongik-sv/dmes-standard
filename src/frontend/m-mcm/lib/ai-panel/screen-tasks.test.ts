import { describe, expect, it } from "vitest";
import type { ScreenAction, ScreenEntry } from "@dk-oasis/shared/screen-ops";
import { parseGuideTasks } from "@/lib/help-guide/guide-steps";
import { guideTaskOf, helpTasksSurface, pickedValuesFor, SCREEN_TASKS_SURFACE, screenTasksQuestion, screenTasksShown } from "./screen-tasks";

const action = (surfaceId: string) => ({ name: "do_task", surfaceId, userMessage: "이 일 하기", context: { value: "가" } });

describe("screen-tasks", () => {
  it("질문은 [할 일 목록] 머리표와 작은 화면 id 를 싣는다", () => {
    expect(screenTasksQuestion().startsWith("[할 일 목록]")).toBe(true);
    expect(screenTasksQuestion()).toContain(SCREEN_TASKS_SURFACE);
  });

  it("할 일 목록에서 고른 값은 「고른 값」 으로 넘기지 않는다 — 다른 작은 화면은 넘긴다", () => {
    expect(pickedValuesFor(action("screen_tasks"))).toBeUndefined();
    expect(pickedValuesFor(action("pick_user"))).toEqual(["가"]);
  });

  it("도움말 작업으로 바로 만든 목록 — 16개까지, 저장 단추가 들면 「저장 전 확인」, 내 권한으로 막힌 단추가 들면 빼고 AI 권한만 막혔으면 「직접 따라 하기」", () => {
    const extra = (i: number) => (i === 0 ? "2. [저장]을 누르세요.\n" : i === 1 ? "2. [승인]을 누르세요.\n" : i === 2 ? "2. [삭제]를 누르세요.\n" : "");
    const md = ["## 작업 순서", ...Array.from({ length: 20 }, (_, i) => `### 일 ${i + 1}\n\n1. [조회]를 누르세요.\n${extra(i)}`)].join("\n\n");
    const act = (label: string, disabledBy?: "권한" | "AI 권한"): ScreenAction => ({ id: label, label, place: "", kind: "direct", startsNew: false, disabled: !!disabledBy, ...(disabledBy ? { disabledBy } : {}), el: () => null, run: () => undefined });
    const entry = { searches: [], grids: new Map(), actions: [act("조회"), act("승인", "AI 권한"), act("삭제", "권한")], limited: false } as unknown as ScreenEntry;
    const list = helpTasksSurface("help/a", parseGuideTasks(md), entry)!;
    expect([list.guided, list.total]).toEqual([1, 16]);
    const s = list.ui;
    expect(s.surfaceId).toBe(SCREEN_TASKS_SURFACE);
    const root = s.components.root as unknown as { component: string; label: string; actionLabel: string; options: { value: string; title: string; sub: string }[] };
    expect([root.component, root.label, root.actionLabel]).toEqual(["PickList", "할 수 있는 일", "이 일 하기"]);
    expect(root.options).toHaveLength(16);
    expect(root.options[0]).toEqual({ value: "도움말 「일 1」 순서대로 진행해줘", title: "일 1", sub: "2단계 · 저장 전 확인" });
    // AI 권한만 막힌 일 — 사람은 할 수 있으니 따라 하기로 남긴다(2026-12-18 사용자 지적).
    expect(root.options[1]).toEqual({ value: "따라 하기:help/a#1", title: "일 2", sub: "2단계 · 직접 따라 하기" });
    // 내 권한으로 막힌 일 — 뺀다.
    expect(root.options.map((o) => o.title)).not.toContain("일 3");
    expect(root.options[2]).toEqual({ value: "도움말 「일 4」 순서대로 진행해줘", title: "일 4", sub: "1단계" });
    expect(helpTasksSurface("help/a", [], entry)).toBeNull();
  });

  it("AI 가 단추를 누를 수 없는 화면(값 넣기 끔)의 일은 「직접 따라 하기」 — 값은 따라 하기 주소", () => {
    const md = "## 작업 순서\n\n### 초안 적용\n\n1. [확인하고 적용]을 누르세요.\n2. [적용]을 누르세요.\n\n### 메모만\n\n1. 「메모」를 입력하세요.\n";
    const empty = { searches: [], grids: new Map(), actions: [], limited: false } as unknown as ScreenEntry;
    const list = helpTasksSurface("screen/mcm/commPermBench/user", parseGuideTasks(md), empty)!;
    const root = list.ui.components.root as unknown as { options: { value: string; title: string; sub: string }[] };
    expect(root.options[0]).toEqual({ value: "따라 하기:screen/mcm/commPermBench/user#0", title: "초안 적용", sub: "2단계 · 직접 따라 하기" });
    // 단추를 하나도 올리지 않은 화면이면 누를 단추가 없는 일도 따라 하기다.
    expect(root.options[1].value).toBe("따라 하기:screen/mcm/commPermBench/user#1");
    expect([list.guided, list.total]).toEqual([2, 2]);
    // 단추를 올린 화면이면 누를 단추가 없는 일은 AI 에 맡긴다.
    const act1 = { id: "q", label: "조회", place: "", kind: "direct", startsNew: false, disabled: false, el: () => null, run: () => undefined } as unknown as ScreenAction;
    const withButton = { searches: [], grids: new Map(), actions: [act1], limited: false } as unknown as ScreenEntry;
    const r2 = helpTasksSurface("x", parseGuideTasks(md), withButton)!.ui.components.root as unknown as { options: { value: string }[] };
    expect(r2.options.map((o) => o.value)).toEqual(["따라 하기:x#0", "도움말 「메모만」 순서대로 진행해줘"]);
    expect(guideTaskOf(root.options[0].value)).toEqual({ ref: "screen/mcm/commPermBench/user", task: 0 });
    expect(guideTaskOf("도움말 「메모만」 순서대로 진행해줘")).toBeNull();
    expect(guideTaskOf("따라 하기:x#a")).toBeNull();
    expect(guideTaskOf(3)).toBeNull();
  });

  it("채팅에 남는 한 줄에 화면 이름을 넣는다 — 이름이 없으면 「이 화면」", () => {
    expect(screenTasksShown("권한 작업대")).toBe("권한 작업대 화면에서 할 수 있는 일");
    expect(screenTasksShown("가 화면")).toBe("가 화면에서 할 수 있는 일");
    expect(screenTasksShown(" ")).toBe("이 화면에서 할 수 있는 일");
    expect(screenTasksShown(undefined)).toBe("이 화면에서 할 수 있는 일");
  });
});
