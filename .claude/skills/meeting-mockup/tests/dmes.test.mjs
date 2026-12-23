// node --test. DMES 화면 읽기: 전용 크롬(시험은 headless)으로 흉내 화면을 연다. 실제 DMES(5100)에는 접속하지 않는다.
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { _page, baseUrl, closeDmes, matchMenu, openDmes, readScreen } from "../scripts/dmes.mjs";

const html = fs.readFileSync(new URL("./fixtures/dmes/portal.html", import.meta.url));
const login = '<!doctype html><meta charset="utf-8"><input placeholder="아이디"><input type="password" value="SECRET_PASSWORD">';
const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), "dmes-test-"));
let server, url;

const listen = (s) => new Promise((done) => s.listen(0, "127.0.0.1", () => done(s.address().port)));

before(async () => {
  server = http.createServer((req, res) => {
    res.setHeader("content-type", "text/html; charset=utf-8");
    if (req.url.startsWith("/away")) return res.writeHead(302, { location: "/login" }).end();
    res.end(req.url.startsWith("/login") ? login : html);
  });
  url = `http://127.0.0.1:${await listen(server)}/portal`;
});

after(async () => {
  await closeDmes();
  server.close();
  fs.rmSync(profileDir, { recursive: true, force: true });
});

const open = (target = url) => openDmes({ url: target, profileDir, headless: true });

describe("주소·이름", () => {
  test("기본 주소는 localhost:5100, 환경변수로 바꾼다", () => {
    assert.equal(baseUrl({}), "http://localhost:5100");
    assert.equal(baseUrl({ DMES_MOCKUP_DMES_URL: "http://127.0.0.1:1234" }), "http://127.0.0.1:1234");
  });

  test("localhost·127.0.0.1 밖은 거부한다", async () => {
    for (const bad of ["http://localhost.evil.com/", "http://10.0.0.1/", "http://127.0.0.1@evil.com/", "file:///etc/hosts", "아무거나"]) {
      await assert.rejects(open(bad), /localhost/, bad);
    }
  });

  test("띄어쓰기·화면·가운뎃점을 무시하고 정확한 이름이 먼저", () => {
    const leaves = [["기준", "작업장·자원 관리"], ["기준", "품목"], ["기준", "품목 관리"], ["가", "실적"], ["나", "실적"]];
    const names = (q) => matchMenu(leaves, q).map((l) => l.join(" > "));
    assert.deepEqual(names("작업장 자원관리 화면"), ["기준 > 작업장·자원 관리"]);
    assert.deepEqual(names("품목"), ["기준 > 품목"]);
    assert.deepEqual(names("품목관리"), ["기준 > 품목 관리"]);
    assert.deepEqual(names("실적"), ["가 > 실적", "나 > 실적"]);
    assert.deepEqual(names("나 > 실적"), ["나 > 실적"]);
    assert.deepEqual(names("화면"), []);
    assert.deepEqual(matchMenu([["재고", "재고현황(그룹별)조회"]], "재고현황 그룹별 조회"), [["재고", "재고현황(그룹별)조회"]]);
  });
});

