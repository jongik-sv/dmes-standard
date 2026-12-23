/**
 * AI 도우미의 make_schedule — 말로 받은 예약을 검사하고 확인 카드를 띄운 뒤 등록한다(설계 2026-12-23-ai-scheduled-tasks §8.1·§12).
 * - 말한 이름과 맞는 고정 양식이 하나면 그 양식으로, 아니면 AI 가 자료를 고르고 구성하는 보고서로 만든다. 양식이 없다고 되묻지 않는다.
 * - AI 는 사용자가 말한 값만 준다. 「5분 뒤」 는 분으로 받아 여기서 시각을 정한다. 때를 말하지 않은 한 번 실행은 바로(다음 분) 실행한다.
 * - 되풀이한다는 말이 없으면 되묻지 않고 한 번만, 그 시각이 다음에 오는 날에 실행한다. 정한 날짜는 확인 카드에 보인다.
 * - 권한·예약 수·다음 실행 시각은 서버(aiAgentJob/preview)가 정한다. crontab 식은 다른 말로 나타낼 수 없는 주기에만 받고, 서버가 검사한다.
 * - 무인 실행을 만드는 일이라 「자동」 이 켜져 있어도, 같은 대화에서 이미 확인했어도 카드를 늘 띄운다.
 */
import { draftDoc, listReports, previewJob, saveJob } from "@/page-components/cmq/aiAgentJob/api";
import { checkJob, DOC_LIMITS, emptyJob, errorText, isoDate, JOBS_CHANGED_EVENT, nextDateAt, shortDateTime, WEEK_DAYS, withDraft } from "@/page-components/cmq/aiAgentJob/model";
import { AI_DOC, type JobForm, type RepeatTp, type ReportOption, type ReportUser } from "@/page-components/cmq/aiAgentJob/types";
import type { ToolOutcome } from "./types";

export interface MakeScheduleDeps {
  /** 사용자가 쓴 말 — 예약에 함께 남긴다. */
  question: string;
  signal: AbortSignal;
  /** 지금 열려 있는 화면 — 「이 화면」 이라고 했을 때 쓴다. */
  pageId?: string | null;
  /** AI 가 보고서를 구성하기 시작했다(1분쯤 걸린다). */
  onDraft?: () => void;
  /** 확인 카드. [계속] 이면 true. */
  confirm: (text: string) => Promise<boolean>;
}

const REPEATS: Record<string, RepeatTp> = { "한 번": "ONCE", 한번: "ONCE", 매일: "DAILY", 평일: "WEEKDAY", 매주: "WEEKLY", 매월: "MONTHLY", "직접 설정": "CRON" };
const SELF = new Set(["나", "저", "본인"]);
/** 양식을 가리지 못하는 말. */
const GENERIC = new Set(["보고서", "레포트", "리포트", "견본"]);
/** 파일 모양·일하는 방법을 가리키는 말 — 이 말까지 맞는 양식이 없으면 빼고 다시 찾는다. */
const MANNER = new Set(["엑셀", "excel", "xlsx", "html", "파일", "작업", "결과", "자료"]);
const DAY_WORDS: Record<string, number> = { 오늘: 0, 내일: 1, 모레: 2 };
/** 되물을 때 보이는 사람 수. */
const MAX_CANDIDATES = 10;

const oneLine = (v: unknown) => (typeof v === "string" || typeof v === "number" ? String(v).replace(/\s+/g, " ").trim() : "");
const tight = (s: string) => s.replace(/[\s[\]()「」·_-]+/g, "").toLowerCase();
const words = (s: string) => s.split(/[\s[\]()「」·_-]+/).map(tight).filter((w) => w && !GENERIC.has(w));
const list = (v: unknown): string[] => (Array.isArray(v) ? v : typeof v === "string" ? v.split(",") : []).map(oneLine).filter(Boolean);

/** 말한 이름의 양식 — 이름이 같은 것이 먼저, 아니면 낱말이 모두 들어 있는 것. */
export function matchReports(said: string, reports: readonly ReportOption[]): ReportOption[] {
  const same = reports.filter((r) => tight(r.rptNm) === tight(said));
  if (same.length > 0) return same;
  const having = (keys: string[]) => (keys.length === 0 ? [] : reports.filter((r) => keys.every((w) => tight(r.rptNm).includes(w))));
  const keys = words(said);
  const found = having(keys);
  return found.length > 0 ? found : having(keys.filter((w) => !MANNER.has(w)));
}

const reportLabel = (r: ReportOption) => (r.rptDesc ? `${r.rptNm}(내용: ${r.rptDesc})` : r.rptNm);

