"use client";

import { useMemo } from "react";
import { useFormScreenOps } from "@dk-oasis/shared/screen-ops";

const noop = () => {};

/**
 * 버전 확정 창이 열려 있는 동안 확정 대상(코드·룰 + 버전)과 적용 시작 일시를 읽기 전용 폼으로 화면 조작 등록소에 올린다.
 * AI 도우미의 창 [확인] 확인 카드가 이 폼을 싣는다 — 폼 제목은 창 제목과 같아야 같은 자리의 폼이 된다.
 * 창이 닫히면 값이 null 이라 카드에 오르지 않는다. AI 는 칸을 고칠 수 없다.
 */
export function useConfirmCard(title: string, open: boolean, target: string, applyFrom: string): void {
  const fields = useMemo(
    () => [
      { key: "target", label: "확정 대상", readOnly: true },
      { key: "applyFrom", label: "적용 시작 일시", readOnly: true },
    ],
    [],
  );
  const values = useMemo(() => (open ? { target, applyFrom } : null), [open, target, applyFrom]);
  useFormScreenOps({ formId: "confirmTarget", title, fields, values, recordKey: target || "확정", dirty: false, dialog: true, onChange: noop });
}
