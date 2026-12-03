"use client";

/**
 * 「합치기」 창(역할 관리, 5단계 M2) — 없앨 역할 B 를 남길 역할 A 에 합치고 바로 저장한다(초안 없음).
 * 흐름: 계획 읽기(searchMergePlan · 남길 역할 퍼미션) → 한쪽에만 있던 권한 처리 고르기 → 사유 → 저장(미리보기 → 잃는 사람 확인 → 저장).
 * 서버 호출 순서와 오류 처리는 clean-flow.ts, 저장 가능 판정은 merge-flow.ts.
 */
import { memo, useEffect, useMemo, useState } from "react";
import { Modal } from "@dk-oasis/shared/modal";
import { Button, NoticeBox, Radio } from "@dk-oasis/shared/form";
import { valueText, type MergeChoice } from "../commPermBench/clean";
import { benchErrorText } from "../commPermBench/draft";
import { fmtNum, toRolePermMap, type RolePermMap } from "../commPermBench/model";
import type { MergePlanResult } from "../commPermBench/types";
import type { RoleCleanApi } from "./clean-api";
import { groupLabel, reasonRoom } from "./clean-change";
import { CLEAN_CSS, CleanPreviewNotes, CleanReasonField, defaultCleanApi, useCleanFlow } from "./clean-parts";
import { groupListText, mergeEffect, mergeSaveState } from "./merge-flow";

export interface RoleMergeModalProps {
  retireRoleId: string;
  keepRoleId: string;
  roleName: (id: string) => string;
  onDone: (r: { applyId: string }) => void;
  onClose: () => void;
  /** 시험용 — 안 주면 운영 api. */
  api?: RoleCleanApi;
}

interface Loaded {
  key: string;
  plan: MergePlanResult;
  keepPerms: RolePermMap;
}

const CHOICES = [
  { value: "ADD", label: "남길 역할에 넣기" },
  { value: "DROP", label: "버림" },
];

