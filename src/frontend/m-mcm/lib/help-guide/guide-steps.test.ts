import { describe, expect, it } from "vitest";

import { addGuideLinks, guideHref, guideTasksOf, parseGuideHref, parseGuideTasks } from "./guide-steps";

const DOC = `# 용어 관리 사용 방법

용어를 관리하는 화면입니다.

## 한눈에 보기

- [컬럼 사전](http://x/#help=columnMng)은 약어를 사용합니다.

## 작업 순서

여러 단계로 하는 작업의 순서입니다.

### 새 용어 등록

1. 「검색어」에 표기를 입력하고 [조회]를 누르세요. 같은 용어가 이미 있는지 확인합니다.
2. [등록]을 누르세요. 상세 칸이 비워집니다.
3. 「표기」, 「의미 번호」, 「정의」를 입력하세요. 같은 표기가 없으면 의미 번호는 1입니다.
4. 「영문명」과 「영문 약어」를 입력하세요. 컬럼 이름에 사용할 용어이면 약어가 꼭 있어야 합니다.
5. 「유사어 추천」을 확인하세요. 같은 뜻의 용어가 있으면 그 행의 [동의어로 등록]을 누르세요. 새 용어는 만들지 않고 완료됩니다.
6. [저장]을 누르세요. 비슷한 용어가 있으면 \`비슷한 용어 「…」(0.86)이(가) 있습니다. 그래도 새 용어로 등록할까요?\`가 표시됩니다. 취소하면 저장하지 않습니다.
7. 약어 경고가 나오면 내용을 확인하고 약어를 수정하세요. 경고가 나와도 저장은 됩니다.
8. 「용어 목록」에 새 행이 표시되면 완료입니다.

### 설명만 있는 절

번호 목록이 없습니다.

### 용어 삭제하기

1. 삭제할 용어를 사용하는 컬럼이 있는지 [컬럼 사전](http://x/#help=columnMng)에서 먼저 확인하세요.
2. [조회]로 용어를 찾은 후 「용어 목록」에서 그 행을 누르세요.
3. [삭제]를 누르세요. 확인 없이 바로 삭제합니다.

## 자주 나는 문제

- 없음
`;

describe("parseGuideTasks", () => {
  const tasks = parseGuideTasks(DOC);

  it("「작업 순서」 의 ### 가운데 번호 목록이 있는 것만 작업으로 본다", () => {
    expect(tasks.map((t) => [t.index, t.title, t.steps.length])).toEqual([
      [0, "새 용어 등록", 8],
      [1, "용어 삭제하기", 3],
    ]);
  });

  it("1단계 — 「검색어」 는 꼭 입력할 칸, [조회] 는 꼭 누를 단추, 「확인」 이 있어 AI 판단", () => {
    const s = tasks[0].steps[0];
    expect(s).toMatchObject({ no: 1, names: ["검색어"], buttons: ["조회"], presses: ["조회"], fills: ["검색어"], judge: true });
  });

  it("2·3·4단계 — 단추만, 입력 칸만", () => {
    const [, s2, s3, s4] = tasks[0].steps;
    expect(s2).toMatchObject({ presses: ["등록"], fills: [], judge: false });
    expect(s3).toMatchObject({ presses: [], fills: ["표기", "의미 번호", "정의"], judge: false });
    expect(s4.fills).toEqual(["영문명", "영문 약어"]);
  });

  it("조건부 문장(있으면·나오면)의 단추는 강조만 하고 꼭 누를 것으로 보지 않는다", () => {
    const s5 = tasks[0].steps[4];
    expect(s5.buttons).toEqual(["동의어로 등록"]);
    expect(s5.presses).toEqual([]);
    expect(s5.judge).toBe(true);
    expect(tasks[0].steps[6]).toMatchObject({ presses: [], fills: [], judge: true });
  });

  it("코드 표시 안의 「…」·마침표는 이름·문장으로 보지 않는다", () => {
    const s6 = tasks[0].steps[5];
    expect(s6.names).toEqual([]);
    expect(s6.presses).toEqual(["저장"]);
    expect(s6.text).toContain("`비슷한 용어 「…」(0.86)이(가) 있습니다. 그래도 새 용어로 등록할까요?`");
  });

  it("링크는 글만 남기고 단추로 보지 않는다. [X]로 … 는 누를 단추다", () => {
    const [d1, d2] = tasks[1].steps;
    expect(d1.text).toBe("삭제할 용어를 사용하는 컬럼이 있는지 컬럼 사전에서 먼저 확인하세요.");
    expect(d1.buttons).toEqual([]);
    expect(d2).toMatchObject({ presses: ["조회"], names: ["용어 목록"] });
  });
});

describe("guideHref / parseGuideHref", () => {
  it("주소를 만들고 푼다(문서 주소의 # 도 보존)", () => {
    const href = guideHref("http://h:5100", "mdm:dma/termMng#작업-순서", 3);
    expect(href.startsWith("http://h:5100/#guide=")).toBe(true);
    expect(parseGuideHref(href, "http://h:5100")).toEqual({ ref: "mdm:dma/termMng#작업-순서", task: 3 });
  });

  it("다른 출처·다른 표시는 null", () => {
    expect(parseGuideHref("http://other/#guide=a&task=1", "http://h:5100")).toBeNull();
    expect(parseGuideHref("http://h:5100/#help=termMng", "http://h:5100")).toBeNull();
  });
});

