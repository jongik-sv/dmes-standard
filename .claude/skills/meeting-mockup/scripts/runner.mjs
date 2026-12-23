#!/usr/bin/env node
// 시안 실행기 — references/runner-api.md 가 정본. Node 내장 모듈만 쓴다.
// 상태는 mockup.mjs 를 자식 프로세스로 실행해서만 바꾸고, 여기서는 파일을 읽기만 한다.
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { instructionOf } from "./record.mjs";
import { AiError, askClaude, BUILD_SCHEMA, buildPrompt, COMMAND_SCHEMA, commandPrompt, convertPrompt, CONVERT_SCHEMA, DEVICE_SCHEMA, devicePrompt, MATERIAL_DEVICE_SCHEMA, MATERIAL_SCHEMA, materialDevicePrompt, materialPrompt } from "./runner-ai.mjs";
import { DEVICE_NAMES, fillFromGrids, screenTerms } from "./device.mjs";
import { isObj } from "./spec.mjs";
import { closeDmes, openDmes, readScreen } from "./dmes.mjs";
import { convertOf, devicesOf, dmesOf, readsTranscript, redoOf, intentOf, mentionsDevice, wantsPc } from "./intent.mjs";
import { eul, ro } from "./josa.mjs";

const SCRIPTS = path.dirname(fileURLToPath(import.meta.url));
const CLI = path.join(SCRIPTS, "mockup.mjs");
const HOME = path.resolve(process.env.DMES_MOCKUP_HOME || path.join(os.homedir(), ".dmes-mockup"));
const PORT = Number(process.env.DMES_MOCKUP_RUNNER_PORT || 5186);
const VIEW_PORT = Number(process.env.DMES_MOCKUP_PORT || 5185);
const BASE = "dispatch-inquiry";
const BODY_LIMIT = 64 * 1024;
const COMMAND_BODY_LIMIT = 20 * 1024 * 1024; // /command 만: 그림 3장(base64)과 글 자료가 들어온다
const MAX_IMAGES = 3;
const MAX_NOTES = 3;
const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const MAX_NOTE_CHARS = 40000;
const ORIGINS = new Set([
  "http://localhost:5190", "http://127.0.0.1:5190", "https://10.110.2.175",
  ...(process.env.DMES_MOCKUP_ORIGINS ?? "").split(",").map((o) => o.trim()).filter(Boolean),
]);
const HOSTS = new Set([`127.0.0.1:${PORT}`, `localhost:${PORT}`]);

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
class JobError extends Error {}

/** 시각·단계·건수·걸린 시간만 남긴다. 전사와 진행자 글은 넣지 않는다. */
const log = (message) => process.stdout.write(`${new Date().toISOString()} ${message}\n`);
for (const stream of [process.stdout, process.stderr]) stream.on("error", () => {});

/* ---------- CLI·상태 ---------- */

function cli(args, input) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [CLI, ...args], { stdio: ["pipe", "pipe", "pipe"] });
    let out = "";
    let err = "";
    child.stdout.setEncoding("utf8").on("data", (d) => (out += d));
    child.stderr.setEncoding("utf8").on("data", (d) => (err += d));
    child.stdin.on("error", () => {});
    child.on("error", reject);
    child.on("close", (code) => resolve({ code, out, err: err.trim() }));
    child.stdin.end(input ?? "");
  });
}
async function mustCli(args, input) {
  const result = await cli(args, input);
  if (result.code !== 0) throw new JobError(result.err || `mockup ${args[0]} 실패`);
  return result.out;
}

function readJson(...parts) {
  try {
    return JSON.parse(fs.readFileSync(path.join(HOME, ...parts), "utf8"));
  } catch (e) {
    if (e.code === "ENOENT") return null;
    throw e;
  }
}
const sessionOf = (meetingId) => readJson("sessions", meetingId, "session.json");
const listOf = (session) => (session?.current === null ? session.draft : session?.versions[session.current]?.requests) ?? [];
const requestsOf = (session) =>
  listOf(session).map(({ id, status }) => {
    const r = session.requests[id];
    return { id, title: r.title, status, source: r.source, note: r.note };
  });

function statusOf(meetingId, jobId) {
  const session = sessionOf(meetingId);
  const active = readJson("current.json")?.meetingId === meetingId;
  return {
    ok: true,
    active,
    meetingId,
    viewUrl: `http://127.0.0.1:${VIEW_PORT}/?view=host`,
    customerUrl: `http://127.0.0.1:${VIEW_PORT}/?view=customer`,
    current: session?.current ?? null,
    published: active ? (readJson("view", "customer.json")?.version ?? null) : null,
    versions: Object.entries(session?.versions ?? {})
      .filter(([n]) => n !== "0")
      .map(([n, v]) => ({ version: Number(n), parent: v.parent, instruction: instructionOf(session, v.builds), createdAt: v.createdAt })),
    requests: session ? requestsOf(session) : [],
    terms: screenTerms(currentSpec(session)),
    inputs: { images: MAX_IMAGES, notes: MAX_NOTES },
    jobId,
  };
}

/* ---------- 작업 ---------- */

const jobs = new Map();
const proposals = new Map(); // 회의번호 → 마지막 후보 묶음(메모리에만)
let running = null; // 진행 중인 작업 또는 publish·revert

const step = (job, stage, message) => {
  Object.assign(job, { stage, message });
  log(`job=${job.id.slice(0, 8)} ${stage} ${((Date.now() - job.started) / 1000).toFixed(1)}s`);
};

function startJob(work) {
  if (running) throw new HttpError(409, "이미 다른 작업을 하는 중입니다. 끝난 뒤 다시 보내세요.");
  const job = { id: randomUUID(), state: "running", stage: "reading", message: "시작합니다", result: null, error: null, started: Date.now() };
  running = job.id;
  jobs.set(job.id, job);
  if (jobs.size > 50) jobs.delete(jobs.keys().next().value);
  work(job)
    .then((result) => Object.assign(job, { state: "done", result, message: "끝났습니다" }))
    .catch((e) => {
      const known = e instanceof JobError || e instanceof AiError;
      if (!known) log(`job=${job.id.slice(0, 8)} 내부 오류 ${e.name}`);
      Object.assign(job, { state: "error", error: known ? e.message : "실행기 내부 오류가 났습니다.", message: "실패했습니다" });
    })
    .finally(() => {
      running = null;
      log(`job=${job.id.slice(0, 8)} ${job.state} ${((Date.now() - job.started) / 1000).toFixed(1)}s`);
    });
  return job;
}

