"use client";

/** 예약 창에서 AI 가 구성하는 보고서의 칸 — 요청, 기본 프롬프트(AI 가 쓰고 사용자가 고침), 추가 프롬프트, 구성 결과. */
import { DETAIL_LABEL_CELL, DETAIL_VALUE_CELL } from "@dk-oasis/shared/layout";
import { Button, Checkbox, Textarea } from "@dk-oasis/shared/form";

import { DOC_LIMITS } from "./model";
import type { JobDoc } from "./types";

const HINT = { marginTop: 4, fontSize: "var(--font-size-sm)", color: "var(--color-text-muted)" } as const;

export interface JobDocFieldsProps {
  doc: JobDoc;
  /** 양식 고정. 한 번만 실행하거나 아직 구성하지 않았으면 null(칸이 없다). */
  keepForm: boolean | null;
  disabled: boolean;
  /** 지금 AI 가 구성하는 중인가. */
  drafting: boolean;
  onChange: (change: Partial<Pick<JobDoc, "request" | "prompt" | "extra">>) => void;
  onKeepForm: (keep: boolean) => void;
  onDraft: () => void;
}

export function JobDocFields({ doc, keepForm, disabled, drafting, onChange, onKeepForm, onDraft }: JobDocFieldsProps) {
  const made = doc.planJson !== "";
  return (
    <>
      <tr>
        <th style={DETAIL_LABEL_CELL}>요청 *</th>
        <td style={DETAIL_VALUE_CELL}>
          <Textarea
            value={doc.request}
            rows={2}
            maxLength={DOC_LIMITS.request}
            placeholder="예: 기존 컬럼 관리의 진행현황을 시스템별로 정리해줘"
            disabled={disabled}
            onChange={(v) => onChange({ request: v })}
            aria-label="요청"
          />
        </td>
      </tr>
      <tr>
        <th style={DETAIL_LABEL_CELL}>기본 프롬프트</th>
        <td style={DETAIL_VALUE_CELL}>
          <Textarea
            value={doc.prompt}
            rows={7}
            maxLength={DOC_LIMITS.prompt}
            placeholder="비워 두면 요청에 맞게 AI가 작성합니다. 작성된 내용은 고칠 수 있습니다"
            disabled={disabled}
            onChange={(v) => onChange({ prompt: v })}
            aria-label="기본 프롬프트"
          />
        </td>
      </tr>
      <tr>
        <th style={DETAIL_LABEL_CELL}>추가 프롬프트</th>
        <td style={DETAIL_VALUE_CELL}>
          <Textarea
            value={doc.extra}
            rows={2}
            maxLength={DOC_LIMITS.extra}
            placeholder="더 넣거나 바꿀 내용. 예: 보류 항목은 담당자가 볼 수 있게 목록으로 넣어줘"
            disabled={disabled}
            onChange={(v) => onChange({ extra: v })}
            aria-label="추가 프롬프트"
          />
        </td>
      </tr>
      <tr>
        <th style={DETAIL_LABEL_CELL}>보고서 구성</th>
        <td style={DETAIL_VALUE_CELL}>
          <div style={{ display: "flex", alignItems: "center", gap: "var(--spacing-md)" }}>
            <Button size="sm" onClick={onDraft} disabled={disabled}>
              {made ? "다시 구성" : "AI로 구성"}
            </Button>
            {keepForm === null ? null : <Checkbox label="양식 고정" checked={keepForm} disabled={disabled} onChange={onKeepForm} />}
          </div>
          {keepForm === null ? null : (
            <div style={HINT} data-testid="ai-job-keep">
              {keepForm
                ? "다시 구성해도 쪽·차트·표는 그대로 두고 기간과 조건만 바꿉니다. 실행할 때는 언제나 저장된 양식을 사용합니다"
                : "다시 구성하면 AI가 양식을 새로 만듭니다. 실행할 때는 언제나 저장된 양식을 사용합니다"}
            </div>
          )}
          <div style={HINT} data-testid="ai-job-doc-state">
            {drafting
              ? "AI가 자료를 고르고 보고서를 구성하고 있습니다. 1분쯤 걸립니다"
              : !made
                ? "저장하기 전에 구성을 먼저 확인할 수 있습니다. 구성하지 않고 저장하면 저장할 때 구성합니다"
                : doc.stale
                  ? "요청이나 프롬프트가 바뀌었습니다. 저장할 때 다시 구성합니다"
                  : `사용 자료: ${doc.tables.join(", ") || "-"}`}
          </div>
          {made ? (
            <ol style={{ margin: "var(--spacing-xs) 0 0", paddingLeft: "1.4em", lineHeight: 1.7 }} data-testid="ai-job-doc-outline">
              {doc.outline.map((page, i) => (
                <li key={i}>{page}</li>
              ))}
            </ol>
          ) : null}
        </td>
      </tr>
    </>
  );
}
