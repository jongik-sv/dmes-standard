import { describe, expect, it, vi } from "vitest";

vi.mock("@dk-oasis/shared/portal-shell", () => ({ canDoButton: () => false, useUserButtonRbac: () => ({ rows: [], isLoading: true, isSysadmin: false, userId: "" }) }));
import type { HelpAudience } from "@/lib/help/help-doc";
import { runHelpCommand, type HelpCliDeps } from "./help-cli";

const USER = { ready: true, read: true, readIt: false };
const BOTH = { ready: true, read: true, readIt: true };
const deps = (card: HelpCliDeps["card"], access = USER): HelpCliDeps => ({
  access,
  index: vi.fn(async () => []),
  find: vi.fn(async () => []),
  card,
  section: vi.fn(async () => null),
});
const WHO = "담당자: 최계정(샘플) · 정보기술팀 · ☎ 1003 · sample@example.com";
const cardOf = (text: string) => async (_ref: string, a: HelpAudience) => ({ ref: a === "it" ? "a/it.gen" : "a", name: "가", pageId: null, text });

describe("help card 담당자 줄", () => {
  it("contact_line_passes: 카드의 「담당자:」 줄을 그대로 AI 에 준다(샘플 표시 포함)", async () => {
    const text = `# 사용자 관리 (mcm:csa/commUserMng)\n하는 일: 계정을 관리합니다\n${WHO}\n절:\n- 새 사용자 → commUserMng#새-사용자`;
    const r = await runHelpCommand("card", "commUserMng", deps(cardOf(text)));
    expect(r.error).toBe(false);
    expect(r.content.split("\n")[2]).toBe(WHO);
  });

  it("contact_line_outside_budget: 담당자 줄은 1,000자에 세지 않는다 — 1,000자 카드도 자르지 않는다", async () => {
    const rest = "글".repeat(1_000 - "# 가\n".length);
    const text = `# 가\n${WHO}\n${rest}`;
    const r = await runHelpCommand("card", "a", deps(cardOf(text)));
    expect(r.content).toBe(text);
    // 넘치면 담당자 줄 몫까지만 받고 자른다. 담당자 줄은 앞에 있어 남는다
    const over = await runHelpCommand("card", "a", deps(cardOf(`${text}더`)));
    expect(over.content).toHaveLength(1_000 + WHO.length + 1);
    expect(over.content).toContain(WHO);
    expect(over.content.endsWith("(잘림) 다음: help find 가")).toBe(true);
  });

  it("contact_line_absent: 담당자 줄이 없는 카드는 예전처럼 1,000자", async () => {
    const r = await runHelpCommand("card", "a", deps(cardOf("글".repeat(3_000))));
    expect(r.content).toHaveLength(1_000);
    const both = await runHelpCommand("card", "a", deps(cardOf(`# 가\n${WHO}\n${"글".repeat(500)}`), BOTH));
    expect(both.content.startsWith(`# 가\n${WHO}\n`)).toBe(true);
  });
});