/** "v1" 처럼 버전을 말하면 그 버전, "아까" 면 지금 버전의 부모 */
async function revertTo(meetingId, version) {
  const session = sessionOf(meetingId);
  const target = version ?? session?.versions[session.current]?.parent;
  if (target === null || target === undefined) throw new JobError("돌아갈 앞 버전이 없습니다.");
  await mustCli(["revert", String(target)]);
  return target;
}

async function publishNow(meetingId, version) {
  if (version !== null && version !== sessionOf(meetingId)?.current) await revertTo(meetingId, version);
  await mustCli(["publish"]);
  return sessionOf(meetingId).current;
}

const lineRe = /^\[(\d+)\] (\S+) (.*)$/;

function promptInput(parts) {
  return Object.entries(parts)
    .filter(([, value]) => value !== undefined && value !== "")
    .map(([tag, value]) => `<${tag}>\n${typeof value === "string" ? value : JSON.stringify(value)}\n</${tag}>`)
    .join("\n");
}
/** 자료 안에서 꺾쇠 태그를 흉내 내 울타리를 벗어나지 못하게 한다. */
const fence = (text) => text.replaceAll("<", "‹").replaceAll(">", "›");

/** 글 자료를 <notes> 안에 넣는다. 꺾쇠를 막아 울타리를 벗어나지 못하게 한다. */
const notesBlock = (notes) => (notes.length ? notes.map((n) => `<note name="${fence(n.name).replaceAll('"', "'")}">\n${fence(n.text)}\n</note>`).join("\n") : undefined);
/** 회의록(instruction)에는 자료의 내용이 아니라 건수만 남긴다. */
const instructionOf2 = (text, { images, notes, label }) =>
  cut(label ? [label, cut(text, 400)].filter(Boolean).join(" ") : [images.length && `[그림 ${images.length}장]`, notes.length && `[글 자료 ${notes.length}개]`, cut(text, 400)].filter(Boolean).join(" "), 500);

/* ---------- DMES 화면 가져오기 ---------- */

let dmesOpened = false;
/** 시험·다른 PC 용 환경변수. 프로필은 따로 정하지 않으면 dmes.mjs 의 기본(전용 크롬 프로필)이다. */
const dmesOptions = () => ({
  ...(process.env.DMES_MOCKUP_DMES_URL ? { url: process.env.DMES_MOCKUP_DMES_URL } : {}),
  ...(process.env.DMES_MOCKUP_DMES_PROFILE ? { profileDir: process.env.DMES_MOCKUP_DMES_PROFILE } : {}),
  ...(process.env.DMES_MOCKUP_DMES_HEADLESS === "1" ? { headless: true } : {}),
});

const squash = (t) => String(t).toLowerCase().replace(/[\s*·ㆍ()（）~]/g, "");
const leaves = (columns) => (columns ?? []).flatMap((c) => [c.header, ...leaves(c.children)]);

/** 읽은 화면의 조회조건·열·폼 칸 중 시안에 없는 것. 고쳐 달라고 말해 뺀 것은 제외한다. */
function missingFrom(screen, spec, hostText) {
  const have = new Set([
    ...(spec.filters ?? []).map((f) => squash(f.label)),
    ...(spec.grids ?? []).flatMap((g) => leaves(g.columns).map(squash)),
    ...(spec.form?.fields ?? []).map((f) => squash(f.label)),
    ...(spec.popup?.fields ?? []).map((f) => squash(f.label)),
  ]);
  const said = squash(hostText);
  const gone = (label) => {
    const key = squash(label);
    return !key || have.has(key) || said.includes(key);
  };
  const pick = (labels) => [...new Set(labels.filter((l) => !gone(l)))];
  return {
    filters: pick((screen.filters ?? []).filter((f) => !/~$/.test(f.label)).map((f) => f.label)),
    columns: pick((screen.grids ?? []).flatMap((g) => leaves(g.columns))),
    fields: pick((screen.form?.fields ?? []).map((f) => f.label)),
  };
}
const listed = (title, items) => (items.length ? `${title} ${items.slice(0, 5).join(", ")}${items.length > 5 ? ` 외 ${items.length - 5}개` : ""}` : "");

const structureText = (screen) =>
  cut(JSON.stringify({ title: screen.title, path: screen.path, buttons: screen.buttons, filters: screen.filters, grids: screen.grids, form: screen.form, notes: screen.notes }, null, 1).replace(/\s*\n\s*/g, " "), 40000);

/** DMES 창에서 화면 구조를 읽어 글 자료처럼 자료 경로에 넣는다. 구조 본문은 메모리에만 둔다. */
async function runDmes(job, { meetingId, text, untilMs }, { name }) {
  step(job, "reading", "DMES 화면을 읽는 중입니다");
  try {
    if (!dmesOpened) {
      await openDmes(dmesOptions());
      dmesOpened = true;
    }
  } catch (e) {
    return { type: "message", text: cut(e.message, 300) };
  }
  const read = await readScreen({ name });
  if (read.state !== "ok") {
    if (read.state === "offline") dmesOpened = false;
    const more = read.matches?.length ? ` 후보: ${read.matches.join(" / ")}. 위 이름으로 다시 말해 주세요(예: '${read.matches[0]} 화면 가져와').` : "";
    return { type: "message", text: cut(`${read.message}${more}`, 600) };
  }
  const { screen } = read;
  const notes = [{ name: `DMES 화면 ${cut(screen.title, 40)}`, text: structureText(screen) }];
  return runMaterial(job, { meetingId, text, untilMs, images: [], notes, label: `[DMES 화면: ${cut(screen.title, 40)}]`, dmes: screen });
}

const baseSpec = () => JSON.parse(fs.readFileSync(path.join(SCRIPTS, "../screens", `${BASE}.json`), "utf8"));
const currentSpec = (session) => (session?.current === null || !session ? null : session.versions[session.current].spec);
const cut = (text, max) => [...String(text ?? "").replace(/\s+/g, " ").trim()].slice(0, max).join("");

