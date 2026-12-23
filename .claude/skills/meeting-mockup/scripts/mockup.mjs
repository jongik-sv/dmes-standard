#!/usr/bin/env node
// 회의 시안 CLI — references/spec-format.md 가 정본. Node 내장 모듈만 쓴다.
// start <회의번호> | pull [--last 분] [--all] [--until-ms N] [--confirm-empty] | build <파일|-> [--keep-pending] | publish | revert <N> | status | serve [--open] | save | finish [--no-save]
import { spawn, spawnSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { eul } from "./josa.mjs";
import { clock, instructionOf, recordMarkdown, timeOfDay } from "./record.mjs";
import { applySteps, diffSpecs, isObj, validateSpec } from "./spec.mjs";

const SKILL_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const APP_DIR = path.resolve(SKILL_DIR, "../../..", "src/frontend/m-design-dummy");
const SCREENS_DIR = path.join(SKILL_DIR, "screens");
const HOME = path.resolve(process.env.DMES_MOCKUP_HOME || path.join(os.homedir(), ".dmes-mockup"));
const API_SCRIPT = process.env.DDOBAK_API_SCRIPT || path.join(os.homedir(), ".claude/skills/ddobak-meetings/scripts/ddobak_api.py");
const PORT = Number(process.env.DMES_MOCKUP_PORT || 5185);
const HOST_URL = `http://127.0.0.1:${PORT}/?view=host`;
const CUSTOMER_URL = `http://127.0.0.1:${PORT}/?view=customer`;
const STATUSES = ["applied", "question", "skipped"];
const ORIGINS = ["meeting", "host"];

class Stop extends Error {}
const stop = (message) => {
  throw new Stop(message);
};
const say = (line = "") => process.stdout.write(`${line}\n`);

/* ---------- 파일 ---------- */

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  fs.chmodSync(dir, 0o700);
}
const file = (...parts) => path.join(HOME, ...parts);
const sessionFile = (id) => file("sessions", id, "session.json");
const viewFile = (name) => file("view", name);

function readJson(target) {
  try {
    return JSON.parse(fs.readFileSync(target, "utf8"));
  } catch (e) {
    if (e.code === "ENOENT") return null;
    return stop(`파일을 읽지 못했습니다: ${target} (${e.message})`);
  }
}

/** 임시 파일에 쓴 뒤 rename — view/ 감시자가 반쯤 쓴 파일을 보지 않게 임시 파일은 view/ 밖에 둔다. */
function writeJson(target, data) {
  ensureDir(HOME);
  ensureDir(file("tmp"));
  const dir = path.dirname(target);
  for (let d = dir; d.startsWith(HOME) && d !== HOME; d = path.dirname(d)) ensureDir(d);
  const tmp = file("tmp", randomUUID());
  fs.writeFileSync(tmp, `${JSON.stringify(data, null, 1)}\n`, { mode: 0o600 });
  fs.chmodSync(tmp, 0o600);
  fs.renameSync(tmp, target);
}

const remove = (target) => fs.rmSync(target, { force: true });

/** view/ 폴더는 남기고(감시 대상) 안의 파일만 지운다. */
function clearView() {
  ensureDir(HOME);
  ensureDir(file("view"));
  for (const name of fs.readdirSync(file("view"))) fs.rmSync(file("view", name), { recursive: true, force: true });
}

/* ---------- 회의 작업 ---------- */

const newSession = (meetingId) => ({
  meetingId,
  base: null,
  versions: {}, // { "0": { parent, spec, changed, requests: [{ id, status }] } }
  current: null,
  draft: [], // 버전이 아직 없을 때(새 화면, 질문만)의 요구 목록
  nextVersion: 1,
  nextRequest: 1,
  // id → { title, note, origin, source, sources: { 발화 id: { h, t } }, build, ops } — 제목·메모·ops 는 여기 한 곳에만
  requests: {},
  builds: {}, // "B1" → { instruction, doc? }
  pendingBuilds: [], // 버전을 만들지 않은 build (다음 버전이 가져간다)
  nextBuild: 1,
  lastPull: null, // 마지막 pull 의 { 발화 id: { h: 본문 해시, t: 시작 ms } }
  processed: {}, // 마지막으로 성공한 build 가 처리한 것(같은 모양)
});

function loadSession() {
  const current = readJson(file("current.json"));
  if (!current?.meetingId) stop("진행 중인 회의가 없습니다. 먼저 start <회의번호> 를 실행하세요.");
  return readJson(sessionFile(current.meetingId)) ?? newSession(current.meetingId);
}
const saveSession = (session) => writeJson(sessionFile(session.meetingId), session);

const currentVersion = (session) => (session.current === null ? null : session.versions[session.current]);
const currentList = (session) => currentVersion(session)?.requests ?? session.draft;
const joinRequests = (session, entries) =>
  entries.map(({ id, status }) => {
    const r = session.requests[id];
    return { id, title: r.title, status, source: r.source, note: r.note };
  });

const publishedVersion = () => readJson(viewFile("customer.json"))?.version ?? null;

function writeHost(session) {
  const version = currentVersion(session);
  if (!version) return remove(viewFile("host.json"));
  writeJson(viewFile("host.json"), {
    version: session.current,
    spec: version.spec,
    changed: version.changed,
    requests: joinRequests(session, version.requests),
    publishedVersion: publishedVersion(),
    updatedAt: new Date().toISOString(),
  });
}

