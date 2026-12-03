"use client";

/**
 * 역할 나누기 창 — 큰 역할 하나를 작은 역할 여럿으로 나누고 바로 저장한다(초안 없음, phase5-contract.md M4 · §3.4 · §3.6).
 * 방법 = 폴더별 · 고른 화면 · 기존 역할 + 나머지(A11). 못 쓰는 방법은 흐리게.
 * 조각 값이 바르면 300ms 뒤 미리보기(previewYn=Y)로 중복 확인 · 잃는 사람 · 없앨 역할 검사를 받는다.
 * 저장 = 진짜 사유로 미리보기 → 잃는 사람이 있으면 한 번 더 확인 → 저장(previewYn=N). 사유는 한 칸(A12).
 * 입력은 창 안 상태 — 한 글자마다 화면 루트를 다시 그리지 않는다.
 */
import { memo, useEffect, useMemo, useRef, useState } from "react";
import { Modal } from "@dk-oasis/shared/modal";
import { Badge, Button, FormGroup, Input, SegmentedControl, Textarea } from "@dk-oasis/shared/form";
import { checkSplitParts, RETIRE_FAIL_TEXT, retireText, splitPartsOk, splitView } from "../commPermBench/clean";
import { FIT_MODAL_CSS } from "./clean-parts";
import { REPORT_CSS } from "../commPermBench/report";
import { DESC_MIN, NAME_MAX, ROLE_ID_MAX, TEXT_MAX } from "../commPermBench/roleRules";
import { pctText } from "../commPermBench/similar";
import type { ImpactResult, PermChangeRow } from "../commPermBench/types";
import { cleanErrorText, createRoleCleanApi, type RoleCleanApi } from "./clean-api";
import { failedRetire, groupLabel, impactCounts, reasonError, reasonRoom, splitChanges } from "./clean-change";
import {
  dupPartIds,
  folderCountOf,
  loadSplitPlan,
  loseText,
  partDups,
  partInputs,
  partMark,
  planBlockText,
  previewSplit,
  runSplitSave,
  saveBlockText,
  SCREEN_PICK_TEXT,
  splitMethods,
  usableTp,
  type LoadedSplitPlan,
  type PartDup,
  type PartEdits,
  type PartReuse,
  type RoleSplitTp,
} from "./split-flow";

export interface RoleSplitModalProps {
  roleId: string;
  initialTp: "FOLDER" | "SCREEN" | "PLUS";
  /** SCREEN: 떼어 낼 화면(「이 역할의 퍼미션」 체크). */
  pickedObjectIds: readonly string[];
  /** PLUS 를 쓸 수 있으면 기존 역할. null = PLUS 흐리게. */
  plusBaseRoleId: string | null;
  roleName: (id: string) => string;
  /** 새 조각 ID 겹침 검사. */
  existingRoleIds: ReadonlySet<string>;
  onDone: (r: { applyId: string }) => void;
  onClose: () => void;
  /** 시험용. 안 주면 운영 API 를 한 번만 만들어 쓴다. */
  api?: RoleCleanApi;
}

let defaultApi: RoleCleanApi | null = null;
/** 운영 API — 처음 쓸 때 한 번만 만든다. */
const getDefaultApi = (): RoleCleanApi => (defaultApi ??= createRoleCleanApi());

const PREVIEW_DELAY_MS = 300;
const GROUP_LINES = 5;