function labelOf(spec, key) {
  const [kind, id, pageId] = key.split(".");
  if (kind === "device") return `${DEVICE_NAMES[id]} 화면`;
  if (kind === "page") {
    const page = spec?.devices?.find((d) => d.id === id)?.pages.find((p) => p.id === pageId);
    return `${DEVICE_NAMES[id]} 「${page?.title ?? pageId}」 페이지`;
  }
  if (kind === "title") return "제목";
  if (kind === "form") return "상세 폼";
  if (kind === "popup") return "등록 팝업";
  if (kind === "rowTone") return "행 강조";
  if (kind === "filter") return `${spec?.filters.find((f) => f.key === id)?.label ?? id} 조회조건`;
  if (kind === "button") {
    const all = [...(spec?.buttons ?? []), ...(spec?.grids ?? []).flatMap((g) => g.buttons ?? [])];
    return `${all.find((b) => b.id === id)?.label ?? id} 버튼`;
  }
  const columns = spec?.grids.find((g) => g.id === kind)?.columns.flatMap((c) => c.children ?? [c]) ?? [];
  return `${columns.find((c) => c.key === id)?.header ?? id} 열`;
}

/** CLI build 후 결과. 새 버전이 없으면 message. */
function builtResult(job, meetingId, before, output) {
  const session = sessionOf(meetingId);
  const open = requestsOf(session).filter((r) => r.status === "question" && !before.ids.has(r.id));
  // 버전 0(바탕 화면)은 새로 만든 시안이 아니다 — 첫 build 가 질문·뺌뿐이면 0 이 된다.
  if (!session.current || session.current === before.current) {
    const asked = open.map((r) => r.note || r.title).join(" / ");
    return { type: "message", text: asked ? `화면은 바꾸지 않았습니다. 확인할 것: ${asked}` : "화면에 바뀐 것이 없습니다." };
  }
  const version = session.versions[session.current];
  const parent = session.versions[version.parent]?.spec ?? null;
  const removed = output.match(/^삭제: (.+)$/m)?.[1].split(", ") ?? [];
  const changed = [...version.changed.map((k) => labelOf(version.spec, k)), ...removed.map((k) => `${labelOf(parent, k)} 삭제`)];
  return {
    type: "built",
    version: session.current,
    changed: !parent ? [version.spec.grids.length ? "새 화면" : `${DEVICE_NAMES[version.spec.front]} 화면`] : !parent.grids.length && version.spec.grids.length ? ["PC 화면", ...changed] : changed,
    openQuestions: open.map((r) => ({ title: r.title, note: r.note })),
    seconds: Number(((Date.now() - job.started) / 1000).toFixed(1)),
  };
}

const snapshot = (meetingId) => {
  const session = sessionOf(meetingId);
  return { current: session?.current ?? null, ids: new Set(listOf(session).map((e) => e.id)) };
};

/** 대체할 요구 id 는 지금 목록에 있는 것만, 한 번씩만 */
function replacer(session) {
  const open = new Set(listOf(session).filter((e) => e.status !== "superseded").map((e) => e.id));
  return (id) => (open.delete(id) ? { replaces: id } : {});
}

/** build 를 실행하고, 검사에서 떨어지면 오류 글을 주어 AI 에게 한 번 더 시킨다. */
async function buildWithRetry(args, make) {
  let error = "";
  let previous = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    const { input, answer } = await make(error, previous);
    const result = await cli(args, JSON.stringify(input));
    if (result.code === 0) return result.out;
    error = result.err;
    previous = answer;
    log(`build 검사 실패 ${attempt + 1}회`);
  }
  throw new JobError(`시안을 만들지 못했습니다(두 번 실패). ${cut(error, 400)}`);
}

const findModel = () => process.env.DMES_MOCKUP_MODEL_FIND || "opus";
const buildModel = () => process.env.DMES_MOCKUP_MODEL || "sonnet";
const looksDirect = (text) =>
  /빼|지워|삭제|추가|넣어|옮겨|바꿔|바꾸|변경|늘려|줄여|숨겨|강조|표시해|고쳐/.test(text) && !/지금까지|얘기|이야기|회의|말한|나온|요구|정리|찾아|후보/.test(text);

/**
 * 무엇을 고칠지 담기지 않은 글("다시 수정해 줘", "새로 나온 회의 얘기로 시안을 수정해 줘")인가.
 * 일반적인 낱말만으로 된 글만 그렇게 본다 — 열 이름처럼 다른 낱말이 하나라도 있으면 AI 가 읽는다.
 */
const VAGUE =
  /^(?:다시|새로|나온|나눈|말한|회의|얘기|이야기|내용|요구|사항|지금까지|지난번|이후|방금|시안|화면|것|걸|거|좀|한번|더|또|그|이|을|를|은|는|도|으로|로|에|대로|수정|반영|업데이트|갱신|변경|만들어|만들|고쳐|고치|바꿔|해|줘|주세요|줄래|봐|보자|라|요)+$/;
