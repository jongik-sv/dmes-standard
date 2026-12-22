"use client";

/**
 * [낱말로 자르기] 창 — 탭 ①(기존 컬럼)·탭 ②(용어 대상)가 같이 쓴다(`wordCut`, B-113).
 * 낱말(「주문」)을 적으면 입력이 멈춘 뒤 미리 보기(dryRun)로 낱말이 든 행 수와 설명별 지금 분해 → 자른 뒤 분해를 보인다.
 * [자르기] 는 모든 다듬은 설명에서 그 낱말을 잘라 낸다 — 사전에 없으면 사람이 넣은 용어 대상이 된다. 끝나면 `onDone` 으로 알린다.
 * `mode="merge"` 면 [낱말 합치기] 창이다(2026-12-22) — 따로 잘린 낱말(「상 + 하차」)을 이어 한 낱말(상하차)로 같은 `wordCut` 을 부른다.
 * 분해는 긴 말을 먼저 잡으므로 붙인 낱말이 대상이 되면 상|하차 대신 상하차 로 잘린다.
 */
import { memo, useEffect, useRef, useState } from "react";

import { Modal } from "@dk-oasis/shared/modal";
import { Badge, Button, Input, NoticeBox } from "@dk-oasis/shared/form";
import { DETAIL_LABEL_CELL, DETAIL_TABLE_STYLE, DETAIL_VALUE_CELL } from "@dk-oasis/shared/layout";
import { MutedText } from "@dk-oasis/shared/card";

import { wordCut } from "./CandApi";
import { SPLIT_PREVIEW_DEBOUNCE_MS, type WordCutResult } from "./CandTypes";

const SAMPLE_TABLE = { ...DETAIL_TABLE_STYLE, width: "100%" } as const;

/** 창 글 → 자를 낱말(빈칸을 뗀다). */
export function wordCutWordOf(text: string): string {
  return text.replace(/\s+/g, "");
}

/** [낱말 합치기] 창 글 → 붙인 낱말(빈칸·+·/ 를 뗀다). 예: 「상 + 하차」 → 상하차. */
export function wordMergeWordOf(text: string): string {
  return text.replace(/[\s+/]+/g, "");
}

/** 자르기 창에 낱말 여럿(「소둔/적입」)을 넣었을 때 안내. 하나면 null. */
export function wordCutMultiProblem(text: string): string | null {
  const parts = text.split(/[/+]/).map((t) => t.trim()).filter(Boolean);
  if (parts.length < 2) return null;
  return `낱말 하나만 넣으세요. 「${parts.join("/")}」 로 나누려면 뒤 낱말 「${parts[parts.length - 1]}」 만 자르면 됩니다(앞 조각도 따로 떨어짐). 붙이려면 [낱말 합치기].`;
}

/** 검색어가 한글이 든 글이면 처음 값으로 쓴다(빈칸을 뗀다). 아니면 빈 글. */
export function wordCutDefault(keyword: string | null | undefined): string {
  const w = wordCutWordOf(keyword ?? "");
  return /[가-힣]/.test(w) ? w : "";
}

