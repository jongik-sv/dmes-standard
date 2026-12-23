"use client";

/**
 * 탭 ③ 등록 대상의 작은 부품 — 규칙 카드 2장(시안 3-B)·일괄 등록 확인 창, 그리고 숫자 {N} 대체 구역(MapNumSection)이 쓰는
 * 다음 단계 단추·빈 수치 표시·구역 머리. 숫자 {N} 대체(numReplace·numCancel)는 다음 단계라 그 단추는 늘 막고 툴팁으로 까닭을 보인다.
 */
import type { CSSProperties, ReactNode } from "react";

import { Button } from "@dk-oasis/shared/form";
import { Modal } from "@dk-oasis/shared/modal";

import type { BatchPlan } from "./MapTypes";

/** 막힌 단추의 툴팁. */
export const MAP_NEXT_PHASE_TIP = "다음 단계에서 열립니다";

/** 값이 아직 없는 수치 칸. */
export const MAP_EMPTY_VALUE = "—";

/** 다음 단계 단추 — 늘 비활성. 막힌 단추는 브라우저에 따라 툴팁이 안 뜨므로 감싼 칸에도 같은 툴팁을 둔다. */
export function MapNextPhaseButton({ label, primary, testId }: { label: string; primary?: boolean; testId?: string }) {
  return (
    <span title={MAP_NEXT_PHASE_TIP} data-testid={testId ? `${testId}-wrap` : undefined}>
      <Button variant={primary ? "primary" : "default"} disabled title={MAP_NEXT_PHASE_TIP} data-testid={testId}>
        {label}
      </Button>
    </span>
  );
}

/** 단추 여러 개를 한 줄로. */
export function MapButtonRow({ children }: { children: ReactNode }) {
  return <span style={{ display: "inline-flex", gap: "var(--spacing-xs)", flexWrap: "wrap" }}>{children}</span>;
}

/** 머리 옆 흐린 안내 글. */
export function MapHint({ children }: { children: ReactNode }) {
  return <span style={{ fontSize: "var(--font-size-sm)", color: "var(--color-text-secondary)", fontWeight: 400 }}>{children}</span>;
}

/** 테두리 상자 안 규칙 글 한 칸(제목 + 본문). */
export function MapRuleBox({ title, children, testId }: { title: ReactNode; children: ReactNode; testId?: string }) {
  return (
    <div
      data-testid={testId}
      style={{
        border: "1px solid var(--color-border)",
        borderRadius: "var(--radius-sm)",
        padding: "var(--spacing-sm) var(--spacing-md)",
        lineHeight: 1.6,
        minWidth: 0,
      }}
    >
      <b>{title}</b>
      <br />
      {children}
    </div>
  );
}

// ── 규칙 카드(시안 3-B 그리드 아래) ─────────────────────────────────────────

const CARD: CSSProperties = {
  flex: "1 1 420px",
  minWidth: 0,
  border: "1px solid var(--color-border)",
  borderRadius: "var(--radius-sm)",
  padding: "var(--spacing-sm) var(--spacing-md)",
  lineHeight: 1.7,
};

/** 등록 판정 순서 — 시안 문구 그대로. */
export const GATE_ORDER_LINES: readonly string[] = [
  "1. 확정 — 변환 규칙에서 확정. 이 화면에서 바꾸지 않음",
  "2. 사람이 고름 — [찾기]로 고른 사전 컬럼. 분해 결과·상태와 관계없이 등록(강제 맵핑)",
  "3. 사전에 있음 — 새 물리명과 같은 사전 컬럼. 기본으로 그 컬럼에 연결",
  "4. 미등록 낱말 — *** 자리 남음. 새 컬럼을 만들 수 없어 일괄 등록에서 빠짐. 추천 적용·[찾기]·용어 등록 중 하나 필요",
  "5. 등록 가능 — 새 컬럼을 만들고 연결",
];