const isVague = (text) => VAGUE.test(text.replace(/[\s.,!?~…·'"]+/g, ""));

/** 질문을 요구의 제목·메모로. 같은 문장을 두 번 넣지 않는다. */
const asQuestion = (question, title) => {
  const q = cut(question, 100);
  if (title && cut(title, 100) !== q) return { title: cut(title, 60), note: q };
  return /[?？]$/.test(q) && [...q].length <= 60 ? { title: q, note: "" } : { title: "확인할 것", note: q };
};

/** 반영한 요구의 메모: 질문을 떼고 40자 이내 */
const memo = (note) => cut(String(note ?? "").replace(/확인할\s*것\s*[:：]?.*$/s, ""), 40).trim();

/**
 * 휴대폰·터치 화면을 통째로 만든다(runner-api §3).
 * convert: 지금 PC 화면을 옮긴다(전사를 쓰지 않는다). 아니면 아직 없는 화면을 회의 내용으로 — 이미 읽은 발화까지 다시 읽는다.
 */
async function runDevice(job, { meetingId, text, untilMs }, kind, { next, convert, material } = {}) {
  const name = kind === "kiosk" ? "터치" : "휴대폰";
  step(job, "building", convert ? `지금 화면을 ${name} 화면으로 옮기는 중입니다` : `${name} 화면을 만드는 중입니다`);
  let lines = [];
  if (!convert && (!material || material.transcript)) {
    const pulled = await cli(["pull", "--all", ...(untilMs === undefined ? [] : ["--until-ms", String(untilMs)])]);
    if (pulled.code !== 0) throw new JobError(pulled.err);
    lines = pulled.out.split("\n").filter((l) => lineRe.test(l));
    if (!lines.length && !material) return { type: "message", text: `회의 발화가 없어 ${name} 화면을 만들 수 없습니다.` };
  }

  const session = sessionOf(meetingId);
  const first = session.current === null;
  const spec = currentSpec(session);
  let said = "";
  const request = {
    model: buildModel(),
    system: material ? materialDevicePrompt(kind) : (convert ? convertPrompt : devicePrompt)(kind),
    schema: material ? MATERIAL_DEVICE_SCHEMA : convert ? CONVERT_SCHEMA : DEVICE_SCHEMA,
    images: material?.images,
    input: material ? promptInput({
      "pc-screen": spec && { title: spec.title, columns: spec.grids.flatMap((g) => g.columns.flatMap((c) => c.children ?? [c]).map((c) => c.header)) },
      notes: notesBlock(material.notes),
      transcript: lines.length ? fence(lines.join("\n")) : undefined,
      host: fence(text),
    }) : convert ? promptInput({
      // 행은 몇 개면 된다(팝업·버튼은 그대로 옮길 거리다)
      "pc-screen": { ...spec, devices: undefined, front: undefined, grids: spec.grids.map((g) => ({ ...g, rows: g.rows.slice(0, 3) })) },
      host: fence(text),
    }) : promptInput({
      "pc-screen": spec && {
        title: spec.title,
        columns: spec.grids.flatMap((g) => g.columns.flatMap((c) => c.children ?? [c]).map((c) => c.header)),
        popup: spec.popup?.title ?? null,
        buttons: spec.buttons.map(({ id, label }) => ({ id, label })),
      },
      requests: requestsOf(session).map(({ id, title, status }) => `${id} ${status} ${title}`).join("\n"),
      transcript: fence(lines.join("\n")),
      host: fence(text),
    }),
  };
  const before = snapshot(meetingId);
  const output = await buildWithRetry(["build", "-", "--keep-pending"], async (error, previous) => {
    const answer = await askClaude(error ? { ...request, input: `${request.input}\n${promptInput({ previous, error })}` } : request);
    if (!isObj(answer.device)) throw new JobError(`${name} 화면을 만들지 못했습니다. 다시 말해 주세요.`);
    const device = { ...answer.device, id: kind };
    said = cut(answer.text, 400);
    if (convert) fillFromGrids(device, spec, answer.fill);
    const title = cut(answer.title, 60) || `${name} 화면`;
    // PC 화면은 흉내 낸 요구를 대체할 때만 지운다.
    const replaced = replacer(session)(answer.replaces);
    const cleanup = (!convert && replaced.replaces && Array.isArray(answer.cleanup) ? answer.cleanup : []).filter((o) => ["setPopup", "removeButton"].includes(o?.op));
    const ops = first
      ? [{ op: "newScreen", spec: { screenId: `${kind}App`, title: cut(device.title, 40) || title, breadcrumb: title, filters: [], buttons: [], grids: [], form: null, popup: null, devices: [device] } }]
      : [{ op: "setDevice", device }, ...cleanup];
    const known = sessionOf(meetingId).lastPull ?? {};
    const ids = (Array.isArray(answer.sourceIds) ? answer.sourceIds : []).filter((id) => Object.hasOwn(known, id));
    return {
      answer,
      input: {
        ...(first ? { base: "new" } : {}),
        instruction: material ? instructionOf2(text, material) : cut(text, 500),
        requests: [{ title, origin: "host", sourceIds: ids, status: "applied", note: memo(answer.note), ops, ...(convert || material ? {} : replaced) }],
      },
    };
  });
  const result = builtResult(job, meetingId, before, output);
  if (result.type !== "built") return result;
  const notes = [];
  if (said) notes.push(said);
  // 회의에서 골라 만들었으면 무엇을 골랐는지, 지금 화면을 옮기는 말은 무엇인지 알린다.
  if (!convert && !material && spec?.grids.length) {
    const picked = requestsOf(sessionOf(meetingId)).at(-1).title;
    const to = kind === "kiosk" ? "터치로" : "모바일로";
    notes.push(`회의에서 「${picked}」 일을 골라 만들었습니다. 지금 PC 화면을 옮기려면 '지금 시안을 ${to} 만들어줘'라고 해 주세요.`);
  }
  // 한 번에 하나만 만든다(둘이면 1분 가까이 걸린다). 남은 것은 말해 달라고 알린다.
  if (next) {
    const [label, object] = next === "kiosk" ? ["터치", "터치 화면도"] : ["휴대폰", "휴대폰 화면도"];
    notes.push(`이어서 ${label} 화면도 만들려면 '${object} 만들어줘'라고 해 주세요.`);
  }
  if (notes.length) result.text = notes.join(" ");
  return result;
}

/**
 * 진행자가 넣은 그림·글로 시안을 만든다(image-api.md). 전사는 글에 "회의 내용"이 있을 때만 읽는다.
 * 자료는 메모리에만 두고, 회의록(instruction)에는 건수만 남긴다.
 */
async function runMaterial(job, { meetingId, text, untilMs, images, notes, label, dmes }) {
  const material = { images, notes, label, transcript: readsTranscript(text) };
  const kind = devicesOf(text)[0] ?? mentionsDevice(text);
  if (kind) return runDevice(job, { meetingId, text, untilMs }, kind, { material });

  step(job, "finding", "자료를 읽는 중입니다");
  let lines = [];
  if (material.transcript) {
    const pulled = await cli(["pull", "--all", ...(untilMs === undefined ? [] : ["--until-ms", String(untilMs)])]);
    if (pulled.code !== 0) throw new JobError(pulled.err);
    lines = pulled.out.split("\n").filter((l) => lineRe.test(l));
  }
  const session = sessionOf(meetingId);
  const spec = currentSpec(session);
  const mode = !spec ? "new" : spec.grids.length ? "patch" : "add";
  const request = {
    model: buildModel(),
    system: materialPrompt(),
    schema: MATERIAL_SCHEMA,
    images,
    input: promptInput({
      mode,
      screen: mode === "patch" ? spec : undefined,
      notes: notesBlock(notes),
      transcript: lines.length ? fence(lines.join("\n")) : undefined,
      host: fence(text),
    }),
  };
  let answer = await askClaude(request);
  const was = session.current; // 교체하면 앞 화면은 이 버전에 남는다
  const written = (a) => Array.isArray(a?.ops) && a.ops.length > 0;
  if (!written(answer)) return { type: "message", text: cut(answer.text, 300) || "자료에서 시안으로 만들 화면을 찾지 못했습니다." };

  step(job, "building", "자료대로 만드는 중입니다");
  const before = snapshot(meetingId);
  const output = await buildWithRetry(["build", "-", "--keep-pending"], async (error, previous) => {
    if (error) {
      const again = await askClaude({ ...request, input: `${request.input}\n${promptInput({ previous, error })}` });
      if (!written(again)) throw new JobError(`시안을 만들지 못했습니다. ${cut(error, 400)}`);
      answer = again;
    }
    return {
      answer,
      input: {
        ...(mode === "new" ? { base: "new" } : {}),
        ...(mode === "patch" && answer.ops[0]?.op === "newScreen" ? { replaceScreen: true } : {}),
        instruction: instructionOf2(text, material),
        requests: [{ title: cut(answer.title, 60) || "자료로 만든 화면", origin: "host", status: "applied", note: memo(answer.note), ops: answer.ops }],
      },
    };
  });
  const result = builtResult(job, meetingId, before, output);
  const swapped = mode === "patch" && answer.ops[0]?.op === "newScreen";
  // 앞 화면이 남아 있다는 말은 실행기만 붙인다(모델이 쓴 같은 말은 뗀다).
  const model = cut(answer.text, 400).replace(/[^.!?]*앞\s*화면[^.!?]*[.!?]?\s*/g, "").trim();
  const said = [model, swapped && result.type === "built" && `앞 화면은 버전 ${was}에 남아 있습니다.`].filter(Boolean).join(" ");
  if (result.type === "built") {
    if (swapped) result.changed = ["새 화면"];
    // DMES 에서 읽은 열·조회조건이 시안에 모두 있는지 코드로 비교한다.
    const spec = currentSpec(sessionOf(meetingId));
    const lost = dmes && spec ? missingFrom(dmes, spec, text) : null;
    const gap = lost ? [listed("조회조건", lost.filters), listed("열", lost.columns), listed("입력칸", lost.fields)].filter(Boolean).join(" / ") : "";
    result.text = [said, gap && `DMES 화면에는 있지만 시안에 없는 것: ${gap}.`].filter(Boolean).join(" ") || undefined;
    if (result.text === undefined) delete result.text;
  }
  return result;
}

async function runCommand(job, { meetingId, text, untilMs, images = [], notes = [] }) {
  // 0. 자료(그림·글)가 있으면 글자 판별 없이 자료 경로로 간다. "띄워줘"도 시안 만들기 말로 읽는다.
  const hasMaterial = images.length > 0 || notes.length > 0;
  // 1. 띄우기·되돌리기는 진행자 글만 보고 코드로 처리한다. AI 와 전사를 쓰지 않는다.
  const intent = hasMaterial ? null : intentOf(text);
  step(job, "reading", intent ? "명령을 실행합니다" : hasMaterial ? "자료를 읽는 중입니다" : "회의 전사를 읽는 중입니다");
  await mustCli(["start", meetingId]);
  // finish 뒤에도 창이 열리게 시안 서버를 다시 확인한다(살아 있으면 재사용).
  const served = await cli(["serve"]);
  if (served.code !== 0) log("시안 서버를 켜지 못함");
  if (hasMaterial) return runMaterial(job, { meetingId, text, untilMs, images, notes });
  const fetchDmes = !intent && dmesOf(text);
  if (fetchDmes) return runDmes(job, { meetingId, text, untilMs }, fetchDmes);
  if (intent?.type === "ask") return { type: "message", text: "몇 번 버전인지 못 알아들었습니다. \"버전 2로 돌려 줘\"처럼 번호를 다시 말해 주세요." };
  if (intent?.type === "confirm") return { type: "message", text: "고객 화면에 띄우려면 '고객 화면에 띄워줘'라고 하거나 아래 버튼을 누르세요." };
  if (intent?.type === "publish") {
    const version = await publishNow(meetingId, intent.version);
    return { type: "message", text: `버전 ${eul(version)} 고객 화면에 띄웠습니다.` };
  }
  if (intent?.type === "revert") {
    const version = await revertTo(meetingId, intent.version);
    return { type: "message", text: `버전 ${ro(version)} 돌렸습니다. 고객 화면은 그대로입니다. 띄우려면 "고객 화면에 띄워줘"라고 해 주세요.` };
  }

  const have = new Set(currentSpec(sessionOf(meetingId))?.devices?.map((d) => d.id));
  const convert = convertOf(text);
  if (convert && currentSpec(sessionOf(meetingId))?.grids.length) {
    const next = devicesOf(text).find((kind) => kind !== convert && !have.has(kind));
    return runDevice(job, { meetingId, text, untilMs }, convert, { convert: true, next });
  }
  const [device, next] = devicesOf(text).filter((kind) => !have.has(kind));
  if (device) return runDevice(job, { meetingId, text, untilMs }, device, { next });
  // 이미 있는 화면을 "만들어줘"라고만 하면 바꾸지 않는다. "새로·다시"라고 하면 새로 만든다.
  const redo = redoOf(text);
  if (redo && have.has(redo.kind)) {
    if (redo.again) return runDevice(job, { meetingId, text, untilMs }, redo.kind, {});
    const name = redo.kind === "kiosk" ? "터치" : "휴대폰";
    return { type: "message", text: `${name} 화면이 이미 있습니다. 고칠 것을 말하거나, 새로 만들려면 '${name} 화면을 새로 만들어줘'라고 해 주세요.` };
  }

  // 2. 읽기. 회의 서버가 안 돼도 진행자의 직접 지시는 만들 수 있다.
  // 아직 없는 기기 이야기면 읽은 발화까지 준다(만들기 판별이 놓쳐도 빈손으로 답하지 않게).
  const mentioned = mentionsDevice(text);
  // PC 화면이 아직 없는 시안(휴대폰·터치만)에 PC 를 더할 때도 읽은 발화가 필요하다.
  const shown = currentSpec(sessionOf(meetingId));
  const addsPc = shown?.devices && !shown.grids.length && wantsPc(text);
  const again = (mentioned && !have.has(mentioned)) || addsPc ? ["--all"] : [];
  const pulled = await cli(["pull", ...again, ...(untilMs === undefined ? [] : ["--until-ms", String(untilMs)])]);
  const lines = pulled.code === 0 ? pulled.out.split("\n").filter((l) => lineRe.test(l)) : [];
  const session = sessionOf(meetingId);

  // 새 발화도 고칠 내용도 없으면 AI 에게 물을 것이 없다.
  if (pulled.code === 0 && !lines.length && session.current !== null && isVague(text)) {
    return { type: "message", text: "지난번 이후 새로 나온 얘기가 없습니다. 고칠 것을 직접 말해 주세요(예: 차량유형 열은 빼 줘)." };
  }

  // 3. AI 1회
  step(job, "finding", lines.length ? `새 발화 ${lines.length}건에서 요구를 찾는 중입니다` : "지시를 읽는 중입니다");
  const first = session.current === null;
  // 구체적인 지시로 보이면 빠른 모델, 후보를 찾아야 하면 꼼꼼한 모델
  const request = {
    model: looksDirect(text) ? buildModel() : findModel(),
    system: commandPrompt(),
    schema: COMMAND_SCHEMA,
    input: promptInput({
      screen: currentSpec(session) ?? baseSpec(),
      "screen-state": first ? "아직 화면이 없다. <screen> 은 바탕 후보(dispatch-inquiry)다." : "지금 화면",
      requests: requestsOf(session).map(({ id, title, status }) => `${id} ${status} ${title}`).join("\n"),
      transcript: fence(lines.join("\n") || "(새 발화 없음)"),
      host: fence(text),
    }),
  };
  const answer = await askClaude(request);

  if (answer.mode === "direct" && answer.direct?.ops?.length) {
    step(job, "building", "지시한 대로 만드는 중입니다");
    const before = snapshot(meetingId);
    let direct = answer.direct;
    const output = await buildWithRetry(["build", "-", "--keep-pending"], async (error, previous) => {
      if (error) {
        const again = await askClaude({ ...request, input: `${request.input}\n${promptInput({ previous, error })}` });
        if (!again.direct?.ops?.length) throw new JobError(`시안을 만들지 못했습니다. ${cut(error, 400)}`);
        direct = again.direct;
      }
      const base = first ? (direct.ops[0]?.op === "newScreen" ? "new" : BASE) : undefined;
      return {
        answer: direct,
        input: {
          ...(base ? { base } : {}),
          instruction: cut(text, 500),
          requests: [{ title: cut(direct.title || text, 60), origin: "host", status: "applied", note: memo(direct.note), ops: direct.ops, ...replacer(session)(direct.replaces) }],
        },
      };
    });
    return builtResult(job, meetingId, before, output);
  }

  if (pulled.code !== 0) throw new JobError(pulled.err);
  const known = session.lastPull ?? {};
  const valid = (ids) => (Array.isArray(ids) ? ids.filter((id) => Object.hasOwn(known, id)) : []);
  const candidates = (answer.mode === "candidates" ? (answer.candidates ?? []) : [])
    // "(미정)" 은 tentative 로 알리므로 제목에서 뗀다.
    .map((c) => ({ ...c, tentative: c.tentative === true || /\(\s*미정\s*\)\s*$/.test(c.title), title: String(c.title ?? "").replace(/\s*\(\s*미정\s*\)\s*$/, "") }))
    .map((c) => ({ title: cut(c.title, 60), detail: cut(c.detail, 200), tentative: c.tentative, sourceIds: valid(c.sourceIds), replaces: c.replaces, fits: c.fits !== false, where: ["phone", "kiosk"].includes(c.where) ? c.where : "pc" }))
    .filter((c) => c.title && c.sourceIds.length)
    .slice(0, 8)
    .map((c, i) => ({ key: `c${i + 1}`, ...c }));
  if (!candidates.length) return { type: "message", text: cut(answer.message, 300) || "새로 나온 화면 요구가 없습니다" };

  // 어느 화면부터 만들지는 screens 가 묻는다.
  const questions = (answer.questions ?? [])
    .filter((q) => q.question && q.options?.length >= 2 && !/(어느|어떤|무슨)\s*화면|화면\s*(부터|을\s*먼저)/.test(q.question))
    .slice(0, 1)
    .map((q) => ({
      id: "q1",
      question: cut(q.question, 200),
      options: q.options.slice(0, 3).map((label, i) => ({ value: "abc"[i], label: cut(label, 80) })),
      sourceIds: valid(q.sourceIds),
    }));
  let screens = [];
  let newTitle = "";
  if (first) {
    const recommended = answer.screen?.recommended === "new" ? "new" : BASE;
    newTitle = cut(answer.screen?.newTitle, 30).replace(/\s*\(?새\s*화면\)?\s*$/, "") || `${cut(candidates[0].title, 20)} 화면`;
    screens = [
      { value: "new", label: `${newTitle} (새 화면)`, description: cut(answer.screen?.newDescription, 120) || "회의 내용으로 새 화면을 만듭니다" },
      { value: BASE, label: "배차정보 조회 고치기", description: cut(answer.screen?.baseDescription, 120) || "현행 배차정보 조회 화면에서 시작합니다" },
    ].map((s) => ({ ...s, recommended: s.value === recommended }));
    screens.sort((a, b) => Number(b.recommended) - Number(a.recommended));
  }
  const id = randomUUID();
  proposals.set(meetingId, { id, text: cut(text, 200), candidates, questions, first, newTitle, pulled: JSON.stringify(known) });
  let recommended = 0;
  return {
    type: "proposal",
    proposal: {
      id,
      freshCount: lines.length,
      screens,
      candidates: candidates.map(({ sourceIds, replaces: _, fits, ...c }) => ({
        ...c,
        detail: fits || c.detail.includes("다른 화면") ? c.detail : cut(`다른 화면 · ${c.detail}`, 200),
        times: sourceIds.map((s) => known[s].t).filter((t) => t !== null).sort((a, b) => a - b),
        recommended: fits && !c.tentative && ++recommended <= 4,
      })),
      questions: questions.map(({ sourceIds: _, ...q }) => q),
    },
  };
}

async function runBuild(job, { meetingId, screen, selected, answers }, proposal) {
  step(job, "building", `고른 ${selected.length}건을 만드는 중입니다`);
  await mustCli(["start", meetingId]);
  const session = sessionOf(meetingId);
  const first = session.current === null;
  const chosen = proposal.candidates.filter((c) => selected.includes(c.key));
  const left = proposal.candidates.filter((c) => !selected.includes(c.key));
  const answered = proposal.questions.map((q) => ({ q, option: q.options.find((o) => o.value === answers[q.id]) }));
  const parts = [
    proposal.text,
    chosen.length && `반영: ${chosen.map((c) => c.title).join(", ")}`,
    left.length && `뺌: ${left.map((c) => c.title).join(", ")}`,
    ...answered.filter((a) => a.option).map((a) => `${a.q.question} → ${a.option.label}`),
  ];
  const instruction = cut(parts.filter(Boolean).join(" / "), 500);
  const source = (ids) => (ids.length ? { sourceIds: ids } : { origin: "host" });
  const rest = [
    ...left.map((c) => ({ title: c.title, status: "skipped", ...source(c.sourceIds) })),
    ...answered.filter((a) => !a.option).map((a) => ({ ...asQuestion(a.q.question), status: "question", ...source(a.q.sourceIds) })),
  ];
  const base = first ? (screen === "new" ? "new" : BASE) : undefined;
  const before = snapshot(meetingId);
  // 후보를 만든 뒤 다시 pull 했으면, 그 사이의 발화는 아직 안 본 것으로 남긴다.
  const keep = JSON.stringify(session.lastPull ?? {}) === proposal.pulled ? [] : ["--keep-pending"];

  const output = await buildWithRetry(["build", "-", ...keep], async (error, previous) => {
    let items = [];
    let asked = [];
    if (chosen.length) {
      const answer = await askClaude({
        model: buildModel(),
        system: buildPrompt(),
        schema: BUILD_SCHEMA,
        input: promptInput({
          start: base ?? "지금 화면",
          screen: currentSpec(session) ?? (base === "new" ? "" : baseSpec()),
          selected: chosen.map(({ key, title, detail, tentative, where, replaces }) => ({ key, title, detail, where, tentative, replaces })),
          "new-title": base === "new" ? proposal.newTitle : "",
          answers: answered.filter((a) => a.option).map((a) => ({ question: a.q.question, answer: a.option.label })),
          host: fence(proposal.text),
          previous,
          error,
        }),
      });
      items = Array.isArray(answer.items) ? answer.items.filter(isObj) : [];
      asked = Array.isArray(answer.questions) ? answer.questions.filter((q) => isObj(q) && cut(q.question, 100)) : [];
    }
    const replace = replacer(session);
    const built = chosen.map((c) => {
      const item = items.find((i) => i.key === c.key);
      const list = Array.isArray(item?.ops) ? item.ops : [];
      return list.length
        ? { title: c.title, status: "applied", note: memo(item.note), ops: list, ...source(c.sourceIds), ...replace(c.replaces) }
        : { title: c.title, status: "question", note: cut(item?.note, 200) || "어떻게 보일지 더 정해야 합니다", ...source(c.sourceIds) };
    });
    // 새 화면은 newScreen 이 맨 앞이어야 한다.
    const newFirst = (r) => Number(r.ops?.[0]?.op === "newScreen");
    built.sort((a, b) => newFirst(b) - newFirst(a));
    // 고객에게 물을 것(question 요구)은 2개까지: 못 만든 후보 → 답 없는 질문 → AI 가 더 물은 것
    const extra = asked.map((q) => ({
      ...asQuestion(q.question, q.title), status: "question",
      ...source(chosen.find((c) => c.key === q.key)?.sourceIds ?? []),
    }));
    let room = 2;
    const requests = [...built, ...rest, ...extra].flatMap((r) => {
      if (r.status !== "question" || room-- > 0) return [r];
      if (!chosen.some((c) => c.title === r.title)) return [];
      const { note: _, ...left } = r;
      return [{ ...left, status: "skipped" }];
    });
    return { answer: { items, questions: asked }, input: { ...(base ? { base } : {}), instruction, requests } };
  });
  proposals.delete(meetingId);
  return builtResult(job, meetingId, before, output);
}

/* ---------- HTTP ---------- */

const meetingOf = (value) => {
  const id = String(value ?? "");
  if (!/^\d{1,12}$/.test(id)) throw new HttpError(400, "meetingId 는 숫자여야 합니다.");
  return id;
};

function readBody(req, limit = BODY_LIMIT) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size <= limit) chunks.push(chunk);
    });
    req.on("error", reject);
    req.on("end", () => {
      if (size > limit) return reject(new HttpError(413, `본문은 ${limit === BODY_LIMIT ? "64KB" : "20MB"} 이하여야 합니다.`));
      try {
        const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
        if (!isObj(body)) throw new Error();
        resolve(body);
      } catch {
        reject(new HttpError(400, "본문이 JSON 객체가 아닙니다."));
      }
    });
  });
}

