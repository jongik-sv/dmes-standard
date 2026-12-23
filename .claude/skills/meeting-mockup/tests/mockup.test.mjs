// node --test. 임시 DMES_MOCKUP_HOME 과 가짜 전사 API·가짜 시안 서버만 쓴다.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { after, describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import { diffSpecs, validateSpec } from "../scripts/spec.mjs";

const SKILL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CLI = path.join(SKILL, "scripts/mockup.mjs");
const readJson = (p) => JSON.parse(fs.readFileSync(p, "utf8"));
const temps = [];
after(() => temps.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));

const FAKE_API = `
import json, os, sys
d = json.load(open(os.environ["FAKE_DATA"], encoding="utf-8"))
if sys.argv[1] == "attach":
    mode = d.get("attach", "ok")
    meeting, target, name = sys.argv[2], sys.argv[3], sys.argv[5]
    assert sys.argv[4] == "--name" and sys.argv[6:] == ["--category", "reference", "--json"]
    log = os.environ["FAKE_DATA"] + ".uploads"
    if mode == "nocmd":
        print("error: argument command: invalid choice: 'attach'", file=sys.stderr)
        sys.exit(2)
    if mode == "doc-fails" and target.endswith(".md"):
        mode = "HTTP Error 404: Not Found"
    if mode not in ("ok", "doc-fails"):
        print("오류: " + mode, file=sys.stderr)
        sys.exit(1)
    body = open(target, encoding="utf-8").read()
    with open(log, "a", encoding="utf-8") as f:
        f.write(json.dumps({"meeting": meeting, "name": name, "file": os.path.basename(target), "body": body}, ensure_ascii=False) + "\\n")
    print(json.dumps({"attachment": {"id": 500 + sum(1 for _ in open(log, encoding="utf-8")), "display_name": name}}, ensure_ascii=False))
    sys.exit(0)
if d.get("error"):
    print("오류: " + d["error"], file=sys.stderr)
    sys.exit(1)
if "raw" in d:
    print(d["raw"])
else:
    print(json.dumps({"transcripts": d["transcripts"]}, ensure_ascii=False))
`;

const utterance = (id, content, ms = id * 1000) => ({ id, content, started_at_ms: ms, ended_at_ms: ms + 500, sequence_number: 1 });
// 시험 폴더가 지워지면 스스로 꺼진다(남는 프로세스 없게)
const LISTEN = 'setInterval(()=>require("fs").existsSync(process.env.DMES_MOCKUP_HOME)||process.exit(),500);require("net").createServer(s=>s.end()).listen(+process.env.DMES_MOCKUP_PORT,"127.0.0.1")';
// 가짜 화면 찍기: 받은 주소와 view/shot.json 을 그대로 PNG 자리에 적는다
const SHOT = `const fs=require("fs");const [url,out]=process.argv.slice(1);
if(process.env.FAKE_SHOT==="fail"){console.error("chrome 없음");process.exit(1)}
fs.writeFileSync(out,JSON.stringify({url,shot:JSON.parse(fs.readFileSync(process.env.DMES_MOCKUP_HOME+"/view/shot.json","utf8"))}))`;
let nextPort = 21000 + (process.pid % 2000) * 10;
const withInstruction = (body) => ({ instruction: "하차 진행을 넣어줘", ...body });

const SPEECH = [utterance(101, "하차가 얼마나 됐는지\n목록에서 보고 싶어요", 65000), utterance(102, "지난 배차는 빨갛게 해 주세요", 130000)];

function sandbox(extraEnv = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "mockup-test-"));
  temps.push(root);
  const home = path.join(root, "home");
  const api = path.join(root, "fake_api.py");
  const data = path.join(root, "data.json");
  fs.writeFileSync(api, FAKE_API);
  const env = {
    ...process.env, DMES_MOCKUP_HOME: home, DDOBAK_API_SCRIPT: api, FAKE_DATA: data,
    // finish 가 save 를 부르므로 모든 시험에서 가짜 서버·가짜 찍기를 쓴다
    DMES_MOCKUP_PORT: String(nextPort++),
    DMES_MOCKUP_SERVER_CMD: JSON.stringify([process.execPath, "-e", LISTEN]),
    DMES_MOCKUP_SHOT_CMD: JSON.stringify([process.execPath, "-e", SHOT, "--"]),
    ...extraEnv,
  };
  const box = {
    root,
    home,
    env,
    speech: (transcripts) => fs.writeFileSync(data, JSON.stringify({ transcripts })),
    fake: (value) => fs.writeFileSync(data, JSON.stringify(value)),
    attach: (mode, transcripts = SPEECH) => fs.writeFileSync(data, JSON.stringify({ transcripts, attach: mode })),
    uploads: () => (fs.existsSync(`${data}.uploads`) ? fs.readFileSync(`${data}.uploads`, "utf8").trim().split("\n").map((l) => JSON.parse(l)) : []),
    record: (id = "7") => (fs.existsSync(path.join(home, "sessions", id, "record")) ? fs.readdirSync(path.join(home, "sessions", id, "record")).sort() : []),
    run: (args, input) => {
      const r = spawnSync(process.execPath, [CLI, ...args], { env: box.env, input, encoding: "utf8" });
      return { code: r.status, out: r.stdout, err: r.stderr, all: r.stdout + r.stderr };
    },
    ok: (args, input) => {
      const r = box.run(args, input);
      assert.equal(r.code, 0, r.all);
      return r.out;
    },
    build: (body) => box.run(["build", "-"], JSON.stringify(withInstruction(body))),
    built: (body) => box.ok(["build", "-"], JSON.stringify(withInstruction(body))),
    host: () => readJson(path.join(home, "view/host.json")),
    customer: () => readJson(path.join(home, "view/customer.json")),
    session: (id = "7") => readJson(path.join(home, "sessions", id, "session.json")),
    exists: (p) => fs.existsSync(path.join(home, p)),
    files: () => walk(home).filter((p) => fs.statSync(p).isFile()),
    snapshot: () => Object.fromEntries(box.files().map((p) => [p, fs.readFileSync(p, "utf8")])),
    everything: () => box.files().map((p) => fs.readFileSync(p, "utf8")).join("\n"),
  };
  box.speech(SPEECH);
  return box;
}

function walk(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? [p, ...walk(p)] : [p];
  });
}