/** 저장 규칙 — 시안 문구 그대로. */
export const SAVE_RULE_LINES: readonly string[] = [
  "· 맵핑은 기존 테이블 행 단위로 저장. 같은 컬럼명을 테이블마다 다른 사전 컬럼에 연결 가능",
  "· 일괄 등록은 행마다 따로 처리. 한 행이 실패해도 나머지는 저장, 결과 칸에 성공·실패 표시",
  "· 이미 맵핑된 행은 새 대상으로 바꿈(가안끼리만). 확정된 행은 거절",
  "· 같은 물리명·다른 논리명 사전 컬럼이 있으면 확인 뒤 그 컬럼에 연결",
  "· 사전 컬럼 자체(이름·도메인)는 바꾸지 않음. 기존 시스템 정보는 맵핑 테이블에만 저장",
];

/** 그리드 아래 규칙 카드 2장. */
export function MapRuleCards() {
  return (
    <div data-testid="lgc-target-rules" style={{ display: "flex", flexWrap: "wrap", gap: "var(--spacing-md)" }}>
      <div style={CARD}>
        <b>등록 판정 순서</b>
        {GATE_ORDER_LINES.map((l) => (
          <div key={l}>{l}</div>
        ))}
      </div>
      <div style={CARD}>
        <b>저장 규칙</b>
        {SAVE_RULE_LINES.map((l) => (
          <div key={l}>{l}</div>
        ))}
      </div>
    </div>
  );
}

// ── 일괄 등록 확인 창 ─────────────────────────────────────────────────────

/** 빠지는 행 머리 — 모두 미등록 낱말이면 시안 문구, 섞이면 개수만. */
export function skipHead(skips: BatchPlan["skips"]): string {
  const base = `빠지는 행 ${skips.length.toLocaleString()}개`;
  return skips.every((s) => s.why.startsWith("— 미등록 낱말")) ? `${base} — 미등록 낱말이 있고 사전 컬럼을 고르지 않음` : base;
}

export interface MapBatchConfirm {
  title: string;
  plan: BatchPlan;
  /** 대상 범위 안내(예: 「이 쪽에 받아 둔 행만」). */
  scope?: string;
}

export function MapBatchModal({
  confirm,
  busy,
  onClose,
  onRun,
}: {
  confirm: MapBatchConfirm | null;
  busy: boolean;
  onClose: () => void;
  onRun: () => void;
}) {
  const plan = confirm?.plan;
  return (
    <Modal
      open={confirm != null}
      title={confirm?.title ?? ""}
      size="md"
      onClose={onClose}
      footer={
        <span style={{ display: "inline-flex", gap: "var(--spacing-xs)" }}>
          <Button onClick={onClose}>취소</Button>
          <Button variant="primary" onClick={onRun} disabled={busy || !plan || plan.send.length === 0} data-testid="lgc-target-batch-run" aiPress="never">
            등록
          </Button>
        </span>
      }
    >
      {plan ? (
        <div data-testid="lgc-target-batch" style={{ display: "flex", flexDirection: "column", gap: "var(--spacing-sm)", lineHeight: 1.7 }}>
          <div>
            보냄 <b>{plan.send.length.toLocaleString()}</b>행 — 사전 컬럼에 연결 {plan.link.toLocaleString()} · 새 컬럼 만들고 연결 {plan.create.toLocaleString()}
          </div>
          {confirm?.scope ? <MapHint>{confirm.scope}</MapHint> : null}
          {plan.skips.length > 0 ? (
            <div
              data-testid="lgc-target-batch-skips"
              style={{ background: "var(--color-warning-soft)", color: "var(--color-warning)", borderRadius: "var(--radius-sm)", padding: "6px 10px", lineHeight: 1.6 }}
            >
              <b>{skipHead(plan.skips)}</b>
              {plan.skips.map((s) => (
                <div key={s.key}>
                  · <code>{s.columnName}</code> {s.why}
                </div>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </Modal>
  );
}
