"use client";

/**
 * 예약 등록·변경 창. 「한 번」 은 날짜와 시각을, 「반복」 은 예약 작업 관리와 같은 주기 입력을 받는다.
 * 값이 바뀌면 서버에 미리 보기(preview)를 요청해 다음 실행 시각과 막히는 이유(권한·개수 상한)를 저장 전에 보인다.
 */
import { useEffect, useMemo, useRef, useState } from "react";

import { CronInput } from "@dk-oasis/shared/cron-input";
import { DETAIL_LABEL_CELL, DETAIL_TABLE_STYLE, DETAIL_VALUE_CELL } from "@dk-oasis/shared/layout";
import { Button, DatePicker, Input, MultiSelectComboBox, NoticeBox, Select } from "@dk-oasis/shared/form";
import { Modal } from "@dk-oasis/shared/modal";
import { useMessage } from "@dk-oasis/shared/message-provider";

import { draftDoc, getJob, listReports, previewJob, saveJob } from "./api";
import { JobDocFields } from "./JobDocFields";
import { canKeepForm, checkJob, editDoc, emptyJob, errorText, fixedNotice, MIN_GAP_MIN, needsDraft, nextDateAt, REPEAT_OPTIONS, shortDateTime, withDraft, withReport } from "./model";
import { AI_DOC, type JobForm, type JobPreview, type RepeatTp, type ReportOption } from "./types";

const PREVIEW_DELAY_MS = 400;

export interface JobFormModalProps {
  /** 고칠 예약. 새 예약이면 "". */
  jobId: string;
  /** 새 예약의 처음 값 — 한 번 실행한 결과를 반복 예약으로 등록할 때. 없으면 빈 폼이다. */
  initial?: JobForm;
  /** 처음 값에 대해 저장하기 전에 알릴 것. */
  notice?: string;
  onClose: () => void;
  onSaved: () => void;
}

