/** @vitest-environment happy-dom */
import { afterEach, describe, expect, it } from "vitest";
import type { ScreenEntry, ScreenGridHandle } from "@dk-oasis/shared/screen-ops";

import { analyzeStep } from "./guide-steps";
import { fieldValue, findButton, findField, findNamed, guideKeep, guideRoots, isConfirmButton, pressedButton, stepPressOf, stepTargets } from "./guide-targets";

const HTML = `
<div class="portal-shell__tab-page" data-active="false"><div class="search-field"><span class="search-field__label">검색어</span><input value="숨은 탭"></div></div>
<div class="portal-shell__tab-page" data-active="true">
  <div class="search-field"><span class="search-field__label">검색어</span><input id="q" value=""></div>
  <button id="search">조회</button>
  <div class="form-group"><label class="form-group-label"><span class="form-required">*</span> 표기</label><div class="form-group-field"><input id="name" value="출하"></div></div>
  <div class="grid-panel" id="similar"><div class="grid-panel-header"><span class="grid-panel-title">유사어 추천</span></div></div>
  <div class="grid-panel" id="list"><div class="grid-panel-content"><div id="grid"></div></div></div>
</div>`;

const entry = (): ScreenEntry => ({
  searches: [],
  grids: new Map([["main", { gridId: "main", title: () => "용어 목록", el: () => document.getElementById("grid") } as unknown as ScreenGridHandle]]),
  actions: [{ id: "a1", label: "저장", place: "", kind: "confirm", startsNew: false, disabled: false, el: () => document.getElementById("save"), run: () => undefined }],
  limited: false,
});

describe("guide-targets", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("보이는 탭과 열린 대화 상자에서만 찾는다", () => {
    document.body.innerHTML = `${HTML}<div role="dialog"><button id="ok">확인</button></div>`;
    const roots = guideRoots();
    expect(roots).toHaveLength(2);
    expect(findField("검색어", roots)?.querySelector("input")?.id).toBe("q");
    expect(findButton("확인", null, roots)?.id).toBe("ok");
  });

  it("라벨-값 표(th·td)와 Mantine 라벨 칸도 찾는다 — 한 줄에 짝이 여럿이면 그 칸만", () => {
    document.body.innerHTML = `<div class="portal-shell__tab-page" data-active="true"><table><tbody>
      <tr id="r1"><th><span>표기 *</span></th><td><input value="출하지시"></td></tr>
      <tr><th>영문명</th><td id="c1"><input value="Shipping"></td><th>영문 약어</th><td id="c2"><input value="SHPG"></td></tr>
      <tr><th>맥락</th><td>글만</td></tr>
    </tbody></table>
    <div class="mantine-InputWrapper-root" id="w"><label class="mantine-InputWrapper-label">정의</label><textarea>뜻</textarea></div></div>`;
    const roots = guideRoots();
    expect(findField("표기", roots)?.id).toBe("r1");
    expect(fieldValue(findField("표기", roots)!)).toBe("출하지시");
    expect(findField("영문 약어", roots)?.id).toBe("c2");
    expect(fieldValue(findField("영문명", roots)!)).toBe("Shipping");
    expect(findField("맥락", roots)).toBeNull();
    expect(fieldValue(findField("정의", roots)!)).toBe("뜻");
  });

  it("접힌 조회조건 안의 칸은 펼치기 단추를 강조하고, 펼치면 그 칸을 강조한다", () => {
    document.body.innerHTML = `<div class="portal-shell__tab-page" data-active="true">
      <button id="open" aria-controls=":r1:">조회조건 펼치기</button>
      <div id=":r1:" inert><div class="search-field" id="f"><span class="search-field__label">테이블명</span><input value="M47"></div></div></div>`;
    const step = analyzeStep(1, "「테이블명」에 `M47` 을 입력하세요.");
    expect(stepTargets(step, null, guideRoots()).map((e) => e.id)).toEqual(["open"]);
    // 칸 자체는 찾아서 넣은 값을 확인할 수 있다.
    expect(fieldValue(findField("테이블명", guideRoots())!)).toBe("M47");
    document.getElementById(":r1:")!.removeAttribute("inert");
    expect(stepTargets(step, null, guideRoots()).map((e) => e.id)).toEqual(["f"]);
  });

  it("폼 라벨의 * 를 빼고 찾고, 칸 값을 읽는다", () => {
    document.body.innerHTML = HTML;
    const f = findField("표기", guideRoots());
    expect(f).not.toBeNull();
    expect(fieldValue(f!)).toBe("출하");
  });

  it("목록은 그리드 제목, 그 밖은 제목 글의 패널로 찾는다", () => {
    document.body.innerHTML = HTML;
    const roots = guideRoots();
    expect(findNamed("용어 목록", entry(), roots)?.id).toBe("list");
    expect(findNamed("유사어 추천", entry(), roots)?.id).toBe("similar");
    expect(findNamed("없는 이름", entry(), roots)).toBeNull();
  });

  it("단추는 등록소 먼저, 없으면 button 글", () => {
    document.body.innerHTML = `${HTML}<div class="portal-shell__tab-page"><button id="save">저장</button></div>`;
    expect(findButton("저장", entry(), guideRoots())?.id).toBe("save");
    expect(findButton("조회", entry(), guideRoots())?.id).toBe("search");
  });

  it("단계의 강조 대상과 누른 단추", () => {
    document.body.innerHTML = HTML;
    const roots = guideRoots();
    const step = analyzeStep(1, "「검색어」에 표기를 입력하고 [조회]를 누르세요.");
    expect(stepTargets(step, entry(), roots).map((e) => e.className || e.id)).toEqual(["search-field", "search"]);
    expect(pressedButton(document.getElementById("search"), step, entry(), roots)).toBe("조회");
    expect(pressedButton(document.getElementById("q"), step, entry(), roots)).toBeNull();
  });

  it("AI 가 누른 단추 이름을 단계 글 이름으로 맞추고, 확인 창 단추를 가린다", () => {
    const step = analyzeStep(1, "[ 조회 ]를 누르세요.");
    expect(stepPressOf(" 조회", step)).toBe("조회");
    expect(stepPressOf("저장", step)).toBeNull();
    expect(isConfirmButton("저장", entry())).toBe(true);
    expect(isConfirmButton("조회", entry())).toBe(false);
    expect(isConfirmButton("저장", null)).toBe(false);
  });

  it("어둡게 하지 않는 곳 — AI 칸·대화 상자·드롭다운 목록·알림", () => {
    document.body.innerHTML = `<div data-testid="portal-side-panel"></div><div role="dialog"></div><div role="listbox"></div><div class="mantine-Notifications-root"></div><div class="portal-shell__tab-page"></div>`;
    expect(guideKeep().length).toBe(4);
  });
});
