"use client";

/**
 * 합치기 · 사용 안 함 창이 같이 쓰는 화면 부품 — 저장 흐름 훅(useCleanFlow) · 사유 칸 · 미리보기 글 · 모양(CLEAN_CSS).
 * 서버 호출 순서는 clean-flow.ts(runCleanSave) 가 정한다. 여기서는 그 결과를 상태로 들고 그린다.
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { FormGroup, Textarea } from "@dk-oasis/shared/form";
import { RETIRE_FAIL_TEXT } from "../commPermBench/clean";
import { fmtNum } from "../commPermBench/model";
import { verdictText } from "../commPermBench/similar";
import type { ImpactResult } from "../commPermBench/types";
import { createRoleCleanApi, type RoleCleanApi } from "./clean-api";
import { failedRetire, impactCounts, reasonError, reasonRoom, warnedSimilar } from "./clean-change";
import { runCleanSave, type CleanSaveInput } from "./clean-flow";

/** 창이 api 를 안 받으면 쓰는 운영 api — 처음 쓸 때 한 번만 만든다. */
let sharedApi: RoleCleanApi | null = null;
export const defaultCleanApi = (): RoleCleanApi => (sharedApi ??= createRoleCleanApi());

// ── 모양 ────────────────────────────────────────────────────

export const CLEAN_CSS = `
.rc-stack{display:flex;flex-direction:column;gap:10px}
.rc-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.rc-chip{display:inline-block;padding:1px 8px;border-radius:9px;font-size:12px;background:var(--color-bg-hover)}
.rc-chip.warn{background:var(--color-warning-soft);color:var(--color-warning)}.rc-chip.ok{background:var(--color-success-soft);color:var(--color-success)}
.rc-list{margin:0;padding-left:18px;display:flex;flex-direction:column;gap:2px;font-size:13px}
.rc-note{font-size:12px;color:var(--color-text-muted)}
.rc-box{padding:6px 10px;border-radius:var(--radius-md);font-size:13px}
.rc-box.ok{background:var(--color-success-soft);color:var(--color-success)}
.rc-box.warn{background:var(--color-warning-soft);color:var(--color-warning)}
.rc-box.bad{background:var(--color-danger-soft);color:var(--color-danger)}
.rc-only{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:3px;max-height:200px;overflow:auto}
.rc-only li{display:flex;align-items:baseline;gap:6px;font-size:12px;padding:3px 6px;border-radius:var(--radius-sm);background:var(--color-bg-light)}
.rc-why{margin-right:auto;font-size:12px;color:var(--color-text-muted)}
`;

export function CleanBox({ tone, children, alert }: { tone: "ok" | "warn" | "bad"; children: ReactNode; alert?: boolean }) {
  return (
    <div className={`rc-box ${tone}`} role={alert ? "alert" : undefined}>
      {children}
    </div>
  );
}

// ── 사유 ────────────────────────────────────────────────────

/** 사유 칸 + 고칠 글. 최대 글자 수 = 미리보기 `similar` 가 앞에 붙는 글을 뺀 만큼(reasonRoom). */
export function CleanReasonField({ value, onChange, preview, disabled, placeholder }: { value: string; onChange: (v: string) => void; preview: ImpactResult | null; disabled?: boolean; placeholder: string }) {
  const room = reasonRoom(preview?.similar);
  const err = value.trim() ? reasonError(value, room) : null;
  return (
    <FormGroup label="사유" required error={err ?? undefined}>
      <Textarea value={value} onChange={onChange} rows={3} maxLength={room} disabled={disabled} placeholder={placeholder} aria-label="사유" />
    </FormGroup>
  );
}

// ── 미리보기 글 ─────────────────────────────────────────────

/** 미리보기 결과 — 얻는 · 잃는 사람, 막힌 줄(빨강), 비슷한 역할 알림. 미리보기 전이면 아무것도 안 그린다. */
export function CleanPreviewNotes({ preview, roleName }: { preview: ImpactResult | null; roleName: (id: string) => string }) {
  if (!preview) return null;
  const { gain, lose } = impactCounts(preview);
  const failed = failedRetire(preview);
  const warned = warnedSimilar(preview);
  return (
    <div className="rc-stack" role="status">
      <div className="rc-note">
        저장 전 확인 — 권한이 늘어나는 사람 <b>{fmtNum(gain)}</b>명 · 줄어드는 사람 <b>{fmtNum(lose)}</b>명
      </div>
      {failed.map((r) => (
        <CleanBox key={r.ROLE_ID} tone="bad" alert>
          「{roleName(r.ROLE_ID)}」 — {r.FAIL_CD ? RETIRE_FAIL_TEXT[r.FAIL_CD] : ""}
        </CleanBox>
      ))}
      {warned.map((r) => (
        <div key={`${r.ROLE_ID}-${r.SIM_ROLE_ID ?? ""}`} className="rc-note">
          {verdictText(r, r.SIM_ROLE_ID ? roleName(r.SIM_ROLE_ID) : "-")}
        </div>
      ))}
    </div>
  );
}

// ── 저장 흐름 훅 ────────────────────────────────────────────

export interface CleanFlow {
  /** 서버 호출 중 — 저장 · 바꾸기 · 닫기를 막는다. */
  busy: boolean;
  preview: ImpactResult | null;
  /** 잃는 사람이 있어 「줄어들어도 저장」을 눌러야 하는 단계. */
  needConfirm: boolean;
  /** 확인 단계 글(빨강). */
  confirmMsg: string | null;
  /** 실패 글(role=alert). */
  error: string | null;
  /** 미리보기에서 막혔다 — 저장 불가. */
  blocked: boolean;
  run: (input: CleanSaveInput) => Promise<void>;
  /** 고른 것이 바뀌었다 — 미리보기 · 확인을 지운다. */
  reset: () => void;
}

export function useCleanFlow(api: RoleCleanApi, onDone: (r: { applyId: string }) => void): CleanFlow {
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<ImpactResult | null>(null);
  const [needConfirm, setNeedConfirm] = useState(false);
  const [confirmMsg, setConfirmMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [blocked, setBlocked] = useState(false);
  const alive = useRef(true);
  const busyRef = useRef(false);
  const stale = useRef(0);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const reset = useCallback(() => {
    stale.current += 1;
    setPreview(null);
    setNeedConfirm(false);
    setConfirmMsg(null);
    setError(null);
    setBlocked(false);
  }, []);

  const run = useCallback(
    async (input: CleanSaveInput) => {
      if (busyRef.current) return;
      busyRef.current = true;
      setBusy(true);
      setError(null);
      const ticket = stale.current;
      const r = await runCleanSave(api, input, { confirmed: needConfirm, preview });
      busyRef.current = false;
      if (!alive.current) return;
      setBusy(false);
      if (r.type === "done") return onDone({ applyId: r.applyId }); // 저장은 끝났으니 늘 알린다
      if (ticket !== stale.current) return; // 그새 고른 것이 바뀜 — 옛 결과는 버린다
      if (r.type === "confirm") {
        setPreview(r.preview);
        setNeedConfirm(true);
        setConfirmMsg(r.message);
      } else if (r.type === "blocked") {
        setPreview(r.preview);
        setBlocked(true);
      } else {
        setPreview(r.preview);
        setError(r.message);
      }
    },
    [api, needConfirm, preview, onDone],
  );

  return { busy, preview, needConfirm, confirmMsg, error, blocked, run, reset };
}