const SIGNATURES = {
  "image/png": (b) => b.length >= 8 && b.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex")),
  "image/jpeg": (b) => b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  "image/webp": (b) => b.length >= 12 && b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP",
};

/** images·notes 검사(image-api.md). 형식 오류 400, 크기 초과 413. 그림은 선언한 type 과 앞 바이트가 맞아야 한다. */
function materialOf({ images = [], notes = [] }) {
  if (!Array.isArray(images)) throw new HttpError(400, "images 는 배열이어야 합니다.");
  if (!Array.isArray(notes)) throw new HttpError(400, "notes 는 배열이어야 합니다.");
  if (images.length > MAX_IMAGES) throw new HttpError(400, `그림은 ${MAX_IMAGES}장까지 넣을 수 있습니다.`);
  if (notes.length > MAX_NOTES) throw new HttpError(400, `글 자료는 ${MAX_NOTES}개까지 넣을 수 있습니다.`);
  const checkedImages = images.map((image, i) => {
    const at = `그림 ${i + 1}`;
    if (!isObj(image) || !Object.hasOwn(SIGNATURES, image.type)) throw new HttpError(400, `${at}: type 은 image/png·image/jpeg·image/webp 중 하나여야 합니다.`);
    if (typeof image.data !== "string" || !image.data) throw new HttpError(400, `${at}: data 는 base64 글자여야 합니다.`);
    if ((image.data.length * 3) / 4 - 3 > MAX_IMAGE_BYTES) throw new HttpError(413, `${at}: 한 장은 4MB 이하여야 합니다.`);
    if (image.data.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(image.data)) throw new HttpError(400, `${at}: data 가 올바른 base64 가 아닙니다.`);
    const bytes = Buffer.from(image.data, "base64");
    if (bytes.length > MAX_IMAGE_BYTES) throw new HttpError(413, `${at}: 한 장은 4MB 이하여야 합니다.`);
    if (!SIGNATURES[image.type](bytes)) throw new HttpError(400, `${at}: 내용이 ${image.type} 그림이 아닙니다.`);
    return { type: image.type, data: image.data };
  });
  const checkedNotes = notes.map((note, i) => {
    const at = `글 자료 ${i + 1}`;
    if (!isObj(note) || typeof note.text !== "string" || !note.text.trim() || (note.name !== undefined && typeof note.name !== "string")) {
      throw new HttpError(400, `${at}: name(글)과 text(비어 있지 않은 글)가 필요합니다.`);
    }
    if ([...note.text].length > MAX_NOTE_CHARS) throw new HttpError(413, `${at}: 하나는 ${MAX_NOTE_CHARS.toLocaleString("en-US")}자 이하여야 합니다.`);
    return { name: cut(note.name, 100) || `자료 ${i + 1}`, text: note.text };
  });
  return { images: checkedImages, notes: checkedNotes };
}