describe("addGuideLinks", () => {
  const out = addGuideLinks(DOC, { ref: "termMng", pageId: "mdm:dma/termMng", name: "용어 관리" }, "http://h");

  it("첫 ## 앞에 할 수 있는 일 목록을 넣는다", () => {
    const at = out.indexOf("## 이 화면에서 할 수 있는 일");
    expect(at).toBeGreaterThan(0);
    expect(at).toBeLessThan(out.indexOf("## 한눈에 보기"));
    expect(out).toContain(`- **새 용어 등록** (8단계) · [AI와 따라 하기](${guideHref("http://h", "termMng", 0)})`);
    expect(out).toContain(`- **용어 삭제하기** (3단계) · [AI와 따라 하기](${guideHref("http://h", "termMng", 1)})`);
  });

  it("작업 제목 바로 아래에 링크를 넣고, 번호 목록 없는 절에는 넣지 않는다", () => {
    expect(out).toContain(`### 새 용어 등록\n\n[AI와 따라 하기](${guideHref("http://h", "termMng", 0)})\n`);
    expect(out).toContain("### 설명만 있는 절\n\n번호 목록이 없습니다.");
  });

  it("넣은 뒤에도 같은 작업으로 읽히고, 작업은 문서 주소로 다시 찾는다", () => {
    expect(parseGuideTasks(out).map((t) => t.title)).toEqual(["새 용어 등록", "용어 삭제하기"]);
    expect(guideTasksOf("termMng")?.pageId).toBe("mdm:dma/termMng");
    expect(guideTasksOf("termMng")?.tasks[1].title).toBe("용어 삭제하기");
  });

  it("작업이 없으면 그대로", () => {
    const plain = "# 제목\n\n## 한눈에 보기\n\n- 없음\n";
    expect(addGuideLinks(plain, { ref: "x", pageId: null, name: "x" }, "http://h")).toBe(plain);
  });
});

const SCENARIO_DOC = `# 권한 작업대

## 시나리오 1. 새 팀에 권한을 줄 때

권한이 같은 그룹이 있으면 사람만 추가합니다.

예: 「2공장 품질팀」이 새로 생겨 화면이 필요함

할 일

1. 비슷한 팀의 그룹을 열어 포함된 역할을 확인합니다.
2. 그룹을 만듭니다.
   - 이름 = 팀명·직무명([규칙](http://x/#r))
   - 필요한 역할을 추가합니다.
3. 「사람」 칸에서 사용자를 그룹에 추가합니다.

하지 않음

- 팀원마다 그룹 만들기

## 시나리오 4. 경고·차단을 받았을 때

\`\`\`mermaid
flowchart LR
  a --> b
\`\`\`

차단을 받았을 때

1. 「비교」로 같은 역할을 엽니다.
2. 기존 역할을 연결합니다.

경고를 받았을 때

1. 차이를 확인합니다.

사유 작성 방법

- 누가 왜 필요한지 작성합니다.

정리하는 법

합치기는 역할 관리 화면에서 합니다. 초안에 담지 않습니다.

1. 「비교」를 엽니다.

## 시나리오 9. 시스템관리자 권한

- 지정된 사람에게만 부여합니다.

## 작업 순서

### 초안 적용하기

1. [적용]을 누르세요.
`;

describe("parseGuideTasks — 시나리오", () => {
  const tasks = parseGuideTasks(SCENARIO_DOC);

  it("시나리오 절의 이름 줄 아래 번호 목록마다 작업 하나 — 「할 일」 은 시나리오 제목만, 다른 이름은 덧붙인다", () => {
    expect(tasks.map((t) => [t.index, t.title, t.steps.length])).toEqual([
      [0, "시나리오 1. 새 팀에 권한을 줄 때", 3],
      [1, "시나리오 4. 경고·차단을 받았을 때 — 차단을 받았을 때", 2],
      [2, "시나리오 4. 경고·차단을 받았을 때 — 경고를 받았을 때", 1],
      [3, "시나리오 4. 경고·차단을 받았을 때 — 정리하는 법", 1],
      [4, "초안 적용하기", 1],
    ]);
  });

  it("들여 쓴 하위 줄은 단계 글에만 붙인다(링크는 글만)", () => {
    const step = tasks[0].steps[1];
    expect(step.text).toBe("그룹을 만듭니다.\n- 이름 = 팀명·직무명(규칙)\n- 필요한 역할을 추가합니다.");
    expect(step.presses).toEqual([]);
    expect(tasks[0].steps[2].text).toBe("「사람」 칸에서 사용자를 그룹에 추가합니다.");
  });

  it("시나리오 단계는 「확인」 이 있어도 AI 판단을 하지 않는다 — 작업 순서 단계는 그대로", () => {
    expect(tasks[0].steps[0].text).toContain("확인합니다");
    expect(tasks.slice(0, 4).flatMap((t) => t.steps).some((st) => st.judge)).toBe(false);
    expect(parseGuideTasks(DOC)[0].steps[0].judge).toBe(true);
  });

  it("「할 일」 이름 줄 아래에 링크를 넣고, 넣은 뒤에도 같은 작업으로 읽힌다", () => {
    const out = addGuideLinks(SCENARIO_DOC, { ref: "bench", pageId: "mcm:csa/commPermBench", name: "권한 작업대" }, "http://h");
    expect(out).toContain(`할 일\n\n[AI와 따라 하기](${guideHref("http://h", "bench", 0)})\n\n1. 비슷한`);
    expect(out).toContain(`차단을 받았을 때\n\n[AI와 따라 하기](${guideHref("http://h", "bench", 1)})`);
    expect(out).toContain(`- **시나리오 1. 새 팀에 권한을 줄 때** (3단계)`);
    expect(parseGuideTasks(out).map((t) => [t.title, t.steps.length])).toEqual(tasks.map((t) => [t.title, t.steps.length]));
  });
});