/** 예약 이름에 양식 이름의 낱말이 하나도 없는가 — 이름만 보고 다른 보고서로 알 수 있다. */
export function nameDiffers(jobNm: string, rptNm: string): boolean {
  const keys = words(jobNm);
  return keys.length > 0 && !keys.some((w) => tight(rptNm).includes(w));
}

/** 양식이 없어 되물었던 말(이 브라우저 창에서). 사용자가 다른 양식을 고른 뒤 이 말이 예약 이름으로 붙는 것을 막는다. */
const absent: string[] = [];

const userLabel = (u: ReportUser) => `${u.userNm}(${[u.deptCd, u.userId].filter(Boolean).join(", ")})`;

/** 이름이 맞지 않을 때 보일 사람 — AI 가 이름에 붙은 조사를 잘못 떼는 일이 있어(「김하나도」 → 「김」) 비슷한 이름을 먼저 보인다. */
function candidates(name: string, users: readonly ReportUser[]): string {
  if (users.length === 0) return "받을 수 있는 다른 사람이 없습니다";
  const said = tight(name);
  const near = said ? users.filter((u) => tight(u.userNm).includes(said) || said.includes(tight(u.userNm))) : [];
  const shown = near.length > 0 ? near : users;
  const more = shown.length > MAX_CANDIDATES ? ` 외 ${shown.length - MAX_CANDIDATES}명` : "";
  return `${near.length > 0 ? "비슷한 이름" : "받을 수 있는 사람"} — ${shown.slice(0, MAX_CANDIDATES).map(userLabel).join(", ")}${more}`;
}

/** 받는 사람 이름·사번 → 사용자. 못 찾거나 여럿이면 되물을 말. */
export function matchReceivers(said: readonly string[], report: ReportOption): { users: ReportUser[]; problem: string } {
  const names = said.filter((s) => !SELF.has(s));
  if (names.length === 0) return { users: [], problem: "" };
  if (report.ownerOnly) return { users: [], problem: "받는 사람: 이 양식은 등록한 사람 기준으로 조회하므로 다른 사람에게 보낼 수 없습니다" };
  const users: ReportUser[] = [];
  const problems: string[] = [];
  for (const name of names) {
    const byId = report.users.filter((u) => u.userId === name);
    const found = byId.length > 0 ? byId : report.users.filter((u) => tight(u.userNm) === tight(name));
    if (found.length === 1) {
      if (!users.includes(found[0])) users.push(found[0]);
    } else if (found.length > 1) problems.push(`「${name}」 이 여럿입니다 — ${found.slice(0, 10).map(userLabel).join(", ")}. 사번으로 고르게 하세요`);
    else problems.push(`「${name}」 은 받을 수 있는 사람에 없습니다. ${candidates(name, report.users)}. 이 양식의 맞춤 레포트가 할당된 사람만 받을 수 있습니다`);
  }
  return { users, problem: problems.length > 0 ? `받는 사람: ${problems.join(" / ")}` : "" };
}

/** 「7:00」 → 「07:00」. 시각이 아니면 글자 그대로(뒤의 검사가 거른다). */
const clock = (v: unknown) => oneLine(v).replace(/^(\d):/, "0$1:");

/** 「오늘·내일·모레」 나 YYYY-MM-DD → 날짜. 읽지 못하면 "". */
function dateOf(said: string, now: Date): string {
  if (said in DAY_WORDS) return isoDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() + DAY_WORDS[said]));
  return /^\d{4}-\d{2}-\d{2}$/.test(said) ? said : "";
}

/** 지금부터 min 분 뒤(다음 분으로 올림). 1분보다 이르면 다음 분이다. */
export function setAfter(form: JobForm, min: number, now: Date): JobForm {
  const at = new Date(Math.ceil((now.getTime() + Math.max(1, min) * 60_000) / 60_000) * 60_000);
  return { ...form, repeatTp: "ONCE", runDate: isoDate(at), time: `${String(at.getHours()).padStart(2, "0")}:${String(at.getMinutes()).padStart(2, "0")}` };
}

/** 한 번 실행인데 그 시각이 지났거나 지금인가. */
const late = (form: JobForm, now: Date) => form.repeatTp === "ONCE" && new Date(`${form.runDate}T${form.time}:00`).getTime() <= now.getTime();

/**
 * 인자 → 예약 폼과 되물을 것. 맞는 고정 양식이 하나가 아니면 AI 가 구성하는 보고서로 정한다. 그 양식을 쓸 수 없을 때만 양식을 되묻는다.
 * relative = 「몇 분 뒤」 이거나 때를 말하지 않아 이 도구가 시각을 정했는가(시각이 지나면 다시 정해도 된다).
 */
