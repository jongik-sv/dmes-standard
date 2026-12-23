// node --test. 휴대폰·터치 화면: 검사, 흔한 실수 고치기, ops, 바뀐 곳, 기기 요청 판별. 파일을 쓰지 않는다.
import assert from "node:assert/strict";
import fs from "node:fs";
import { describe, test } from "node:test";
import { convertOf, deviceOf, intentOf, redoOf } from "../scripts/intent.mjs";
import { fillFromGrids, screenTerms } from "../scripts/device.mjs";
import { applySteps, diffSpecs, validateSpec } from "../scripts/spec.mjs";

const json = (name) => JSON.parse(fs.readFileSync(new URL(name, import.meta.url), "utf8"));
const example = () => json("../references/device-example.json");
const pc = () => json("../screens/dispatch-inquiry.json");
const only = (device) => ({ screenId: "phoneApp", title: "앱", breadcrumb: "앱", filters: [], buttons: [], grids: [], form: null, popup: null, devices: [device] });
const run = (base, ...ops) => applySteps(base, ops.map((op, i) => ({ op, path: `ops[${i}]` })), base === null);
const page = (device, id) => device.pages.find((p) => p.id === id);
const comp = (p, id) => p.components.find((c) => c.id === id);

describe("devices 검사", () => {
  test("예시는 PC 화면과 함께도, 혼자도 통과한다", () => {
    assert.deepEqual(validateSpec(only(example())), []);
    assert.deepEqual(validateSpec({ ...pc(), devices: [example()], front: "phone" }), []);
    assert.deepEqual(run(null, { op: "newScreen", spec: only(example()) }).errors, []);
  });

  test("잘못된 곳을 위치와 함께 알린다", () => {
    const d = example();
    comp(page(d, "home"), "row").action.event.context.page = "nowhere";
    comp(page(d, "form"), "name").text = { "@path": "/없음" };
    comp(page(d, "confirm"), "steps").component = "Table";
    comp(page(d, "mine"), "row").title = { "@path": "nope" };
    comp(page(d, "done"), "msg").text = "${qty}개";
    const errors = validateSpec(only(d)).join("\n");
    for (const part of ["'nowhere' 페이지가 없습니다", "'/없음' 가 data 에 없습니다", "'Table' 부품은 없습니다", "@path 'nope'", "${}"]) assert.ok(errors.includes(part), `${part}\n${errors}`);
    const lonely = example();
    delete lonely.tabs;
    assert.match(validateSpec(only(lonely)).join("\n"), /pages\.mine: 어느 버튼·탭으로도 갈 수 없는/);
    assert.match(validateSpec({ ...only(example()), buttons: [{ id: "btn_a", label: "a" }] }).join("\n"), /빈 배열이어야/);
  });

  test("흔한 실수는 코드로 고친다", () => {
    const d = example();
    const form = page(d, "form");
    comp(form, "root").children.push("next"); // footer 를 root 아래에도
    comp(form, "memo").value = { "@path": "note" }; // 목록 밖 / 누락 + data 에 없음
    comp(form, "next").action = comp(form, "next").action.event; // event 껍데기 누락
    comp(form, "next").icon = "rocket";
    const done = page(d, "done");
    done.components = done.components.filter((c) => c.id !== "home");
    comp(done, "root").children = ["msg", "sum"];
    done.footer = [];
    d.start = "없는곳";
    const r = run(pc(), { op: "setDevice", device: d });
    assert.deepEqual(r.errors, []);
    const fixed = r.spec.devices[0];
    assert.equal(fixed.start, "home");
    assert.ok(!comp(page(fixed, "form"), "root").children.includes("next"));
    assert.deepEqual(comp(page(fixed, "form"), "memo").value, { "@path": "/note" });
    assert.equal(fixed.data.note, "");
    assert.equal(comp(page(fixed, "form"), "next").action.event.name, "go");
    assert.equal(comp(page(fixed, "form"), "next").icon, undefined);
    const back = page(fixed, "done");
    assert.equal(comp(back, back.footer[0]).action.event.context.page, "home");
  });
});