/* ---------- 명령 ---------- */

function start(args) {
  const id = String(args[0] ?? "").replace(/^#/, "");
  if (!/^\d+$/.test(id)) stop("회의번호는 숫자여야 합니다. 예: start 171");
  const previousId = readJson(file("current.json"))?.meetingId ?? null;
  if (previousId !== id) clearView(); // 앞 회의의 시안이 고객 창에 남지 않게 먼저 비운다
  const existing = readJson(sessionFile(id));
  const session = existing ?? newSession(id);
  saveSession(session);
  writeJson(file("current.json"), { meetingId: id });
  ensureDir(file("view"));
  writeHost(session);
  if (!existing) say(`회의 ${id} 시작. 다음: pull`);
  else {
    say(`회의 ${id} 이어서 진행. 현재 버전 ${session.current ?? "없음"}, 요구 ${currentList(session).length}건.`);
    if (publishedVersion() === null && session.current !== null) say("고객 화면은 비어 있습니다. 보여 주려면 publish 하세요.");
  }
}

function fetchTranscripts(meetingId) {
  const result = spawnSync("python3", [API_SCRIPT, "transcript", meetingId, "--json"], {
    encoding: "utf8",
    maxBuffer: 256 * 1024 * 1024,
    timeout: Number(process.env.DMES_MOCKUP_API_TIMEOUT_MS || 60000),
  });
  const failed = (reason) => stop(`회의 ${meetingId} 의 전사를 받지 못했습니다. 상태는 바꾸지 않았습니다.\n이유: ${reason}`);
  if (result.error?.code === "ETIMEDOUT") failed("회의 서버에 연결 불가(응답 시간 초과)");
  if (result.error) failed(`전사 API 스크립트를 실행하지 못했습니다(${result.error.message})`);
  if (result.status !== 0) {
    const raw = (result.stderr || result.stdout || "").trim().split("\n").slice(-5).join("\n").replace(/^오류:\s*/, "");
    let hint = "";
    if (/refused|timed out|Errno|unreachable|connection_error|certificate/i.test(raw)) hint = "회의 서버에 연결 불가 — ";
    else if (/401|unauthor|invalid.?token|인증|토큰/i.test(raw)) hint = "인증 실패(토큰 확인) — ";
    else if (/404|not.?found|찾을 수 없/i.test(raw)) hint = "회의를 찾을 수 없음(회의번호 확인) — ";
    failed(`${hint}${raw || `종료 코드 ${result.status}`}`);
  }
  let data;
  try {
    data = JSON.parse(result.stdout);
  } catch {
    failed("응답이 JSON 이 아닙니다");
  }
  const items = data?.transcripts;
  if (!Array.isArray(items) || !items.every((t) => isObj(t) && Number.isInteger(t.id))) failed("응답에 transcripts 배열(발화 id 포함)이 없습니다");
  return items;
}

const hash = (content) => createHash("sha256").update(String(content ?? "")).digest("hex").slice(0, 32);

/** 근거 발화가 바뀌거나 사라진 요구를 표시한다. removed 는 되돌리지 않고 제목·메모를 지운다. */
function markSources(session, hashes) {
  let erased = false;
  for (const request of Object.values(session.requests)) {
    if (request.source === "removed") continue;
    const sources = Object.entries(request.sources);
    if (!sources.length) continue;
    if (sources.some(([id]) => !Object.hasOwn(hashes, id))) {
      Object.assign(request, { source: "removed", title: "", note: "", sources: {}, ops: [] });
      session.builds[request.build].instruction = "";
      erased = true;
    } else {
      // 해시가 null 이면(finish 로 지움) 사라짐만 알 수 있으므로 이전 표시를 유지한다.
      const known = sources.filter(([, s]) => s.h !== null);
      if (known.length) request.source = known.some(([id, s]) => hashes[id].h !== s.h) ? "changed" : "ok";
    }
  }
  // 올리려고 만들어 둔 파일에도 지운 내용이 남아 있을 수 있다(save 가 다시 만든다).
  if (erased) fs.rmSync(recordDir(session), { recursive: true, force: true });
}

const snapshotOf = (items) => Object.fromEntries(items.map((t) => [t.id, { h: hash(t.content), t: t.started_at_ms ?? null }]));

function pull(args) {
  let last = null;
  let all = false;
  let confirmEmpty = false;
  let until = null;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--all") all = true;
    else if (args[i] === "--confirm-empty") confirmEmpty = true;
    else if (args[i] === "--until-ms") {
      until = Number(args[++i]);
      if (!(until >= 0)) stop("--until-ms 뒤에는 시각(ms)이 필요합니다. 예: pull --until-ms 600000");
    } else if (args[i] === "--last") {
      last = Number(args[++i]);
      if (!(last > 0)) stop("--last 뒤에는 분(0 보다 큰 수)이 필요합니다. 예: pull --last 10");
    } else stop(`알 수 없는 옵션 ${args[i]}. 가능: --last 분, --all, --until-ms N, --confirm-empty`);
  }
  const session = loadSession();
  const items = fetchTranscripts(session.meetingId);
  const hadBefore = Object.keys(session.lastPull ?? {}).length || Object.keys(session.processed).length
    || Object.values(session.requests).some((r) => Object.keys(r.sources).length);
  if (!items.length && hadBefore && !confirmEmpty) {
    stop("경고: 전사가 비어 있습니다. 이전에는 발화가 있었으므로 상태를 그대로 둡니다.\n정말 모두 지운 것이면 pull --confirm-empty 를 실행하세요.");
  }

  items.sort((a, b) => (a.started_at_ms ?? 0) - (b.started_at_ms ?? 0) || a.id - b.id);
  // 근거 비교는 전체로, 보여 주고 처리하는 것은 그 시각까지만(지난 회의를 회의 중처럼 시험할 때)
  const every = snapshotOf(items);
  const visible = until === null ? items : items.filter((t) => (t.started_at_ms ?? 0) <= until);
  const hashes = until === null ? every : snapshotOf(visible);
  const before = session.processed;
  const fresh = visible.filter((t) => all || before[t.id]?.h !== hashes[t.id].h);
  const gone = Object.keys(before).filter((id) => !Object.hasOwn(every, id));
  const latest = visible.reduce((max, t) => Math.max(max, t.started_at_ms ?? 0), 0);
  const shown = last === null ? fresh : fresh.filter((t) => (t.started_at_ms ?? latest) >= latest - last * 60000);

  session.lastPull = hashes;
  session.lastUntil = until;
  markSources(session, every);
  saveSession(session);
  writeHost(session);

  say(shown.length ? `회의 ${session.meetingId} · ${all ? "전체" : "새·수정"} 발화 ${shown.length}건` : `회의 ${session.meetingId} · 새 발화 없음`);
  for (const t of shown) {
    const edited = Object.hasOwn(before, t.id) && before[t.id].h !== hashes[t.id].h ? " (수정됨)" : "";
    say(`[${t.id}] ${clock(t.started_at_ms)} ${String(t.content ?? "").replace(/\s+/g, " ").trim()}${edited}`);
  }
  if (last !== null && fresh.length > shown.length) say(`--last ${last} 로 건너뛴 발화 ${fresh.length - shown.length}건 (build 하면 처리한 것으로 칩니다)`);
  if (gone.length) say(`사라진 발화: ${gone.join(", ")}`);

  const list = currentList(session);
  for (const { id, status } of list) {
    if (status === "superseded") continue;
    const { source, title } = session.requests[id];
    if (source === "changed") say(`안내: ${id} "${title}" 의 근거 발화가 바뀌었습니다. 다시 확인하세요.`);
    if (source === "removed") say(`안내: ${id} 의 근거 발화가 사라졌습니다(제목·메모 지움). 계속 둘지 확인하세요.`);
  }
  const published = publishedVersion();
  const onScreen = (session.versions[published]?.requests ?? [])
    .filter(({ id, status }) => (status === "applied" || status === "superseded") && session.requests[id].source === "removed")
    .map(({ id }) => id);
  if (published !== null && onScreen.length) {
    say(`경고: 고객 화면(버전 ${published})에 근거가 사라진 요구 ${onScreen.join(", ")} 가 반영되어 있습니다. 고객 화면은 자동으로 바꾸지 않습니다.`);
  }
}

