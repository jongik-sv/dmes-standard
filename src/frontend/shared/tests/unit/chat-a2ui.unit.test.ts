/** @vitest-environment happy-dom */
import { act, createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { A2uiSurfaceView, parseA2uiSurface, summarizeSurface, type A2uiSurface } from "../../src/components/chat-panel";
import { balanceBrackets, firstFailedCheck, getAtPath, placeholderExample, resolveAction, resolveText, setAtPath } from "../../src/components/chat-panel/a2ui/surface";
import { renderWithMantine, type Rendered } from "./mantine-test-utils";

/** 사내 qwen 이 시험(2026-12-08)에서 실제로 쓴 동명이인 고르기 화면 + 필수 검사. */
const pickUser = () => [
  {
    version: "1.0",
    createSurface: {
      surfaceId: "retire-hong",
      catalogId: "dmes-chat/v1",
      dataModel: { selectedUser: [] },
      components: [
        { id: "root", component: "Column", children: ["title", "picker", "confirmBtn"] },
        { id: "title", component: "Text", text: "퇴직 처리할 **홍길동** 선택" },
        {
          id: "picker",
          component: "ChoicePicker",
          label: "사용자",
          variant: "mutuallyExclusive",
          options: [
            { label: "HONG01 (생산팀)", value: "HONG01" },
            { label: "HONG77 (품질팀)", value: "HONG77" },
          ],
          value: { "@path": "/selectedUser" },
          "@checks": [{ condition: { "@call": "required", args: { value: { "@path": "/selectedUser" } } }, message: "한 명을 고르세요" }],
        },
        { id: "confirmBtn", component: "Button", child: "confirmText", variant: "primary", action: { event: { name: "select_retire_user", context: { userId: { "@path": "/selectedUser" } } } } },
        { id: "confirmText", component: "Text", text: "이 사람으로" },
      ],
    },
  },
];

const surfaceOf = (input: unknown): A2uiSurface => {
  const r = parseA2uiSurface(input);
  if (!r.ok) throw new Error(r.errors.join("\n"));
  return r.surface;
};
const errorsOf = (input: unknown): string[] => {
  const r = parseA2uiSurface(input);
  return r.ok ? [] : r.errors;
};
/** 화면 하나짜리 메시지 — components 만 바꿔 시험한다. */
const one = (components: unknown[], dataModel: Record<string, unknown> = {}) => [{ version: "1.0", createSurface: { surfaceId: "s1", catalogId: "dmes-chat/v1", dataModel, components } }];

describe("parseA2uiSurface", () => {
  it("모델이 쓴 고르기 화면을 읽는다. 배열·{messages}·JSON 글 모두 받는다", () => {
    const s = surfaceOf(pickUser());
    expect(s.surfaceId).toBe("retire-hong");
    expect(Object.keys(s.components)).toEqual(["root", "title", "picker", "confirmBtn", "confirmText"]);
    expect(surfaceOf({ messages: pickUser() }).surfaceId).toBe("retire-hong");
    expect(surfaceOf(JSON.stringify(pickUser())).surfaceId).toBe("retire-hong");
    expect(summarizeSurface(s)).toBe("작은 화면 retire-hong(입력 칸 1개, 단추 select_retire_user)");
  });

  it("JSON 글에서 빠진 닫는 괄호는 맞춰 읽는다 — 사내 모델이 ]}] 로 끝낸다(]}}] 이어야 함)", () => {
    const text = JSON.stringify(pickUser());
    expect(text.endsWith("]}}]")).toBe(true);
    expect(surfaceOf(`${text.slice(0, -4)}]}]`).surfaceId).toBe("retire-hong");
    expect(surfaceOf(text.slice(0, -2)).surfaceId).toBe("retire-hong");
    // 글 안의 괄호는 세지 않는다.
    expect(surfaceOf(one([{ id: "root", component: "Text", text: "[참고] {중요}" }])).components.root.text).toBe("[참고] {중요}");
  });

  it("updateComponents·updateDataModel 을 합친다", () => {
    const s = surfaceOf([
      { version: "1.0", createSurface: { surfaceId: "s", catalogId: "dmes-chat/v1" } },
      { version: "1.0", updateComponents: { surfaceId: "s", components: [{ id: "root", component: "Text", text: { "@path": "/msg" } }] } },
      { version: "1.0", updateDataModel: { surfaceId: "s", path: "/msg", value: "안녕" } },
    ]);
    expect(resolveText(s.components.root.text, s.dataModel)).toBe("안녕");
  });

  it("값 연결을 글로 쓴 흔적($/·${}·{{}})을 막는다 — 사용자에게 그대로 보인다", () => {
    expect(errorsOf(one([{ id: "root", component: "Text", text: "사번 $/retire/empId 를 퇴직" }]))[0]).toContain("그대로 보입니다");
    expect(errorsOf(one([{ id: "root", component: "Text", text: "${name} 님" }]))).toHaveLength(1);
    expect(errorsOf(one([{ id: "root", component: "Table", columns: [{ key: "a", label: "A" }], rows: [{ a: "{{x}}" }] }]))[0]).toContain("실제 값");
  });

  it("없는 자식·없는 데이터 경로·없는 부품·root 없음을 알린다", () => {
    expect(errorsOf(one([{ id: "root", component: "Column", children: ["nope"] }]))[0]).toContain('자식 "nope"');
    expect(errorsOf(one([{ id: "root", component: "Text", text: { "@path": "/none" } }]))[0]).toContain("/none 가 없습니다");
    expect(errorsOf(one([{ id: "root", component: "Image", url: "x" }]))[0]).toContain("Image");
    expect(errorsOf(one([{ id: "top", component: "Divider" }]))).toContain('id 가 "root" 인 부품이 없습니다.');
  });

  it("입력 칸 value 는 데이터 경로여야 하고, 단추는 event 만 쓴다(functionCall·openUrl 안 됨)", () => {
    expect(errorsOf(one([{ id: "root", component: "TextField", label: "제목", value: "" }]))[0]).toContain('{"@path":"/경로"}');
    const fnButton = one([
      { id: "root", component: "Button", child: "t", action: { functionCall: { "@call": "openUrl", args: { url: "http://x" } } } },
      { id: "t", component: "Text", text: "열기" },
    ]);
    expect(errorsOf(fnButton)[0]).toContain("event 만");
  });

  it("단추 context 의 경로는 입력 칸이 만들 경로이면 데이터에 없어도 된다", () => {
    const ok = one([
      { id: "root", component: "Column", children: ["f", "b"] },
      { id: "f", component: "TextField", label: "기호", value: { "@path": "/unit/code" } },
      { id: "b", component: "Button", child: "bt", action: { event: { name: "add_unit", context: { code: { "@path": "/unit/code" }, missing: { "@path": "/x" } } } } },
      { id: "bt", component: "Text", text: "등록" },
    ]);
    expect(errorsOf(ok)).toEqual(["b.context.missing: /x 는 데이터 모델에도 입력 칸에도 없습니다."]);
  });

  it("목록 틀 안에서는 / 없는 경로가 그 행 기준이다. 배열이 없으면 알린다", () => {
    const tpl = (dm: Record<string, unknown>) =>
      one(
        [
          { id: "root", component: "List", children: { componentId: "row", path: "/items" } },
          { id: "row", component: "Text", text: { "@path": "name" } },
        ],
        dm,
      );
    expect(errorsOf(tpl({ items: [{ name: "메뉴 관리" }] }))).toEqual([]);
    expect(errorsOf(tpl({}))[0]).toContain("배열이 없습니다");
  });

  it("고장 난 JSON 글·너무 큰 화면·순환을 알린다", () => {
    expect(errorsOf('[{"version":"1.0" "createSurface":{}}]')[0]).toContain("JSON 을 읽을 수 없습니다");
    expect(errorsOf(one(Array.from({ length: 81 }, (_, i) => ({ id: i === 0 ? "root" : `d${i}`, component: "Divider" }))))[0]).toContain("80개까지");
    expect(errorsOf(one([{ id: "root", component: "Card", child: "c" }, { id: "c", component: "Card", child: "root" }]))[0]).toContain("순환");
  });
});

describe("값 풀기·검사·단추", () => {
  it("JSON Pointer 로 읽고 새 모델에 넣는다(원본은 그대로)", () => {
    const m = { a: { b: [1, 2] } };
    const n = setAtPath(m, "/a/b/1", 9);
    expect(getAtPath(n, "/a/b/1")).toBe(9);
    expect(getAtPath(m, "/a/b/1")).toBe(2);
    expect(getAtPath(setAtPath({}, "/x/y", "v"), "/x/y")).toBe("v");
  });

  it("괄호 맞추기는 글 안 괄호·이스케이프를 건드리지 않고, 열린 적 없는 닫는 괄호는 버린다", () => {
    expect(balanceBrackets('{"a":"x}\\"y]","b":[1}')).toBe('{"a":"x}\\"y]","b":[1]}');
    expect(balanceBrackets('[1]]')).toBe("[1]");
  });

  it("formatNumber 는 천 단위 쉼표, required 는 빈 배열도 틀림", () => {
    expect(resolveText({ "@call": "formatNumber", args: { value: { "@path": "/n" } } }, { n: 2262 })).toBe("2,262");
    const s = surfaceOf(pickUser());
    expect(firstFailedCheck(s.components.picker, s.dataModel)).toBe("한 명을 고르세요");
    expect(firstFailedCheck(s.components.picker, { selectedUser: ["HONG01"] })).toBeNull();
  });

  it("단추는 지금 데이터로 context 를 푼다. 사용자 한 줄은 단추 글", () => {
    const s = surfaceOf(pickUser());
    expect(resolveAction(s, s.components.confirmBtn, { selectedUser: ["HONG77"] }, "", "이 사람으로")).toEqual({
      surfaceId: "retire-hong",
      name: "select_retire_user",
      context: { userId: ["HONG77"] },
      userMessage: "이 사람으로",
    });
  });
});

describe("A2uiSurfaceView", () => {
  let r: Rendered | null = null;
  afterEach(() => {
    r?.unmount();
    r = null;
  });
  const show = (surface: A2uiSurface, over: { locked?: boolean; busy?: boolean; onAction?: ReturnType<typeof vi.fn>; lockedNote?: string } = {}) => {
    r = renderWithMantine(createElement(A2uiSurfaceView, { surface, ...over }));
  };
  const button = (text: string) => [...document.querySelectorAll("button")].find((b) => b.textContent?.includes(text)) as HTMLButtonElement;
  const click = (el: Element) => act(() => void el.dispatchEvent(new MouseEvent("click", { bubbles: true })));

  it("「AI 작성」 표시와 굵은 글, 고르기 칸을 그린다. 검사 글은 건드리기 전에는 없다", () => {
    show(surfaceOf(pickUser()), { onAction: vi.fn() });
    const box = document.querySelector('[data-testid="chat-ui"]')!;
    expect(box.textContent).toContain("AI 작성");
    expect(box.querySelector("strong")?.textContent).toBe("홍길동");
    expect(box.querySelectorAll('input[type="radio"]')).toHaveLength(2);
    expect(box.querySelector('[role="alert"]')).toBeNull();
  });

  it("고르지 않고 누르면 검사 글만 보이고 보내지 않는다. 고르면 값을 보낸다", () => {
    const onAction = vi.fn();
    show(surfaceOf(pickUser()), { onAction });
    click(button("이 사람으로"));
    expect(onAction).not.toHaveBeenCalled();
    expect(document.querySelector('[role="alert"]')?.textContent).toBe("한 명을 고르세요");
    click(document.querySelectorAll('input[type="radio"]')[1]);
    click(button("이 사람으로"));
    expect(onAction).toHaveBeenCalledWith({ surfaceId: "retire-hong", name: "select_retire_user", context: { userId: ["HONG77"] }, userMessage: "이 사람으로" });
  });

  it("잠긴 화면은 단추·입력을 막고 「보냄」 한 줄을 보인다. 진행 중이면 단추만 막는다", () => {
    show(surfaceOf(pickUser()), { locked: true, lockedNote: "보냄: HONG01", onAction: vi.fn() });
    expect(button("이 사람으로").disabled).toBe(true);
    expect((document.querySelector('input[type="radio"]') as HTMLInputElement).disabled).toBe(true);
    expect(document.querySelector('[data-testid="chat-ui"]')?.textContent).toContain("보냄: HONG01");
    r?.unmount();
    show(surfaceOf(pickUser()), { busy: true, onAction: vi.fn() });
    expect(button("이 사람으로").disabled).toBe(true);
    expect((document.querySelector('input[type="radio"]') as HTMLInputElement).disabled).toBe(false);
  });

  it("표는 숫자에 쉼표를 넣고 합계 줄(footer)을 그린다", () => {
    show(
      surfaceOf(
        one([
          {
            id: "root",
            component: "Table",
            columns: [
              { key: "eq", label: "설비" },
              { key: "qty", label: "수량(kg)", align: "end" },
            ],
            rows: { "@path": "/rows" },
            footer: { eq: "합계", qty: 2262 },
          },
        ], { rows: [{ eq: "CGL1", qty: 1250 }, { eq: "CGL2", qty: 1012 }] }),
      ),
    );
    const cells = [...document.querySelectorAll("td")].map((td) => td.textContent);
    expect(cells).toEqual(["CGL1", "1,250", "CGL2", "1,012", "합계", "2,262"]);
    expect(document.querySelector("th:last-child")?.getAttribute("style")).toContain("right");
  });
});

describe("큰 부품·자동 고침", () => {
  let r: Rendered | null = null;
  afterEach(() => {
    r?.unmount();
    r = null;
  });
  const click = (el: Element) => act(() => void el.dispatchEvent(new MouseEvent("click", { bubbles: true })));
  const btn = (text: string) => [...document.querySelectorAll("button")].find((b) => b.textContent === text) as HTMLButtonElement;

  const pick = one([
    { id: "root", component: "Column", children: ["t", "p"] },
    { id: "t", component: "Text", text: "누구를 퇴직 처리할까요?" },
    {
      id: "p",
      component: "PickList",
      options: [
        { value: "41000205", title: "정시우 (41000205)", sub: "영업1팀 · 2021 입사" },
        { value: "41000207", title: "조예준 (41000207)", sub: "영업1팀 · 2023 입사" },
      ],
      actionLabel: "선택 후 알려 주세요",
      action: { event: { name: "pick_user" } },
    },
  ]);

  it("PickList — 세로 카드, 고르지 않으면 안 보냄, 고르면 value 를 담아 보냄. 애매한 단추 글은 「적용」", () => {
    const onAction = vi.fn();
    r = renderWithMantine(createElement(A2uiSurfaceView, { surface: surfaceOf(pick), onAction, answerText: "누구를 퇴직 처리할까요?" }));
    // 답 글과 같은 첫 글은 숨긴다.
    expect(document.querySelector('[data-testid="chat-ui"]')?.textContent).not.toContain("누구를 퇴직");
    expect(document.querySelectorAll('[role="radio"]')).toHaveLength(2);
    expect(document.body.textContent).toContain("영업1팀 · 2023 입사");
    click(btn("적용"));
    expect(onAction).not.toHaveBeenCalled();
    expect(document.querySelector('[role="alert"]')?.textContent).toBe("하나를 고르세요");
    click(document.querySelectorAll('[role="radio"]')[1]);
    expect(document.querySelectorAll('[role="radio"]')[1].getAttribute("aria-checked")).toBe("true");
    click(btn("적용"));
    expect(onAction).toHaveBeenCalledWith({ surfaceId: "s1", name: "pick_user", context: { value: "41000207" }, userMessage: "적용" });
  });

  it("FormCard — 처음 값, 필수·숫자 검사, 넣은 값을 key 로 보냄(숫자는 숫자로)", () => {
    const form = one([
      {
        id: "root",
        component: "FormCard",
        title: "새 단위",
        fields: [
          { key: "code", label: "기호", required: true, placeholder: "예: LB" },
          { key: "rate", label: "kg 환산 배수", type: "number" },
          { key: "use", label: "사용", type: "checkbox", value: true },
        ],
        actionLabel: "등록 요청",
        action: { event: { name: "add_unit", context: { screen: "unit" } } },
      },
    ]);
    const s = surfaceOf(form);
    expect(s.dataModel).toEqual({ __form: { root: { code: "", rate: "", use: true } } });
    const onAction = vi.fn();
    r = renderWithMantine(createElement(A2uiSurfaceView, { surface: s, onAction }));
    expect(document.body.textContent).toContain("기호 *");
    click(btn("등록 요청"));
    expect(onAction).not.toHaveBeenCalled();
    expect(document.querySelector('[role="alert"]')?.textContent).toBe("꼭 넣어야 합니다");
    const inputs = document.querySelectorAll("input:not([type=checkbox])");
    const type = (el: Element, v: string) =>
      act(() => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v);
        el.dispatchEvent(new Event("input", { bubbles: true }));
      });
    type(inputs[0], "LB");
    type(inputs[1], "0.4536");
    click(btn("등록 요청"));
    expect(onAction).toHaveBeenCalledWith({ surfaceId: "s1", name: "add_unit", context: { screen: "unit", code: "LB", rate: 0.4536, use: true }, userMessage: "등록 요청" });
  });

  it("FormCard·PickList 검사 — 겹친 key·없는 type·action 없음", () => {
    expect(errorsOf(one([{ id: "root", component: "FormCard", fields: [{ key: "a", label: "A" }, { key: "a", label: "B", type: "color" }], action: {} }]))).toEqual([
      "root.fields[1]: key a 가 겹칩니다.",
      "root.fields[1].type 은 text·longText·number·date·time·checkbox·select 중 하나입니다.",
      'root(FormCard): action 은 {"event":{"name":"영문 이름"}} 입니다. 고른 값·넣은 값은 화면이 context 에 담는다.',
    ]);
    expect(errorsOf(one([{ id: "root", component: "PickList", options: [], action: { event: { name: "x" } } }]))[0]).toContain("하나 이상");
  });

  it("큰 부품 action 이 빠지면 surfaceId, 글·{name} 도 받는다", () => {
    const opts = [{ value: "A", title: "가" }];
    const of = (action: unknown) => surfaceOf(one([{ id: "root", component: "PickList", options: opts, ...(action === undefined ? {} : { action }) }])).components.root.action;
    expect(of(undefined)).toEqual({ event: { name: "s1" } });
    expect(of("pick")).toEqual({ event: { name: "pick" } });
    expect(of({ name: "pick" })).toEqual({ event: { name: "pick", context: undefined } });
  });

  it("ResultTable — 단위는 머리글, 숫자 열은 오른쪽·쉼표, sum 열 합계, 10행 넘으면 접기", () => {
    const rows = Array.from({ length: 12 }, (_, i) => ({ eq: `CGL${i + 1}`, qty: 1000 + i }));
    const s = surfaceOf(one([{ id: "root", component: "ResultTable", title: "설비별 소비", columns: [{ key: "eq", label: "설비" }, { key: "qty", label: "수량", unit: "kg", sum: true }], rows }]));
    r = renderWithMantine(createElement(A2uiSurfaceView, { surface: s }));
    expect([...document.querySelectorAll("th")].map((t) => t.textContent)).toEqual(["설비", "수량(kg)"]);
    expect(document.querySelectorAll("tbody tr")).toHaveLength(10);
    expect([...document.querySelectorAll("tfoot td")].map((t) => t.textContent)).toEqual(["합계", "12,066"]);
    expect(document.querySelector("tbody td:last-child")?.getAttribute("style")).toContain("right");
    click(btn("모두 보기 (12건)"));
    expect(document.querySelectorAll("tbody tr")).toHaveLength(12);
  });

  it("label 끝 * 는 지우고 필수 검사를 붙인다. Column 끝 단추는 오른쪽 한 줄", () => {
    const s = surfaceOf(
      one(
        [
          { id: "root", component: "Column", children: ["f", "b"] },
          { id: "f", component: "TextField", label: "제목 *", value: { "@path": "/t" } },
          { id: "b", component: "Button", child: "bt", action: { event: { name: "ok" } } },
          { id: "bt", component: "Text", text: "입력 후 눌러 주세요" },
        ],
        { t: "" },
      ),
    );
    expect(s.components.f.label).toBe("제목");
    expect(s.components.bt.text).toBe("적용");
    expect(firstFailedCheck(s.components.f, s.dataModel)).toBe("꼭 넣어야 합니다");
    r = renderWithMantine(createElement(A2uiSurfaceView, { surface: s, onAction: vi.fn() }));
    expect(document.querySelector(".cm-a2ui__actions button")?.textContent).toBe("적용");
    expect(summarizeSurface(s)).toBe("작은 화면 s1(입력 칸 1개, 단추 ok)");
  });
});

