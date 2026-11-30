"use client";

/**
 * 「나누기」 창(③·⑥, 3단계 F3b, D18·D20) — 큰 역할 X 를 작은 역할 여럿으로 나눈다.
 * 나누는 법 = 폴더별(기본)·화면별·조회/편집별. 「기존 + 조금」 줄에서 열면 PLUS(기존 + 추가 역할) 고정.
 * 나누는 법·화면별 고름이 바뀌면 searchSplitPlan 을 다시 읽는다(CUR 기준, 마지막 요청만 받는다).
 * 막힘(BLOCK_CD)이 있으면 이유를 보이고 초안 만들기를 잠근다. 확인 = 초안 줄 만들기 함수를 바깥에 넘긴다(clean.ts splitDraft).
 * 입력은 창 안 상태 — 한 글자마다 화면 루트를 다시 그리지 않는다.
 */
import { memo, useEffect, useMemo, useState } from "react";
import { Modal } from "@dk-oasis/shared/modal";
import { Button, FormGroup, Input, Radio, Select, Textarea } from "@dk-oasis/shared/form";
import { benchErrorText, type DraftMap } from "./draft";
import { checkSplitParts, screenPartsParam, splitDraft, splitPartInputs, splitPartsOk, splitView, type SplitPartInput } from "./clean";
import { REPORT_CSS } from "./report";
import { DESC_MIN, NAME_MAX, ROLE_ID_MAX, TEXT_MAX } from "./roleRules";
import type { PermBenchApi, SplitPlanResult, SplitTp } from "./types";

export type SplitApi = Pick<PermBenchApi, "searchSplitPlan">;

export interface SplitModalProps {
  api: SplitApi;
  roleId: string;
  /** 처음 나누는 법. PLUS 면 나누는 법을 고르지 못한다(보고서 「기존 + 조금」 줄). */
  initialTp: SplitTp;
  roleName: (id: string) => string;
  /** 이미 있는 역할 ID 들(새 부분 ID 중복 검사). */
  existingRoleIds: readonly string[];
  /** 현재 값의 그룹 → 역할들(이미 부분을 가진 그룹은 건너뛴다). */
  groupRoles?: ReadonlyMap<string, readonly string[]>;
  onConfirm: (apply: (d: DraftMap) => DraftMap, roleId: string) => void;
  onClose: () => void;
}

const TPS = [
  { value: "FOLDER", label: "폴더별" },
  { value: "SCREEN", label: "화면별" },
  { value: "READEDIT", label: "조회/편집별" },
];
const SCREEN_PART = [
  { value: "0", label: "① 부분" },
  { value: "1", label: "② 부분" },
  { value: "2", label: "둘 다" },
];
const KIND_TEXT = { A: "추가 역할", B: "기본 역할" } as const;

