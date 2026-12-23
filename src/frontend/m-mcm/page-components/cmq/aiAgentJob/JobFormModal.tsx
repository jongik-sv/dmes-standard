"use client";

/**
 * 예약 등록·변경 창. 반복 종류·요일·시각만 받고 crontab 식은 서버가 만든다.
 * 값이 바뀌면 서버에 미리 보기(preview)를 요청해 다음 실행 시각과 막히는 이유(권한·개수 상한)를 저장 전에 보인다.
 */
import { useEffect, useMemo, useRef, useState } from "react";

import { DETAIL_LABEL_CELL, DETAIL_TABLE_STYLE, DETAIL_VALUE_CELL } from "@dk-oasis/shared/layout";
import { Button, Checkbox, DatePicker, Input, MultiSelectComboBox, NoticeBox, Select } from "@dk-oasis/shared/form";
import { Modal } from "@dk-oasis/shared/modal";
import { useMessage } from "@dk-oasis/shared/message-provider";

import { getJob, listReports, previewJob, saveJob } from "./api";
import { checkJob, emptyJob, errorText, MONTH_DAY_OPTIONS, nextDateAt, REPEAT_OPTIONS, shortDateTime, WEEK_DAYS, withReport } from "./model";
import type { JobForm, JobPreview, RepeatTp, ReportOption } from "./types";

const PREVIEW_DELAY_MS = 400;

export interface JobFormModalProps {
  /** 고칠 예약. 새 예약이면 "". */
  jobId: string;
  onClose: () => void;
  onSaved: () => void;
}

/** 열 때마다 새로 마운트한다(부모가 닫으면 그리지 않는다). */
export function JobFormModal({ jobId, onClose, onSaved }: JobFormModalProps) {
  const { showMessage } = useMessage();
  const [form, setForm] = useState<JobForm | null>(null);
  const [reports, setReports] = useState<ReportOption[]>([]);
  const [preview, setPreview] = useState<JobPreview | null>(null);
  const [problem, setProblem] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let alive = true;
    Promise.all([listReports(), jobId ? getJob(jobId) : null])
      .then(([options, job]) => {
        if (!alive) return;
        setReports(options);
        setForm(job ?? emptyJob(options.find((r) => !r.denyReason)?.rptId ?? options[0]?.rptId ?? ""));
      })
      .catch((e: unknown) => {
        if (alive) setProblem(errorText(e));
      });
    return () => {
      alive = false;
    };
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
  const busy = !form || saving;

  const handleReport = (rptId: string) => {
    const next = reports.find((r) => r.rptId === rptId);
    if (next) setForm((prev) => (prev ? withReport(prev, next) : prev));
  };

  /** 「한 번」 으로 바꾸면 그 시각이 다음에 오는 날을 넣어 둔다. */
  const handleRepeat = (repeatTp: RepeatTp) =>
    setForm((prev) => (prev ? { ...prev, repeatTp, runDate: repeatTp === "ONCE" && !prev.runDate ? nextDateAt(prev.time, new Date()) : prev.runDate } : prev));

  const toggleDay = (day: number, on: boolean) =>
    setForm((prev) => (prev ? { ...prev, days: on ? [...prev.days, day] : prev.days.filter((d) => d !== day) } : prev));

  const handleSave = async () => {
    if (!form) return;
    const invalid = checkJob(form);
    if (invalid) {
      showMessage({ message: invalid, alertType: "warning" });
      return;
    }
    setSaving(true);
    try {
      await saveJob(form);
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
      size="md"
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
          <tr>
            <th style={DETAIL_LABEL_CELL}>예약 이름</th>
            <td style={DETAIL_VALUE_CELL}>
              <Input
                value={form?.jobNm ?? ""}
                maxLength={100}
                placeholder={report?.rptNm ?? ""}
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
                value={form?.repeatTp ?? "DAILY"}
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
          {form?.repeatTp === "WEEKLY" ? (
            <tr>
              <th style={DETAIL_LABEL_CELL}>요일 *</th>
              <td style={DETAIL_VALUE_CELL}>
                <div style={{ display: "flex", flexWrap: "wrap", gap: "var(--spacing-sm)" }}>
                  {WEEK_DAYS.map((name, i) => (
                    <Checkbox key={name} label={name} checked={form.days.includes(i + 1)} disabled={busy} onChange={(on) => toggleDay(i + 1, on)} />
                  ))}
                </div>
              </td>
            </tr>
          ) : null}
          {form?.repeatTp === "MONTHLY" ? (
            <tr>
              <th style={DETAIL_LABEL_CELL}>일자 *</th>
              <td style={DETAIL_VALUE_CELL}>
                <Select value={form.dayOfMonth} options={MONTH_DAY_OPTIONS} disabled={busy} onChange={(v) => patch({ dayOfMonth: v })} aria-label="일자" />
              </td>
            </tr>
          ) : null}
          <tr>
            <th style={DETAIL_LABEL_CELL}>실행 시각 *</th>
            <td style={DETAIL_VALUE_CELL}>
              <Input type="time" value={form?.time ?? ""} disabled={busy} onChange={(v) => patch({ time: v.slice(0, 5) })} aria-label="실행 시각" />
            </td>
          </tr>
          <tr>
            <th style={DETAIL_LABEL_CELL}>받는 사람</th>
            <td style={DETAIL_VALUE_CELL}>
              <MultiSelectComboBox
                data={users}
                value={form?.receivers ?? []}
                placeholder={report?.ownerOnly ? "등록자만 받을 수 있는 레포트입니다" : "등록자는 항상 받습니다"}
                disabled={busy || users.length === 0}
                onChange={(ids) => patch({ receivers: ids })}
                aria-label="받는 사람"
              />
            </td>
          </tr>
          <tr>
            <th style={DETAIL_LABEL_CELL}>다음 실행</th>
            <td style={DETAIL_VALUE_CELL} data-testid="ai-job-next">
              {preview ? preview.nextRuns.map(shortDateTime).join(", ") : "-"}
            </td>
          </tr>
        </tbody>
      </table>
      {problem ? (
        <NoticeBox tone="warning" alert testId="ai-job-problem">
          {problem}
        </NoticeBox>
      ) : null}
    </Modal>
  );
}