export function readSchedule(
  input: Record<string, unknown>,
  reports: readonly ReportOption[],
  now = new Date(),
): { form: JobForm; report: ReportOption | null; receivers: ReportUser[]; missing: string[]; relative: boolean } {
  const missing: string[] = [];
  const fixed = reports.filter((r) => r.rptId !== AI_DOC);
  const composer = reports.find((r) => r.rptId === AI_DOC && !r.denyReason);
  const names = fixed.filter((r) => !r.denyReason).map(reportLabel).join(", ");

  const said = oneLine(input.report);
  const found = said ? matchReports(said, fixed) : [];
  const report = found.length === 1 && !(found[0].denyReason && composer) ? found[0] : (composer ?? null);
  if (!report) {
    if (!said) missing.push(`보고서 양식: 고를 수 있는 양식 — ${names}`);
    else if (found.length === 0) missing.push(`보고서 양식: 「${said}」 양식은 없습니다. 이 보고서는 아직 예약할 수 없다고 먼저 알리세요. 지금 있는 양식은 내용이 다릅니다 — ${names}`);
    else missing.push(`보고서 양식: 맞는 양식이 여럿입니다 — ${found.map((r) => r.rptNm).join(", ")}`);
  }

  let form = emptyJob(report?.rptId ?? "");
  form.jobNm = oneLine(input.name);

  const saidRepeat = oneLine(input.repeat);
  const cron = oneLine(input.cron);
  const repeat = cron ? "CRON" : saidRepeat ? REPEATS[saidRepeat] : "ONCE";
  if (!repeat) missing.push("반복: 한 번, 매일, 평일, 매주, 매월");
  else form.repeatTp = repeat;
  if (repeat === "CRON") {
    form.cronExpr = cron;
    if (!cron) missing.push("실행 주기: 예) 평일 9시와 14시");
  }
  if (repeat === "WEEKLY") {
    form.days = [...new Set(list(input.days).map((d) => WEEK_DAYS.findIndex((w) => d === w || d === `${w}요일`) + 1))].filter((d) => d > 0);
    if (form.days.length === 0) missing.push(`요일: ${WEEK_DAYS.join(", ")}`);
  }
  if (repeat === "MONTHLY") {
    form.dayOfMonth = oneLine(input.dayOfMonth).replace(/일$/, "");
    const day = Number(form.dayOfMonth);
    if (!Number.isInteger(day) || day < 1 || day > 28) missing.push("날짜: 매월 1일부터 28일까지");
  }

  const after = Number(oneLine(input.afterMinutes).replace(/분$/, "") || Number.NaN);
  const saidTime = oneLine(input.time);
  const relative = repeat === "ONCE" && (after > 0 || (!saidTime && !oneLine(input.date)));
  if (relative) form = setAfter(form, after > 0 ? after : 1, now);
  else if (repeat !== "CRON") {
    form.time = clock(input.time);
    const timed = /^([01]\d|2[0-3]):[0-5]\d$/.test(form.time);
    if (!timed) missing.push("실행 시각: 예) 07:00");
    if (repeat === "ONCE") {
      const saidDate = oneLine(input.date);
      form.runDate = saidDate ? dateOf(saidDate, now) : timed ? nextDateAt(form.time, now) : "";
      if (saidDate && !form.runDate) missing.push("실행 날짜: 예) 2026-12-24, 오늘, 내일, 모레");
    }
  }

  // AI 가 구성하는 보고서는 담당자만 받는다 — 되묻지 않고 카드에서 알린다.
  const receivers = report && report.rptId !== AI_DOC && !report.denyReason ? matchReceivers(list(input.receivers), report) : { users: [], problem: "" };
  if (receivers.problem) missing.push(receivers.problem);
  form.receivers = receivers.users.map((u) => u.userId);
  return { form, report, receivers: receivers.users, missing, relative };
}

/** 보고서 AI 에게 줄 요청 — 사용자가 쓴 말에, 도우미가 앞 대화에서 모은 내용을 더한다. */
export function requestText(input: Record<string, unknown>, question: string): string {
  const said = oneLine(question);
  const more = [oneLine(input.report), oneLine(input.request)].filter((t) => t && !tight(said).includes(tight(t)));
  return [said, ...more].join("\n").slice(0, DOC_LIMITS.request);
}

/** 확인 카드에 보일 쪽·자료 수. */
const CARD_TABLES = 6;

