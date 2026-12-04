import { describe, expect, it } from "vitest";
import { splitFollowups } from "./followups";

const S = "<<<FOLLOWUPS>>>";

describe("splitFollowups", () => {
  it("답과 추천 질문을 나눈다", () => {
    expect(splitFollowups(`12건입니다.\n\n${S}\n["폐기만 볼까요?", " 엑셀로 받으려면? "]`)).toEqual({
      text: "12건입니다.",
      suggestions: ["폐기만 볼까요?", "엑셀로 받으려면?"],
    });
    expect(splitFollowups(`답\r\n  ${S} ["가"]`)).toEqual({ text: "답", suggestions: ["가"] });
  });

  it("표식이 없거나 줄 가운데 있으면 글을 그대로 둔다", () => {
    expect(splitFollowups("답\n")).toEqual({ text: "답\n", suggestions: [] });
    expect(splitFollowups(`표식은 ${S} 입니다`)).toEqual({ text: `표식은 ${S} 입니다`, suggestions: [] });
    expect(splitFollowups("")).toEqual({ text: "", suggestions: [] });
  });

  it.each(["", "\n", "\n없음", '\n["가", "나', '\n["가" "나"]', "\n{}", "\n[가]"])("깨진 JSON %j 이면 답만", (tail) => {
    expect(splitFollowups(`답\n${S}${tail}`)).toEqual({ text: "답", suggestions: [] });
  });

  it("코드 울타리·뒤에 붙은 글·괄호가 든 질문을 견딘다", () => {
    expect(splitFollowups(`답\n${S}\n\`\`\`json\n["가[1]는?", "\\"나]\\""]\n\`\`\`\n끝 [참고]`)).toEqual({ text: "답", suggestions: ["가[1]는?", '"나]"'] });
    expect(splitFollowups(`답\n\`\`\`\n${S}\n["가"]\n\`\`\``)).toEqual({ text: "답", suggestions: ["가"] });
    expect(splitFollowups(`\`\`\`js\nx\n\`\`\`\n${S}\n["가"]`)).toEqual({ text: "```js\nx\n```", suggestions: ["가"] });
  });

  it("마지막 표식을 쓴다", () => {
    expect(splitFollowups(`${S}\n["옛"]\n답\n${S}\n["새"]`).suggestions).toEqual(["새"]);
  });

  it("글자만, 겹침 없이, 한 줄 100자 이하로 3개까지", () => {
    const list = ["가", " 가 ", "", "  ", 1, null, ["나"], "여러\n줄", "x".repeat(101), "y".repeat(100), "다", "라"];
    expect(splitFollowups(`답\n${S}\n${JSON.stringify(list)}`).suggestions).toEqual(["가", "y".repeat(100), "다"]);
  });

  it("끝에서 잘린 표식을 지운다", () => {
    for (const cut of ["<<<", "<<<FOLLOW", "<<<FOLLOWUPS", "<<<FOLLOWUPS>>"]) {
      expect(splitFollowups(`답\n\n${cut}\n`)).toEqual({ text: "답", suggestions: [] });
    }
    for (const keep of ["답\n<", "답\n<<<OTHER", "답 <<<FOLLOW", "답\n<<<FOLLOW 더"]) {
      expect(splitFollowups(keep)).toEqual({ text: keep, suggestions: [] });
    }
  });

  it("괄호를 빠뜨린 표식도 배열이 바로 오면 떼어 낸다", () => {
    expect(splitFollowups('답\n\n<<<FOLLOWUPS>["가","나"]')).toEqual({ text: "답", suggestions: ["가", "나"] });
    expect(splitFollowups("답 <<FOLLOWUPS> 설명").text).toBe("답 <<FOLLOWUPS> 설명");
  });
});
