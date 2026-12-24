/** AI 예약 화면의 순수 로직 — 상태 이름, 날짜 표시, 예약 폼의 값과 검사. @dk-oasis/shared 를 import 하지 않는다. */
import { AI_DOC, type DocDraft, type JobDoc, type JobForm, type RepeatTp, type ReportOption, type ResultDetail, type ResultFact, type ResultOrigin, type ResultRow, type RunStatus } from "./types";

export type Tone = "neutral" | "primary" | "success" | "warning" | "danger";

const STATUS: Record<RunStatus, { label: string; tone: Tone }> = {
  WAIT: { label: "대기", tone: "neutral" },
  RUN: { label: "실행 중", tone: "primary" },
  DONE: { label: "완료", tone: "success" },
  DONE_NOAI: { label: "완료(AI 문장 없음)", tone: "warning" },
  NO_DATA: { label: "자료 없음", tone: "warning" },
  BLOCKED: { label: "권한 없음", tone: "danger" },
  STOPPED: { label: "전체 정지", tone: "neutral" },
  FAIL: { label: "실패", tone: "danger" },
};

export function statusOf(status: string): { label: string; tone: Tone } | null {
  return STATUS[status as RunStatus] ?? null;
}

/** 예약 창의 선택지. 반복의 주기는 「예약 작업 관리」 와 같은 입력(CronInput)으로 정한다. */
export const REPEAT_OPTIONS: { value: RepeatTp; label: string }[] = [
  { value: "ONCE", label: "한 번" },
  { value: "CRON", label: "반복" },
];

export const WEEK_DAYS = ["월", "화", "수", "목", "금", "토", "일"] as const;

/** 반복의 최소 실행 간격(서버와 같다). */
export const MIN_GAP_MIN = 60;

/** 받는 사람 상한(서버와 같다). */
export const MAX_RECEIVERS = 20;

export function emptyJob(rptId = ""): JobForm {
  return { jobId: "", jobNm: "", rptId, repeatTp: "DAILY", days: [1], dayOfMonth: "1", runDate: "", time: "07:00", cronExpr: "0 7 * * *", keepForm: false, receivers: [], ver: null, doc: EMPTY_DOC };
}

export const EMPTY_DOC: JobDoc = { request: "", prompt: "", extra: "", planJson: "", stale: false, outline: [], tables: [], fixedDates: [] };

/** 서버와 같은 글자 수 한도. */
export const DOC_LIMITS = { request: 500, prompt: 4000, extra: 2000 } as const;

/** 요청이나 프롬프트를 고친다 — 이미 구성했으면 다시 구성할 것으로 표시한다. */
export function editDoc(form: JobForm, change: Partial<Pick<JobDoc, "request" | "prompt" | "extra">>): JobForm {
  return { ...form, doc: { ...form.doc, ...change, stale: form.doc.planJson !== "" } };
}

/** AI 가 만든 구성을 폼에 넣는다. 예약 이름을 비워 두면 보고서 제목으로 저장된다. */
export function withDraft(form: JobForm, draft: DocDraft): JobForm {
  return { ...form, doc: { ...form.doc, prompt: draft.prompt, planJson: draft.planJson, outline: draft.outline, tables: draft.tables, fixedDates: draft.fixedDates, stale: false } };
}

/** 한 번 실행해 본 결과를 반복 예약의 새 등록 값으로 바꾼다. 구성을 그대로 쓰므로 AI 를 다시 부르지 않는다. */
export function repeatForm(origin: ResultOrigin): JobForm {
  return { ...emptyJob(AI_DOC), repeatTp: "CRON", keepForm: true, jobNm: origin.jobNm, doc: origin.doc };
}