const screenNames = () => fs.readdirSync(SCREENS_DIR).filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -5));

function readInput(target) {
  if (!target) stop("build <json 파일> 또는 build - (표준 입력)");
  let text;
  try {
    text = fs.readFileSync(target === "-" ? 0 : target, "utf8");
  } catch (e) {
    stop(`오류: 입력을 읽지 못했습니다(${e.message})`);
  }
  try {
    return JSON.parse(text);
  } catch (e) {
    return stop(`오류: 입력이 JSON 이 아닙니다(${e.message})`);
  }
}

/** 입력 검사(§3). 오류를 모두 모으고, 적용할 ops 를 돌려준다. */
function checkRequests(session, input, errors) {
  if (!isObj(input) || !Array.isArray(input.requests) || !input.requests.length) {
    errors.push('requests: 요구가 1개 이상 있는 배열이어야 합니다({"requests":[...]})');
    return [];
  }
  const current = currentList(session).map((e) => e.id);
  const replaced = new Set();
  const steps = [];
  input.requests.forEach((r, i) => {
    const at = `requests[${i}]`;
    if (!isObj(r)) return errors.push(`${at}: 객체여야 합니다`);
    const unknown = Object.keys(r).filter((k) => !["title", "sourceIds", "origin", "replaces", "status", "note", "ops"].includes(k));
    if (unknown.length) errors.push(`${at}: 없는 필드 ${unknown.join(", ")}. 가능: title, sourceIds, origin, replaces, status, note, ops`);
    if (typeof r.title !== "string" || !r.title.trim()) errors.push(`${at}.title: 요구 제목이 필요합니다`);
    else if ([...r.title].length > 60) errors.push(`${at}.title: 60자 이내여야 합니다(지금 ${[...r.title].length}자)`);
    if (!STATUSES.includes(r.status)) errors.push(`${at}.status: 가능한 값: ${STATUSES.join(", ")}`);
    if (r.note !== undefined && typeof r.note !== "string") errors.push(`${at}.note: 글자여야 합니다`);
    if (r.ops !== undefined && !Array.isArray(r.ops)) errors.push(`${at}.ops: 배열이어야 합니다`);
    const ops = Array.isArray(r.ops) ? r.ops : [];
    if (r.status === "applied" && !ops.length) errors.push(`${at}.ops: applied 요구는 ops 가 1개 이상 필요합니다`);
    if ((r.status === "question" || r.status === "skipped") && ops.length) errors.push(`${at}.ops: ${r.status} 요구에는 ops 를 쓰지 않습니다`);
    // 제목 자체가 질문이면 note 를 비워도 된다(같은 문장을 두 번 넣지 않는다).
    if (r.status === "question" && !(typeof r.note === "string" && r.note.trim()) && !/[?？]$/.test(String(r.title ?? "").trim())) {
      errors.push(`${at}.note: question 요구는 질문(note)이 필요합니다`);
    }

    const origin = r.origin ?? "meeting";
    if (!ORIGINS.includes(origin)) errors.push(`${at}.origin: 가능한 값: ${ORIGINS.join(", ")}`);
    const ids = r.sourceIds ?? [];
    if (!Array.isArray(ids)) errors.push(`${at}.sourceIds: 배열이어야 합니다`);
    else if (!ids.length) {
      if (origin !== "host") errors.push(`${at}.sourceIds: 근거 발화 id 가 1개 이상 필요합니다(진행자가 직접 말한 요구면 origin "host")`);
    } else if (!session.lastPull) errors.push(`${at}.sourceIds: 아직 pull 하지 않았습니다. 먼저 pull 하세요`);
    else {
      const bad = ids.filter((id) => !Number.isInteger(id) || !Object.hasOwn(session.lastPull, id));
      if (bad.length) errors.push(`${at}.sourceIds: 마지막 pull 에 없는 발화 id ${bad.join(", ")} (pull --all 로 id 를 확인하세요)`);
    }

    if (r.replaces !== undefined && r.replaces !== null) {
      if (!current.includes(r.replaces)) errors.push(`${at}.replaces: 요구 '${r.replaces}' 가 없습니다. 가능한 요구 id: ${current.join(", ") || "(없음)"}`);
      else if (replaced.has(r.replaces)) errors.push(`${at}.replaces: '${r.replaces}' 를 두 번 대체합니다`);
      replaced.add(r.replaces);
    }
    if (r.status === "applied") ops.forEach((op, j) => steps.push({ op, path: `${at}.ops[${j}]` }));
  });
  return steps;
}

