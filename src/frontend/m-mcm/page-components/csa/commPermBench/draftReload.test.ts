import { describe, expect, it, vi } from "vitest";
import { reloadDraftKeepingEdits } from "./draftReload";

describe("다시 읽기 — 초안", () => {
  it("남은 저장을 끝낸 뒤 서버 초안을 다시 읽고, 저장에 실패하면 화면 초안을 둔다", async () => {
    const log: string[] = [];
    const draft = (ok: boolean) => ({
      status: "ready",
      flush: vi.fn(async () => {
        log.push("save");
        return ok;
      }),
      reloadDraft: () => log.push("load"),
    });
    await reloadDraftKeepingEdits(draft(true));
    await reloadDraftKeepingEdits(draft(false));
    expect(log).toEqual(["save", "load", "save"]);
  });
});
