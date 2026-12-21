"use client";

/**
 * 탭 ② 의 작은 창 — 보류 사유, 합성어 직접 추가, 참고 사전 올리기, 일괄 등록 결과.
 * 입력 값은 창 안에 두고 [실행] 때만 탭에 넘긴다.
 */
import { memo, useEffect, useRef, useState } from "react";

import { Modal } from "@dk-oasis/shared/modal";
import { Button, Input, NoticeBox, Textarea } from "@dk-oasis/shared/form";
import { DETAIL_LABEL_CELL, DETAIL_TABLE_STYLE, DETAIL_VALUE_CELL } from "@dk-oasis/shared/layout";
import { MutedText } from "@dk-oasis/shared/card";

import { isAbbrGroup } from "./CandHelpers";
import { DEFAULT_REF_SRC } from "./CandTypes";

// ── 보류 ──────────────────────────────────────────────────────────────────

export const CandHoldModal = memo(function CandHoldModal({
  open,
  word,
  busy,
  onClose,
  onSubmit,
}: {
  open: boolean;
  word: string;
  busy: boolean;
  onClose: () => void;
  onSubmit: (memo: string) => void;
}) {
  const [memo, setMemo] = useState("");
  useEffect(() => {
    if (open) setMemo("");
  }, [open]);
  return (
    <Modal
      open={open}
      title="보류"
      size="sm"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>취소</Button>
          <Button variant="primary" disabled={busy} onClick={() => onSubmit(memo.trim())}>
            보류
          </Button>
        </>
      }
    >
      <table style={DETAIL_TABLE_STYLE}>
        <tbody>
          <tr>
            <th style={DETAIL_LABEL_CELL}>낱말</th>
            <td style={DETAIL_VALUE_CELL}>「{word}」</td>
          </tr>
          <tr>
            <th style={DETAIL_LABEL_CELL}>메모</th>
            <td style={DETAIL_VALUE_CELL}>
              <Textarea value={memo} onChange={setMemo} rows={3} placeholder="확인할 내용(예: 정전 停電·정전 도장 중 확인)" aria-label="보류 메모" />
            </td>
          </tr>
        </tbody>
      </table>
    </Modal>
  );
});

// ── 합성어 직접 추가 ─────────────────────────────────────────────────────

export const CompoundAddModal = memo(function CompoundAddModal({
  open,
  initial,
  busy,
  onClose,
  onSubmit,
}: {
  open: boolean;
  /** 추천 행을 눌러 열면 그 값으로 채운다. */
  initial: { termName: string; abbrGroup: string } | null;
  busy: boolean;
  onClose: () => void;
  onSubmit: (termName: string, abbrGroup: string) => void;
}) {
  const [termName, setTermName] = useState("");
  const [abbrGroup, setAbbrGroup] = useState("");
  useEffect(() => {
    if (!open) return;
    setTermName(initial?.termName ?? "");
    setAbbrGroup(initial?.abbrGroup ?? "");
  }, [initial, open]);
  const abbr = abbrGroup.trim().toUpperCase();
  const abbrBad = abbr !== "" && !isAbbrGroup(abbr);
  const ready = termName.trim() !== "" && abbr !== "" && !abbrBad;
  return (
    <Modal
      open={open}
      title="합성어 직접 추가"
      size="sm"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>취소</Button>
          <Button variant="primary" disabled={busy || !ready} onClick={() => onSubmit(termName.trim(), abbr)}>
            추가
          </Button>
        </>
      }
    >
      <table style={DETAIL_TABLE_STYLE}>
        <tbody>
          <tr>
            <th style={DETAIL_LABEL_CELL}>용어명 *</th>
            <td style={DETAIL_VALUE_CELL}>
              <Input value={termName} onChange={setTermName} placeholder="매수" aria-label="합성어 용어명" />
            </td>
          </tr>
          <tr>
            <th style={DETAIL_LABEL_CELL}>약어 묶음 *</th>
            <td style={DETAIL_VALUE_CELL}>
              <Input
                value={abbrGroup}
                onChange={setAbbrGroup}
                placeholder="SHT_CNT"
                aria-label="합성어 약어 묶음"
                error={abbrBad ? "약어 둘 이상을 _ 로 이어 쓰세요(예: SHT_CNT)." : undefined}
              />
            </td>
          </tr>
        </tbody>
      </table>
      <MutedText>구성 용어는 약어로 사전에서 찾아 채웁니다. 등록하면 그 낱말이 든 설명을 다시 분해합니다.</MutedText>
    </Modal>
  );
});

