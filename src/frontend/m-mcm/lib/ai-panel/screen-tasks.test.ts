import { describe, expect, it } from "vitest";
import { pickedValuesFor, SCREEN_TASKS_SURFACE, screenTasksQuestion } from "./screen-tasks";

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
});