function loadBase(name, errors) {
  const names = screenNames();
  if (!names.includes(name)) {
    errors.push(`base: 첫 build 에는 바탕 화면이 필요합니다. 가능한 값: ${[...names, "new"].join(", ")}`);
    return null;
  }
  const spec = readJson(path.join(SCREENS_DIR, `${name}.json`));
  for (const message of validateSpec(spec)) errors.push(`base(${name}): ${message}`);
  return spec;
}

function build(args) {
  const keepPending = args.includes("--keep-pending");
  const [target, ...rest] = args.filter((a) => a !== "--keep-pending");
  if (rest.length) stop(`알 수 없는 옵션 ${rest.join(" ")}. 가능: --keep-pending`);
  const session = loadSession();
  const input = readInput(target);
  const errors = [];
  const instruction = typeof input?.instruction === "string" ? input.instruction.trim() : "";
  if (!instruction) errors.push("instruction: 진행자가 한 말과 고른 답이 필요합니다(500자 이내)");
  else if ([...instruction].length > 500) errors.push(`instruction: 500자 이내여야 합니다(지금 ${[...instruction].length}자)`);
  const steps = checkRequests(session, input, errors);
  const first = session.current === null;
  // 자료(그림·글)로 PC 화면을 통째로 바꿀 때만 runner 가 true 로 보낸다. 앞 버전은 그대로 남는다.
  const replaceScreen = input?.replaceScreen === true;
  if (input?.replaceScreen !== undefined && (typeof input.replaceScreen !== "boolean" || (replaceScreen && first))) {
    errors.push("replaceScreen: 이미 화면이 있을 때만 true 를 씁니다");
  }

  let base = null;
  if (first) {
    if (input?.base !== "new") base = loadBase(input?.base, errors);
  } else if (input?.base !== undefined && input.base !== session.base) {
    errors.push(`base: 첫 build 에만 씁니다(지금 바탕: ${session.base}). 빼고 다시 보내세요`);
  }
  const isNew = first && input?.base === "new";
  const parent = first ? base : currentVersion(session).spec;
  let result = { spec: parent, errors: [], touched: new Set() };
  if (steps.length && (parent || isNew)) result = applySteps(parent, steps, isNew, replaceScreen && !first);
  errors.push(...result.errors);
  if (errors.length) stop(errors.map((e) => `오류: ${e}`).join("\n"));

  // 화면을 통째로 바꾸면 앞 화면의 요구는 새 화면의 "이미 반영한 요구"가 아니다(앞 버전에는 남는다).
  const swapped = replaceScreen && !first && steps.length > 0;
  const list = swapped ? [] : currentList(session).map((e) => ({ ...e }));
  const buildId = `B${session.nextBuild++}`;
  session.builds[buildId] = { instruction };
  const added = input.requests.map((r) => {
    const id = `R${session.nextRequest++}`;
    session.requests[id] = {
      title: r.title.trim(),
      note: r.note ?? "",
      origin: r.origin ?? "meeting",
      source: "ok",
      sources: Object.fromEntries((r.sourceIds ?? []).map((s) => [s, session.lastPull[s]])),
      build: buildId,
      ops: r.status === "applied" ? r.ops : [],
    };
    const old = list.find((e) => e.id === r.replaces);
    if (old) old.status = "superseded";
    list.push({ id, status: r.status });
    return `${id}(${r.status}${old ? `, ${old.id} 대체` : ""})`;
  });

  if (first && input.base !== "new") {
    session.base = input.base;
    session.versions["0"] = { parent: null, spec: base, changed: [], requests: [], builds: [], publishedAt: [] };
    session.current = 0;
  }
  let diff = null;
  if (steps.length) {
    const number = session.nextVersion++;
    const from = session.current;
    diff = swapped ? { changed: [], removed: [] } : diffSpecs(currentVersion(session)?.spec ?? null, result.spec, result.touched);
    session.versions[number] = {
      parent: from, spec: result.spec, changed: diff.changed, requests: list,
      builds: [...session.pendingBuilds, buildId], createdAt: new Date().toISOString(), publishedAt: [],
    };
    session.pendingBuilds = [];
    session.current = number;
    if (first && input.base === "new") session.base = "new";
    diff.from = from;
  } else {
    session.pendingBuilds.push(buildId);
    if (session.current !== null) currentVersion(session).requests = list;
    else session.draft = list;
  }

  // --keep-pending: 진행자 지시만 반영할 때는 아직 안 본 발화를 처리한 것으로 치지 않는다.
  if (!keepPending) session.processed = { ...(session.lastUntil == null ? {} : session.processed), ...session.lastPull };
  saveSession(session);
  writeHost(session);

  if (diff) {
    say(`버전 ${session.current}${diff.from === null ? " (새 화면)" : ` (← ${diff.from})`} · 요구 ${added.join(", ")}`);
    say(`바뀐 곳: ${diff.changed.join(", ") || (diff.from === null || swapped ? "새 화면 전체" : "(없음)")}`);
    if (diff.removed.length) say(`삭제: ${diff.removed.join(", ")}`);
  } else say(`새 버전 없음 · 요구 목록 갱신: ${added.join(", ")}`);
  say(`진행자 화면: ${HOST_URL}`);
}

