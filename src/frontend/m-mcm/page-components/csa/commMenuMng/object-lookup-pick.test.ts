// OBJECT 검색 창 [확인] 은 고른 OBJECT 를 상세 폼 칸에 넣기만 한다(저장 없음) — AI 도우미가 확인 카드 없이 누른다(13f-C).
// 창은 화면이 직접 그린 Modal 이라 렌더 시험 대신 소스에서 단추 설정과 고르기 처리기가 저장하지 않음을 못 박는다.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const src = readFileSync(new URL("./page.tsx", import.meta.url), "utf8");

describe("OBJECT 검색 창 고르기", () => {
  it("[확인] 은 aiPress direct 다", () => {
    const start = src.indexOf('title="OBJECT 검색"');
    const end = src.indexOf("</Modal>", start);
    const block = src.slice(start, end);
    const ok = block.slice(block.lastIndexOf("<Button"), block.indexOf("확인", block.lastIndexOf("<Button")));
    expect(ok).toContain('aiPress="direct"');
  });

  it("검색 줄은 도구 자리(SCREEN_TOOL_AREA)라 채워도 저장 안 한 값이 아니다 — openRow 가 묻지 않고 ● 표시도 둔다", () => {
    const start = src.indexOf('title="OBJECT 검색"');
    const row = src.slice(src.lastIndexOf("<div", src.indexOf("value={lovQuery}", start)), src.indexOf("value={lovQuery}", start));
    expect(row).toContain("{...SCREEN_TOOL_AREA}");
    expect(src).toMatch(/import \{[^}]*\bSCREEN_TOOL_AREA\b[^}]*\} from "@dk-oasis\/shared\/screen-ops"/);
  });

  it("고르기 처리기(handleLovPick)는 상세 칸만 바꾸고 서버를 부르지 않는다", () => {
    const start = src.indexOf("const handleLovPick = useCallback(");
    const body = src.slice(start, src.indexOf("[selected, withPending, flushPending, handleCellChange],", start));
    // 2026-12-14 — 상세 입력이 폼 안 초안(useDetailDraft)이 되어, 반영 전 초안을 먼저 얹고(flushPending) 행 칸을 바꾼다.
    expect(body).toContain("flushPending()");
    expect(body).toContain('handleCellChange({ rowKey, field: "OBJECT_ID"');
    expect(body).not.toMatch(/\bapi[A-Z]\w*\(/);
  });
});