describe("ops·front·바뀐 곳", () => {
  const base = () => run(pc(), { op: "setDevice", device: example() }).spec;

  test("setDevice 는 그 기기를 앞에, PC op 는 pc 를 앞에. 지우면 devices·front 가 없어진다", () => {
    const first = base();
    assert.equal(first.front, "phone");
    assert.deepEqual(diffSpecs(pc(), first).changed, ["device.phone"]);
    const titled = run(first, { op: "setTitle", title: "새 제목" });
    assert.equal(titled.spec.front, "pc");
    const gone = run(first, { op: "removeDevice", id: "phone" });
    assert.deepEqual([gone.errors, gone.spec.devices, gone.spec.front], [[], undefined, undefined]);
    assert.deepEqual(diffSpecs(first, gone.spec).removed, ["device.phone"]);
  });

  test("setPage·removePage·updateDevice", () => {
    const first = base();
    const mine = structuredClone(page(first.devices[0], "mine"));
    mine.title = "빌린 것";
    const set = run(first, { op: "setPage", device: "phone", page: mine });
    assert.deepEqual([set.errors, diffSpecs(first, set.spec).changed], [[], ["page.phone.mine"]]);
    const removed = run(first, { op: "removePage", device: "phone", id: "mine" });
    assert.deepEqual(removed.errors, []); // 탭도 같이 지워지고 하나 남은 tabs 는 없앤다
    assert.equal(removed.spec.devices[0].tabs, undefined);
    assert.deepEqual(diffSpecs(first, removed.spec).removed, ["page.phone.mine"]);
    const renamed = run(first, { op: "updateDevice", id: "phone", set: { title: "대여", data: { qty: 2 } } });
    assert.deepEqual([renamed.spec.devices[0].data.qty, renamed.spec.devices[0].data.tools.length, diffSpecs(first, renamed.spec).changed], [2, 3, ["device.phone"]]);
    assert.match(run(first, { op: "setPage", device: "kiosk", page: mine }).errors[0], /^ops\[0\]: 'kiosk' 화면이 없습니다/);
  });
});

test("PC 그리드가 없는 시안에만 나중에 newScreen 을 쓴다", () => {
  const phone = run(null, { op: "newScreen", spec: only(example()) }).spec;
  const added = run(phone, { op: "newScreen", spec: pc() });
  assert.deepEqual([added.errors, added.spec.devices.length, added.spec.front, diffSpecs(phone, added.spec).changed], [[], 1, "pc", []]);
  assert.match(run(added.spec, { op: "newScreen", spec: pc() }).errors[0], /newScreen 은/);
});

test("교체 표시(replace)가 있으면 첫 op 로 PC 화면을 통째로 바꾸고 기기 화면은 버린다", () => {
  const withPhone = run(null, { op: "newScreen", spec: { ...pc(), devices: [JSON.parse(JSON.stringify(example()))] } }).spec;
  assert.ok(withPhone.devices.length && withPhone.grids.length);
  const step = (op, i = 0) => ({ op, path: `ops[${i}]` });
  const swap = (...ops) => applySteps(withPhone, ops.map(step), false, true);
  const done = swap({ op: "newScreen", spec: { ...pc(), title: "다른" } });
  assert.deepEqual([done.errors, done.spec.title, done.spec.devices ?? []], [[], "다른", []]);
  assert.match(swap({ op: "setTitle", title: "a" }, { op: "newScreen", spec: pc() }).errors[0], /newScreen 은/);
  assert.match(applySteps(withPhone, [step({ op: "newScreen", spec: pc() })], false, false).errors[0], /newScreen 은/);
});

test("지금 화면을 가리키면 옮기기", () => {
  for (const t of ["지금 만든 시안을 모바일 형태로 보여줘", "지금 시안을 모바일로 만들어줘", "지금 화면을 모바일로", "이 화면 휴대폰으로도 만들어줘", "방금 만든 거 앱으로 바꿔줘", "이걸 모바일 버전으로 해줘", "PC 화면을 모바일로 옮겨줘", "모바일로 지금 화면 옮겨줘", "현재 시안의 모바일 버전 보여줘"]) assert.equal(convertOf(t), "phone", t);
  assert.equal(convertOf("지금 시안을 터치 화면으로 바꿔줘"), "kiosk");
  for (const t of ["모바일 시안도 만들어줘", "지금 화면에 모바일 결제 버튼 추가해줘", "지금 화면에 휴대폰 번호 열 넣어줘", "지금 모바일 화면에 사진 넣어줘", "지금 화면은 모바일로 바꾸지 마", "지금 화면 모바일은 빼줘"]) assert.equal(convertOf(t), null, t);
});

test("옮길 때 목록은 PC 표로 채우고, 눌러야 보이는 목록은 첫 줄로 sample 에", () => {
  const spec = pc();
  const [master, detail] = spec.grids;
  const device = example();
  const home = page(device, "home");
  comp(home, "row").title = { "@path": master.rowKey };
  delete comp(home, "row").sub;
  delete comp(home, "row").badge;
  comp(home, "row").action.event.context = { page: "form", set: { "/selDetails": { "@path": "details" }, "/toolName": { "@path": master.rowKey } } };
  comp(page(device, "form"), "root").children.push("sel");
  page(device, "form").components.push({ id: "sel", component: "List", children: { componentId: "line", path: "/selDetails" } }, { id: "line", component: "ListItem", title: { "@path": detail.rowKey } });
  fillFromGrids(device, spec, [{ path: "/tools", grid: "master" }]);
  assert.equal(device.data.tools.length, master.rows.length);
  const r = run(spec, { op: "setDevice", device });
  assert.deepEqual(r.errors, []);
  const { sample, data } = r.spec.devices[0];
  assert.deepEqual(data.selDetails, []);
  assert.equal(sample["/toolName"], master.rows[0][master.rowKey]);
  assert.equal(sample["/selDetails"].length, detail.rows.filter((d) => d[detail.parentKey] === master.rows[0][master.rowKey]).length);
  assert.ok(sample["/selDetails"].length > 0);
});