/** 되풀이하는 예약인데 구성이 정해진 날짜만 조회하면 그 안내. 아니면 null. */
export function fixedNotice(form: JobForm): string | null {
  const { fixedDates, planJson, stale } = form.doc;
  if (form.rptId !== AI_DOC || form.repeatTp === "ONCE" || !planJson || stale || fixedDates.length === 0) return null;
  return `이 구성은 정해진 날짜(${fixedDates.join(", ")})로 조회합니다. 반복해도 매번 같은 기간의 자료가 나옵니다. 실행하는 날에 맞추려면(예: 지난달) [다시 구성]을 누르세요. 「양식 고정」을 선택하면 모양은 그대로 두고 기간만 바꿉니다.`;
}

/** 「양식 고정」 을 쓸 수 있는가 — 이미 구성한 반복 예약만. */
export const canKeepForm = (form: JobForm): boolean => form.rptId === AI_DOC && form.repeatTp !== "ONCE" && form.doc.planJson !== "";

/** 구성해야 저장할 수 있는가. */
export const needsDraft = (form: JobForm): boolean => form.rptId === AI_DOC && (form.doc.planJson === "" || form.doc.stale);

/** 실행 주기. 구성할 때도 보낸다 — 되풀이하면 AI 가 「11월」 같은 기간을 실행하는 날 기준으로 바꾼다. */
export function repeatParams(form: Pick<JobForm, "repeatTp" | "days" | "dayOfMonth" | "runDate" | "time" | "cronExpr">): Record<string, unknown> {
  return {
    repeatTp: form.repeatTp,
    days: form.repeatTp === "WEEKLY" ? [...form.days].sort((a, b) => a - b).join(",") : null,
    dayOfMonth: form.repeatTp === "MONTHLY" ? form.dayOfMonth : null,
    runDate: form.repeatTp === "ONCE" ? form.runDate : null,
    time: form.repeatTp === "CRON" ? null : form.time,
    cronExpr: form.repeatTp === "CRON" ? form.cronExpr.trim() : null,
  };
}

/** 저장·미리 보기에 보내는 값. 반복 종류에 쓰지 않는 칸은 보내지 않는다. */
export function scheduleParams(form: JobForm): Record<string, unknown> {
  return {
    jobId: form.jobId,
    jobNm: form.jobNm.trim(),
    rptId: form.rptId,
    ...repeatParams(form),
    receiversJson: form.receivers.length > 0 ? JSON.stringify(form.receivers) : null,
    ...(form.rptId === AI_DOC ? { promptTxt: form.doc.prompt.trim(), addPromptTxt: form.doc.extra.trim(), planJson: form.doc.planJson } : {}),
  };
}

/** 처음 잘못된 항목 하나의 안내 문구. 없으면 null. */
export function checkJob(form: JobForm): string | null {
  if (!form.rptId) return "보고서 양식을 선택하세요.";
  if (form.rptId === AI_DOC && !form.doc.request.trim() && !form.doc.prompt.trim()) return "어떤 보고서를 만들지 요청을 입력하세요.";
  if (form.repeatTp === "CRON" && !form.cronExpr.trim()) return "실행 주기를 입력하세요.";
  if (form.repeatTp !== "CRON" && !/^([01]\d|2[0-3]):[0-5]\d$/.test(form.time)) return "실행 시각을 입력하세요.";
  if (form.repeatTp === "ONCE" && !/^\d{4}-\d{2}-\d{2}$/.test(form.runDate)) return "실행 날짜를 입력하세요.";
  if (form.repeatTp === "WEEKLY" && form.days.length === 0) return "실행 요일을 선택하세요.";
  if (form.receivers.length > MAX_RECEIVERS) return `받는 사람은 ${MAX_RECEIVERS}명까지 지정할 수 있습니다.`;
  return null;
}

const pad = (n: number) => String(n).padStart(2, "0");
export const isoDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** 그 시각이 다음에 오는 날 — 오늘 아직 안 지났으면 오늘, 지났으면 내일. */
export function nextDateAt(time: string, now: Date): string {
  const passed = time <= `${pad(now.getHours())}:${pad(now.getMinutes())}`;
  return isoDate(passed ? new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1) : now);
}