// ── 참고 사전 올리기 ─────────────────────────────────────────────────────

export const RefUploadModal = memo(function RefUploadModal({
  open,
  busy,
  onClose,
  onSubmit,
}: {
  open: boolean;
  busy: boolean;
  onClose: () => void;
  onSubmit: (srcName: string, file: File) => void;
}) {
  const [srcName, setSrcName] = useState(DEFAULT_REF_SRC);
  const [file, setFile] = useState<File | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!open) return;
    setSrcName(DEFAULT_REF_SRC);
    setFile(null);
    if (inputRef.current) inputRef.current.value = "";
  }, [open]);
  const ready = srcName.trim() !== "" && file != null;
  return (
    <Modal
      open={open}
      title="참고 사전 올리기"
      size="md"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>취소</Button>
          <Button variant="primary" disabled={busy || !ready} onClick={() => file && onSubmit(srcName.trim(), file)}>
            올리기
          </Button>
        </>
      }
    >
      <NoticeBox tone="primary">기준은 DMES 용어 사전입니다. 참고 사전은 상세 「참고사항」 에만 보이고, 등록·분해·약어 판단에 쓰지 않습니다.</NoticeBox>
      <table style={DETAIL_TABLE_STYLE}>
        <tbody>
          <tr>
            <th style={DETAIL_LABEL_CELL}>출처 *</th>
            <td style={DETAIL_VALUE_CELL}>
              <Input value={srcName} onChange={setSrcName} aria-label="참고 사전 출처" />
            </td>
          </tr>
          <tr>
            <th style={DETAIL_LABEL_CELL}>파일 *</th>
            <td style={DETAIL_VALUE_CELL}>
              <span style={{ display: "inline-flex", gap: "var(--spacing-xs)", alignItems: "center" }}>
                <Button size="sm" onClick={() => inputRef.current?.click()}>
                  파일 고르기
                </Button>
                <span data-testid="lgc-ref-file-name">{file?.name ?? "고른 파일 없음"}</span>
              </span>
              <input
                ref={inputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                hidden
                data-testid="lgc-ref-file"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              />
            </td>
          </tr>
        </tbody>
      </table>
      <MutedText>같은 출처로 다시 올리면 그 출처의 옛 행을 바꿉니다.</MutedText>
    </Modal>
  );
});

// ── 일괄 등록 결과 ───────────────────────────────────────────────────────

export interface RegisterLine {
  candId: number;
  word: string;
  ok: boolean;
  message: string;
}

const RESULT_TABLE = { ...DETAIL_TABLE_STYLE, width: "100%" } as const;

export const RegisterResultModal = memo(function RegisterResultModal({
  lines,
  okCount,
  failCount,
  onClose,
}: {
  lines: RegisterLine[] | null;
  okCount: number;
  failCount: number;
  onClose: () => void;
}) {
  return (
    <Modal open={lines != null} title="일괄 등록 결과" size="md" onClose={onClose} footer={<Button onClick={onClose}>닫기</Button>}>
      <NoticeBox tone={failCount > 0 ? "warning" : "success"} testId="lgc-cand-register-summary">
        등록 {okCount.toLocaleString()}건 · 못 함 {failCount.toLocaleString()}건
      </NoticeBox>
      <table style={RESULT_TABLE} data-testid="lgc-cand-register-result">
        <thead>
          <tr>
            <th scope="col" style={DETAIL_LABEL_CELL}>낱말</th>
            <th scope="col" style={DETAIL_LABEL_CELL}>결과</th>
            <th scope="col" style={DETAIL_LABEL_CELL}>내용</th>
          </tr>
        </thead>
        <tbody>
          {(lines ?? []).map((l) => (
            <tr key={l.candId}>
              <td style={DETAIL_VALUE_CELL}>{l.word}</td>
              <td style={DETAIL_VALUE_CELL}>{l.ok ? "등록" : "못 함"}</td>
              <td style={DETAIL_VALUE_CELL}>{l.message}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Modal>
  );
});