function publish() {
  const session = loadSession();
  const version = currentVersion(session);
  if (!version) stop("아직 띄울 버전이 없습니다. 먼저 build 하세요.");
  writeJson(viewFile("customer.json"), { version: session.current, spec: version.spec });
  version.publishedAt.push(new Date().toISOString());
  saveSession(session);
  writeHost(session);
  say(`버전 ${eul(session.current)} 고객 화면에 띄웠습니다: ${CUSTOMER_URL}`);
}

function revert(args) {
  const session = loadSession();
  const target = String(args[0] ?? "");
  if (!/^\d+$/.test(target) || !Object.hasOwn(session.versions, target)) {
    stop(`버전 '${target}' 이 없습니다. 가능한 버전: ${Object.keys(session.versions).join(", ") || "(없음)"}`);
  }
  session.current = Number(target);
  saveSession(session);
  writeHost(session);
  say(`현재 버전 ${session.current}. 다음 build 는 이 버전에서 이어집니다. 고객 화면은 바꾸지 않았습니다(publish 로 반영).`);
}

async function status() {
  const session = loadSession();
  say(`회의 ${session.meetingId} · 바탕 ${session.base ?? "(아직 없음)"} · 현재 버전 ${session.current ?? "없음"} · 띄운 버전 ${publishedVersion() ?? "없음"}`);
  const versions = Object.entries(session.versions).map(([n, v]) => (v.parent === null ? n : `${n}←${v.parent}`));
  if (versions.length) say(`버전: ${versions.join(", ")}`);
  for (const r of joinRequests(session, currentList(session))) {
    const flag = r.source === "ok" ? "" : ` [근거 ${r.source === "changed" ? "바뀜" : "사라짐"}]`;
    say(`${r.id} ${r.status}${flag} ${r.title}${r.note ? ` — ${r.note}` : ""}`);
  }
  const server = readJson(file("server.json"));
  say(server && ownsProcess(server) && (await portOpen(server.port)) ? `시안 서버 실행 중: ${HOST_URL}` : "시안 서버 꺼짐(serve 로 실행)");
}

/* ---------- 시안 서버 ---------- */

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function portOpen(port) {
  return new Promise((resolve) => {
    const socket = net.connect({ host: "127.0.0.1", port });
    const done = (open) => {
      socket.destroy();
      resolve(open);
    };
    socket.setTimeout(1000, () => done(false));
    socket.once("connect", () => done(true));
    socket.once("error", () => done(false));
  });
}

