"use client";

/** 불량 이미지 등록 팝업. 이미지 여러 장에 같은 업무 정보를 붙인다. 서버를 부르지 않는다(샘플). */
import { useEffect, useState } from "react";
import { DETAIL_LABEL_CELL, DETAIL_TABLE_STYLE, DETAIL_VALUE_CELL } from "@dk-oasis/shared/layout";
import { Button, DatePicker, Input, Select, Textarea } from "@dk-oasis/shared/form";
import { ImageFileInput } from "@dk-oasis/shared/image-gallery";
import { Modal } from "@dk-oasis/shared/modal";
import { useMessage } from "@dk-oasis/shared/message-provider";
import { formatDateStr, today } from "@dk-oasis/shared/utils";
import { DEFECT_TYPES, LINES, checkForm, emptyForm, withPlaceholder, type DefectForm } from "./types";

const LINE_OPTIONS = withPlaceholder(LINES);
const DEFECT_OPTIONS = withPlaceholder(DEFECT_TYPES);
const todayStr = () => formatDateStr(today());

export interface RegisterModalProps {
  open: boolean;
  onClose: () => void;
  onRegister: (files: File[], form: DefectForm) => void;
}

export function RegisterModal({ open, onClose, onRegister }: RegisterModalProps) {
  const { showMessage } = useMessage();
  const [files, setFiles] = useState<File[]>([]);
  const [form, setForm] = useState<DefectForm>(() => emptyForm(todayStr()));

  // 열 때마다 빈 폼으로 시작한다.
  useEffect(() => {
    if (!open) return;
    setFiles([]);
    setForm(emptyForm(todayStr()));
  }, [open]);

  const setField = (key: keyof DefectForm, value: string) => setForm((prev) => ({ ...prev, [key]: value }));

  const handleSave = () => {
    const problem = checkForm(form, files.length, todayStr());
    if (problem) {
      showMessage({ message: problem, alertType: "warning" });
      return;
    }
    onRegister(files, { ...form, coilNo: form.coilNo.trim().toUpperCase(), remark: form.remark.trim() });
    onClose();
  };

  return (
    <Modal
      open={open}
      title="불량 이미지 등록"
      size="lg"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>취소</Button>
          <Button variant="primary" onClick={handleSave}>
            저장
          </Button>
        </>
      }
    >
      <table style={DETAIL_TABLE_STYLE}>
        <tbody>
          <tr>
            <th style={DETAIL_LABEL_CELL}>이미지 *</th>
            <td style={DETAIL_VALUE_CELL}>
              <ImageFileInput aria-label="이미지" value={files} onChange={setFiles} testId="defect-img-files" />
            </td>
          </tr>
          <tr>
            <th style={DETAIL_LABEL_CELL}>코일 번호 *</th>
            <td style={DETAIL_VALUE_CELL}>
              <Input aria-label="코일 번호" value={form.coilNo} maxLength={20} onChange={(v) => setField("coilNo", v)} />
            </td>
          </tr>
          <tr>
            <th style={DETAIL_LABEL_CELL}>라인 *</th>
            <td style={DETAIL_VALUE_CELL}>
              <Select aria-label="라인" options={LINE_OPTIONS} value={form.lineCd} onChange={(v) => setField("lineCd", v)} />
            </td>
          </tr>
          <tr>
            <th style={DETAIL_LABEL_CELL}>불량 유형 *</th>
            <td style={DETAIL_VALUE_CELL}>
              <Select aria-label="불량 유형" options={DEFECT_OPTIONS} value={form.defectTp} onChange={(v) => setField("defectTp", v)} />
            </td>
          </tr>
          <tr>
            <th style={DETAIL_LABEL_CELL}>촬영일 *</th>
            <td style={DETAIL_VALUE_CELL}>
              <DatePicker aria-label="촬영일" value={form.photoDd} onChange={(v) => setField("photoDd", v)} />
            </td>
          </tr>
          <tr>
            <th style={DETAIL_LABEL_CELL}>비고</th>
            <td style={DETAIL_VALUE_CELL}>
              <Textarea aria-label="비고" value={form.remark} maxLength={200} rows={2} onChange={(v) => setField("remark", v)} />
            </td>
          </tr>
        </tbody>
      </table>
    </Modal>
  );
}
