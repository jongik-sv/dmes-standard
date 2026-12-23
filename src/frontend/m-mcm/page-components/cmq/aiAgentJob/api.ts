/**
 * AI 예약 OASIS 호출 — `POST /api/mcm/oasis/aiAgentJob/{action}`. params 는 평평한 글자 값만 보낸다(목록은 `…Json` 글자).
 * 업무 거절(meta.success=false)은 서버 문구를 담은 Error 로 던진다.
 * @dk-oasis/shared 를 런타임 import 하지 않는다(m-mcm vitest 가 shared dist 없이 시험한다).
 */
import { createJsonApiClient } from "@/lib/http/json-api-client";

import { unwrapResult } from "../../../widget-types/_query/api";
import { cleanParams, parseColumns } from "../../_userq/api";
import { canKeepForm, EMPTY_DOC, repeatParams, scheduleParams } from "./model";
import { AI_DOC, SCREEN_ID, type DocDraft, type JobDoc, type JobFilter, type JobForm, type JobList, type JobPreview, type JobRow, type ReportOption, type ReportUser, type ResultDetail, type ResultOrigin, type ResultRow } from "./types";

const api = createJsonApiClient();

type Rec = Record<string, unknown>;

const isRecord = (v: unknown): v is Rec => v !== null && typeof v === "object" && !Array.isArray(v);
const records = (v: unknown): Rec[] => (Array.isArray(v) ? v.filter(isRecord) : []);
const text = (v: unknown): string => (v === null || v === undefined ? "" : String(v));
const texts = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
const count = (v: unknown): number => {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
};

async function call(action: string, params: Rec = {}, signal?: AbortSignal): Promise<Rec> {
  const res = await api.request<unknown>(`/api/mcm/oasis/${SCREEN_ID}/${action}`, {
    method: "POST",
    body: { meta: { menuId: SCREEN_ID }, params: cleanParams(params) },
    signal,
  });
  return unwrapResult(res);
}

function toResultRow(r: Rec): ResultRow {
  return {
    runId: text(r.runId),
    title: text(r.title),
    jobNm: text(r.jobNm),
    rptId: text(r.rptId),
    baseDd: text(r.baseDd),
    status: text(r.status),
    msg: text(r.msg),
    schedAt: text(r.schedAt),
    endedAt: text(r.endedAt),
    ownerNm: text(r.ownerNm),
    read: r.readYn === "Y",
  };
}

/** `recent` 는 읽지 않은 결과와 읽은 지 1시간이 안 된 결과만 받는다(포털 알림·홈 위젯). */
export async function listResults(opts: { unreadOnly?: boolean; recent?: boolean; limit?: number } = {}): Promise<{ rows: ResultRow[]; unreadCnt: number }> {
  const out = await call("resultList", { unreadYn: opts.unreadOnly ? "Y" : null, recentYn: opts.recent ? "Y" : null, limit: opts.limit });
  return { rows: records(out.rows).map(toResultRow), unreadCnt: count(out.unreadCnt) };
}

/** 결과 한 건. 서버가 읽음으로 표시한다. */
export async function openResult(runId: string): Promise<ResultDetail> {
  const out = await call("result", { runId });
  const report = isRecord(out.report) ? out.report : {};
  return {
    ...toResultRow({ ...out, readYn: "Y" }),
    hasReport: out.hasReport === true,
    rowCnt: count(out.rowCnt),
    modelNm: text(out.modelNm),
    columns: parseColumns(out.columns),
    rows: records(out.rows),
    facts: records(out.facts).map((f) => ({ key: text(f.key), label: text(f.label), text: text(f.text) })),
    aiWritten: report.aiWritten === true,
    summary: texts(report.summary),
    checks: texts(report.checks),
    headline: texts(report.headline),
    doc: isRecord(out.doc) ? (out.doc as unknown as ResultDetail["doc"]) : null,
    origin: toOrigin(out.origin),
  };
}

const toDoc = (r: Rec): JobDoc => ({
  request: text(r.reqTxt),
  prompt: text(r.promptTxt),
  extra: text(r.addPromptTxt),
  planJson: text(r.planJson),
  stale: false,
  outline: texts(r.outline),
  tables: texts(r.tables),
  fixedDates: texts(r.fixedDates),
});

function toOrigin(v: unknown): ResultOrigin | null {
  return isRecord(v) ? { jobNm: text(v.jobNm), doc: toDoc(v), kept: v.kept === true, repeats: v.repeats === true } : null;
}

function toJobRow(r: Rec): JobRow {
  return {
    jobId: text(r.jobId),
    jobNm: text(r.jobNm),
    rptNm: text(r.rptNm),
    scheduleDesc: text(r.scheduleDesc),
    useYn: text(r.useYn),
    nextRunAt: text(r.nextRunAt),
    lastStatus: text(r.lastStatus),
    lastMsg: text(r.lastMsg),
    lastSchedAt: text(r.lastSchedAt),
    recvCnt: count(r.recvCnt),
    ownerUsrId: text(r.ownerUsrId),
    ownerNm: text(r.ownerNm),
    ownerDeptCd: text(r.ownerDeptCd),
    ver: count(r.ver),
  };
}