export const WordCutModal = memo(function WordCutModal({
  open,
  initialWord,
  canRun,
  onClose,
  onDone,
  onError,
  mode = "cut",
}: {
  /** cut = 낱말로 자르기, merge = 낱말 합치기. */
  mode?: "cut" | "merge";
  open: boolean;
  initialWord: string;
  /** 권한(`wordCut`). 없으면 미리 보기만. */
  canRun: boolean;
  onClose: () => void;
  onDone: (res: WordCutResult) => void;
  onError: (e: unknown) => void;
}) {
  const [text, setText] = useState("");
  const [preview, setPreview] = useState<WordCutResult | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [running, setRunning] = useState(false);
  const seq = useRef(0);
  useEffect(() => {
    if (open) {
      setText(initialWord);
      setPreview(null);
      setProblem(null);
    }
  }, [open, initialWord]);
  const merge = mode === "merge";
  const multi = merge ? null : wordCutMultiProblem(text);
  const word = multi ? "" : merge ? wordMergeWordOf(text) : wordCutWordOf(text);
  const verb = merge ? "합치기" : "자르기";
  useEffect(() => {
    if (!open || word === "") {
      setPreview(null);
      setProblem(null);
      return;
    }
    const my = ++seq.current;
    setLoading(true);
    const t = setTimeout(() => {
      wordCut(word, true)
        .then((p) => {
          if (seq.current !== my) return;
          setPreview(p);
          setProblem(null);
        })
        .catch((e: unknown) => {
          if (seq.current !== my) return;
          setPreview(null);
          setProblem(e instanceof Error ? e.message : String(e));
        })
        .finally(() => {
          if (seq.current === my) setLoading(false);
        });
    }, SPLIT_PREVIEW_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [open, word]);
  const ready = canRun && !running && !loading && preview != null && preview.word === word && preview.rows > 0;
  const submit = () => {
    if (!ready) return;
    setRunning(true);
    wordCut(word, false)
      .then(onDone)
      .catch(onError)
      .finally(() => setRunning(false));
  };
  return (
    <Modal
      open={open}
      title={merge ? "낱말 합치기" : "낱말로 자르기"}
      size="lg"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>취소</Button>
          <Button variant="primary" aiPress="confirm" disabled={!ready} onClick={submit}>
            {preview && preview.word === word ? `${verb} ${preview.rows.toLocaleString()}행` : verb}
          </Button>
        </>
      }
    >
      <table style={DETAIL_TABLE_STYLE}>
        <tbody>
          <tr>
            <th style={DETAIL_LABEL_CELL}>{merge ? "합칠 낱말" : "자를 낱말"}</th>
            <td style={DETAIL_VALUE_CELL}>
              <Input
                value={text}
                onChange={setText}
                placeholder={merge ? "상 + 하차" : "주문"}
                aria-label={merge ? "합칠 낱말" : "자를 낱말"}
                error={multi ?? problem ?? undefined}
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
      {merge ? (
        <MutedText>
          따로 잘린 낱말을 이어 한 낱말로 붙입니다. 예: 상 + 하차(또는 상하차) → 상하차구분은 상하차/구분. 붙인 낱말이 사전에 없으면 용어 대상이 됩니다. 보류·제외·이름 확정 행은
          바꾸지 않습니다.
        </MutedText>
      ) : (
      <MutedText>
        모든 설명에서 이 낱말을 잘라 냅니다. 예: 주문 → 주문량은 주문/량, 주문환산폭은 주문/환산/폭. 사전에 없는 낱말은 용어 대상이 되고, 남은 조각(량·환산)도 용어 대상으로
        모입니다. 보류·제외·이름 확정 행은 바꾸지 않습니다.
      </MutedText>
      )}
      {preview && preview.word === word ? (
        <>
          <NoticeBox tone={preview.rows > 0 ? "success" : "warning"} testId="lgc-word-cut-summary">
            「{preview.word}」 이(가) 든 행 {preview.rows.toLocaleString()}개{" "}
            {preview.term ? <Badge label="사전 용어" tone="success" /> : <Badge label={preview.candId != null ? "용어 대상" : "용어 대상(새로)"} tone="warning" />}
          </NoticeBox>
          {preview.sample.length > 0 ? (
            <table style={SAMPLE_TABLE} data-testid="lgc-word-cut-sample">
              <thead>
                <tr>
                  <th scope="col" style={DETAIL_LABEL_CELL}>설명</th>
                  <th scope="col" style={DETAIL_LABEL_CELL}>지금</th>
                  <th scope="col" style={DETAIL_LABEL_CELL}>{merge ? "합친 뒤" : "자른 뒤"}</th>
                </tr>
              </thead>
              <tbody>
                {preview.sample.map((m) => (
                  <tr key={m.cleanCmt}>
                    <td style={DETAIL_VALUE_CELL}>{m.cleanCmt}</td>
                    <td style={DETAIL_VALUE_CELL}>{m.before.join(" / ")}</td>
                    <td style={DETAIL_VALUE_CELL}>
                      {m.after.join(" / ")}
                      {m.afterPhys ? <MutedText> {m.afterPhys}</MutedText> : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : null}
        </>
      ) : (
        <MutedText>{loading ? "미리 보는 중…" : word === "" ? (multi ? null : merge ? "합칠 낱말을 적으세요." : "자를 낱말을 적으세요.") : null}</MutedText>
      )}
    </Modal>
  );
});