/** AI 가 구성한 보고서의 확인 카드. */
export function docCard(o: { title: string; outline: readonly string[]; tables: readonly string[]; scheduleDesc: string; nextRuns: readonly string[]; others: boolean }): string {
  const more = o.tables.length > CARD_TABLES ? ` 외 ${o.tables.length - CARD_TABLES}개` : "";
  return [
    "AI 예약 등록",
    `- 보고서: ${o.title}`,
    "- 파일: 엑셀, PPT",
    ...o.outline.map((page, i) => `- ${i + 1}쪽 ${page}`),
    ...(o.tables.length > 0 ? [`- 사용 자료: ${o.tables.slice(0, CARD_TABLES).join(", ")}${more}`] : []),
    `- 주기: ${o.scheduleDesc}`,
    `- 다음 실행: ${o.nextRuns.map(shortDateTime).join(", ")}`,
    `- 받는 사람: 본인${o.others ? "(AI가 구성하는 보고서는 담당자만 받습니다. 받은 뒤 파일로 전달해 주세요)" : ""}`,
    "[계속]을 누르면 등록됩니다. 넣을 내용을 바꾸려면 [아니요]를 누르고 말해 주세요. 프롬프트는 등록한 뒤에도 고칠 수 있습니다.",
  ].join("\n");
}

/** 확인 카드 글. 저장할 값과 서버가 정한 주기·다음 실행 시각을 싣는다. */
export function scheduleCard(o: { jobNm: string; rptNm: string; rptDesc: string; scheduleDesc: string; nextRuns: readonly string[]; receivers: readonly ReportUser[] }): string {
  return [
    "AI 예약 등록",
    `- 이름: ${o.jobNm || o.rptNm}`,
    `- 보고서 양식: ${o.rptNm}`,
    ...(o.rptDesc ? [`- 보고서 내용: ${o.rptDesc}`] : []),
    ...(nameDiffers(o.jobNm, o.rptNm) ? ["- 주의: 예약 이름과 양식 이름이 다릅니다. 보고서는 위 내용으로 만들어집니다."] : []),
    `- 주기: ${o.scheduleDesc}`,
    `- 다음 실행: ${o.nextRuns.map(shortDateTime).join(", ")}`,
    `- 받는 사람: ${["본인", ...o.receivers.map(userLabel)].join(", ")}`,
    "[계속]을 누르면 등록됩니다. 예약은 등록한 사람의 권한으로 실행됩니다.",
  ].join("\n");
}

const refused = (content: string): ToolOutcome => ({ content: `등록하지 않았습니다. ${content}`, error: true });

/** AI 가 구성하는 보고서 — 구성을 만들어 확인 카드에 보이고 등록한다. */
async function makeDoc(input: Record<string, unknown>, deps: MakeScheduleDeps, asked: JobForm, relative: boolean): Promise<ToolOutcome> {
  const request = requestText(input, deps.question);
  const wrong = checkJob({ ...asked, doc: { ...asked.doc, request } });
  if (wrong) return refused(wrong);
  try {
    deps.onDraft?.();
    const draft = await draftDoc({ ...asked, doc: { ...asked.doc, request } }, { pageId: deps.pageId, signal: deps.signal });
    if (deps.signal.aborted) return refused("사용자가 멈췄습니다.");
    // 구성하거나 카드를 보는 사이 시각이 지났으면, 도구가 정한 시각만 다음 분으로 옮긴다.
    const inTime = (f: JobForm) => (relative && late(f, new Date()) ? setAfter(f, 1, new Date()) : f);
    let form = inTime(withDraft({ ...asked, doc: { ...asked.doc, request } }, draft));
    const plan = await previewJob(form);
    if (!plan.enabled) return refused("서버에서 AI 예약 실행이 꺼져 있습니다.");
    const name = form.jobNm || draft.title;
    const yes = await deps.confirm(docCard({ title: name, outline: draft.outline, tables: draft.tables, ...plan, others: list(input.receivers).some((n) => !SELF.has(n)) }));
    if (deps.signal.aborted) return refused("사용자가 멈췄습니다.");
    if (!yes) return { content: "사용자가 [아니요] 를 눌러 등록하지 않았습니다. 바로 다시 부르지 말고 무엇을 바꿀지 물으세요. 답을 받으면 request 에 더해 다시 부르세요.", error: false };
    const shown = form;
    form = inTime(form);
    await saveJob(form, request);
    window.dispatchEvent(new Event(JOBS_CHANGED_EVENT));
    const next = form === shown ? shortDateTime(plan.nextRuns[0] ?? "") : `${form.runDate} ${form.time}(확인하는 사이 시각이 지나 다음 분으로 옮겼습니다)`;
    return {
      content: `등록했습니다: 「${name}」 ${form.repeatTp === "ONCE" ? "한 번" : plan.scheduleDesc}. 다음 실행 ${next}. 실행이 끝나면 화면 위쪽에 알림이 표시되고, 「AI 예약」 화면의 「받은 결과」 에서 보고서를 열어 [엑셀 저장] 과 [PPT 저장] 으로 파일을 받는다고 알리세요. 기본 프롬프트를 고치거나 추가 프롬프트를 넣으려면 「내 예약」 의 [변경] 을 쓴다고 한 줄로 알리세요.`,
      error: false,
      done: `AI 예약 「${name}」 등록`,
    };
  } catch (e) {
    if (deps.signal.aborted) return refused("사용자가 멈췄습니다.");
    return { content: `등록하지 못했습니다. ${errorText(e)}`, error: true };
  }
}

