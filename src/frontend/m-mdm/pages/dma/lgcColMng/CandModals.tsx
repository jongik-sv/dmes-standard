"use client";

/**
 * 탭 ② 의 작은 창 — 선택 유추 힌트, 덩어리 나누기, 낱말 바꾸기, 보류 사유, 합성어 직접 추가, 참고 사전 올리기, 일괄 등록 결과.
 * 입력 값은 창 안에 두고 [실행] 때만 탭에 넘긴다.
 */
import { memo, useEffect, useRef, useState } from "react";

import { Modal } from "@dk-oasis/shared/modal";
import { Badge, Button, Input, NoticeBox, Textarea } from "@dk-oasis/shared/form";
import { DETAIL_LABEL_CELL, DETAIL_TABLE_STYLE, DETAIL_VALUE_CELL } from "@dk-oasis/shared/layout";
import { MutedText } from "@dk-oasis/shared/card";

import { isAbbrGroup, renameWordsCheck, renameWordsOf, splitPartsCheck, splitPartsOf } from "./CandHelpers";
import {
  CAND_HINT_MAX,
  CAND_HINT_PLACEHOLDER,
  DEFAULT_REF_SRC,
  SPLIT_PREVIEW_DEBOUNCE_MS,
  SPLIT_SEPARATOR,
  type RenamePreview,
  type SplitPartPreview,
} from "./CandTypes";

// ── 덩어리 나누기 ────────────────────────────────────────────────────────

const SPLIT_KIND_BADGE: Record<SplitPartPreview["kind"], { label: string; tone: "success" | "primary" | "warning" | "neutral" }> = {
  TERM: { label: "사전 있음", tone: "success" },
  CAND: { label: "용어 대상", tone: "primary" },
  NEW: { label: "용어 대상(새로)", tone: "warning" },
  NUMBER: { label: "숫자(무시)", tone: "neutral" },
};

/**
 * [나누기] 창 — 붙여 쓴 덩어리(「수지구분전면1」)를 「/」 로 나눈다. 처음 값은 서버 제안 조각(`candView.suggestParts`).
 * 입력이 멈추면 조각마다 사전 있음(용어명·약어)·용어 대상·숫자(무시)를 미리 본다(`candSplit` dryRun). 이은 글자가 낱말과 같아야 저장한다.
 */