async function exclusive(work) {
  if (running) throw new HttpError(409, "이미 다른 작업을 하는 중입니다. 끝난 뒤 다시 보내세요.");
  running = "direct";
  try {
    await work();
  } catch (e) {
    if (e instanceof JobError) throw new HttpError(400, cut(e.message, 300));
    throw e;
  } finally {
    running = null;
  }
}

async function route(req, url) {
  const jobId = () => (running === "direct" ? null : running);
  if (req.method === "GET") {
    if (url.pathname === "/status") return [200, statusOf(meetingOf(url.searchParams.get("meetingId")), jobId())];
    const id = url.pathname.match(/^\/jobs\/([\w-]+)$/)?.[1];
    if (id) {
      const job = jobs.get(id);
      if (!job) throw new HttpError(404, "그런 작업이 없습니다.");
      const { started: _, ...view } = job;
      return [200, view];
    }
    throw new HttpError(404, "없는 주소입니다.");
  }
  if (req.method !== "POST") throw new HttpError(405, "지원하지 않는 요청입니다.");
  if ((req.headers["content-type"] ?? "").split(";")[0].trim().toLowerCase() !== "application/json") {
    throw new HttpError(415, "application/json 만 받습니다.");
  }
  const body = await readBody(req, url.pathname === "/command" ? COMMAND_BODY_LIMIT : BODY_LIMIT);
  const meetingId = meetingOf(body.meetingId);

  if (url.pathname === "/command") {
    const { text = "", untilMs } = body;
    const { images, notes } = materialOf(body);
    const hasMaterial = images.length > 0 || notes.length > 0;
    if (typeof text !== "string" || (!hasMaterial && !text.trim()) || [...text].length > 2000) {
      throw new HttpError(400, hasMaterial ? "text 는 2000자 이하여야 합니다." : "text 는 1~2000자여야 합니다.");
    }
    if (untilMs !== undefined && untilMs !== null && !(Number.isFinite(untilMs) && untilMs >= 0)) throw new HttpError(400, "untilMs 는 0 이상의 숫자여야 합니다.");
    const job = startJob((j) => runCommand(j, { meetingId, text: text.trim(), untilMs: untilMs ?? undefined, images, notes }));
    return [202, { jobId: job.id }];
  }
  if (url.pathname === "/build") {
    const { proposalId, screen, selected, answers = {} } = body;
    const proposal = proposals.get(meetingId);
    if (!proposal || proposal.id !== proposalId) throw new HttpError(404, "그 후보 목록이 없습니다. 다시 찾아 주세요.");
    const keys = proposal.candidates.map((c) => c.key);
    if (!Array.isArray(selected) || !selected.every((k) => keys.includes(k))) throw new HttpError(400, "selected 는 후보 key 배열이어야 합니다.");
    if (!isObj(answers)) throw new HttpError(400, "answers 는 객체여야 합니다.");
    if (proposal.first && !["new", BASE].includes(screen)) throw new HttpError(400, "어느 화면에서 시작할지(screen) 골라 주세요.");
    const job = startJob((j) => runBuild(j, { meetingId, screen, selected, answers }, proposal));
    return [202, { jobId: job.id }];
  }
  if (url.pathname === "/publish" || url.pathname === "/revert") {
    const revert = url.pathname === "/revert";
    if (revert && !Number.isInteger(body.version)) throw new HttpError(400, "version 은 정수여야 합니다.");
    await exclusive(async () => {
      await mustCli(["start", meetingId]);
      if (revert) await revertTo(meetingId, body.version);
      else await publishNow(meetingId, null);
    });
    return [200, statusOf(meetingId, null)];
  }
  throw new HttpError(404, "없는 주소입니다.");
}