/** start 7 + pull 까지 */
function ready(env) {
  const box = sandbox(env);
  box.ok(["start", "7"]);
  box.ok(["pull"]);
  return box;
}

const applied = (ops, extra = {}) => ({ title: "하차 진행 보기", sourceIds: [101], status: "applied", note: "", ops, ...extra });
const column = (key, extra = {}) => ({ key, header: key, width: 100, kind: "text", ...extra });
const UNLOAD = {
  op: "addColumn", grid: "master", after: "smtlAlcPrgNm",
  column: column("unload", { header: "하차 진행", kind: "progress" }), values: { "D1221-002": "3/10" }, default: "0/4",
};
const first = (ops = [UNLOAD], extra) => ({ base: "dispatch-inquiry", requests: [applied(ops, extra)] });
const keys = (grid) => grid.columns.map((c) => c.key);

describe("start·pull (§5)", () => {
  test("pull 은 [id] mm:ss 본문 한 줄씩, 본문은 디스크에 남지 않는다", () => {
    const box = sandbox();
    box.ok(["start", "7"]);
    const out = box.ok(["pull"]);
    assert.match(out, /^\[101\] 01:05 하차가 얼마나 됐는지 목록에서 보고 싶어요$/m);
    assert.match(out, /^\[102\] 02:10 지난 배차는 빨갛게 해 주세요$/m);
    assert.ok(!box.everything().includes("빨갛게"));
    assert.ok(!box.exists("view/host.json"), "build 전에는 host.json 없음");
  });

  test("build 없이 두 번 pull 해도 빠지지 않고, build 뒤에는 추가·수정분만", () => {
    const box = ready();
    assert.match(box.ok(["pull"]), /\[101\][\s\S]*\[102\]/);
    box.built(first());
    assert.match(box.ok(["pull"]), /새 발화 없음/);
    box.speech([SPEECH[0], utterance(102, "아니 노란색으로", 130000), utterance(103, "예정일도", 140000)]);
    const out = box.ok(["pull"]);
    assert.ok(!out.includes("[101]"));
    assert.match(out, /\[102\] 02:10 아니 노란색으로 \(수정됨\)/);
    assert.match(out, /\[103\] 02:20 예정일도/);
    assert.match(box.ok(["pull", "--all"]), /\[101\]/);
  });

  test("--last 는 마지막 발화 기준이고 건너뛴 건수를 알린다", () => {
    const box = sandbox();
    box.ok(["start", "7"]);
    box.speech([utterance(1, "처음", 0), utterance(2, "중간", 600000), utterance(3, "끝", 660000)]);
    const out = box.ok(["pull", "--last", "2"]);
    assert.ok(!out.includes("[1]"));
    assert.match(out, /\[3\] 11:00 끝/);
    assert.match(out, /건너뛴 발화 1건/);
    assert.equal(box.run(["pull", "--last", "x"]).code, 1);
  });

  test("API 실패·이상한 응답은 상태를 바꾸지 않고 이유를 알린다", () => {
    const box = ready();
    box.built(first());
    const before = box.snapshot();
    for (const [value, pattern] of [
      [{ error: "[Errno 61] Connection refused" }, /연결 불가[\s\S]*Errno 61/],
      [{ error: "HTTP Error 401: Unauthorized" }, /인증 실패[\s\S]*401/],
      [{ error: "HTTP Error 404: Not Found" }, /회의를 찾을 수 없음[\s\S]*404/],
      [{ raw: "<html>" }, /JSON 이 아닙니다/],
      [{ raw: '{"transcripts":{}}' }, /transcripts 배열/],
    ]) {
      box.fake(value);
      const r = box.run(["pull"]);
      assert.equal(r.code, 1);
      assert.match(r.err, pattern);
      assert.deepEqual(box.snapshot(), before);
    }
  });

  test("빈 배열은 경고 후 유지, --confirm-empty 일 때만 반영", () => {
    const box = ready();
    box.built(first());
    const before = box.snapshot();
    box.speech([]);
    const r = box.run(["pull"]);
    assert.equal(r.code, 1);
    assert.match(r.err, /전사가 비어 있습니다/);
    assert.deepEqual(box.snapshot(), before);
    const out = box.ok(["pull", "--confirm-empty"]);
    assert.match(out, /사라진 발화: 101, 102/);
    assert.equal(box.host().requests[0].source, "removed");
  });

  test("처음부터 빈 전사는 그냥 통과", () => {
    const box = sandbox();
    box.ok(["start", "7"]);
    box.speech([]);
    assert.match(box.ok(["pull"]), /새 발화 없음/);
  });

  test("근거가 바뀌면 changed 이고 다음 build 뒤에도 남는다", () => {
    const box = ready();
    box.built(first());
    box.speech([utterance(101, "바뀐 말", 65000), SPEECH[1]]);
    assert.match(box.ok(["pull"]), /R1 "하차 진행 보기" 의 근거 발화가 바뀌었습니다/);
    box.built({ requests: [{ title: "다른 질문", sourceIds: [102], status: "question", note: "무엇?" }] });
    box.ok(["pull"]);
    assert.equal(box.host().requests[0].source, "changed");
  });

  test("근거가 사라지면 removed, 모든 파일에서 제목·메모가 지워지고 고객 화면은 경고만", () => {
    const box = ready();
    box.built(first([UNLOAD], { title: "지워질제목", note: "지워질메모" }));
    box.built({ requests: [applied([{ op: "removeColumn", grid: "master", key: "rfidNo" }], { sourceIds: [102] })] });
    box.ok(["publish"]);
    const customer = fs.readFileSync(path.join(box.home, "view/customer.json"), "utf8");
    box.speech([SPEECH[1]]);
    const out = box.ok(["pull"]);
    assert.match(out, /R1 의 근거 발화가 사라졌습니다/);
    assert.match(out, /경고: 고객 화면\(버전 2\)에 근거가 사라진 요구 R1/);
    assert.ok(!box.everything().includes("지워질"));
    assert.deepEqual(box.host().requests[0], { id: "R1", title: "", status: "applied", source: "removed", note: "" });
    assert.equal(fs.readFileSync(path.join(box.home, "view/customer.json"), "utf8"), customer);
    box.speech(SPEECH);
    box.ok(["pull"]);
    assert.equal(box.host().requests[0].source, "removed", "되살아나지 않는다");
    box.ok(["revert", "1"]);
    assert.equal(box.host().requests[0].title, "");
  });
});

