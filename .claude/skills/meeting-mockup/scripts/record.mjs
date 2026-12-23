// 생성 프롬프트 기록(markdown) — spec-format §8. 발화 본문은 넣지 않는다. 파일·네트워크를 만지지 않는다.

export function clock(ms) {
  if (typeof ms !== "number") return "--:--";
  const s = Math.floor(ms / 1000);
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

export function timeOfDay(iso) {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

export const instructionOf = (session, builds) =>
  builds.map((id) => session.builds[id]?.instruction).filter(Boolean).join("\n");

function evidence(request) {
  if (request.origin === "host") return "진행자 지시";
  const times = Object.values(request.sources).map((s) => s.t).sort((a, b) => a - b);
  return `근거 ${times.map(clock).join(", ")}`;
}

const line = (session, id) => {
  const r = session.requests[id];
  return `- ${id} ${r.title} (${evidence(r)})${r.note ? ` — ${r.note}` : ""}`;
};
const section = (title, lines) => [`### ${title}`, ...(lines.length ? lines : ["- 없음"]), ""];
const quote = (text) => (text ? text.split("\n").map((l) => `> ${l}`) : ["> (없음)"]);

function versionSection(session, number) {
  const v = session.versions[number];
  const visible = v.requests.filter(({ id }) => session.requests[id].source !== "removed");
  const by = (status) => visible.filter((e) => e.status === status).map((e) => line(session, e.id));
  const added = visible.filter(({ id, status }) => v.builds.includes(session.requests[id].build) && (status === "applied" || status === "superseded"));
  const start = session.base === "new" ? "새 화면" : session.base;
  return [
    `## v${number}`,
    "",
    `- 시작 화면: ${start}`,
    `- 부모 버전: ${v.parent === null ? "없음" : `v${v.parent}`}`,
    `- 만든 시각: ${new Date(v.createdAt).toLocaleString("ko-KR")}`,
    `- 고객 화면에 띄운 시각: ${v.publishedAt.map((t) => new Date(t).toLocaleString("ko-KR")).join(", ") || "띄우지 않음"}`,
    "",
    "### 지시",
    ...quote(instructionOf(session, v.builds)),
    "",
    ...section("반영한 요구", added.map((e) => line(session, e.id))),
    ...section("뺀 요구", by("skipped")),
    ...section("확인할 것", by("question")),
    "### 변경분(ops)",
    "```json",
    JSON.stringify(added.map(({ id }) => ({ id, ops: session.requests[id].ops })), null, 1),
    "```",
    "",
  ];
}

/** @param numbers 이번에 올리는 버전, @param pending 화면을 바꾸지 않은 build id */
export function recordMarkdown(session, numbers, pending) {
  const lines = [`# 화면 시안 생성 프롬프트 — 회의 ${session.meetingId}`, ""];
  for (const number of numbers) lines.push(...versionSection(session, number));
  if (pending.length) {
    const ids = Object.keys(session.requests).filter((id) => pending.includes(session.requests[id].build) && session.requests[id].source !== "removed");
    lines.push("## 화면을 바꾸지 않은 지시", "", ...quote(instructionOf(session, pending)), "", ...ids.map((id) => line(session, id)), "");
  }
  return lines.join("\n");
}