function commandOf(pid) {
  const result = spawnSync("ps", ["-o", "command=", "-p", String(pid)], { encoding: "utf8" });
  return result.status === 0 ? result.stdout.trim() : "";
}
/** pid 가 살아 있고 명령줄이 띄울 때 기록한 것과 같을 때만 내 서버로 본다. */
const ownsProcess = (server) => Boolean(server?.pid && server.command && commandOf(server.pid) === server.command);

function signal(pid, name) {
  try {
    process.kill(-pid, name); // detached 로 띄웠으므로 프로세스 그룹째
  } catch {
    try {
      process.kill(pid, name);
    } catch {
      /* 이미 종료 */
    }
  }
}

function serverCommand() {
  const raw = process.env.DMES_MOCKUP_SERVER_CMD;
  if (!raw) return { command: [path.join(APP_DIR, "node_modules/.bin/vite"), "--config", "vite.mockup.config.ts"], cwd: APP_DIR };
  let command;
  try {
    command = JSON.parse(raw);
  } catch {
    command = null;
  }
  if (!Array.isArray(command) || !command.length) stop('DMES_MOCKUP_SERVER_CMD 는 ["실행파일","인자"] JSON 배열이어야 합니다.');
  return { command, cwd: fs.existsSync(APP_DIR) ? APP_DIR : HOME };
}

async function startServer() {
  const { command, cwd } = serverCommand();
  ensureDir(HOME);
  ensureDir(file("view"));
  const logFile = file("server.log");
  const log = fs.openSync(logFile, "w", 0o600);
  const child = spawn(command[0], command.slice(1), {
    cwd,
    detached: true,
    stdio: ["ignore", log, log],
    env: { ...process.env, DMES_MOCKUP_HOME: HOME, DMES_MOCKUP_PORT: String(PORT) },
  });
  fs.closeSync(log);
  let ended = null;
  child.on("error", (e) => (ended = e.message));
  child.on("exit", (code) => (ended = `종료 코드 ${code}`));
  const deadline = Date.now() + Number(process.env.DMES_MOCKUP_SERVE_TIMEOUT_MS || 30000);
  while (!ended && Date.now() < deadline) {
    if (await portOpen(PORT)) {
      await sleep(100);
      if (ended) break;
      writeJson(file("server.json"), { pid: child.pid, command: commandOf(child.pid), port: PORT });
      child.unref();
      return;
    }
    await sleep(100);
  }
  if (!ended) signal(child.pid, "SIGTERM");
  const tail = fs.readFileSync(logFile, "utf8").trim().split("\n").slice(-15).join("\n");
  stop(`시안 서버를 띄우지 못했습니다(${ended ?? "준비 시간 초과"}).\n${tail}`);
}

/** 내 서버가 살아 있으면 재사용. 새로 띄웠으면 true. */
async function ensureServer() {
  const server = readJson(file("server.json"));
  const mine = ownsProcess(server);
  if (mine && server.port === PORT && (await portOpen(PORT))) return false;
  if (mine) await stopServer();
  if (await portOpen(PORT)) stop(`포트 ${PORT} 를 다른 프로그램이 쓰고 있습니다. 끄지 않았습니다. 확인하세요: lsof -nP -iTCP:${PORT} -sTCP:LISTEN`);
  await startServer();
  return true;
}

async function serve(args) {
  const unknown = args.filter((a) => a !== "--open");
  if (unknown.length) stop(`알 수 없는 옵션 ${unknown.join(" ")}. 가능: --open`);
  say((await ensureServer()) ? "시안 서버를 띄웠습니다." : "시안 서버가 이미 실행 중입니다(재사용).");
  say(`진행자 화면: ${HOST_URL}`);
  say(`고객 화면: ${CUSTOMER_URL}`);
  if (args.includes("--open")) {
    const opener = process.env.DMES_MOCKUP_OPEN || (process.platform === "darwin" ? "open" : "xdg-open");
    if (spawnSync(opener, [HOST_URL], { stdio: "ignore" }).status !== 0) say("브라우저를 열지 못했습니다. 위 주소를 직접 여세요.");
  }
}

/** 자기가 띄운 서버만 끈다. 끈 게 있으면 true. */
async function stopServer() {
  const server = readJson(file("server.json"));
  if (!server) return false;
  const mine = ownsProcess(server);
  if (mine) {
    signal(server.pid, "SIGTERM");
    for (let i = 0; i < 30 && ownsProcess(server); i++) await sleep(100);
    if (ownsProcess(server)) signal(server.pid, "SIGKILL");
  }
  remove(file("server.json"));
  return mine;
}

async function finish(args) {
  const unknown = args.filter((a) => a !== "--no-save");
  if (unknown.length) stop(`알 수 없는 옵션 ${unknown.join(" ")}. 가능: --no-save`);
  const current = readJson(file("current.json"));
  if (current?.meetingId && !args.length) {
    try {
      await saveRecord(loadSession());
    } catch (e) {
      if (!(e instanceof Stop)) throw e;
      say(e.message); // 올리지 못해도 종료는 한다. record/ 는 남는다
    }
  }
  if (current?.meetingId) {
    const session = loadSession();
    // 해시를 지운다. 발화 id 는 남겨 다시 이어갈 때 '사라짐'은 알 수 있게 한다.
    session.lastPull = null;
    session.processed = {};
    for (const request of Object.values(session.requests)) {
      request.sources = Object.fromEntries(Object.entries(request.sources).map(([id, s]) => [id, { h: null, t: s.t }]));
    }
    saveSession(session);
  }
  clearView();
  // 서버는 0.3초마다 파일을 비교한다. 바로 끄면 열린 창에 마지막 시안이 남으므로 빈 화면이 전달될 때까지 기다린다.
  if (ownsProcess(readJson(file("server.json")))) await sleep(1000);
  const stopped = await stopServer();
  remove(file("current.json"));
  fs.rmSync(file("tmp"), { recursive: true, force: true });
  say(`${current?.meetingId ? `회의 ${current.meetingId} 종료. ` : ""}화면을 비웠습니다.${stopped ? " 시안 서버를 껐습니다." : ""}`);
}