export async function makeSchedule(input: Record<string, unknown>, deps: MakeScheduleDeps): Promise<ToolOutcome> {
  let reports: ReportOption[];
  try {
    reports = await listReports();
  } catch (e) {
    return refused(errorText(e));
  }
  if (deps.signal.aborted) return refused("사용자가 멈췄습니다.");
  if (reports.length === 0) return refused("예약할 수 있는 보고서 양식이 없습니다.");
  // 쓸 수 있는 양식이 하나도 없으면 주기를 되물을 까닭이 없다.
  if (reports.every((r) => r.denyReason)) return refused(`사용자에게 이 까닭을 알리세요: ${[...new Set(reports.map((r) => r.denyReason))].join(" / ")}`);

  const { form, report, receivers, missing, relative } = readSchedule(input, reports);
  const said = oneLine(input.report);
  if (said && !report && matchReports(said, reports).length === 0) absent.push(said);
  // 없는 보고서의 이름을 다른 양식에 붙이지 않는다 — 비우면 양식 이름으로 등록된다.
  if (report && nameDiffers(form.jobNm, report.rptNm) && absent.some((a) => words(a).some((w) => tight(form.jobNm).includes(w)))) form.jobNm = "";
  if (report?.denyReason) return refused(`사용자에게 이 까닭을 알리세요: ${report.denyReason}`);
  if (missing.length > 0) return { content: `등록하지 않았습니다. 아래를 사용자에게 되묻고, 답을 받은 뒤 다시 부르세요. 짐작해 넣지 마세요.\n- ${missing.join("\n- ")}`, error: false };
  if (report?.rptId === AI_DOC) return makeDoc(input, deps, form, relative);
  const wrong = checkJob(form);
  if (wrong || !report) return refused(wrong ?? "보고서 양식을 선택하세요.");

  try {
    const plan = await previewJob(form);
    if (!plan.enabled) return refused("서버에서 AI 예약 실행이 꺼져 있습니다.");
    if (deps.signal.aborted) return refused("사용자가 멈췄습니다.");
    const yes = await deps.confirm(scheduleCard({ jobNm: form.jobNm, rptNm: report.rptNm, rptDesc: report.rptDesc, ...plan, receivers }));
    // 카드를 띄운 채 멈췄으면 등록하지 않는다.
    if (deps.signal.aborted) return refused("사용자가 멈췄습니다.");
    if (!yes) return { content: "사용자가 [아니요] 를 눌러 등록하지 않았습니다. 다시 부르지 말고 무엇을 바꿀지 물으세요.", error: false };
    // 카드를 보는 사이 지났으면 도구가 정한 시각만 다음 분으로 옮긴다.
    const now = new Date();
    await saveJob(relative && late(form, now) ? setAfter(form, 1, now) : form, deps.question);
    window.dispatchEvent(new Event(JOBS_CHANGED_EVENT));
    const name = form.jobNm || report.rptNm;
    return {
      content: `등록했습니다: 「${name}」 ${plan.scheduleDesc}. 다음 실행 ${shortDateTime(plan.nextRuns[0] ?? "")}. 실행이 끝나면 「AI 예약」 화면의 「받은 결과」 에서 결과를 열어 [HTML 저장] 과 그리드 설정의 「엑셀 출력」 으로 파일을 받는다고 알리세요.`,
      error: false,
      done: `AI 예약 「${name}」 등록`,
    };
  } catch (e) {
    return { content: `등록하지 못했습니다. ${errorText(e)}`, error: true };
  }
}