const server = http.createServer(async (req, res) => {
  const origin = req.headers.origin;
  const allowed = HOSTS.has(req.headers.host) && ORIGINS.has(origin);
  const headers = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", Vary: "Origin" };
  if (allowed) headers["Access-Control-Allow-Origin"] = origin;
  const send = (status, body) => {
    res.writeHead(status, headers);
    res.end(body === null ? undefined : JSON.stringify(body));
  };
  try {
    if (!allowed) return send(403, { error: "허용되지 않은 곳에서 온 요청입니다." });
    if (req.method === "OPTIONS") {
      Object.assign(headers, {
        "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type",
        "Access-Control-Allow-Private-Network": "true",
        "Access-Control-Max-Age": "600",
      });
      return send(204, null);
    }
    const [status, body] = await route(req, new URL(req.url, `http://127.0.0.1:${PORT}`));
    send(status, body);
  } catch (e) {
    if (!(e instanceof HttpError)) log(`요청 처리 오류 ${e.name}`);
    send(e instanceof HttpError ? e.status : 500, { error: e instanceof HttpError ? e.message : "실행기 내부 오류가 났습니다." });
  }
});

// 쉬는 연결을 서버가 먼저 닫는 순간과 클라이언트의 재사용이 겹쳐 ECONNRESET 이 나지 않게 넉넉히 둔다(기본 5초). 환경변수는 시험용.
server.keepAliveTimeout = Number(process.env.DMES_MOCKUP_KEEPALIVE_MS || 65000);
server.headersTimeout = server.keepAliveTimeout + 5000;

server.on("error", (e) => {
  process.stderr.write(e.code === "EADDRINUSE" ? `포트 ${PORT} 를 다른 프로그램이 쓰고 있습니다.\n` : `${e.message}\n`);
  process.exit(1);
});
server.listen(PORT, "127.0.0.1", async () => {
  log(`실행기 http://127.0.0.1:${PORT}`);
  const served = await cli(["serve"]);
  log(served.code === 0 ? `시안 서버 http://127.0.0.1:${VIEW_PORT}` : `시안 서버를 켜지 못했습니다: ${served.err}`);
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    server.closeAllConnections();
    closeDmes().finally(() => process.exit(0));
  });
}