export const CandSplitModal = memo(function CandSplitModal({
  open,
  word,
  initialParts,
  busy,
  onClose,
  onPreview,
  onSubmit,
}: {
  open: boolean;
  word: string;
  initialParts: readonly string[];
  busy: boolean;
  onClose: () => void;
  onPreview: (parts: string[]) => Promise<SplitPartPreview[]>;
  onSubmit: (parts: string[]) => void;
}) {
  const [text, setText] = useState("");
  const [preview, setPreview] = useState<SplitPartPreview[]>([]);
  const seq = useRef(0);
  useEffect(() => {
    if (open) setText(initialParts.join(SPLIT_SEPARATOR));
  }, [open, initialParts]);
  const parts = splitPartsOf(text);
  const problem = splitPartsCheck(word, parts);
  const key = parts.join("\u0000");
  useEffect(() => {
    if (!open || problem) {
      setPreview([]);
      return;
    }
    const my = ++seq.current;
    const t = setTimeout(() => {
      onPreview(key.split("\u0000"))
        .then((rows) => {
          if (seq.current === my) setPreview(rows);
        })
        .catch(() => {
          if (seq.current === my) setPreview([]);
        });
    }, SPLIT_PREVIEW_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [open, key, problem, onPreview]);
  const submit = () => {
    if (busy || problem) return;
    onSubmit(parts);
  };
  return (
    <Modal
      open={open}
      title={`나누기 「${word}」`}
      size="md"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>취소</Button>
          <Button variant="primary" disabled={busy || problem != null} onClick={submit}>
            나누기 저장
          </Button>
        </>
      }
    >
      <table style={DETAIL_TABLE_STYLE}>
        <tbody>
          <tr>
            <th style={DETAIL_LABEL_CELL}>조각</th>
            <td style={DETAIL_VALUE_CELL}>
              <Input
                value={text}
                onChange={setText}
                placeholder="수지/구분/전면/1"
                aria-label="나눌 조각"
                error={problem ?? undefined}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    submit();
                  }
                }}
              />
            </td>
          </tr>
        </tbody>
      </table>
      <MutedText>조각은 「{SPLIT_SEPARATOR}」 로 나눕니다. 사전에 없는 조각은 용어 대상이 되어 이 낱말이 걸린 컬럼에 이어집니다. 숫자는 무시합니다.</MutedText>
      {preview.length > 0 ? (
        <table style={DETAIL_TABLE_STYLE} data-testid="lgc-cand-split-preview">
          <tbody>
            {preview.map((p, i) => {
              const b = SPLIT_KIND_BADGE[p.kind] ?? SPLIT_KIND_BADGE.NEW;
              return (
                <tr key={i}>
                  <th style={DETAIL_LABEL_CELL}>{p.part}</th>
                  <td style={DETAIL_VALUE_CELL}>
                    <Badge label={b.label} tone={b.tone} />{" "}
                    {p.kind === "TERM" ? `${p.termName ?? ""}${p.engAbbr ? ` (${p.engAbbr})` : ""}` : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : null}
    </Modal>
  );
});

// ── 낱말 바꾸기 ──────────────────────────────────────────────────────────

const RENAME_TABLE = { ...DETAIL_TABLE_STYLE, width: "100%" } as const;

/**
 * [낱말 바꾸기] 창 — 잘못 자른 낱말(「누」)을 바른 낱말(「누계량」, 둘이면 「누계/량」)로 바꾼다. 처음 값은 지금 낱말이다.
 * 걸린 설명에서 이 낱말이 든 덩어리마다 지금 자름과 바꾼 뒤 자름을 미리 본다(`candRename` dryRun, 입력이 멈춘 뒤).
 * 서버 검사(걸린 설명에 있는 말, 지금 낱말과 겹치는 말)가 걸리면 [바꾸기]를 막는다.
 */
export const CandRenameModal = memo(function CandRenameModal({
  open,
  word,
  busy,
  onClose,
  onPreview,
  onSubmit,
}: {
  open: boolean;
  word: string;
  busy: boolean;
  onClose: () => void;
  onPreview: (words: string[]) => Promise<RenamePreview>;
  onSubmit: (words: string[]) => void;
}) {
  const [text, setText] = useState("");
  const [preview, setPreview] = useState<RenamePreview | null>(null);
  const [loading, setLoading] = useState(false);
  const seq = useRef(0);
  useEffect(() => {
    if (open) {
      setText(word);
      setPreview(null);
    }
  }, [open, word]);
  const words = renameWordsOf(text);
  const localProblem = renameWordsCheck(word, words);
  const key = words.join("\u0000");
  useEffect(() => {
    if (!open) return;
    const my = ++seq.current;
    setLoading(true);
    const t = setTimeout(() => {
      onPreview(key === "" ? [] : key.split("\u0000"))
        .then((p) => {
          if (seq.current === my) setPreview(p);
        })
        .catch(() => {
          if (seq.current === my) setPreview(null);
        })
        .finally(() => {
          if (seq.current === my) setLoading(false);
        });
    }, SPLIT_PREVIEW_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [open, key, onPreview]);
  const problem = localProblem ?? preview?.problem ?? null;
  const ready = !busy && !loading && problem == null && preview != null;
  const submit = () => {
    if (!ready) return;
    onSubmit(words);
  };
  const chunks = preview?.chunks ?? [];
  return (
    <Modal
      open={open}
      title={`낱말 바꾸기 「${word}」`}
      size="lg"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>취소</Button>
          <Button variant="primary" disabled={!ready} onClick={submit}>
            바꾸기
          </Button>
        </>
      }
    >
      <table style={DETAIL_TABLE_STYLE}>
        <tbody>
          <tr>
            <th style={DETAIL_LABEL_CELL}>바꿀 낱말</th>
            <td style={DETAIL_VALUE_CELL}>
              <Input
                value={text}
                onChange={setText}
                placeholder="누계량"
                aria-label="바꿀 낱말"
                error={problem ?? undefined}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    submit();
                  }
                }}
              />
            </td>
          </tr>
        </tbody>
      </table>
      <MutedText>
        붙여 쓴 덩어리에서 이 낱말이 들어간 바른 낱말을 적습니다. 예: 누 → 누계량. 두 낱말이면 「{SPLIT_SEPARATOR}」 로 나눕니다(누계{SPLIT_SEPARATOR}량). 바꾼 낱말은
        용어 대상이 되고, 그 낱말이 든 걸린 컬럼을 다시 자릅니다.
      </MutedText>
      {preview?.carryNote && problem == null ? (
        <div data-testid="lgc-cand-rename-carry">
          <MutedText>{preview.carryNote}</MutedText>
        </div>
      ) : null}
      {chunks.length > 0 ? (
        <table style={RENAME_TABLE} data-testid="lgc-cand-rename-preview">
          <thead>
            <tr>
              <th scope="col" style={DETAIL_LABEL_CELL}>덩어리</th>
              <th scope="col" style={DETAIL_LABEL_CELL}>행</th>
              <th scope="col" style={DETAIL_LABEL_CELL}>지금</th>
              <th scope="col" style={DETAIL_LABEL_CELL}>바꾼 뒤</th>
            </tr>
          </thead>
          <tbody>
            {chunks.map((c) => (
              <tr key={c.chunk}>
                <td style={DETAIL_VALUE_CELL}>{c.chunk}</td>
                <td style={DETAIL_VALUE_CELL}>{c.rows.toLocaleString()}</td>
                <td style={DETAIL_VALUE_CELL}>{c.before.join(" / ")}</td>
                <td style={DETAIL_VALUE_CELL}>
                  {c.after.join(" / ")}
                  {c.afterUnknown.length > 0 ? (
                    <>
                      {" "}
                      <Badge label={`모름 ${c.afterUnknown.join(", ")}`} tone="warning" />
                    </>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <MutedText>{loading ? "미리 보는 중…" : "이 낱말이 든 걸린 덩어리가 없습니다."}</MutedText>
      )}
    </Modal>
  );
});

// ── 선택 유추 힌트 ────────────────────────────────────────────────────────

/**
 * [선택 유추 실행] 창 — 고른 낱말 모두에 같은 힌트를 넣고 유추한다. 힌트는 넣지 않아도 된다(그때는 낱말마다 저장한 힌트를 쓴다).
 * Enter = 실행, Shift+Enter = 줄바꿈.
 */
export const InferHintModal = memo(function InferHintModal({
  open,
  count,
  busy,
  onClose,
  onSubmit,
}: {
  open: boolean;
  /** 고른 낱말 수. */
  count: number;
  busy: boolean;
  onClose: () => void;
  onSubmit: (hint: string) => void;
}) {
  const [hint, setHint] = useState("");
  useEffect(() => {
    if (open) setHint("");
  }, [open]);
  const tooLong = hint.trim().length > CAND_HINT_MAX;
  const submit = () => {
    if (busy || tooLong) return;
    onSubmit(hint.trim());
  };
  return (
    <Modal
      open={open}
      title="선택 유추 실행"
      size="sm"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>취소</Button>
          <Button variant="primary" disabled={busy || tooLong} onClick={submit}>
            실행
          </Button>
        </>
      }
    >
      <table style={DETAIL_TABLE_STYLE}>
        <tbody>
          <tr>
            <th style={DETAIL_LABEL_CELL}>대상</th>
            <td style={DETAIL_VALUE_CELL}>고른 낱말 {count.toLocaleString()}건</td>
          </tr>
          <tr>
            <th style={DETAIL_LABEL_CELL}>힌트(선택)</th>
            <td style={DETAIL_VALUE_CELL}>
              <Textarea
                value={hint}
                onChange={setHint}
                rows={3}
                placeholder={CAND_HINT_PLACEHOLDER}
                aria-label="선택 유추 힌트"
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    submit();
                  }
                }}
              />
              <MutedText>
                넣으면 고른 낱말 모두에 이 힌트를 저장하고 유추합니다. 비우면 낱말마다 저장한 힌트를 그대로 씁니다. Enter = 실행, Shift+Enter = 줄바꿈
              </MutedText>
              {tooLong ? <NoticeBox tone="warning">힌트는 {CAND_HINT_MAX.toLocaleString()}자까지 넣을 수 있습니다.</NoticeBox> : null}
            </td>
          </tr>
        </tbody>
      </table>
    </Modal>
  );
});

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
  /** 겹침 검사(약어·용어명)로 멈춤 — [겹쳐도 등록] 대상. */
  dup?: boolean;
}

const RESULT_TABLE = { ...DETAIL_TABLE_STYLE, width: "100%" } as const;

export const RegisterResultModal = memo(function RegisterResultModal({
  lines,
  okCount,
  failCount,
  busy = false,
  onForce,
  onClose,
}: {
  lines: RegisterLine[] | null;
  okCount: number;
  failCount: number;
  busy?: boolean;
  /** 겹침으로 멈춘 대상을 겹침 그대로 등록. 없으면 단추를 숨긴다. */
  onForce?: (candIds: number[]) => void;
  onClose: () => void;
}) {
  const dupIds = (lines ?? []).filter((l) => l.dup).map((l) => l.candId);
  const footer = (
    <>
      {onForce && dupIds.length > 0 ? (
        <Button variant="danger" disabled={busy} onClick={() => onForce(dupIds)} data-testid="lgc-cand-register-force">
          겹쳐도 등록 {dupIds.length.toLocaleString()}건
        </Button>
      ) : null}
      <Button onClick={onClose}>닫기</Button>
    </>
  );
  return (
    <Modal open={lines != null} title="일괄 등록 결과" size="md" onClose={onClose} footer={footer}>
      <NoticeBox tone={failCount > 0 ? "warning" : "success"} testId="lgc-cand-register-summary">
        등록 {okCount.toLocaleString()}건 · 못 함 {failCount.toLocaleString()}건
        {dupIds.length > 0 ? ` (겹침 ${dupIds.length.toLocaleString()}건 — 약어·용어명이 사전 용어 또는 다른 확인함 대상과 같음)` : ""}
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
              <td style={DETAIL_VALUE_CELL}>{l.ok ? "등록" : l.dup ? "겹침" : "못 함"}</td>
              <td style={DETAIL_VALUE_CELL}>{l.message}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Modal>
  );
});