/** 양식을 바꾸면 그 양식의 레포트가 할당되지 않은 사람을 받는 사람에서 뺀다. */
export function withReport(form: JobForm, report: ReportOption): JobForm {
  const allowed = new Set(report.users.map((u) => u.userId));
  return { ...form, rptId: report.rptId, receivers: form.receivers.filter((id) => allowed.has(id)) };
}

const DAY_NAMES = ["일", "월", "화", "수", "목", "금", "토"];

/** "2026-12-24T07:00:00" → "12-24(목) 07:00". 서버 시각(KST) 글자를 그대로 읽는다. */
export function shortDateTime(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}:\d{2})/.exec(iso);
  if (!m) return "";
  const day = DAY_NAMES[new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))).getUTCDay()];
  return `${m[2]}-${m[3]}(${day}) ${m[4]}`;
}

/** "20261222" → "2026-12-22". */
export function dashDate(yyyymmdd: string): string {
  return /^\d{8}$/.test(yyyymmdd) ? `${yyyymmdd.slice(0, 4)}-${yyyymmdd.slice(4, 6)}-${yyyymmdd.slice(6)}` : yyyymmdd;
}

/** 결과가 다루는 때 — 고정 양식은 대상일, AI 가 구성한 보고서는 조회한 시각. */
export function resultDay(r: Pick<ResultRow, "rptId" | "baseDd" | "endedAt" | "schedAt">): string {
  return r.rptId === AI_DOC ? (r.endedAt || r.schedAt).slice(0, 10) : dashDate(r.baseDd);
}

/** 보고서 맨 위의 큰 숫자. 양식이 정한 순서대로, 계산 값이 있는 것만. */
export function headlineFacts(detail: Pick<ResultDetail, "headline" | "facts">): ResultFact[] {
  const byKey = new Map(detail.facts.map((f) => [f.key, f]));
  return detail.headline.flatMap((k) => byKey.get(k) ?? []);
}

export function errorText(e: unknown): string {
  return e instanceof Error && e.message ? e.message : "요청을 처리하지 못했습니다.";
}

/** 포털 알림 문구. */
export function newsText({ jobNm, status }: Pick<ResultRow, "jobNm" | "status">): string {
  if (status === "DONE" || status === "DONE_NOAI") return `「${jobNm}」 결과가 나왔습니다.`;
  const label = statusOf(status)?.label;
  return `「${jobNm}」 결과를 만들지 못했습니다${label ? `(${label})` : ""}.`;
}

/** 새 결과가 나왔다(포털 알림이 보낸다) — 열려 있는 「받은 결과」 와 홈 위젯이 다시 조회한다. */
export const RESULTS_ARRIVED_EVENT = "ai-agent-results-arrived";
/** 결과를 읽었다(「받은 결과」 가 보낸다) — 포털 알림과 홈 위젯에서 뺀다. detail 은 runId. */
export const RESULT_READ_EVENT = "ai-agent-result-read";

/** AI 도우미가 예약을 등록했다 — 열려 있는 「내 예약」 이 다시 조회한다. */
export const JOBS_CHANGED_EVENT = "ai-agent-jobs-changed";

/* ── 위젯에서 누른 결과를 화면이 열기 ── */

/** 화면 번들과 위젯 번들이 따로 실려도 같은 값을 보게 globalThis 에 둔다. */
const PENDING = Symbol.for("dmes.aiAgentJob.pendingRun");
export const OPEN_RUN_EVENT = "ai-agent-open-run";

/** 화면이 이미 열려 있으면 이벤트로, 아직이면 화면이 처음 그릴 때 takePendingRun 으로 받는다. */
export function requestRun(runId: string): void {
  (globalThis as Record<symbol, unknown>)[PENDING] = runId;
  window.dispatchEvent(new Event(OPEN_RUN_EVENT));
}

export function takePendingRun(): string | null {
  const store = globalThis as Record<symbol, unknown>;
  const runId = store[PENDING];
  delete store[PENDING];
  return typeof runId === "string" ? runId : null;
}
