/** AI 예약 화면의 순수 로직 — 상태 이름, 날짜 표시, 예약 폼의 값과 검사. @dk-oasis/shared 를 import 하지 않는다. */
import type { JobForm, RepeatTp, ReportOption, ResultDetail, ResultFact, RunStatus, ResultRow } from "./types";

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

export const REPEAT_OPTIONS: { value: RepeatTp; label: string }[] = [
  { value: "ONCE", label: "한 번" },
  { value: "DAILY", label: "매일" },
  { value: "WEEKDAY", label: "평일(월~금)" },
  { value: "WEEKLY", label: "매주" },
  { value: "MONTHLY", label: "매월" },
];

export const WEEK_DAYS = ["월", "화", "수", "목", "금", "토", "일"] as const;

/** 29~31일은 없는 달이 있어 28일까지만 받는다(서버와 같다). */
export const MONTH_DAY_OPTIONS = Array.from({ length: 28 }, (_, i) => ({ value: String(i + 1), label: `${i + 1}일` }));

/** 받는 사람 상한(서버와 같다). */
export const MAX_RECEIVERS = 20;

export function emptyJob(rptId = ""): JobForm {
  return { jobId: "", jobNm: "", rptId, repeatTp: "DAILY", days: [1], dayOfMonth: "1", runDate: "", time: "07:00", receivers: [], ver: null };
}

/** 저장·미리 보기에 보내는 값. 반복 종류에 쓰지 않는 칸은 보내지 않는다. */
export function scheduleParams(form: JobForm): Record<string, unknown> {
  return {
    jobId: form.jobId,
    jobNm: form.jobNm.trim(),
    rptId: form.rptId,
    repeatTp: form.repeatTp,
    days: form.repeatTp === "WEEKLY" ? [...form.days].sort((a, b) => a - b).join(",") : null,
    dayOfMonth: form.repeatTp === "MONTHLY" ? form.dayOfMonth : null,
    runDate: form.repeatTp === "ONCE" ? form.runDate : null,
    time: form.time,
    receiversJson: form.receivers.length > 0 ? JSON.stringify(form.receivers) : null,
  };
}

/** 처음 잘못된 항목 하나의 안내 문구. 없으면 null. */
export function checkJob(form: JobForm): string | null {
  if (!form.rptId) return "보고서 양식을 선택하세요.";
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(form.time)) return "실행 시각을 입력하세요.";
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

/** 보고서 맨 위의 큰 숫자. 양식이 정한 순서대로, 계산 값이 있는 것만. */
export function headlineFacts(detail: Pick<ResultDetail, "headline" | "facts">): ResultFact[] {
  const byKey = new Map(detail.facts.map((f) => [f.key, f]));
  return detail.headline.flatMap((k) => byKey.get(k) ?? []);
}

export function errorText(e: unknown): string {
  return e instanceof Error && e.message ? e.message : "요청을 처리하지 못했습니다.";
}

/** 포털 알림 문구. 여러 건이면 건수만 알린다. */
export function newsText(rows: readonly Pick<ResultRow, "jobNm" | "status">[]): string {
  if (rows.length !== 1) return `읽지 않은 AI 예약 결과가 ${rows.length}건 있습니다.`;
  const { jobNm, status } = rows[0];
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