/** 열 때마다 새로 마운트한다(부모가 닫으면 그리지 않는다). */
export function JobFormModal({ jobId, initial, notice, onClose, onSaved }: JobFormModalProps) {
  const { showMessage } = useMessage();
  const [form, setForm] = useState<JobForm | null>(null);
  const [reports, setReports] = useState<ReportOption[]>([]);
  const [preview, setPreview] = useState<JobPreview | null>(null);
  const [problem, setProblem] = useState("");
  const [saving, setSaving] = useState(false);
  const [drafting, setDrafting] = useState(false);
  /** 창을 닫으면 구성을 기다리지 않는다. */
  const closed = useRef<AbortController | null>(null);
  useEffect(() => {
    const ctl = new AbortController();
    closed.current = ctl;
    return () => ctl.abort();
  }, []);

  useEffect(() => {
    let alive = true;
    Promise.all([listReports(), jobId ? getJob(jobId) : null])
      .then(([options, job]) => {
        if (!alive) return;
        setReports(options);
        const blank = emptyJob(options.find((r) => !r.denyReason)?.rptId ?? options[0]?.rptId ?? "");
        // 먼저 한 번 실행해 결과를 확인하고 반복으로 등록하는 순서라 「한 번」 으로 연다.
        setForm(job ?? initial ?? { ...blank, repeatTp: "ONCE", runDate: nextDateAt(blank.time, new Date()) });
      })
      .catch((e: unknown) => {
        if (alive) setProblem(errorText(e));
      });
    return () => {
      alive = false;
    };
    // 처음 값은 열 때 한 번만 쓴다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jobId]);

  const previewSeq = useRef(0);
  useEffect(() => {
    if (!form) return undefined;
    const mine = ++previewSeq.current;
    const timer = setTimeout(() => {
      const invalid = checkJob(form);
      if (invalid) {
        setPreview(null);
        setProblem(invalid);
        return;
      }
      if (needsDraft(form)) {
        // 구성이 있어야 서버가 검사할 수 있다. 저장할 때 구성한다.
        setPreview(null);
        setProblem("");
        return;
      }
      previewJob(form).then(
        (p) => {
          if (mine !== previewSeq.current) return;
          setPreview(p);
          setProblem("");
        },
        (e: unknown) => {
          if (mine !== previewSeq.current) return;
          setPreview(null);
          setProblem(errorText(e));
        },
      );
    }, PREVIEW_DELAY_MS);
    return () => clearTimeout(timer);
  }, [form]);

  const report = reports.find((r) => r.rptId === form?.rptId);
  const reportOptions = useMemo(() => reports.map((r) => ({ value: r.rptId, label: r.rptNm })), [reports]);
  const users = useMemo(() => (report?.users ?? []).map((u) => ({ value: u.userId, label: `${u.userNm || u.userId} (${u.userId})` })), [report]);

  const patch = (p: Partial<JobForm>) => setForm((prev) => (prev ? { ...prev, ...p } : prev));
  const busy = !form || saving || drafting;
  const composed = form?.rptId === AI_DOC;
  const fixed = form ? fixedNotice(form) : null;

  const handleReport = (rptId: string) => {
    const next = reports.find((r) => r.rptId === rptId);
    if (next) setForm((prev) => (prev ? withReport(prev, next) : prev));
  };

  /** 「한 번」 으로 바꾸면 그 시각이 다음에 오는 날을 넣어 둔다. */
  const handleRepeat = (repeatTp: RepeatTp) =>
    setForm((prev) => (prev ? { ...prev, repeatTp, runDate: repeatTp === "ONCE" && !prev.runDate ? nextDateAt(prev.time, new Date()) : prev.runDate } : prev));

  /** AI 에게 구성을 시킨다. 실패하면 안내하고 null. */
  const draft = async (target: JobForm): Promise<JobForm | null> => {
    setDrafting(true);
    try {
      const next = withDraft(target, await draftDoc(target, { signal: closed.current?.signal }));
      setForm(next);
      return next;
    } catch (e) {
      if (!closed.current?.signal.aborted) showMessage({ title: "오류", message: errorText(e), alertType: "error" });
      return null;
    } finally {
      setDrafting(false);
    }
  };

  const handleDraft = () => {
    if (!form) return;
    if (!form.doc.request.trim() && !form.doc.prompt.trim()) {
      showMessage({ message: "어떤 보고서를 만들지 요청을 입력하세요.", alertType: "warning" });
      return;
    }
    void draft(form);
  };

  const handleSave = async () => {
    if (!form) return;
    const invalid = checkJob(form);
    if (invalid) {
      showMessage({ message: invalid, alertType: "warning" });
      return;
    }
    const ready = needsDraft(form) ? await draft(form) : form;
    if (!ready) return;
    setSaving(true);
    try {
      await saveJob(ready);
      showMessage({ message: "저장되었습니다.", alertType: "success", toast: true });
      onSaved();
      onClose();
    } catch (e) {
      showMessage({ title: "오류", message: errorText(e), alertType: "error" });
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      title={jobId ? "AI 예약 변경" : "AI 예약 등록"}
      size={composed ? "lg" : "md"}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>취소</Button>
          <Button variant="primary" onClick={() => void handleSave()} disabled={busy}>
            저장
          </Button>
        </>
      }
    >
      <table style={DETAIL_TABLE_STYLE}>
        <tbody>
          <tr>
            <th style={DETAIL_LABEL_CELL}>보고서 양식 *</th>
            <td style={DETAIL_VALUE_CELL}>
              <Select value={form?.rptId ?? ""} options={reportOptions} disabled={busy} onChange={handleReport} aria-label="보고서 양식" />
              {report?.rptDesc ? (
                <div style={{ marginTop: 4, fontSize: "var(--font-size-sm)", color: "var(--color-text-muted)" }} data-testid="ai-job-report-desc">
                  {report.rptDesc}
                </div>
              ) : null}
            </td>
          </tr>
          {composed && form ? (
            <JobDocFields
              doc={form.doc}
              keepForm={canKeepForm(form) ? form.keepForm : null}
              disabled={busy}
              drafting={drafting}
              onChange={(change) => setForm((prev) => (prev ? editDoc(prev, change) : prev))}
              onKeepForm={(keepForm) => patch({ keepForm })}
              onDraft={handleDraft}
            />
          ) : null}
          <tr>
            <th style={DETAIL_LABEL_CELL}>예약 이름</th>
            <td style={DETAIL_VALUE_CELL}>
              <Input
                value={form?.jobNm ?? ""}
                maxLength={100}
                placeholder={composed ? "비워 두면 보고서 제목으로 저장합니다" : (report?.rptNm ?? "")}
                disabled={busy}
                onChange={(v) => patch({ jobNm: v })}
                aria-label="예약 이름"
              />
            </td>
          </tr>
          <tr>
            <th style={DETAIL_LABEL_CELL}>반복 *</th>
            <td style={DETAIL_VALUE_CELL}>
              <Select
                value={form?.repeatTp === "ONCE" ? "ONCE" : "CRON"}
                options={REPEAT_OPTIONS}
                disabled={busy}
                onChange={(v) => handleRepeat(v as RepeatTp)}
                aria-label="반복"
              />
            </td>
          </tr>
          {form?.repeatTp === "ONCE" ? (
            <tr>
              <th style={DETAIL_LABEL_CELL}>실행 날짜 *</th>
              <td style={DETAIL_VALUE_CELL}>
                <DatePicker value={form.runDate} disabled={busy} onChange={(v) => patch({ runDate: v })} aria-label="실행 날짜" />
              </td>
            </tr>
          ) : null}
          {form && form.repeatTp !== "ONCE" ? (
            <tr>
              <th style={DETAIL_LABEL_CELL}>실행 주기 *</th>
              <td style={DETAIL_VALUE_CELL}>
                <CronInput value={form.cronExpr} disabled={busy} minGapMin={MIN_GAP_MIN} previewCount={3} onChange={(v) => patch({ cronExpr: v })} />
              </td>
            </tr>
          ) : (
            <tr>
              <th style={DETAIL_LABEL_CELL}>실행 시각 *</th>
              <td style={DETAIL_VALUE_CELL}>
                <Input type="time" value={form?.time ?? ""} disabled={busy} onChange={(v) => patch({ time: v.slice(0, 5) })} aria-label="실행 시각" />
              </td>
            </tr>
          )}
          {composed ? null : (
            <tr>
              <th style={DETAIL_LABEL_CELL}>받는 사람</th>
              <td style={DETAIL_VALUE_CELL}>
                <MultiSelectComboBox
                  data={users}
                  value={form?.receivers ?? []}
                  placeholder={report?.ownerOnly ? "담당자만 받을 수 있는 레포트입니다" : "담당자는 항상 받습니다"}
                  disabled={busy || users.length === 0}
                  onChange={(ids) => patch({ receivers: ids })}
                  aria-label="받는 사람"
                />
              </td>
            </tr>
          )}
          <tr>
            <th style={DETAIL_LABEL_CELL}>다음 실행</th>
            <td style={DETAIL_VALUE_CELL} data-testid="ai-job-next">
              {preview ? preview.nextRuns.map(shortDateTime).join(", ") : "-"}
            </td>
          </tr>
        </tbody>
      </table>
      {notice ? <NoticeBox tone="primary">{notice}</NoticeBox> : null}
      {fixed ? (
        <NoticeBox tone="warning" testId="ai-job-fixed">
          {fixed}
        </NoticeBox>
      ) : null}
      {problem ? (
        <NoticeBox tone="warning" alert testId="ai-job-problem">
          {problem}
        </NoticeBox>
      ) : null}
    </Modal>
  );
}
