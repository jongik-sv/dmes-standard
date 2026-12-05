import { describe, expect, it } from "vitest";
import { particle } from "../../src/screen-ops/josa";

// 단추 이름 끝 글자에 맞는 조사(13i 고침 1회 #2).
describe("particle", () => {
  it("받침이 있으면 은·이, 없으면 는·가", () => {
    expect(particle("행삭제", "은는")).toBe("는");
    expect(particle("행취소", "이가")).toBe("가");
    expect(particle("역할삭제", "은는")).toBe("는");
    expect(particle("저장", "은는")).toBe("은");
    expect(particle("선택 폴더에 추가", "이가")).toBe("가");
    expect(particle("확인", "이가")).toBe("이");
  });

  it("괄호·빈칸으로 끝나면 그 앞 글자를 본다. 숫자는 읽는 소리로 본다", () => {
    expect(particle("[행복사]", "은는")).toBe("는");
    expect(particle("저장 (2)", "이가")).toBe("가");
    expect(particle("단계 3", "은는")).toBe("은");
  });

  it("한글·숫자로 끝나지 않으면 둘 다 적는다", () => {
    expect(particle("Excel", "은는")).toBe("은(는)");
    expect(particle("", "이가")).toBe("이(가)");
  });
});
