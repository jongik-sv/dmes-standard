// 메뉴 필드 관리 창 목록 — AI 도우미가 창 안 [저장] 뒤 「저장했습니다」 를 맞게 말하려면, 저장 중 loading 을 목록에 주어
// 저장 뒤 고친 칸 기록이 지워져야 한다(13f-C #16). 창은 화면이 직접 그려 렌더 시험 대신 소스에서 못 박는다.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const src = readFileSync(new URL("./page.tsx", import.meta.url), "utf8");

describe("메뉴 필드 관리 창 목록", () => {
  it("창 안 AgDataGrid 에 저장·조회 중 loading 을 준다", () => {
    const start = src.indexOf('gridId="modal-menuField"');
    const grid = src.slice(start, src.indexOf("/>", src.indexOf("sizeToFit", start)));
    expect(grid).toContain("loading={fldSaving || fldLoading}");
  });
});