test("기기 이름뿐인 만들기 말", () => {
  for (const t of ["모바일 시안도 만들어줘", "휴대폰 앱 만들어 줘.", "모바일 화면도 보여줘"]) assert.deepEqual(redoOf(t), { kind: "phone", again: false }, t);
  assert.deepEqual(redoOf("터치 화면을 새로 만들어줘"), { kind: "kiosk", again: true });
  assert.deepEqual(redoOf("모바일 시안 다시 만들어줘"), { kind: "phone", again: true });
  for (const t of ["모바일에 사진 넣어 만들어줘", "휴대폰 화면 수량 칸 다시 만들어줘", "점검 입력 모바일 화면 만들어줘"]) assert.equal(redoOf(t), null, t);
});

test("sample 은 data 의 이름만 보고, sample 만 바뀌면 changed 가 아니다", () => {
  const first = run(pc(), { op: "setDevice", device: { ...example(), sample: { qty: 2 } } });
  assert.deepEqual([first.errors, first.spec.devices[0].sample], [[], { "/qty": 2, "/toolId": "T1", "/toolName": "토크렌치" }]);
  const set = run(first.spec, { op: "updateDevice", id: "phone", set: { sample: { "/toolName": "전동드릴" } } });
  assert.deepEqual([set.errors, set.spec.devices[0].sample, diffSpecs(first.spec, set.spec).changed], [[], { "/qty": 2, "/toolId": "T1", "/toolName": "전동드릴" }, []]);
  assert.match(run(first.spec, { op: "updateDevice", id: "phone", set: { sample: { "/nope": 1 } } }).errors[0], /sample: '\/nope' 가 data 에 없습니다/);
});

test("화면 낱말: 이름만, 앞에 보이는 화면부터, 겹침 없이 30개까지", () => {
  assert.deepEqual(screenTerms(null), []);
  const spec = pc();
  const words = screenTerms(spec);
  const values = spec.grids.flatMap((g) => g.rows.flatMap((r) => Object.values(r).map(String)));
  const headers = spec.grids[0].columns.flatMap((c) => c.children ?? [c]).map((c) => c.header).filter((h) => h.length >= 2);
  assert.ok(words.includes(headers[0]) && words.indexOf(spec.filters[0].label) === 0 && words.length === 30, words.join());
  assert.equal(new Set(words).size, words.length);
  assert.ok(words.every((w) => [...w].length >= 2 && [...w].length <= 40));
  assert.ok(!words.some((w) => values.includes(w) && !spec.filters.some((f) => f.label === w)), words.join());
  const both = screenTerms({ ...spec, devices: [example()], front: "phone" });
  assert.deepEqual(both.slice(0, 2), ["공구 대여", "QR로 찾기"]);
  assert.ok(both.includes("반납 예정일") && !both.includes("토크렌치"), both.join());
});

test("기기 만들기 요청만 가려낸다", () => {
  for (const t of ["모바일 시안도 만들어줘.", "휴대폰 앱도 만들어 줘", "앱으로 만들어줘", "핸드폰 버전도", "현장에서 휴대폰으로 하는 화면 만들어줘", "모바일로 해줘"]) assert.equal(deviceOf(t), "phone", t);
  for (const t of ["터치 화면도 보여줘", "키오스크 시안 부탁해", "태블릿용 화면 만들어 줘"]) assert.equal(deviceOf(t), "kiosk", t);
  for (const t of ["기사 휴대폰 번호 열 추가해줘", "폰트 키워줘", "모바일은 빼줘", "터치해서 선택하게 해줘", "지금까지 얘기로 만들어"]) assert.equal(deviceOf(t), null, t);
  for (const t of ["모바일만 만들어줘", "PC는 빼고 모바일만 만들어줘", "휴대폰용으로 만들어줘", "휴대폰 입력 화면 만들어줘"]) assert.equal(deviceOf(t), "phone", t);
  assert.equal(deviceOf("휴대폰 말고 터치로 만들어줘"), "kiosk");
  for (const t of ["모바일 시안 고객 화면에 띄워줘", "고객한테 모바일 시안 보여줘", "고객 화면에 휴대폰 화면 띄워줘"]) assert.equal(intentOf(t)?.type, "publish", t);
  for (const t of ["고객 휴대폰 화면 보여줘", "고객 앱 보여줘"]) assert.equal(intentOf(t), null, t);
  assert.equal(intentOf("모바일 시안 띄워줘")?.type, "confirm");
});