const STACK_STYLE = { display: "flex", flexDirection: "column", gap: 10 } as const;
const ROW_STYLE = { display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" } as const;
const PART_STYLE = { border: "1px solid var(--color-border-light)", borderRadius: "var(--radius-md)", padding: "8px 10px", margin: 0 } as const;
const FIELDS_STYLE = { display: "grid", gridTemplateColumns: "minmax(0,1fr) minmax(0,1fr)", gap: "4px 10px" } as const;
const WIDE_STYLE = { gridColumn: "1 / -1" } as const;
const MARK_STYLE = { fontSize: 16, fontWeight: 700, color: "var(--color-primary)" } as const;
const LIST_STYLE = { margin: 0, paddingLeft: 18, fontSize: 12 } as const;
const WARN_STYLE = { fontSize: 12, color: "var(--color-warning)", gridColumn: "1 / -1" } as const;
const HINT_STYLE = { marginRight: "auto", alignSelf: "center" } as const;
const GROW_STYLE = { flex: 1 } as const;

type PreviewState = { key: string; result: ImpactResult | null; error: string | null };

/** 중복 확인 칩. */
function DupBadge({ dup, roleName }: { dup: PartDup; roleName: (id: string) => string }) {
  switch (dup.kind) {
    case "reuse":
      return <Badge tone="success" label="기존 역할과 같음 → 그 역할 씀" />;
    case "same":
      return <Badge tone="danger" label={`「${roleName(dup.simRoleId)}」와 100% 같음`} />;
    case "warn":
      return <Badge tone="warning" label={`「${roleName(dup.simRoleId)}」와 ${pctText(dup.pct)}`} />;
    default:
      return <Badge tone="primary" label="새 역할" />;
  }
}

export const RoleSplitModal = memo(function RoleSplitModal({
  roleId,
  initialTp,
  pickedObjectIds,
  plusBaseRoleId,
  roleName,
  existingRoleIds,
  onDone,
  onClose,
  api: apiProp,
}: RoleSplitModalProps) {
  const api = apiProp ?? getDefaultApi();
  const [screenIds, setScreenIds] = useState<readonly string[] | null>(null);
  const [folderCnt, setFolderCnt] = useState<number | null>(null);
  const methods = useMemo(
    () => splitMethods({ pickedObjectIds, plusBaseRoleId, screenIds, folderCnt }),
    [pickedObjectIds, plusBaseRoleId, screenIds, folderCnt],
  );
  const [tp, setTp] = useState<RoleSplitTp>(() => usableTp(initialTp, splitMethods({ pickedObjectIds, plusBaseRoleId, screenIds: null, folderCnt: null })));
  const [loaded, setLoaded] = useState<LoadedSplitPlan | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [edits, setEdits] = useState<PartEdits>({});
  const [reuse, setReuse] = useState<PartReuse>({});
  const [reason, setReason] = useState("");
  const [preview, setPreview] = useState<PreviewState | null>(null);
  const [busy, setBusy] = useState(false);
  const [saveErr, setSaveErr] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<{ key: string; lose: number } | null>(null);
  const liveRef = useRef(true);
  useEffect(() => {
    liveRef.current = true;
    return () => {
      liveRef.current = false;
    };
  }, []);

  /** 방법 바꾸기 — 조각 값 · 미리보기를 비운다(조각 번호가 방법마다 다름). */
  const pickTp = (next: RoleSplitTp) => {
    setTp(next);
    setEdits({});
    setReuse({});
    setPreview(null);
    setConfirm(null);
    setSaveErr(null);
    setLoadErr(null);
  };

  // 계획 읽기(마지막 요청만 받는다)
  const pickedKey = pickedObjectIds.join(",");
  useEffect(() => {
    let live = true;
    const picked = pickedKey ? pickedKey.split(",") : [];
    loadSplitPlan(api, roleId, tp, picked).then(
      (r) => {
        if (!live) return;
        setLoadErr(null);
        setScreenIds(r.screenIds);
        setFolderCnt(folderCountOf(r.plan));
        setLoaded(r);
        // 고른 화면이 0개 · 전부 → 쓸 수 있는 방법으로(조각 값은 아직 없음)
        if (r.screenUnusable) {
          const next = usableTp("SCREEN", splitMethods({ pickedObjectIds: picked, plusBaseRoleId, screenIds: r.screenIds, folderCnt: null }));
          if (next !== "SCREEN") setTp(next);
        }
      },
      (e: unknown) => {
        if (!live) return;
        setLoaded(null);
        setLoadErr(cleanErrorText(e).message);
      },
    );
    return () => {
      live = false;
    };
  }, [api, roleId, tp, pickedKey, plusBaseRoleId]);

  const plan = loaded?.tp === tp ? loaded.plan : null;
  const view = useMemo(() => (plan ? splitView(plan) : null), [plan]);
  const planBlock = !plan ? null : loaded?.screenUnusable ? SCREEN_PICK_TEXT : planBlockText(plan);
  const roleNm = roleName(roleId);
  const inputs = useMemo(() => (plan && !planBlock ? partInputs(plan, roleNm, edits, reuse) : []), [plan, planBlock, roleNm, edits, reuse]);
  const partNos = useMemo(() => (plan ? plan.parts.map((p) => p.PART_NO) : []), [plan]);
  const checks = useMemo(() => checkSplitParts(inputs, existingRoleIds), [inputs, existingRoleIds]);
  const dupIds = useMemo(() => dupPartIds(inputs), [inputs]);
  const changes = useMemo<PermChangeRow[] | null>(
    () => (plan && inputs.length >= 2 && splitPartsOk(checks) && !dupIds.length ? splitChanges(plan, inputs) : null),
    [plan, inputs, checks, dupIds],
  );
  const changesKey = changes ? JSON.stringify(changes) : "";

  // 중복 확인 미리보기(300ms 늦춤, 마지막 요청만)
  useEffect(() => {
    if (!changesKey) return;
    let live = true;
    const rows = JSON.parse(changesKey) as PermChangeRow[];
    const t = setTimeout(() => {
      previewSplit(api, roleId, rows).then(
        (r) => live && setPreview({ key: changesKey, result: r, error: null }),
        (e: unknown) => live && setPreview({ key: changesKey, result: null, error: cleanErrorText(e).message }),
      );
    }, PREVIEW_DELAY_MS);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [api, roleId, changesKey]);

  // 지금 값과 맞는 미리보기만 쓴다
  const pv = preview && changesKey && preview.key === changesKey ? preview : null;
  const result = pv?.result ?? null;
  const dups = useMemo(() => partDups(inputs, result?.similar ?? [], reuse, partNos), [inputs, result, reuse, partNos]);
  const room = reasonRoom(result?.similar);
  const reasonErr = reasonError(reason, room);
  const retireFails = failedRetire(result);
  const lose = impactCounts(result).lose;
  const confirmKey = `${changesKey}\u0000${reason}`;
  const confirmOn = confirm && confirm.key === confirmKey ? confirm : null;
  const block = !plan ? (loadErr ?? "나누기 계획을 읽는 중입니다.") : saveBlockText({ planBlock, partCnt: inputs.length, checks, dupIds, dups, reasonErr, retireFails: retireFails.length, busy });
  const canSave = !block && !!changes;

  const patch = (partNo: number, p: PartEdits[number]) => setEdits((e) => ({ ...e, [partNo]: { ...e[partNo], ...p } }));
  const setPartReuse = (partNo: number, existing: string | null) =>
    setReuse((m) => {
      const next = { ...m };
      if (existing) next[partNo] = existing;
      else delete next[partNo];
      return next;
    });

  const save = async () => {
    if (!canSave || !changes) return;
    setBusy(true);
    setSaveErr(null);
    const out = await runSplitSave(api, { roleId, reason, changes }, !!confirmOn);
    // 저장이 끝났으면 창이 닫혔어도 부모가 다시 조회하게 알린다
    if (out.type === "done") {
      if (liveRef.current) setBusy(false);
      onDone({ applyId: out.applyId });
      return;
    }
    if (!liveRef.current) return;
    setBusy(false);
    switch (out.type) {
      case "confirm":
        if (out.preview) setPreview({ key: changesKey, result: out.preview, error: null });
        setConfirm({ key: confirmKey, lose: out.lose });
        return;
      case "blocked":
        setPreview({ key: changesKey, result: out.preview, error: null });
        return;
      default:
        setSaveErr(out.message);
    }
  };

  const newCnt = inputs.filter((p) => !p.reuse).length;
  const marks = inputs.map((_, i) => partMark(i)).join(" + ");
  const loseShown = confirmOn?.lose ?? lose;

  return (
    <Modal
      open
      title={`역할 나누기 — ${roleNm}`}
      resizeStorageKey="mcm-role-split"
      size="xl"
      className="rc-fit-modal"
      onClose={busy ? undefined : onClose}
      footer={
        <>
          <span className="pbr-note" style={HINT_STYLE} data-testid="split-why">
            {block ?? ""}
          </span>
          <Button onClick={onClose} disabled={busy}>
            취소
          </Button>
          <Button variant={confirmOn ? "danger" : "primary"} onClick={save} disabled={!canSave}>
            {confirmOn ? "줄어들어도 저장" : "나누기 저장"}
          </Button>
        </>
      }
    >
      <style href="mcm-perm-bench-report" precedence="default">
        {REPORT_CSS}
      </style>
      <style href="mcm-role-fit-modal" precedence="default">
        {FIT_MODAL_CSS}
      </style>
      <div style={STACK_STYLE}>
        <div style={ROW_STYLE}>
          <span className="pbr-note">나누는 방법</span>
          <SegmentedControl
            value={tp}
            onChange={(v) => pickTp(v as RoleSplitTp)}
            options={methods.map((m) => ({ value: m.value, label: m.label, disabled: m.disabled }))}
            ariaLabel="나누는 방법"
            disabled={busy}
            testId="split-method"
          />
        </div>
        {methods
          .filter((m) => m.disabled && m.reason)
          .map((m) => (
            <div key={m.value} className="pbr-note">
              {m.reason}
            </div>
          ))}

        {loadErr && (
          <span className="pbr-err" role="alert">
            {loadErr}
          </span>
        )}
        {!plan && !loadErr && (
          <div className="pbr-empty" role="status">
            나누기 계획을 읽는 중입니다.
          </div>
        )}
        {planBlock && (
          <div className="pbr-err" role="alert">
            {planBlock}
            {view && view.lost.length > 0 && <div>잃는 값: {view.lost.join(", ")}</div>}
          </div>
        )}

        {plan && !planBlock && view && (
          <>
            {inputs.map((p, i) => {
              const row = plan.parts[i];
              const c = checks[i] ?? {};
              const dup = dups[i];
              const perms = view.parts[i]?.perms ?? [];
              const label = `조각 ${partMark(i)}`;
              return (
                <section key={row.PART_NO} className="pbr-sec" style={PART_STYLE} data-testid={`split-part-${row.PART_NO}`}>
                  <div className="pbr-h">
                    <span style={MARK_STYLE} aria-hidden>
                      {partMark(i)}
                    </span>
                    <h3>{p.reuse ? roleName(p.roleId) : p.roleNm.trim() || "새 역할"}</h3>
                    <DupBadge dup={dup} roleName={roleName} />
                    <span style={GROW_STYLE} />
                    {dup.kind === "same" && (
                      <Button size="sm" onClick={() => setPartReuse(row.PART_NO, dup.simRoleId)} disabled={busy}>
                        기존 역할 쓰기
                      </Button>
                    )}
                    {dup.kind === "reuse" && dup.byUser && (
                      <Button size="sm" onClick={() => setPartReuse(row.PART_NO, null)} disabled={busy}>
                        새로 만들기
                      </Button>
                    )}
                  </div>
                  {p.reuse ? (
                    <div className="pbr-note">
                      기존 역할 「{roleName(p.roleId)}」({p.roleId}) 를 다시 씁니다. 새로 만들지 않습니다.
                    </div>
                  ) : (
                    <div style={FIELDS_STYLE}>
                      <FormGroup label="역할 이름" required>
                        <Input
                          value={p.roleNm}
                          onChange={(v) => patch(row.PART_NO, { roleNm: v })}
                          maxLength={NAME_MAX}
                          error={c.roleNm}
                          disabled={busy}
                          aria-label={`${label} 역할 이름`}
                          autoComplete="off"
                        />
                      </FormGroup>
                      <FormGroup label="역할 ID" required>
                        <Input
                          value={p.roleId}
                          onChange={(v) => patch(row.PART_NO, { roleId: v })}
                          maxLength={ROLE_ID_MAX}
                          error={c.roleId}
                          disabled={busy}
                          aria-label={`${label} 역할 ID`}
                          autoComplete="off"
                        />
                      </FormGroup>
                      {c.nameWarn && (
                        <div style={WARN_STYLE} role="status">
                          {c.nameWarn} (막지는 않습니다)
                        </div>
                      )}
                      <div style={WIDE_STYLE}>
                        <FormGroup label="목적" required>
                          <Textarea
                            value={p.roleDesc}
                            onChange={(v) => patch(row.PART_NO, { roleDesc: v })}
                            rows={2}
                            maxLength={TEXT_MAX}
                            error={c.roleDesc}
                            disabled={busy}
                            placeholder={`${DESC_MIN}자 이상`}
                            aria-label={`${label} 목적`}
                          />
                        </FormGroup>
                      </div>
                      {row.STANDARD_ROLE_ID && (
                        <div className="pbr-note" style={WIDE_STYLE}>
                          같은 폴더 표준 역할 후보: {roleName(row.STANDARD_ROLE_ID)} ({row.STANDARD_ROLE_ID})
                        </div>
                      )}
                    </div>
                  )}
                  <div className="pbr-note">
                    화면 {perms.length}개{row.FOLDER_PATH ? ` · ${row.FOLDER_PATH}` : ""}:{" "}
                    {perms.map((q) => (
                      <span key={q.OBJECT_ID} className="pbr-tok">
                        {q.OBJECT_NM ?? q.OBJECT_ID}
                      </span>
                    ))}
                  </div>
                </section>
              );
            })}

            <ul style={LIST_STYLE}>
              {plan.groups.length ? (
                plan.groups.slice(0, GROUP_LINES).map((g) => (
                  <li key={g.ROLE_GROUP_ID}>
                    「{groupLabel(g)}」 그룹: 「{roleNm}」 → {marks}
                  </li>
                ))
              ) : (
                <li>들어 있는 그룹 없음</li>
              )}
              {plan.groups.length > GROUP_LINES && <li>그 밖 그룹 {plan.groups.length - GROUP_LINES}개도 같게 바꿈</li>}
              {loseShown === 0 && (
                <li>
                  받은 사람 {view.userCnt}명 권한: <b>그대로</b> (늘지도 줄지도 않음)
                </li>
              )}
              <li>「{roleNm}」 → 사용 안 함</li>
              <li>
                새 역할 {newCnt}개 · 기존 역할 재사용 {inputs.length - newCnt}개
              </li>
            </ul>

            {changes && !pv && (
              <div className="pbr-empty" role="status">
                중복 확인 중입니다.
              </div>
            )}
            {pv?.error && (
              <span className="pbr-err" role="alert">
                {pv.error}
              </span>
            )}
            {loseShown > 0 && (
              <div className="pbr-err" role="alert">
                {loseText(loseShown)} {confirmOn ? "그래도 저장하려면 「줄어들어도 저장」을 누르세요." : ""}
              </div>
            )}
            {retireFails.map((r) => {
              const t = retireText(r, roleName);
              return (
                <div key={r.ROLE_ID} className="pbr-err" role="alert">
                  {t.text} — {r.FAIL_CD ? RETIRE_FAIL_TEXT[r.FAIL_CD] : ""}
                </div>
              );
            })}
          </>
        )}

        <FormGroup label="사유" required>
          <Textarea
            value={reason}
            onChange={setReason}
            rows={2}
            maxLength={1000}
            error={reason.trim() && reasonErr ? reasonErr : undefined}
            disabled={busy}
            placeholder="예: 업무 규칙 4 — 폴더별 역할로 정리"
            aria-label="사유"
          />
        </FormGroup>
        <div className="pbr-note">저장하면 새 역할 만들기 · 그룹 교체 · 사용 안 함을 한 번에 처리합니다. 받은 사람 권한이 달라지면 저장하지 않습니다.</div>
        {saveErr && (
          <span className="pbr-err" role="alert">
            {saveErr}
          </span>
        )}
      </div>
    </Modal>
  );
});
