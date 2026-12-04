import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/** 저장소 help/ 의 생성 파일과 검사 — prebuild 와 같은 명령이다(설계 2026-12-04-help-docs §9.1). */
const SCRIPT = fileURLToPath(new URL("../../../../../scripts/help/build-help.mjs", import.meta.url));

describe("help/ 문서 검사", () => {
  it("생성 파일이 원문과 같고 검사를 통과한다", () => {
    const r = spawnSync(process.execPath, [SCRIPT, "--check", "--quiet"], { encoding: "utf8" });
    expect(r.error).toBeUndefined();
    expect(r.stderr).toBe("");
    expect(r.status).toBe(0);
  }, 60_000);
});
