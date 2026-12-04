// 창만 여는 단추를 바로 누르게 한 뒤에도, 창 안 실행 단추는 확인 카드를 거친다.
// 이 이름들은 소스에서 `{식}` 으로 그려져 화면 소스 훑기(scripts/help)가 못 읽는다 — 이름 규칙만 여기서 못 박는다.
import { describe, expect, it } from "vitest";
import { buttonKind } from "@dk-oasis/shared/screen-ops";

describe("창 안 실행 단추는 확인 카드를 거친다", () => {
  it.each(["저장 실행", "다시 처리", "퇴직 처리", "비활성화", "잠금 해제", "다시 사용", "계정 재생성", "인계"])("[%s] 본문 단추는 confirm", (label) => {
    expect(buttonKind(label, { source: "body" })).toBe("confirm");
  });
});