/* ---------- 회의록에 남기기 (§8) ---------- */

function recordDir(session) {
  return file("sessions", session.meetingId, "record");
}

function jsonCommand(variable, fallback) {
  const raw = process.env[variable];
  if (!raw) return fallback;
  let command;
  try {
    command = JSON.parse(raw);
  } catch {
    command = null;
  }
  if (!Array.isArray(command) || !command.length) stop(`${variable} 는 ["실행파일","인자"] JSON 배열이어야 합니다.`);
  return command;
}

/** 버전 하나를 PNG 로. 실패하면 이유를 돌려준다. */
function takeShot(session, number, target) {
  const version = session.versions[number];
  const own = version.requests.filter(({ id }) => version.builds.includes(session.requests[id].build) && session.requests[id].source !== "removed");
  writeJson(viewFile("shot.json"), {
    version: number,
    spec: version.spec,
    changed: version.changed,
    createdAt: version.createdAt,
    instruction: instructionOf(session, version.builds),
    requests: joinRequests(session, own),
  });
  try {
    const [program, ...rest] = jsonCommand("DMES_MOCKUP_SHOT_CMD", [process.execPath, path.join(SKILL_DIR, "scripts/shot.mjs")]);
    fs.rmSync(target, { force: true });
    const result = spawnSync(program, [...rest, `http://127.0.0.1:${PORT}/?view=shot&v=${number}`, target, String(number)], {
      encoding: "utf8",
      timeout: Number(process.env.DMES_MOCKUP_SHOT_TIMEOUT_MS || 90000),
    });
    if (result.status === 0 && fs.existsSync(target)) {
      fs.chmodSync(target, 0o600);
      return null;
    }
    fs.rmSync(target, { force: true });
    return (result.error?.message ?? result.stderr ?? "").trim().split("\n").slice(-3).join(" ") || `종료 코드 ${result.status}`;
  } finally {
    remove(viewFile("shot.json"));
  }
}

/** 첨부 하나 올리기. 성공하면 { id }, 아니면 { reason, redacted } */
function attach(meetingId, target, name) {
  const result = spawnSync("python3", [API_SCRIPT, "attach", meetingId, target, "--name", name, "--category", "reference", "--json"], {
    encoding: "utf8",
    timeout: Number(process.env.DMES_MOCKUP_API_TIMEOUT_MS || 60000),
  });
  if (result.status === 0) {
    try {
      const id = JSON.parse(result.stdout).attachment.id;
      if (id !== undefined && id !== null) return { id };
    } catch {
      /* 아래에서 실패로 처리 */
    }
    return { reason: "응답에 attachment.id 가 없습니다" };
  }
  const raw = (result.error?.message ?? result.stderr ?? result.stdout ?? "").trim().split("\n").slice(-2).join(" ").replace(/^오류:\s*/, "");
  if (/invalid choice/.test(raw)) return { reason: "설치된 ddobak_api.py 에 attach 명령이 아직 없습니다(스킬을 갱신하세요)" };
  return { reason: raw || `종료 코드 ${result.status}`, redacted: /meeting_redacted|기밀 절단/.test(raw) };
}

/** 근거가 사라진 요구의 효과가 남아 있는 버전 */
const tainted = (session, number) =>
  session.versions[number].requests.some(({ id, status }) => (status === "applied" || status === "superseded") && session.requests[id].source === "removed");