export const RoleMergeModal = memo(function RoleMergeModal({ retireRoleId, keepRoleId, roleName, onDone, onClose, api: apiProp }: RoleMergeModalProps) {
  const api = useMemo(() => apiProp ?? defaultCleanApi(), [apiProp]);
  const [ab, setAb] = useState({ keep: keepRoleId, retire: retireRoleId });
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [choice, setChoice] = useState<MergeChoice | null>(null);
  const [reason, setReason] = useState("");
  const flow = useCleanFlow(api, onDone);
  const { reset } = flow;
  const key = `${ab.keep}|${ab.retire}`;

  // 열릴 때 · 바꾸기 때 계획을 읽는다. 늦게 온 옛 응답은 버린다.
  useEffect(() => {
    let live = true;
    setLoadError(null);
    Promise.all([api.searchMergePlan({ keepRoleId: ab.keep, retireRoleId: ab.retire }), api.searchRolePerms({ roleIds: [ab.keep], source: "CUR" })]).then(
      ([plan, perms]) => {
        if (!live) return;
        setLoaded({ key: `${ab.keep}|${ab.retire}`, plan, keepPerms: toRolePermMap(perms.perms.filter((p) => p.ROLE_ID === ab.keep)) });
      },
      (e: unknown) => {
        if (!live) return;
        setLoaded(null);
        setLoadError(benchErrorText(e).message);
      },
    );
    return () => {
      live = false;
    };
  }, [api, ab]);

  const cur = loaded && loaded.key === key ? loaded : null;
  const plan = cur?.plan ?? null;
  const summary = plan?.summary[0];
  const room = reasonRoom(flow.preview?.similar);
  const state = useMemo(() => mergeSaveState(plan, choice, cur?.keepPerms ?? new Map(), reason, room), [plan, choice, cur, reason, room]);
  const effect = plan ? mergeEffect(plan, choice) : null;
  const keepNm = roleName(ab.keep);
  const retireNm = roleName(ab.retire);
  const locked = !state.rows || flow.busy || flow.blocked;

  const swap = () => {
    setAb((p) => ({ keep: p.retire, retire: p.keep }));
    setChoice(null);
    reset();
  };
  const pick = (v: string) => {
    setChoice(v as MergeChoice);
    reset();
  };
  const save = () => {
    if (!state.rows || flow.busy) return;
    void flow.run({ kind: "MERGE", targetRoleId: ab.retire, reason, changes: state.rows });
  };
  const close = () => {
    if (!flow.busy) onClose();
  };

  return (
    <Modal
      open
      title="역할 합치기"
      size="lg"
      className="rc-fit-modal"
      onClose={close}
      footer={
        <>
          <span className="rc-why">{state.why ?? ""}</span>
          <Button onClick={close} disabled={flow.busy}>
            취소
          </Button>
          <Button variant="primary" onClick={save} disabled={locked}>
            {flow.needConfirm ? "줄어들어도 저장" : "합치기 저장"}
          </Button>
        </>
      }
    >
      <style href="mcm-role-clean" precedence="default">
        {CLEAN_CSS}
      </style>
      <div className="rc-stack">
        <div className="rc-row">
          <span>없앨 역할</span>
          <span className="rc-chip warn">{retireNm}</span>
          <Button size="mini" onClick={swap} disabled={flow.busy} aria-label="없앨 역할과 남길 역할 바꾸기">
            ⇄ 바꾸기
          </Button>
          <span>→ 남길 역할</span>
          <span className="rc-chip ok">{keepNm}</span>
        </div>
        {loadError && (
          <NoticeBox tone="danger" alert>
            {loadError}
          </NoticeBox>
        )}
        {!cur && !loadError && (
          <div className="rc-note" role="status">
            합치기 계획을 읽는 중입니다.
          </div>
        )}
        {plan && summary && (
          <>
            <ul className="rc-list">
              <li>
                「{retireNm}」이 든 그룹 {fmtNum(summary.GROUP_CNT)}개{plan.groups.length > 0 ? `(${groupListText(plan.groups.map(groupLabel))})` : ""} → 「{keepNm}」로 바꿈
              </li>
              <li>「{retireNm}」 → 사용 안 함(삭제 아님, 이력에서 되돌릴 수 있음)</li>
              <li>「{retireNm}」을 받던 사람은 그룹을 통해 「{keepNm}」를 받음</li>
            </ul>
            {state.dataPerm && (
              <NoticeBox tone="danger" alert>
                데이터 권한(DATA_PERM)이 있는 역할은 합칠 수 없습니다.
              </NoticeBox>
            )}
            {plan.onlyRetire.length > 0 ? (
              <div className="rc-stack">
                <div>
                  「{retireNm}」에만 있던 권한 <b>{plan.onlyRetire.length}</b>개
                </div>
                <ul className="rc-only" aria-label="한쪽에만 있던 권한">
                  {plan.onlyRetire.map((r) => (
                    <li key={r.OBJECT_ID}>
                      <b>{r.OBJECT_NM ?? r.OBJECT_ID}</b>
                      <span className="rc-note">
                        {r.OBJECT_ID} · {valueText(r) || "값 없음"}
                      </span>
                    </li>
                  ))}
                </ul>
                <div className="rc-note">어떻게 할지 고르세요 — 기본값이 없습니다. 목록 전체에 한 번에 적용됩니다.</div>
                <Radio value={choice ?? ""} onChange={pick} options={CHOICES} aria-label="한쪽에만 있던 권한 처리" />
                {choice === "ADD" && effect && (
                  <NoticeBox tone="warning">
                    「{keepNm}」을 받은 사람 중 권한이 늘어나는 사람 약 {fmtNum(effect.gain)}명. 정확한 수는 저장 전 확인에 나옵니다.
                  </NoticeBox>
                )}
                {choice === "DROP" && effect && (
                  <NoticeBox tone={effect.lose > 0 ? "danger" : "success"}>
                    {effect.lose > 0 ? `권한이 줄어드는 사람 약 ${fmtNum(effect.lose)}명(그 화면 버튼을 못 씀). 정확한 수는 저장 전 확인에 나옵니다.` : "권한이 줄어드는 사람이 없습니다."}
                  </NoticeBox>
                )}
              </div>
            ) : (
              <NoticeBox tone="success">「{retireNm}」에만 있던 권한이 없습니다 — 권한이 줄어드는 사람이 없습니다.</NoticeBox>
            )}
            <CleanReasonField value={reason} onChange={setReason} preview={flow.preview} disabled={flow.busy} placeholder="예: 분기 정리 — 같은 업무 역할 통합" />
            <div className="rc-note">저장하면 그룹 교체 · 권한 추가 · 사용 안 함을 한 번에 처리하고 이력에 사유를 남깁니다.</div>
          </>
        )}
        <CleanPreviewNotes preview={flow.preview} roleName={roleName} />
        {flow.confirmMsg && (
          <NoticeBox tone="danger" alert>
            {flow.confirmMsg} 그래도 저장하려면 「줄어들어도 저장」을 누르세요.
          </NoticeBox>
        )}
        {flow.error && (
          <NoticeBox tone="danger" alert>
            {flow.error}
          </NoticeBox>
        )}
      </div>
    </Modal>
  );
});