describe("FormCard 예시 넣기·ResultTable 글자 열", () => {
  let r: Rendered | undefined;
  afterEach(() => r?.unmount());

  it("placeholderExample: 「예: 값」 꼴만 값을 꺼낸다", () => {
    expect(placeholderExample("예: siwon.kim")).toBe("siwon.kim");
    expect(placeholderExample("예시: LB")).toBe("LB");
    expect(placeholderExample("사유를 적으세요")).toBeNull();
    expect(placeholderExample(undefined)).toBeNull();
  });

  it("빈 칸의 「예:」 는 단추 한 번으로 넣고, 둘 이상이면 모두 넣기 단추가 있다", () => {
    const onAction = vi.fn();
    const s: A2uiSurface = {
      surfaceId: "acct",
      dataModel: {},
      components: {
        root: {
          id: "root",
          component: "FormCard",
          title: "계정 정보",
          fields: [
            { key: "id", label: "사용자ID", required: true, placeholder: "예: siwon.kim" },
            { key: "mail", label: "이메일", required: true, placeholder: "예: siwon.kim@dongkuk.com" },
          ],
          actionLabel: "입력 완료",
          action: { event: { name: "acct" } },
        },
      },
    };
    r = renderWithMantine(createElement(A2uiSurfaceView, { surface: s, onAction }));
    const buttons = () => [...document.querySelectorAll<HTMLButtonElement>(".cm-a2ui__example")];
    expect(buttons().map((b) => b.textContent)).toEqual(["「siwon.kim」 넣기", "「siwon.kim@dongkuk.com」 넣기", "예시 모두 넣기"]);
    act(() => buttons()[2].click());
    expect(buttons()).toHaveLength(0);
    act(() => document.querySelector<HTMLButtonElement>(".cm-a2ui__actions button")?.click());
    expect(onAction).toHaveBeenCalledWith(expect.objectContaining({ context: { id: "siwon.kim", mail: "siwon.kim@dongkuk.com" } }));
  });

  it("plain 이면 「AI 작성」 표시 없이 그린다(코드가 만든 확인 카드)", () => {
    const s: A2uiSurface = { surfaceId: "c", dataModel: {}, components: { root: { id: "root", component: "Text", text: "사용자 관리 › [저장]" } } };
    r = renderWithMantine(createElement(A2uiSurfaceView, { surface: s, plain: true }));
    expect(document.querySelector(".cm-a2ui__tag")).toBeNull();
    expect(document.querySelector(".cm-a2ui--plain")).not.toBeNull();
  });

  it("format text 열은 숫자도 쉼표 없이 그대로 보인다", () => {
    const s: A2uiSurface = {
      surfaceId: "t",
      dataModel: {},
      components: {
        root: {
          id: "root",
          component: "ResultTable",
          columns: [
            { key: "label", label: "칸", format: "text" },
            { key: "value", label: "값", format: "text" },
          ],
          rows: [
            { label: "사번", value: "41000132" },
            { label: "코드", value: "0012" },
          ],
        },
      },
    };
    r = renderWithMantine(createElement(A2uiSurfaceView, { surface: s }));
    const cells = [...document.querySelectorAll(".cm-a2ui__table td")].map((td) => td.textContent);
    expect(cells).toEqual(["사번", "41000132", "코드", "0012"]);
  });

  it("전화·사번·코드 같은 이름의 열은 format 이 없어도 쉼표를 붙이지 않는다", () => {
    const s: A2uiSurface = {
      surfaceId: "t",
      dataModel: {},
      components: {
        root: {
          id: "root",
          component: "ResultTable",
          columns: [
            { key: "name", label: "이름" },
            { key: "phone", label: "전화" },
            { key: "qty", label: "수량" },
          ],
          rows: [
            { name: "홍길동", phone: "1001", qty: 1200 },
            { name: "김공통", phone: 1002, qty: 3400 },
          ],
        },
      },
    };
    r = renderWithMantine(createElement(A2uiSurfaceView, { surface: s }));
    const cells = [...document.querySelectorAll(".cm-a2ui__table tbody td")].map((td) => td.textContent);
    expect(cells).toEqual(["홍길동", "1001", "1,200", "김공통", "1002", "3,400"]);
  });
});