describe("build 입력 (§3)", () => {
  test("성공 출력은 버전·바뀐 곳·진행자 화면 주소", () => {
    const box = ready();
    const out = box.built(first());
    box.env.DMES_MOCKUP_PORT = "5185";
    assert.ok(out.includes("진행자 화면: http://127.0.0.1:"));
    assert.match(out.replace(/:\d+\//, ":5185/"), /^버전 1 \(← 0\) · 요구 R1\(applied\)\n바뀐 곳: master\.unload\n진행자 화면: http:\/\/127\.0\.0\.1:5185\/\?view=host\n$/);
    const host = box.host();
    assert.equal(host.version, 1);
    assert.equal(host.publishedVersion, null);
    assert.deepEqual(host.changed, ["master.unload"]);
    assert.ok(!Number.isNaN(Date.parse(host.updatedAt)));
    assert.deepEqual(keys(host.spec.grids[0]).slice(0, 4), ["alcCarNo", "smtlAlcPrgNm", "unload", "carNoFul"]);
    assert.equal(host.spec.grids[0].rows.find((r) => r.alcCarNo === "D1221-002").unload, "3/10");
    assert.equal(host.spec.grids[0].rows[0].unload, "0/4");
  });

  test("파일 입력도 받는다", () => {
    const box = ready();
    const file = path.join(box.root, "in.json");
    fs.writeFileSync(file, JSON.stringify(withInstruction(first())));
    assert.match(box.ok(["build", file]), /버전 1/);
  });

  test("오류를 모두 모아 위치와 함께 알리고 아무것도 바꾸지 않는다", () => {
    const box = ready();
    box.built(first());
    const before = box.snapshot();
    const r = box.build({
      requests: [
        applied([
          { op: "moveColumn", grid: "master", key: "nope", after: null },
          { op: "removeColumn", grid: "master", key: "alcCarNo" },
          { op: "addColumn", grid: "master", after: null, column: column("Bad") },
        ], { title: "가".repeat(61), sourceIds: [999], replaces: "R9" }),
        { title: "질문", sourceIds: [], status: "question", ops: [] },
        { title: "빼기", sourceIds: [101], status: "skipped", ops: [{ op: "clearRowTone", grid: "master" }] },
        { title: "적용", sourceIds: [101], status: "applied", ops: [] },
      ],
    });
    assert.equal(r.code, 1);
    for (const pattern of [
      /오류: requests\[0\]\.title: 60자/, /requests\[0\]\.sourceIds: .*999/, /requests\[0\]\.replaces: .*R1/,
      /오류: requests\[0\]\.ops\[0\]: .*'nope'.*가능한 열 key: alcCarNo, smtlAlcPrgNm/,
      /requests\[0\]\.ops\[1\]: rowKey 열/, /requests\[0\]\.ops\[2\]: column\.key "Bad"/,
      /requests\[1\]\.note/, /requests\[1\]\.sourceIds/, /requests\[2\]\.ops/, /requests\[3\]\.ops/,
    ]) assert.match(r.err, pattern);
    assert.deepEqual(box.snapshot(), before);
  });

  test("pull 전 build·base 누락·JSON 아님·회의 없음", () => {
    const box = sandbox();
    assert.match(box.run(["build", "-"], "{}").err, /start <회의번호>/);
    box.ok(["start", "7"]);
    assert.match(box.build(first()).err, /먼저 pull/);
    box.ok(["pull"]);
    assert.match(box.build({ requests: [applied([UNLOAD])] }).err, /base: .*dispatch-inquiry, new/);
    assert.match(box.run(["build", "-"], "{oops").err, /JSON 이 아닙니다/);
    box.built(first());
    assert.match(box.build({ base: "new", requests: [applied([UNLOAD])] }).err, /base: 첫 build 에만/);
    assert.equal(box.run(["start", "abc"]).code, 1);
    assert.equal(box.run(["nothing"]).code, 1);
  });

  test("origin host 는 sourceIds 없이, pull 전에도 build 하고 source 는 ok", () => {
    const box = sandbox();
    box.ok(["start", "7"]);
    const { sourceIds: _, ...host } = applied([UNLOAD], { origin: "host" });
    box.built({ base: "dispatch-inquiry", requests: [host, { title: "질문", origin: "host", sourceIds: [], status: "question", note: "?" }] });
    assert.ok(!("origin" in box.host().requests[0]));
    box.ok(["pull"]);
    box.speech([]);
    box.ok(["pull", "--confirm-empty"]);
    assert.deepEqual(box.host().requests.map((r) => [r.source, r.title]), [["ok", "하차 진행 보기"], ["ok", "질문"]]);
  });

  test("meeting 은 sourceIds 필수, host 도 sourceIds 를 주면 똑같이 비교", () => {
    const box = ready();
    const bad = (extra) => box.build(first([UNLOAD], extra)).err;
    assert.match(bad({ sourceIds: [] }), /requests\[0\]\.sourceIds: .*1개 이상/);
    assert.match(bad({ origin: "meeting", sourceIds: undefined }), /1개 이상/);
    assert.match(bad({ origin: "boss" }), /origin: 가능한 값: meeting, host/);
    assert.match(bad({ origin: "host", sourceIds: [999] }), /마지막 pull 에 없는/);
    box.built(first([UNLOAD], { origin: "host", sourceIds: [101] }));
    box.speech([SPEECH[1]]);
    box.ok(["pull"]);
    assert.equal(box.host().requests[0].source, "removed");
  });

  test("applied 가 없으면 새 버전 없이 요구만 갱신, replaces 는 superseded", () => {
    const box = ready();
    box.built(first());
    const spec = box.host().spec;
    const out = box.built({ requests: [{ title: "지연 기준", sourceIds: [102], status: "question", note: "날짜? 시각?" }] });
    assert.match(out, /새 버전 없음 · 요구 목록 갱신: R2\(question\)/);
    box.built({ requests: [{ title: "지연 기준 빼기", sourceIds: [102], status: "skipped", replaces: "R2" }] });
    const host = box.host();
    assert.equal(host.version, 1);
    assert.deepEqual(host.spec, spec);
    assert.deepEqual(host.requests.map((r) => [r.id, r.status, r.note]), [["R1", "applied", ""], ["R2", "superseded", "날짜? 시각?"], ["R3", "skipped", ""]]);
  });

  test("첫 build 가 질문뿐이면 버전 0 바탕 화면, 새 화면이면 host.json 없음", () => {
    const question = { title: "질문", sourceIds: [101], status: "question", note: "무엇?" };
    const box = ready();
    box.built({ base: "dispatch-inquiry", requests: [question] });
    assert.equal(box.host().version, 0);
    assert.equal(box.host().requests.length, 1);

    const fresh = ready();
    fresh.built({ base: "new", requests: [question] });
    assert.ok(!fresh.exists("view/host.json"));
    fresh.built({ base: "new", requests: [applied([NEW_SCREEN])] });
    assert.equal(fresh.host().version, 1);
    assert.deepEqual(fresh.host().requests.map((r) => r.id), ["R1", "R2"]);
    assert.deepEqual(fresh.host().changed, []);
  });
});

const NEW_SCREEN = {
  op: "newScreen",
  spec: {
    screenId: "NEW", title: "점검 조회", breadcrumb: "설비 > 점검",
    buttons: [{ id: "btn_approve", label: "승인" }, { id: "btn_search", label: "조회", primary: true }],
    filters: [],
    grids: [{ id: "master", title: "목록", rowKey: "chkNo", columns: [column("chkNo")], rowTone: null, rows: [{ chkNo: "C1" }] }],
    form: null, popup: null,
  },
};

describe("ops (§1·§2)", () => {
  const rejects = (ops, pattern, base = "dispatch-inquiry") => {
    const box = ready();
    const r = box.build({ base, requests: [applied(ops)] });
    assert.equal(r.code, 1, r.all);
    assert.match(r.err, pattern);
    return r.err;
  };
  const apply = (ops) => {
    const box = ready();
    box.built(first(ops));
    return box.host();
  };

  test("newScreen 은 새 화면 첫 op 로만, 표준 버튼이 앞", () => {
    rejects([UNLOAD], /첫 op 는 newScreen/, "new");
    rejects([NEW_SCREEN], /newScreen 은 첫 버전/);
    rejects([NEW_SCREEN, NEW_SCREEN], /ops\[1\]: newScreen/, "new");
    const box = ready();
    box.built({ base: "new", requests: [applied([NEW_SCREEN])] });
    assert.deepEqual(box.host().spec.buttons.map((b) => b.id), ["btn_search", "btn_approve"]);
  });

  test("newScreen 의 잘못된 정의는 모두 알린다", () => {
    const spec = structuredClone(NEW_SCREEN.spec);
    spec.grids[0].columns.push({ key: "Bad_key", header: "x" }, column("tone", { kind: "color", tones: { a: "red" } }));
    spec.grids[0].rows = Array.from({ length: 13 }, (_, i) => ({ chkNo: `C${i}` }));
    spec.form = { title: "상세", fields: [{ key: "a", label: "가", type: "file" }] };
    spec.popup = { title: "등록", openButton: "btn_new", fields: [{ key: "a", label: "가", type: "select" }] };
    const err = rejects([{ op: "newScreen", spec }], /Bad_key/, "new");
    for (const pattern of [/kind: 가능한 값/, /가능한 tone/, /12개까지/, /form\.fields\.a\.type/, /btn_new' 버튼이 없습니다/, /options 가 필요/]) assert.match(err, pattern);
    assert.match(err, /requests\[0\]\.ops\[0\]:/);
  });

  test("addColumn: 빠진 행에 default 없으면 오류, 모르는 rowKey 도 오류", () => {
    const { default: _, ...noDefault } = UNLOAD;
    rejects([noDefault], /값이 빠진 행이 있습니다: D1218-001/);
    rejects([{ ...UNLOAD, values: { "D9999-999": "1/1" } }], /values 에 없는 행.*D9999-999.*가능한 rowKey 값: D1218-001/);
    rejects([{ ...UNLOAD, after: "zzz" }], /가능한 열 key: alcCarNo/);
    rejects([{ ...UNLOAD, default: "세 개" }], /progress 열의 값/);
  });

  test("updateColumn·moveColumn·removeColumn", () => {
    const host = apply([
      { op: "updateColumn", grid: "master", key: "rfidNo", set: { header: "태그", width: 90 } },
      { op: "moveColumn", grid: "master", key: "smtlSlpNm", after: "alcCarNo" },
      { op: "removeColumn", grid: "master", key: "drvTelNo" },
      { op: "removeColumn", grid: "detail", key: "pltTp" },
      { op: "removeColumn", grid: "detail", key: "pltCnt" },
    ]);
    const [master, detail] = host.spec.grids;
    assert.equal(keys(master)[1], "smtlSlpNm");
    assert.ok(!keys(master).includes("drvTelNo"));
    assert.ok(!keys(detail).includes("pltGroup"), "빈 묶음은 없어진다");
    assert.deepEqual(host.changed, ["master.smtlSlpNm", "master.rfidNo"]);
    rejects([{ op: "updateColumn", grid: "master", key: "rfidNo", set: { key: "x" } }], /바꿀 수 없는 속성: key/);
    rejects([{ op: "removeColumn", grid: "detail", key: "smtlId" }], /rowKey 열/);
    rejects([{ op: "removeColumn", grid: "side", key: "a" }], /가능한 grid: master, detail/);
    rejects([{ op: "explode" }], /알 수 없는 op "explode"/);
    rejects([{ op: "removeColumn", grid: "master", key: "rfidNo", extra: 1 }], /없는 필드: extra/);
  });

  test("옮긴 열만 changed: 두 열·묶음 이동, 되돌린 이동", () => {
    const move = (grid, key, after) => ({ op: "moveColumn", grid, key, after });
    assert.deepEqual(apply([move("master", "alcCarNo", "carNoFul"), move("master", "smtlAlcPrgNm", "alcCarNo")]).changed,
      ["master.alcCarNo", "master.smtlAlcPrgNm"]);
    assert.deepEqual(apply([move("detail", "alcGroup", "deGroup")]).changed,
      ["detail.alcCarQty", "detail.crynRepQty", "detail.alcCarUnt"]);
    assert.deepEqual(apply([move("master", "rfidNo", null), move("master", "rfidNo", "carNoFul")]).changed, []);
  });

  test("뒤 op 가 목록을 바꿔도 오류는 만든 op 에 붙는다", () => {
    rejects([
      { op: "setRowTone", grid: "master", field: "lateYn", equals: "Y", tone: "danger" },
      { op: "setCells", grid: "master", key: "other", default: "x" },
    ], /ops\[0\]: grids\.master\.rowTone\.field/);
    rejects([
      { op: "setPopup", popup: { title: "등록", openButton: "btn_zzz", fields: [{ key: "a", label: "가", type: "text" }] } },
      { op: "addButton", target: "page", button: { id: "btn_excel", label: "엑셀" } },
    ], /ops\[0\]: popup\.openButton/);
  });

  test("setCells 의 default 는 있던 필드에서도 values 밖의 모든 행에 적용", () => {
    const rows = apply([{ op: "setCells", grid: "master", key: "sampleYn", values: { "D1218-001": "Y" }, default: "N" }]).spec.grids[0].rows;
    assert.deepEqual(rows.map((r) => r.sampleYn), ["Y", "N", "N", "N", "N", "N", "N", "N"]);
  });

  test("addFilter 는 master 행에 값이 있어야 하고 뒤의 setCells 로 채워도 된다", () => {
    const filter = { key: "lateYn", label: "지연", type: "select", options: [{ value: "", label: "전체" }, { value: "Y", label: "지연만" }] };
    rejects([{ op: "addFilter", filter }], /ops\[0\]: 조회조건 'lateYn' 가 거를 값 'lateYn'/);
    const host = apply([
      { op: "addFilter", after: "alcCarRgsDh", filter },
      { op: "setCells", grid: "master", key: "lateYn", values: { "D1221-001": "Y" }, default: "N" },
      { op: "removeFilter", key: "rfidNo" },
    ]);
    assert.deepEqual(host.spec.filters.map((f) => f.key).slice(0, 3), ["alcCarRgsDh", "lateYn", "carNoFul"]);
    assert.deepEqual(host.changed, ["filter.lateYn"]);
    rejects([{ op: "removeFilter", key: "zzz" }], /가능한 key: alcCarRgsDh/);
    rejects([{ op: "addFilter", filter: { key: "alcCarNo", label: "x", type: "text" } }], /이미 있습니다/);
  });

  test("setCells: 새 필드는 모든 행, 있는 필드는 일부만, 열은 만들지 않는다", () => {
    rejects([{ op: "setCells", grid: "master", key: "lateYn", values: { "D1221-001": "Y" } }], /빠진 행/);
    rejects([{ op: "setCells", grid: "master", key: "alcCarNo", default: "x" }], /바꿀 수 없습니다/);
    const host = apply([{ op: "setCells", grid: "master", key: "sampleYn", values: { "D1218-001": "N" } }]);
    assert.equal(host.spec.grids[0].rows[0].sampleYn, "N");
    assert.equal(host.spec.grids[0].rows[3].sampleYn, "Y");
    assert.equal(keys(host.spec.grids[0]).length, 12);
    assert.deepEqual(host.changed, ["master.sampleYn"]);
  });

  test("버튼·행 강조·제목·팝업", () => {
    const host = apply([
      { op: "addButton", target: "page", button: { id: "btn_excel", label: "엑셀" } },
      { op: "addButton", target: "master", button: { id: "btn_late", label: "지연 알림" } },
      { op: "removeButton", target: "page", id: "btn_cancel" },
      { op: "setRowTone", grid: "master", field: "smtlAlcPrgNm", equals: "취소", tone: "danger" },
      { op: "setTitle", title: "배차 현황" },
      { op: "setPopup", popup: { title: "등록", openButton: "btn_new", fields: [{ key: "carNoFul", label: "차량번호", type: "text" }] } },
    ]);
    assert.deepEqual(host.spec.buttons.map((b) => b.id), ["btn_search", "btn_new", "btn_excel", "btn_modify", "btn_confirm"]);
    assert.deepEqual(host.changed, ["button.btn_excel", "button.btn_late", "rowTone.master", "popup", "title"]);
    rejects([{ op: "addButton", target: "detail", button: { id: "btn_search", label: "x" } }], /이미 있습니다/);
    rejects([{ op: "removeButton", id: "btn_zzz" }], /가능한 id: btn_search/);
    rejects([{ op: "setRowTone", grid: "master", field: "lateYn", equals: "Y", tone: "danger" }], /'lateYn' 값이 있는 행이 없습니다/);
    rejects([{ op: "setRowTone", grid: "master", field: "sampleYn", equals: "Y", tone: "red" }], /rowTone\.tone/);
    const box = ready();
    box.built(first([{ op: "setRowTone", grid: "master", field: "sampleYn", equals: "Y", tone: "info" }]));
    assert.match(box.built({ requests: [applied([{ op: "clearRowTone", grid: "master" }])] }), /삭제: rowTone\.master/);
    assert.equal(box.host().spec.grids[0].rowTone, null);
  });

  test("form 은 그리드 1개일 때만, addGrid 는 detail 을 붙인다", () => {
    const form = { title: "상세", fields: [{ key: "chkNo", label: "번호", type: "text" }] };
    rejects([{ op: "setForm", form }], /그리드가 1개일 때만/);
    const detail = { id: "detail", title: "상세", rowKey: "seq", parentKey: "chkNo", columns: [column("seq")], rows: [{ seq: "1", chkNo: "C1" }] };
    const box = ready();
    box.built({ base: "new", requests: [applied([NEW_SCREEN, { op: "setForm", form }])] });
    assert.deepEqual(box.host().spec.form, form);
    box.built({ requests: [applied([{ op: "setForm", form: null }, { op: "addGrid", grid: detail }])] });
    assert.deepEqual(box.host().changed, ["detail.seq"]);
    assert.match(box.build({ requests: [applied([{ op: "addGrid", grid: detail }])] }).err, /그리드가 1개일 때만/);
    const orphan = { ...detail, rows: [{ seq: "1", chkNo: "C9" }] };
    const other = ready();
    assert.match(other.build({ base: "new", requests: [applied([NEW_SCREEN, { op: "addGrid", grid: orphan }])] }).err, /ops\[1\]: grids\.detail\.rows\[0\]\.chkNo: master 에 없는 값 "C9"/);
  });

  test("행 한도: detail 36", () => {
    const rows = Array.from({ length: 37 }, (_, i) => ({ seq: `${i}`, chkNo: "C1" }));
    const detail = { id: "detail", title: "상세", rowKey: "seq", parentKey: "chkNo", columns: [column("seq")], rows };
    rejects([NEW_SCREEN, { op: "addGrid", grid: detail }], /36개까지/, "new");
  });

  test("참조 형식 예(fixtures)와 검사·changed 가 맞는다", () => {
    const dir = path.join(SKILL, "tests/fixtures/view");
    if (!fs.existsSync(dir)) return;
    const before = readJson(path.join(dir, "customer.json")).spec;
    const host = readJson(path.join(dir, "host.json"));
    assert.deepEqual(validateSpec(before), []);
    assert.deepEqual(validateSpec(host.spec), []);
    const touched = new Set(["order:master.smtlSlpNm", "cells:master.lateYn"]);
    assert.deepEqual(diffSpecs(before, host.spec, touched).changed, host.changed);
  });

  test("바탕 화면은 정의 검사를 통과하고 행 수·날짜가 맞다", () => {
    const spec = readJson(path.join(SKILL, "screens/dispatch-inquiry.json"));
    assert.deepEqual(validateSpec(spec), []);
    const [master, detail] = spec.grids;
    assert.equal(master.rows.length, 8);
    assert.equal(detail.rows.length, 16);
    for (const r of master.rows) assert.ok(r.alcCarDd >= "2026-12-18" && r.alcCarDd <= "2026-12-24");
  });
});

describe("버전·화면 파일 (§4·§6)", () => {
  const step = (key) => ({ requests: [applied([{ op: "removeColumn", grid: "master", key }])] });

  test("publish 만 customer.json 을 쓰고 내용은 version·spec 뿐", () => {
    const box = ready();
    assert.equal(box.run(["publish"]).code, 1);
    box.built(first());
    assert.ok(!box.exists("view/customer.json"));
    box.ok(["publish"]);
    assert.deepEqual(Object.keys(box.customer()), ["version", "spec"]);
    assert.equal(box.host().publishedVersion, 1);
    const before = fs.readFileSync(path.join(box.home, "view/customer.json"), "utf8");
    box.built(step("rfidNo"));
    box.ok(["pull"]);
    box.ok(["revert", "0"]);
    box.ok(["start", "7"]);
    box.ok(["status"]);
    assert.equal(fs.readFileSync(path.join(box.home, "view/customer.json"), "utf8"), before);
    assert.equal(box.host().publishedVersion, 1);
  });

  test("revert 뒤 build 는 그 버전이 부모이고 번호는 최댓값+1, 요구 상태도 되돌아온다", () => {
    const box = ready();
    box.built(first());
    box.built({ requests: [applied([{ op: "removeColumn", grid: "master", key: "rfidNo" }], { replaces: "R1" })] });
    assert.equal(box.host().requests[0].status, "superseded");
    assert.match(box.ok(["revert", "1"]), /현재 버전 1/);
    assert.equal(box.host().requests.length, 1);
    assert.equal(box.host().requests[0].status, "applied");
    assert.match(box.built(step("drvNm")), /버전 3 \(← 1\) · 요구 R3/);
    assert.ok(keys(box.host().spec.grids[0]).includes("rfidNo"));
    assert.equal(box.session().versions["3"].parent, 1);
    assert.equal(box.session().versions["2"].parent, 1);
    assert.match(box.run(["revert", "9"]).err, /가능한 버전: 0, 1, 2, 3/);
    assert.match(box.ok(["status"]), /현재 버전 3[\s\S]*R3 applied/);
  });

  test("폴더 0700, 파일 0600", () => {
    const box = ready();
    box.built(first());
    box.ok(["publish"]);
    for (const p of [box.home, ...walk(box.home)]) {
      const stat = fs.statSync(p);
      assert.equal(stat.mode & 0o777, stat.isDirectory() ? 0o700 : 0o600, p);
    }
  });

  test("다른 회의 start 는 view/ 를 비우고, 돌아오면 host.json 만 살아난다", () => {
    const box = ready();
    box.built(first());
    box.ok(["publish"]);
    box.ok(["start", "8"]);
    assert.deepEqual(fs.readdirSync(path.join(box.home, "view")), []);
    box.ok(["start", "7"]);
    assert.deepEqual(fs.readdirSync(path.join(box.home, "view")), ["host.json"]);
    assert.equal(box.host().publishedVersion, null);
  });

  test("finish 는 해시를 지우고 view/ 를 비우며 작업은 남긴다", () => {
    const box = ready();
    box.built(first());
    box.ok(["publish"]);
    box.ok(["finish"]);
    assert.deepEqual(fs.readdirSync(path.join(box.home, "view")), []);
    const session = box.session();
    assert.equal(session.lastPull, null);
    assert.deepEqual(session.processed, {});
    assert.deepEqual(session.requests.R1.sources, { 101: { h: null, t: 65000 } });
    assert.ok(!/[0-9a-f]{32}/.test(box.everything()));
    assert.equal(box.run(["pull"]).code, 1);
    box.ok(["start", "7"]);
    assert.equal(box.host().version, 1);
    box.ok(["pull"]);
    assert.equal(box.host().requests[0].source, "ok");
    box.speech([SPEECH[1]]);
    box.ok(["pull"]);
    assert.equal(box.host().requests[0].source, "removed");
  });
});

describe("serve·finish (§7)", () => {
  const freePort = () =>
    new Promise((resolve) => {
      const s = net.createServer().listen(0, "127.0.0.1", () => {
        const { port } = s.address();
        s.close(() => resolve(port));
      });
    });
  const alive = (pid) => {
    try {
      process.kill(pid, 0);
      return true;
    } catch {
      return false;
    }
  };
  const serverEnv = async (script) => {
    const port = await freePort();
    return { DMES_MOCKUP_PORT: String(port), DMES_MOCKUP_SERVER_CMD: JSON.stringify([process.execPath, "-e", script]), DMES_MOCKUP_OPEN: "true" };
  };
  test("분리 실행 → 재사용 → finish 로 종료", async () => {
    const box = sandbox(await serverEnv(LISTEN));
    box.ok(["start", "7"]);
    const out = box.ok(["serve", "--open"]);
    const port = box.env.DMES_MOCKUP_PORT;
    assert.ok(out.includes(`http://127.0.0.1:${port}/?view=host`));
    assert.ok(out.includes(`http://127.0.0.1:${port}/?view=customer`));
    const { pid } = readJson(path.join(box.home, "server.json"));
    try {
      assert.match(box.ok(["serve"]), /재사용/);
      assert.equal(readJson(path.join(box.home, "server.json")).pid, pid);
      assert.match(box.ok(["status"]), /시안 서버 실행 중/);
      assert.match(box.ok(["finish"]), /시안 서버를 껐습니다/);
      for (let i = 0; i < 30 && alive(pid); i++) await new Promise((r) => setTimeout(r, 100));
      assert.ok(!alive(pid));
      assert.ok(!box.exists("server.json"));
    } finally {
      if (alive(pid)) process.kill(pid, "SIGKILL");
    }
  });

  test("finish 는 view/ 를 비우고 서버가 그것을 본 뒤에 끈다", async () => {
    // 0.3초마다 파일을 보는 가짜 서버가 '비었음'과 '종료 신호'를 순서대로 적는다
    const watcher = `const fs=require("fs"),home=process.env.DMES_MOCKUP_HOME,log=(m)=>fs.appendFileSync(home+"/events",m+" "+Date.now()+"\\n");
let had=false;setInterval(()=>{const has=fs.existsSync(home+"/view/host.json");if(had&&!has)log("empty");had=has},300);
process.on("SIGTERM",()=>{log("term");process.exit(0)});
require("net").createServer(s=>s.end()).listen(+process.env.DMES_MOCKUP_PORT,"127.0.0.1")`;
    const box = sandbox(await serverEnv(watcher));
    box.ok(["start", "7"]);
    box.ok(["pull"]);
    box.built(first());
    box.ok(["serve"]);
    await new Promise((r) => setTimeout(r, 700));
    box.ok(["finish", "--no-save"]);
    const events = fs.readFileSync(path.join(box.home, "events"), "utf8").trim().split("\n").map((l) => l.split(" "));
    assert.deepEqual(events.map(([name]) => name), ["empty", "term"]);
    assert.ok(events[1][1] - events[0][1] >= 500);
  });

  test("다른 프로그램이 포트를 쓰면 끄지 않고 알린다", async () => {
    const box = sandbox(await serverEnv(LISTEN));
    const other = net.createServer().listen(Number(box.env.DMES_MOCKUP_PORT), "127.0.0.1");
    await new Promise((r) => other.once("listening", r));
    try {
      // spawnSync 동안 이 프로세스는 멈추지만 커널이 연결은 받아 준다
      const r = box.run(["serve"]);
      assert.equal(r.code, 1);
      assert.match(r.err, /다른 프로그램이 쓰고 있습니다. 끄지 않았습니다/);
      assert.ok(other.listening);
    } finally {
      other.close();
    }
  });

  test("server.json 의 pid 가 남의 프로세스면 끄지 않는다", async () => {
    const box = ready();
    const bystander = spawn(process.execPath, ["-e", "setInterval(()=>{},1000)"]);
    try {
      fs.writeFileSync(path.join(box.home, "server.json"), JSON.stringify({ pid: bystander.pid, command: "vite --config vite.mockup.config.ts", port: 1 }));
      box.ok(["finish"]);
      assert.ok(alive(bystander.pid));
      assert.ok(!box.exists("server.json"));
    } finally {
      bystander.kill("SIGKILL");
    }
  });

  test("서버가 바로 죽으면 로그를 보여 준다", async () => {
    const box = sandbox(await serverEnv('console.error("설정 파일 없음");process.exit(3)'));
    const r = box.run(["serve"]);
    assert.equal(r.code, 1);
    assert.match(r.err, /종료 코드 3[\s\S]*설정 파일 없음/);
    assert.ok(!box.exists("server.json"));
  });
});

describe("save·finish: 회의록에 남기기 (§8)", () => {
  const remove = (key) => ({ op: "removeColumn", grid: "master", key });
  /** v1(발화 101) · 질문 · v2(발화 102) */
  const two = () => {
    const box = ready();
    box.built({ ...first([UNLOAD], { title: "하차제목" }), instruction: "첫지시" });
    box.ok(["publish"]);
    box.built({ instruction: "질문지시", requests: [{ title: "지연 기준", sourceIds: [102], status: "question", note: "날짜? 시각?" }] });
    box.built({ instruction: "둘지시", requests: [applied([remove("rfidNo")], { title: "태그 빼기", sourceIds: [102] }),
      { title: "업체 묶기", origin: "host", status: "skipped" }] });
    return box;
  };

  test("instruction 은 필수·500자 이내, 발화 시작 시각을 저장한다", () => {
    const box = ready();
    for (const instruction of ["", undefined, "가".repeat(501)]) {
      const r = box.run(["build", "-"], JSON.stringify({ ...first(), instruction }));
      assert.equal(r.code, 1);
      assert.match(r.err, /오류: instruction:/);
    }
    box.built(first());
    assert.equal(box.session().requests.R1.sources[101].t, 65000);
    assert.equal(box.session().processed[102].t, 130000);
  });

  test("근거가 사라지면 ops 와 instruction 도 지운다", () => {
    const box = two();
    box.speech([SPEECH[1]]);
    box.ok(["pull"]);
    assert.deepEqual(box.session().requests.R1.ops, []);
    assert.equal(box.session().builds.B1.instruction, "");
    assert.ok(!box.everything().includes("첫지시"));
  });

  test("버전마다 PNG 와 프롬프트 md 를 올리고 record/ 를 지운다. 다시 부르면 안 올린다", () => {
    const box = two();
    const out = box.ok(["save"]);
    const [png1, png2, doc] = box.uploads();
    assert.match(png1.name, /^화면 시안 v1 \(\d\d:\d\d\)$/);
    assert.equal(png1.file, "화면시안_v1.png");
    assert.equal(png2.file, "화면시안_v2.png");
    assert.equal(doc.file, "화면시안_생성프롬프트_v1-v2.md");
    assert.equal(doc.name, "화면 시안 생성 프롬프트 v1-v2");
    assert.match(out, /올림: 화면 시안 v1/);

    const { url, shot } = JSON.parse(png2.body);
    assert.ok(url.endsWith("/?view=shot&v=2"));
    assert.deepEqual(Object.keys(shot), ["version", "spec", "changed", "createdAt", "instruction", "requests"]);
    assert.equal(shot.instruction, "질문지시\n둘지시");
    assert.deepEqual(shot.requests.map((r) => r.id), ["R2", "R3", "R4"]);
    assert.ok(!box.exists("view/shot.json"));

    for (const pattern of [/## v1\n/, /시작 화면: dispatch-inquiry/, /부모 버전: v1/, /> 첫지시/, /> 둘지시/, /R1 하차제목 \(근거 01:05\)/,
      /### 뺀 요구\n- R4 업체 묶기 \(진행자 지시\)/, /### 확인할 것\n- R2 지연 기준 \(근거 02:10\) — 날짜\? 시각\?/, /"op": "addColumn"/, /고객 화면에 띄운 시각: 띄우지 않음/]) {
      assert.match(doc.body, pattern);
    }
    assert.ok(!doc.body.includes("빨갛게"), "발화 본문은 넣지 않는다");
    assert.deepEqual(box.record(), []);
    assert.equal(box.session().versions[1].png, 501);
    assert.equal(box.session().versions[2].doc, 503);
    assert.ok(!box.exists("server.json"), "자기가 띄운 서버는 끈다");
    assert.match(box.ok(["save"]), /새로 올릴 것이 없습니다/);
    assert.equal(box.uploads().length, 3);

    box.built({ requests: [applied([remove("drvNm")])] });
    box.ok(["save"]);
    assert.deepEqual(box.uploads().slice(3).map((u) => u.file), ["화면시안_v3.png", "화면시안_생성프롬프트_v3.md"]);
  });

  test("이미 떠 있던 서버는 끄지 않는다", () => {
    const box = two();
    box.ok(["serve"]);
    box.ok(["save"]);
    assert.match(box.ok(["serve"]), /재사용/);
    box.ok(["finish"]);
    assert.ok(!box.exists("server.json"));
  });

  test("일부만 올라가면 파일을 남기고, 다음엔 남은 것만 올린다", () => {
    const box = two();
    box.attach("doc-fails");
    const r = box.run(["save"]);
    assert.equal(r.code, 1);
    assert.match(r.err, /404[\s\S]*파일은 남겨 두었습니다/);
    assert.deepEqual(box.record(), ["화면시안_생성프롬프트_v1-v2.md"]);
    box.attach("ok");
    box.ok(["save"]);
    assert.equal(box.uploads().length, 3);
    assert.deepEqual(box.record(), []);
  });

  test("attach 명령 없음·잠긴 회의·근거 확인 실패·화면 찍기 실패는 파일을 남긴다", () => {
    for (const [prepare, pattern] of [
      [(box) => box.attach("nocmd"), /attach 명령이 아직 없습니다/],
      [(box) => box.attach("잠긴 회의입니다."), /잠긴 회의/],
      [(box) => box.fake({ error: "[Errno 61] Connection refused" }), /근거를 확인하지 못해[\s\S]*연결 불가/],
    ]) {
      const box = two();
      prepare(box);
      const r = box.run(["save"]);
      assert.equal(r.code, 1);
      assert.match(r.err, pattern);
      assert.equal(box.record().length, 3);
      assert.equal(box.uploads().length, 0);
    }
    const box = two();
    box.env.FAKE_SHOT = "fail";
    assert.match(box.run(["save"]).err, /v1 화면 찍기 실패: chrome 없음/);
    assert.deepEqual(box.uploads().map((u) => u.file), ["화면시안_생성프롬프트_v1-v2.md"]);
    delete box.env.FAKE_SHOT;
    box.ok(["save"]);
    assert.equal(box.uploads().length, 3);
  });

  test("기밀 절단 회의면 만든 파일을 지운다", () => {
    const box = two();
    box.attach("기밀 절단이 적용된 회의입니다. 추가 처리를 받지 않습니다.");
    const r = box.run(["save"]);
    assert.equal(r.code, 1);
    assert.match(r.err, /기밀 절단/);
    assert.deepEqual(box.record(), []);
  });

  test("근거가 사라진 버전은 올리지 않고, 올린 것은 지우라고 알린다", () => {
    const box = two();
    box.speech([SPEECH[0]]);
    const out = box.ok(["save"]);
    assert.match(out, /올리지 않는 버전: v2/);
    assert.deepEqual(box.uploads().map((u) => u.file), ["화면시안_v1.png", "화면시안_생성프롬프트_v1.md"]);
    box.speech([]);
    box.ok(["pull", "--confirm-empty"]);
    assert.match(box.ok(["save"]), /지우세요: 화면 시안 v1 \(/);
  });

  test("전사가 비면 save·finish 는 파일을 만들지 않고 남은 것도 지운다", () => {
    for (const command of ["save", "finish"]) {
      const box = two();
      box.attach("nocmd");
      box.run(["save"]);
      assert.equal(box.record().length, 3);
      box.attach("ok", []);
      const r = box.run([command]);
      assert.equal(r.code, command === "save" ? 1 : 0, r.all);
      assert.match(r.all, /전사가 비어 있어/);
      assert.deepEqual(box.record(), []);
      assert.equal(box.uploads().length, 0);
      assert.equal(box.exists("current.json"), command === "save");
    }
  });

  test("근거가 사라진 질문 요구는 버전을 막지 않고 PNG 요구에서도 빠진다", () => {
    const box = two();
    box.built({ requests: [applied([remove("drvNm")]), { title: "사라질 질문", sourceIds: [102], status: "question", note: "?" }] });
    box.speech([SPEECH[0]]);
    box.ok(["save"]);
    const png = box.uploads().find((u) => u.file === "화면시안_v1.png");
    assert.ok(png);
    const other = ready();
    other.built({ ...first(), requests: [applied([UNLOAD]), { title: "사라질 질문", sourceIds: [102], status: "question", note: "?" }] });
    other.speech([SPEECH[0]]);
    other.ok(["save"]);
    assert.deepEqual(JSON.parse(other.uploads()[0].body).shot.requests.map((r) => r.id), ["R1"]);
  });

  test("finish 는 save 먼저, 실패해도 종료하고 record/ 는 남는다", () => {
    const ok = two();
    assert.match(ok.ok(["finish"]), /올림: 화면 시안 v1[\s\S]*종료/);
    assert.equal(ok.uploads().length, 3);

    const failed = two();
    failed.attach("nocmd");
    assert.match(failed.ok(["finish"]), /올리지 못한 것[\s\S]*회의 7 종료/);
    assert.equal(failed.record().length, 3);
    assert.ok(!failed.exists("current.json"));
    failed.attach("ok");
    failed.ok(["start", "7"]);
    failed.ok(["save"]);
    assert.equal(failed.uploads().length, 3);

    const skipped = two();
    skipped.ok(["finish", "--no-save"]);
    assert.equal(skipped.uploads().length, 0);
  });
});