/** 올리지 못한 것이 있으면 Stop. */
async function saveRecord(session) {
  const numbers = Object.keys(session.versions).map(Number).filter((n) => n > 0).sort((a, b) => a - b);
  if (!numbers.length) return say("올릴 시안이 없습니다(버전 1 이상이 없음).");

  let verifyError = null;
  try {
    const items = fetchTranscripts(session.meetingId);
    if (!items.length && numbers.some((n) => session.versions[n].requests.some(({ id }) => Object.keys(session.requests[id].sources).length))) {
      // 전체 절단일 수 있으므로 지워진 발화에서 나온 내용이 든 파일을 만들지도 남기지도 않는다.
      fs.rmSync(recordDir(session), { recursive: true, force: true });
      throw Object.assign(new Stop("경고: 전사가 비어 있어 올릴 파일을 만들지 않았고, 만들어 둔 파일도 지웠습니다.\n정말 모두 지운 것이면 pull --confirm-empty 뒤 다시 save 하세요."), { empty: true });
    } else {
      markSources(session, snapshotOf(items));
      saveSession(session);
      writeHost(session);
    }
  } catch (e) {
    if (!(e instanceof Stop) || e.empty) throw e;
    verifyError = e.message;
  }

  const dir = recordDir(session);
  const blocked = numbers.filter((n) => tainted(session, n));
  if (blocked.length) {
    say(`근거 발화가 사라진 요구가 들어 있어 올리지 않는 버전: ${blocked.map((n) => `v${n}`).join(", ")}`);
    const uploaded = blocked.flatMap((n) => [session.versions[n].pngName, session.versions[n].docName]).filter(Boolean);
    if (uploaded.length) say(`이미 올린 첨부는 지우지 않았습니다. 회의 화면 「참고자료」에서 지우세요: ${[...new Set(uploaded)].join(", ")}`);
    for (const n of blocked) fs.rmSync(path.join(dir, `화면시안_v${n}.png`), { force: true });
  }
  const open = numbers.filter((n) => !blocked.includes(n));
  const needPng = open.filter((n) => session.versions[n].png === undefined);
  const needDoc = open.filter((n) => session.versions[n].doc === undefined);
  const pending = session.pendingBuilds.filter((id) => session.builds[id].doc === undefined);
  if (!needPng.length && !needDoc.length && !pending.length) {
    fs.rmSync(dir, { recursive: true, force: true });
    return say("새로 올릴 것이 없습니다.");
  }

  ensureDir(HOME);
  for (const d of [file("sessions"), file("sessions", session.meetingId), dir]) ensureDir(d);
  const uploads = [];
  const failures = [];

  if (needPng.length) {
    let started = false;
    let serverError = null;
    try {
      started = await ensureServer();
    } catch (e) {
      if (!(e instanceof Stop)) throw e;
      serverError = e.message;
    }
    try {
      for (const n of needPng) {
        const target = path.join(dir, `화면시안_v${n}.png`);
        const error = serverError ?? takeShot(session, n, target);
        if (error) failures.push(`v${n} 화면 찍기 실패: ${error}`);
        else uploads.push({ target, name: `화면 시안 v${n} (${timeOfDay(session.versions[n].createdAt)})`, mark: (id, name) => Object.assign(session.versions[n], { png: id, pngName: name }) });
      }
    } finally {
      if (started) await stopServer();
    }
  }

  for (const name of fs.readdirSync(dir)) if (name.endsWith(".md")) fs.rmSync(path.join(dir, name)); // 옛 내용을 남기지 않는다
  if (needDoc.length || pending.length) {
    const range = !needDoc.length ? "추가지시" : needDoc.length === 1 ? `v${needDoc[0]}` : `v${needDoc[0]}-v${needDoc.at(-1)}`;
    const target = path.join(dir, `화면시안_생성프롬프트_${range}.md`);
    fs.writeFileSync(target, recordMarkdown(session, needDoc, pending), { mode: 0o600 });
    fs.chmodSync(target, 0o600);
    uploads.push({
      target,
      name: `화면 시안 생성 프롬프트 ${needDoc.length ? range : "(추가 지시)"}`,
      mark: (id, name) => {
        for (const n of needDoc) Object.assign(session.versions[n], { doc: id, docName: name });
        for (const b of pending) session.builds[b].doc = id;
      },
    });
  }

  if (verifyError) failures.push(`근거를 확인하지 못해 올리지 않았습니다: ${verifyError}`);
  else {
    for (const { target, name, mark } of uploads) {
      const result = attach(session.meetingId, target, name);
      if (result.redacted) {
        fs.rmSync(dir, { recursive: true, force: true });
        stop(`기밀 절단이 적용된 회의라 올리지 않고 만든 파일도 지웠습니다. (${result.reason})`);
      }
      if (result.reason) {
        failures.push(`${name}: ${result.reason}`);
        continue;
      }
      mark(result.id, name);
      saveSession(session);
      fs.rmSync(target, { force: true });
      say(`올림: ${name}`);
    }
  }

  if (failures.length) {
    stop(`올리지 못한 것이 있습니다:\n- ${failures.join("\n- ")}\n파일은 남겨 두었습니다: ${dir}\n회의 화면의 「참고자료」에 직접 추가하거나, start ${session.meetingId} 뒤 save 를 다시 실행하세요.`);
  }
  fs.rmSync(dir, { recursive: true, force: true });
}

async function save() {
  await saveRecord(loadSession());
}

const COMMANDS = { start, pull, build, publish, revert, status, serve, save, finish };
const USAGE = "사용법: mockup.mjs start <회의번호> | pull [--last 분] [--all] [--until-ms N] | build <json|-> [--keep-pending] | publish | revert <N> | status | serve [--open] | save | finish [--no-save]";

// `pull | head` 처럼 읽는 쪽이 먼저 닫혀도 죽지 않는다(상태 저장은 출력보다 먼저 끝난다).
for (const stream of [process.stdout, process.stderr]) {
  stream.on("error", (e) => {
    if (e.code !== "EPIPE") throw e;
  });
}

const [name, ...args] = process.argv.slice(2);
try {
  if (!Object.hasOwn(COMMANDS, name ?? "")) stop(USAGE);
  await COMMANDS[name](args);
} catch (e) {
  if (!(e instanceof Stop)) throw e;
  process.stderr.write(`${e.message}\n`);
  process.exitCode = 1;
}