describe("화면 읽기", () => {
  let result;
  before(async () => {
    await open();
    result = await readScreen({ name: "품목관리 화면" });
  });

  test("제목·경로·조회조건·버튼", () => {
    assert.equal(result.state, "ok", result.message);
    const { screen } = result;
    assert.equal(screen.title, "품목 관리");
    assert.equal(screen.path, "기준정보 > 품목 관리");
    assert.deepEqual(screen.buttons, ["조회", "저장"]);
    assert.deepEqual(screen.filters, [
      { label: "품목", kind: "text" },
      { label: "거래처", kind: "select" },
      { label: "사용여부", kind: "radio", options: ["전체", "사용", "미사용"] },
      { label: "포함", kind: "select", options: ["전체", "Y", "N"] },
      { label: "담당", kind: "combo" },
      { label: "일자", kind: "dateRange" },
      { label: "입고일", kind: "date" },
      { label: "출고일", kind: "date" },
      { label: "수량 시작", kind: "number" },
      { label: "수량 끝", kind: "number" },
      { label: "등록일", kind: "dateRange" },
      { label: "처리 기간", kind: "dateRange" },
      { label: "의뢰일자", kind: "dateRange" },
      { label: "마감일", kind: "dateRange" },
    ]);
    assert.match(screen.notes.join("\n"), /거래처/);
  });

  test("가상화로 빠진 열과 묶음 머리글, 자체 표, 폼", () => {
    const [ag, table] = result.screen.grids;
    assert.equal(result.screen.grids.length, 3);
    assert.equal(result.screen.grids[2].title, "실행 이력");
    assert.match(result.screen.notes.join("\n"), /교차표/);
    assert.match(result.screen.notes.join("\n"), /화면 안 탭 1개/);
    assert.equal(ag.title, "품목 목록");
    assert.deepEqual(ag.buttons, ["행추가", "행삭제"]);
    assert.deepEqual(ag.columns, [
      { header: "코드 *" }, { header: "품명" }, { header: "규격" },
      { header: "배차", children: [{ header: "수량" }, { header: "대체" }, { header: "단위" }] },
      { header: "비고" },
    ]);
    assert.equal(table.title, "상세");
    assert.deepEqual(table.columns, [{ header: "순번" }, { header: "수량", children: [{ header: "주문" }, { header: "출고" }] }, { header: "비고" }]);
    assert.deepEqual(result.screen.form, { fields: [
      { label: "품목코드", kind: "text", required: true },
      { label: "설명", kind: "textarea" },
      { label: "사용", kind: "checkbox" },
      { label: "룰 ID", kind: "text", required: true },
    ] });
  });

  test("행 값·입력값이 결과에 없다", () => {
    assert.doesNotMatch(JSON.stringify(result), /SECRET|2026-01|12건/);
  });

  test("누른 것은 메뉴와 탭뿐, 가로 스크롤은 되돌린다", async () => {
    const page = _page();
    const clicked = await page.evaluate(() => window.clicked);
    assert.ok(clicked.length > 0);
    assert.deepEqual(clicked.filter((c) => c.startsWith("other")), []);
    assert.equal(await page.evaluate(() => document.querySelector(".ag-body-horizontal-scroll-viewport").scrollLeft), 0);
  });

  test("이름이 없으면 지금 보이는 탭, 비활성 탭은 읽지 않는다", async () => {
    assert.equal((await readScreen()).screen.title, "품목 관리");
    const other = await readScreen({ name: "작업 실적 조회" });
    assert.equal(other.screen.title, "작업 실적 조회 화면");
    assert.equal(other.screen.path, "생산 > 실적 > 작업 실적 조회 화면");
    assert.deepEqual(other.screen.grids, []);
    assert.equal((await readScreen({})).screen.title, "작업 실적 조회 화면");
  });

  test("없는 이름은 notfound, 여럿이면 후보", async () => {
    assert.equal((await readScreen({ name: "급여 대장" })).state, "notfound");
    const many = await readScreen({ name: "현황" });
    assert.equal(many.state, "ambiguous");
    assert.deepEqual(many.matches, ["기준정보 > 현황(대시보드)", "기준정보 > 현황(간트)"]);
    assert.equal((await readScreen({ name: many.matches[1] })).screen.title, "현황(간트)");
  });

  test("사용자가 창을 닫으면 다음에 새로 연다", async () => {
    await _page().context().close();
    assert.equal((await readScreen({ name: "품목 관리" })).state, "ok");
  });

  test("열린 창은 다시 쓰고 보던 상태를 지우지 않는다", async () => {
    const page = _page();
    await open();
    assert.equal(_page(), page);
    assert.equal((await readScreen()).screen.title, "품목 관리");
  });
});

describe("멈춤·창 겹침", () => {
  test("확인 창이 떠 있으면 시간 안에 돌려주고, 닫기도 막히지 않는다", async () => {
    await closeDmes();
    await openDmes({ url, profileDir, headless: true, timeout: 3000 });
    await _page().evaluate(() => void setTimeout(() => confirm("x"), 0));
    const started = Date.now();
    const r = await readScreen();
    assert.equal(r.state, "offline");
    assert.match(r.message, /확인 창/);
    await closeDmes();
    assert.ok(Date.now() - started < 10000);
  });

  test("프로필을 다른 창이 쓰고 있어도 Playwright 오류문을 내보내지 않는다", async () => {
    await closeDmes();
    const { createRequire } = await import("node:module");
    const frontend = new URL("../../../../src/frontend/package.json", import.meta.url);
    const { chromium } = createRequire(frontend)("@playwright/test");
    const holder = await chromium.launchPersistentContext(profileDir, { channel: "chrome", headless: true });
    try {
      const message = await open().then(() => "", (e) => e.message);
      const r = await readScreen();
      for (const text of [message, r.message]) assert.doesNotMatch(text, /Call log|browserType|--|\n/);
    } finally {
      await closeDmes();
      await holder.close();
    }
  });
});

describe("로그인·꺼짐", () => {
  test("로그인 화면이면 login", async () => {
    await closeDmes();
    await open(url.replace("/portal", "/away"));
    const r = await readScreen({ name: "품목 관리" });
    assert.equal(r.state, "login");
    assert.doesNotMatch(JSON.stringify(r), /SECRET/);
  });

  test("서버가 없으면 offline, 오류문에 내부 내용이 없다", async () => {
    await closeDmes();
    const s = http.createServer();
    const port = await listen(s);
    await new Promise((done) => s.close(done));
    await open(`http://127.0.0.1:${port}`);
    const r = await readScreen();
    assert.equal(r.state, "offline");
    assert.doesNotMatch(r.message, /ERR_|locator|at /);
  });
});