export async function listJobs(scope: "mine" | "all", filter: JobFilter): Promise<JobList> {
  const out = await call(scope === "all" ? "searchAll" : "search", { ...filter });
  return { rows: records(out.rows).map(toJobRow), enabled: out.enabled === true, stopped: out.stopYn === "Y", maxJobs: count(out.maxJobs) };
}


export async function getJob(jobId: string): Promise<JobForm> {
  const out = await call("get", { jobId });
  if (!isRecord(out.job)) throw new Error("예약을 찾을 수 없습니다.");
  const j = out.job;
  return {
    jobId: text(j.jobId),
    jobNm: text(j.jobNm),
    rptId: text(j.rptId),
    // 되풀이하는 예약은 매일·매주처럼 등록했어도 주기 식으로 읽는다 — 예약 창의 주기 입력이 쉬운 설정으로 풀어 보인다.
    repeatTp: text(j.repeatTp) === "ONCE" ? "ONCE" : "CRON",
    days: text(j.days).split(",").map(Number).filter((d) => d >= 1 && d <= 7),
    dayOfMonth: text(j.dayOfMonth) || "1",
    runDate: text(j.runDate),
    time: text(j.time) || "07:00",
    cronExpr: text(j.cronExpr) || "0 7 * * *",
    keepForm: true,
    receivers: texts(j.receivers),
    ver: j.ver === null || j.ver === undefined ? null : count(j.ver),
    doc: text(j.rptId) === AI_DOC ? toDoc(j) : EMPTY_DOC,
  };
}

export async function listReports(): Promise<ReportOption[]> {
  const out = await call("reports");
  return records(out.reports).map((r) => ({
    rptId: text(r.rptId),
    rptNm: text(r.rptNm),
    rptDesc: text(r.rptDesc),
    denyReason: text(r.denyReason),
    ownerOnly: r.ownerOnly === true,
    users: toUsers(r.users),
  }));
}

const toUsers = (v: unknown): ReportUser[] => records(v).map((u) => ({ userId: text(u.userId), userNm: text(u.userNm), deptCd: text(u.deptCd) }));

/** 새 담당자로 고를 수 있는 사용자 — 이 예약을 실행할 권한이 있는 사람만 온다. */
export async function searchOwners(jobId: string, keyword: string): Promise<ReportUser[]> {
  return toUsers((await call("ownerSearch", { jobId, keyword })).users);
}

export async function changeOwner(jobId: string, ownerUsrId: string, ver: number): Promise<void> {
  await call("changeOwner", { jobId, ownerUsrId, ver });
}

/** 폼의 요청·프롬프트·주기 → 기본 프롬프트와 보고서 구성. AI 가 맞춤 레포트를 골라 구성하고 서버가 조회해 보므로 1분쯤 걸린다. 저장하지 않는다. */
export async function draftDoc(form: JobForm, opts: { pageId?: string | null; signal?: AbortSignal } = {}): Promise<DocDraft> {
  const { request, prompt, extra } = form.doc;
  const out = await call("draft", { reqTxt: request.trim(), promptTxt: prompt.trim(), addPromptTxt: extra.trim(), pageId: opts.pageId, ...repeatParams(form), ...(form.keepForm && canKeepForm(form) ? { keepYn: "Y", planJson: form.doc.planJson } : {}) }, opts.signal);
  return { title: text(out.title), prompt: text(out.promptTxt), planJson: text(out.planJson), outline: texts(out.outline), tables: texts(out.tables), fixedDates: texts(out.fixedDates) };
}

/** 저장하지 않고 권한·값만 확인한다. */
export async function previewJob(form: JobForm): Promise<JobPreview> {
  const out = await call("preview", scheduleParams(form));
  return { scheduleDesc: text(out.scheduleDesc), nextRuns: texts(out.nextRuns), enabled: out.enabled === true };
}

/** reqTxt 는 AI 도우미로 등록할 때 사용자가 쓴 말이다. */
export async function saveJob(form: JobForm, reqTxt?: string): Promise<void> {
  await call("save", { ...scheduleParams(form), ver: form.ver, reqTxt: reqTxt ?? (form.rptId === AI_DOC ? form.doc.request.trim() : undefined) });
}

export async function setJobUse(jobId: string, useYn: "Y" | "N"): Promise<void> {
  await call("setUse", { jobId, useYn });
}

export async function deleteJob(jobId: string): Promise<void> {
  await call("delete", { jobId });
}

export async function runJobNow(jobId: string): Promise<{ accepted: boolean; message: string }> {
  const out = await call("runNow", { jobId });
  return { accepted: out.accepted === true, message: text(out.message) };
}

export async function setStopAll(stop: boolean): Promise<void> {
  await call("stopAll", { stopYn: stop ? "Y" : "N" });
}