export const SplitModal = memo(function SplitModal({ api, roleId, initialTp, roleName, existingRoleIds, groupRoles, onConfirm, onClose }: SplitModalProps) {
  const [tp, setTp] = useState<SplitTp>(initialTp);
  const [screens, setScreens] = useState<ReadonlyMap<string, 0 | 1 | 2>>(new Map());
  const [plan, setPlan] = useState<SplitPlanResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [edits, setEdits] = useState<Record<number, Partial<SplitPartInput>>>({});
  const screenParts = tp === "SCREEN" ? screenPartsParam(screens) : "";

  useEffect(() => {
    let live = true;
    api.searchSplitPlan({ roleId, splitTp: tp, ...(tp === "SCREEN" ? { screenParts } : {}) }).then(
      (r) => {
        if (!live) return;
        setError(null);
        setPlan(r);
      },
      (e: unknown) => {
        if (!live) return;
        setPlan(null);
        setError(benchErrorText(e).message);
      },
    );
    return () => {
      live = false;
    };
  }, [api, roleId, tp, screenParts]);

  const view = useMemo(() => (plan ? splitView(plan) : null), [plan]);
  // 계획 값 + 사람이 고친 값(부분 번호별)
  const inputs = useMemo<SplitPartInput[]>(
    () => (plan ? splitPartInputs(plan, roleName(roleId)).map((p, i) => ({ ...p, ...(p.reuse ? {} : edits[plan.parts[i].PART_NO] ?? {}) })) : []),
    [plan, edits, roleName, roleId],
  );
  const checks = useMemo(() => checkSplitParts(inputs, existingRoleIds), [inputs, existingRoleIds]);
  const ok = !!plan && !view?.block && inputs.length > 0 && splitPartsOk(checks);

  const patch = (partNo: number, p: Partial<SplitPartInput>) => setEdits((e) => ({ ...e, [partNo]: { ...e[partNo], ...p } }));
  const submit = () => {
    if (!plan || !ok) return;
    onConfirm((d) => splitDraft(d, plan, inputs, groupRoles), roleId);
  };

  return (
    <Modal
      open
      title="역할 나누기"
      size="xl"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>취소</Button>
          <Button variant="primary" onClick={submit} disabled={!ok}>
            나누기 초안 만들기
          </Button>
        </>
      }
    >
      <style href="mcm-perm-bench-report" precedence="default">
        {REPORT_CSS}
      </style>
      <div className="pb-stack">
        <div className="pbr-h">
          <h3>
            {roleName(roleId)} <span className="pbr-note">({roleId})</span> 를 나눕니다
          </h3>
        </div>
        {initialTp === "PLUS" ? (
          <div className="pbr-note">기존 역할 + 추가 역할로 나눕니다. 추가 역할이 이미 있으면 그 역할을 다시 씁니다.</div>
        ) : (
          <FormGroup label="나누는 법">
            <Radio value={tp} onChange={(v) => setTp(v as SplitTp)} options={TPS} aria-label="나누는 법" />
          </FormGroup>
        )}
        {error && (
          <span className="pbr-err" role="alert">
            {error}
          </span>
        )}
        {!plan && !error && (
          <div className="pbr-empty" role="status">
            나누기 계획을 읽는 중입니다.
          </div>
        )}
        {view && (
          <>
            <div className="pbr-note">
              이 역할을 가진 그룹 <b>{view.groupCnt}</b>개 · 사람 <b>{view.userCnt}</b>명 <span className="pbr-note">(사용 안 함 사용자 포함 — 적용 전 「초안 영향」 수가 실제 영향)</span> — 그룹마다 이 역할을 빼고 아래 부분을 넣습니다. 이 역할은 사용 안 함이 됩니다. 받는 사람의 권한은 그대로여야 합니다.
            </div>
            {tp === "SCREEN" && plan && (
              <ul className="pb-chlist" aria-label="화면을 어느 부분에 넣을지">
                {plan.screens.map((s) => (
                  <li key={s.OBJECT_ID} style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) 150px", gap: 8, alignItems: "center" }}>
                    <span>
                      <b>{s.OBJECT_NM ?? s.OBJECT_ID}</b> <span className="pbr-note">{s.FOLDER_PATH ?? s.OBJECT_ID}</span>
                    </span>
                    <Select
                      value={screens.has(s.OBJECT_ID) ? String(screens.get(s.OBJECT_ID)) : ""}
                      onChange={(v) => setScreens((m) => new Map(m).set(s.OBJECT_ID, Number(v) as 0 | 1 | 2))}
                      options={SCREEN_PART}
                      placeholder="고르기"
                      aria-label={`${s.OBJECT_NM ?? s.OBJECT_ID} 부분`}
                    />
                  </li>
                ))}
              </ul>
            )}
            {view.block && (
              <div className="pb-err" role="alert">
                {view.block}
                {view.lost.length > 0 && <div className="pbr-note">잃는 값: {view.lost.join(", ")}</div>}
              </div>
            )}
            {inputs.map((p, i) => {
              const row = plan!.parts[i];
              const c = checks[i] ?? {};
              return (
                <section key={row.PART_NO} className="pbr-sec" data-testid={`split-part-${row.PART_NO}`}>
                  <div className="pbr-h">
                    <h3>부분 {row.PART_NO}</h3>
                    <span className="pbr-note">
                      {KIND_TEXT[p.roleKindTp]}
                      {row.FOLDER_PATH ? ` · ${row.FOLDER_PATH}` : ""} · 화면 {view.parts[i].perms.length}개
                    </span>
                  </div>
                  {p.reuse ? (
                    <div className="pbr-note">
                      권한이 100% 같은 기존 역할 <b>{roleName(p.roleId)}</b> ({p.roleId}) 를 다시 씁니다. 새로 만들지 않습니다.
                    </div>
                  ) : (
                    <>
                      {row.STANDARD_ROLE_ID && (
                        <div className="pbr-note">같은 폴더 표준 역할 후보: {roleName(row.STANDARD_ROLE_ID)} ({row.STANDARD_ROLE_ID})</div>
                      )}
                      <FormGroup label="역할 ID" required>
                        <Input value={p.roleId} onChange={(v) => patch(row.PART_NO, { roleId: v })} maxLength={ROLE_ID_MAX} error={c.roleId} aria-label={`부분 ${row.PART_NO} 역할 ID`} autoComplete="off" />
                      </FormGroup>
                      <FormGroup label="역할 이름" required>
                        <Input value={p.roleNm} onChange={(v) => patch(row.PART_NO, { roleNm: v })} maxLength={NAME_MAX} error={c.roleNm} aria-label={`부분 ${row.PART_NO} 역할 이름`} autoComplete="off" />
                      </FormGroup>
                      {c.nameWarn && <div className="pb-notice" role="status">{c.nameWarn} (막지는 않습니다)</div>}
                      <FormGroup label="목적" required>
                        <Textarea value={p.roleDesc} onChange={(v) => patch(row.PART_NO, { roleDesc: v })} rows={2} maxLength={TEXT_MAX} error={c.roleDesc} placeholder={`${DESC_MIN}자 이상`} aria-label={`부분 ${row.PART_NO} 목적`} />
                      </FormGroup>
                    </>
                  )}
                  <div className="pbr-note">
                    {view.parts[i].perms.map((q) => (
                      <span key={q.OBJECT_ID} className="pbr-tok">
                        {q.OBJECT_NM ?? q.OBJECT_ID}
                      </span>
                    ))}
                  </div>
                </section>
              );
            })}
          </>
        )}
      </div>
    </Modal>
  );
});
