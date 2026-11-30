"use client";

/**
 * 「합치기」 창(③·⑥, 3단계 F3b, D12·D28) — 남길 역할 A 에 없앨 역할 B 를 합친다.
 * B 에만 있는 화면은 「A 에 더함」 또는 「버림」 중 하나를 꼭 고른다(기본값 없음). 다 고르기 전에는 초안을 만들지 않는다.
 * 열릴 때(또는 A·B 를 바꿀 때) searchMergePlan 을 한 번 읽는다(CUR 기준). 확인 = 초안 줄 만들기 함수를 바깥에 넘긴다(clean.ts mergeDraft).
 * 입력(고름)은 창 안 상태 — 한 번 고를 때마다 화면 루트를 다시 그리지 않는다.
 */
import { memo, useEffect, useMemo, useState } from "react";
import { Modal } from "@dk-oasis/shared/modal";
import { Button, Radio } from "@dk-oasis/shared/form";
import { benchErrorText, type DraftMap } from "./draft";
import { mergeCounts, mergeDraft, mergeReady, mergeView, type MergeChoice } from "./clean";
import { toRolePermMap, type RolePermMap } from "./model";
import { REPORT_CSS } from "./report";
import type { MergePlanResult, PermBenchApi } from "./types";

export type MergeApi = Pick<PermBenchApi, "searchMergePlan" | "searchRolePerms">;

export interface MergeModalProps {
  api: MergeApi;
  /** 처음 남길 역할 A · 없앨 역할 B(창 안에서 서로 바꿀 수 있다). */
  keepRoleId: string;
  retireRoleId: string;
  roleName: (id: string) => string;
  /** 확인 — 초안에 줄을 넣는 함수를 넘긴다(바깥이 draft.mutate 로 부른다). */
  onConfirm: (apply: (d: DraftMap) => DraftMap, keepRoleId: string, retireRoleId: string) => void;
  onClose: () => void;
}

const CHOICES = [
  { value: "ADD", label: "A 에 더함" },
  { value: "DROP", label: "버림" },
];

interface Loaded {
  key: string;
  plan: MergePlanResult;
  keepPerms: RolePermMap;
}

export const MergeModal = memo(function MergeModal({ api, keepRoleId, retireRoleId, roleName, onConfirm, onClose }: MergeModalProps) {
  const [ab, setAb] = useState({ keep: keepRoleId, retire: retireRoleId });
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [choice, setChoice] = useState<ReadonlyMap<string, MergeChoice>>(new Map());
  const key = `${ab.keep}|${ab.retire}`;

  useEffect(() => {
    let live = true;
    Promise.all([api.searchMergePlan({ keepRoleId: ab.keep, retireRoleId: ab.retire }), api.searchRolePerms({ roleIds: [ab.keep], source: "CUR" })]).then(
      ([plan, perms]) => {
        if (!live) return;
        setError(null);
        setChoice(new Map());
        setLoaded({ key: `${ab.keep}|${ab.retire}`, plan, keepPerms: toRolePermMap(perms.perms.filter((p) => p.ROLE_ID === ab.keep)) });
      },
      (e: unknown) => {
        if (!live) return;
        setLoaded(null);
        setError(benchErrorText(e).message);
      },
    );
    return () => {
      live = false;
    };
  }, [api, ab]);

  const cur = loaded && loaded.key === key ? loaded : null;
  const view = useMemo(() => (cur ? mergeView(cur.plan, choice) : null), [cur, choice]);
  const counts = useMemo(() => (cur ? mergeCounts(cur.plan, choice) : { gain: 0, lose: 0 }), [cur, choice]);
  const ready = !!cur && mergeReady(cur.plan, choice);
  const dataPerm = !!view?.dataPerm;
  const pickedCnt = view ? view.items.filter((i) => i.choice).length : 0;

  const pick = (objectId: string, v: string) => setChoice((m) => new Map(m).set(objectId, v as MergeChoice));
  const submit = () => {
    if (!cur || !ready || dataPerm) return;
    const { plan, keepPerms } = cur;
    const picked = choice;
    onConfirm((d) => mergeDraft(d, plan, picked, keepPerms), ab.keep, ab.retire);
  };

  return (
    <Modal
      open
      title="역할 합치기"
      size="xl"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>취소</Button>
          <Button variant="primary" onClick={submit} disabled={!ready || dataPerm}>
            합치기 초안 만들기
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
            A {roleName(ab.keep)} <span className="pbr-note">({ab.keep})</span> 남김 · B {roleName(ab.retire)} <span className="pbr-note">({ab.retire})</span> 없앰
          </h3>
          <span style={{ flex: 1 }} />
          <Button size="mini" onClick={() => setAb((p) => ({ keep: p.retire, retire: p.keep }))}>
            A·B 바꾸기
          </Button>
        </div>
        {error && (
          <span className="pbr-err" role="alert">
            {error}
          </span>
        )}
        {!cur && !error && (
          <div className="pbr-empty" role="status">
            합치기 계획을 읽는 중입니다.
          </div>
        )}
        {view && (
          <>
            <div className="pbr-note">
              B 를 가진 그룹 <b>{view.groupCnt}</b>개(그중 A 도 가진 그룹 {view.haveKeepCnt}개) — 그룹마다 B 를 빼고 A 를 넣습니다. B 는 사용 안 함이 됩니다.
              <br />A 에만 있는 권한 때문에 B 를 받던 사람 중 새로 얻는 사람 <b>{view.keepOnlyGain}</b>명 <span className="pbr-note">(사용 안 함 사용자 포함 — 적용 전 「초안 영향」 수가 실제 영향)</span>
            </div>
            {dataPerm && (
              <div className="pb-err" role="alert">
                데이터 권한(DATA_PERM)이 있는 역할은 합칠 수 없습니다.
              </div>
            )}
            {view.items.length === 0 ? (
              <div className="pbr-empty">B 에만 있는 권한이 없습니다. 바로 합칠 수 있습니다.</div>
            ) : (
              <>
                <div className="pbr-note">
                  B 에만 있는 화면 {view.items.length}개 — 화면마다 「A 에 더함」 또는 「버림」을 고릅니다. 고른 것 {pickedCnt}/{view.items.length}
                </div>
                <ul className="pb-chlist" aria-label="B 에만 있는 화면">
                  {view.items.map((i) => (
                    <li key={i.objectId} style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) auto", gap: 8, alignItems: "center" }}>
                      <span>
                        <b>{i.name}</b> <span className="pbr-note">{i.objectId}</span>
                        <br />
                        <span className="pbr-note">{i.path ?? "메뉴에 없음"} · {i.value || "값 없음"}{i.register ? " · A 에 새로 등록" : ""}</span>
                      </span>
                      <span style={{ display: "grid", gap: 2, justifyItems: "end" }}>
                        <Radio value={i.choice ?? ""} onChange={(v) => pick(i.objectId, v)} options={CHOICES} aria-label={`${i.name} 처리`} />
                        <span className="pbr-note">
                          더함 → +{i.addGain}명 · 버림 → −{i.dropLose}명
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
                <div role="status">
                  늘어나는 사람 ≈ <b className="pb-p">{counts.gain}</b> · 줄어드는 사람 ≈ <b className="pb-m">{counts.lose}</b>
                  <span className="pbr-note"> (화면별 수의 합이라 사람이 겹치면 실제와 다릅니다. 사용 안 함 사용자 포함 — 적용 전 「초안 영향」 수가 실제 영향입니다)</span>
                </div>
              </>
            )}
          </>
        )}
      </div>
    </Modal>
  );
});
