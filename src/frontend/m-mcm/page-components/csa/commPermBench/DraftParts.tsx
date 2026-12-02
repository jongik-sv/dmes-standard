"use client";

/**
 * 초안 막대·초안 영향(2단계 f3) — 시안 render() 의 막대와 simBlock(imp).
 * - DraftBar: 작업 순서 3단계·바꾼 것 수·경고 수·영향 사람 수·저장 상태·충돌 안내 + 이력·초안 버리기·「확인하고 적용」(D34)
 * - ImpactBlock: 「확인하고 적용」을 누르면 초안 줄 바로 아래에 펼치는 적용 전 확인(D34). 타일(바꾼 것·얻는 사람·잃는 사람·화면) + 바꾼 것 목록(× 되돌리기) + 영향받는 사람(그리드, 이름을 누르면 그 사람 기준)
 */
import { memo, useCallback, useMemo, useRef, useState } from "react";
import { IconHistory, IconX } from "@tabler/icons-react";
import { AgDataGrid, type GridColumn } from "@dk-oasis/shared/grid";
import { Button } from "@dk-oasis/shared/form";
import type { GroupSameRow, ImpactResult, NewAddonRow, PermChangeOp, PermChangeRow, RetireRow, RoleWarnRow, SimCheckRow } from "./types";
import { retireText } from "./clean";
import { RoleAddModal } from "./RoleAddModal";
import { fmtNum, type RolePermMap } from "./model";
import { changeText, conflictText, impactPeople, keyOf, permBaseOf, type ChangeNames, type DraftMap, type ImpactPerson } from "./draft";
import type { DraftStatus } from "./useBenchDraft";
import { useBench, Why } from "./parts";
import { DRAFT_EMPTY_TEXT, DRAFT_STEPS, type DraftStep } from "./draftBar";
import { isNearRow, isPlusRow, pctText, recommendOf, reuseSource, roleEditKeys, similarRows, splitIds, verdictText } from "./similar";

/** 서버 시각(「yyyy-MM-dd HH:mm:ss」 또는 ISO 「…T…」) → 「11-27 14:05:09」. */
export function fmtTime(iso: string | null): string {
  if (!iso) return "";
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2}):(\d{2})/.exec(iso);
  if (!m) return iso;
  // 서버가 「Z」 붙은 UTC 로 주면 보는 사람의 시각으로 바꾼다
  if (/Z$|[+-]\d{2}:?\d{2}$/.test(iso)) {
    const d = new Date(iso);
    if (!Number.isNaN(d.getTime())) {
      const p = (n: number) => String(n).padStart(2, "0");
      return `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
    }
  }
  return `${m[2]}-${m[3]} ${m[4]}:${m[5]}:${m[6]}`;
}

export interface DraftBarProps {
  status: DraftStatus;
  /** 화면 초안 줄 수(저장 전 포함). */
  count: number;
  savedAt: string | null;
  dirty: boolean;
  saving: boolean;
  saveError: string | null;
  impact: ImpactResult | null;
  impactLoading: boolean;
  /** 충돌 범위 이름(PERM_CONFLICT 뒤). 없으면 null. */
  conflict: string[] | null;
  onDiscard: () => void;
  /** 경고 수(D34) — 적용 전 확인에 나오는 줄 수(draftWarnCount). */
  warnCount: number;
  /** 작업 순서 지금 단계(고르기 → 바꾸기 → 적용). */
  step: DraftStep;
  /** 「확인하고 적용」 펼침이 열렸나. */
  checkOpen: boolean;
  /** 「확인하고 적용」 — 바로 아래 적용 전 확인을 펴고 접는다. */
  onToggleCheck: () => void;
  onHistory: () => void;
  onRetrySave: () => void;
  onReloadDraft: () => void;
  onReloadCur: () => void;
}

export const DraftBar = memo(function DraftBar(p: DraftBarProps) {
  const sum = p.impact?.summary[0];
  const ready = p.status === "ready";
  const busy = p.saving || p.dirty;
  // 못 쓰면 없애지 않고 흐리게 + 이유(D35). 펼친 뒤에는 접기만 하므로 막지 않는다
  const applyWhy = p.checkOpen ? null : !ready ? "초안을 쓸 수 없습니다" : !p.count ? "바꾼 것이 없습니다" : p.saveError ? "초안을 저장하지 못했습니다. 다시 저장한 뒤 적용합니다" : null;
  return (
    <div className="pb-bar pb-draftbar" role="region" aria-label="초안">
      <span className="pb-dtag">초안</span>
      {p.status === "loading" && <span className="pb-muted">저장된 초안을 읽는 중입니다.</span>}
      {p.status === "failed" && (
        <span className="pb-err" role="alert">
          저장된 초안을 읽지 못했습니다. 읽기 전에는 고칠 수 없습니다.{" "}
          <Button size="mini" onClick={p.onReloadDraft}>
            다시 읽기
          </Button>
        </span>
      )}
      {p.status === "corrupt" && (
        <span className="pb-err" role="alert">
          저장된 초안이 깨졌거나 지금 현재 값과 맞지 않습니다. 초안을 버리고 다시 만들어 주세요.{" "}
          <Button size="mini" variant="danger" onClick={p.onDiscard}>
            초안 버리기
          </Button>
        </span>
      )}
      <DraftSteps step={p.step} />
      {ready &&
        (p.count ? (
          <span>
            바꾼 것 <b>{fmtNum(p.count)}</b>건
            {sum && !busy && !p.impactLoading && (
              <>
                {" "}
                · 경고 <b className={p.warnCount ? "pb-warn" : undefined}>{fmtNum(p.warnCount)}</b>건 · 영향{" "}
                <span className="pb-pm"><b className="pb-p">얻는 사람 {fmtNum(sum.GAIN_USER_CNT)}</b> <b className="pb-m">잃는 사람 {fmtNum(sum.LOSE_USER_CNT)}</b></span> · 화면 {fmtNum(sum.SCREEN_CNT)}개
              </>
            )}
            {(p.impactLoading || busy) && <span className="pb-muted"> · 영향 계산 중</span>}
          </span>
        ) : (
          <span className="pb-muted">{DRAFT_EMPTY_TEXT}</span>
        ))}
      {ready && (
        <span className="pb-small pb-muted" role="status">
          {p.saving ? "저장 중…" : p.dirty && !p.saveError ? "저장 대기" : p.savedAt ? `마지막 저장 ${fmtTime(p.savedAt)}` : ""}
        </span>
      )}
      {p.saveError && ready && (
        <span className="pb-err" role="alert">
          초안을 저장하지 못했습니다. {p.saveError}{" "}
          <Button size="mini" onClick={p.onRetrySave}>
            다시 저장
          </Button>
        </span>
      )}
      {p.conflict && (
        <span className="pb-err" role="alert">
          {conflictText(p.conflict)}{" "}
          <Button size="mini" onClick={p.onReloadCur}>
            현재 값 다시 읽기
          </Button>
        </span>
      )}
      <span className="pb-sp" />
      <Button size="mini" onClick={p.onHistory} title="적용 이력 — 누가, 언제, 무엇을, 몇 명에게">
        <IconHistory size={14} aria-hidden /> 이력
      </Button>
      <Button size="mini" disabled={!ready || !p.count} onClick={p.onDiscard}>
        초안 버리기
      </Button>
      <Why tip={applyWhy}>
        <Button size="mini" variant="primary" disabled={!!applyWhy} aria-expanded={p.checkOpen} aria-controls="pb-draftcheck" onClick={p.onToggleCheck}>
          {p.checkOpen ? "확인 접기" : "확인하고 적용"}
        </Button>
      </Why>
    </div>
  );
});

/** 작업 순서 3단계(D34) — 지금 단계를 진하게. */
function DraftSteps({ step }: { step: DraftStep }) {
  return (
    <span className="pb-steps" aria-label={`작업 순서 — 지금 ${step}단계`}>
      {DRAFT_STEPS.map((s, i) => (
        <span key={s.step}>
          {i > 0 && <i aria-hidden>→ </i>}
          <span className={s.step === step ? "is-on" : undefined} aria-current={s.step === step ? "step" : undefined}>
            {s.step} {s.text}
          </span>
        </span>
      ))}
    </span>
  );
}

const PEOPLE_COLUMNS: GridColumn[] = [
  {
    key: "USER_NM", header: "사람", width: 120, sortable: false, filter: false, meta: false,
    render: (_v, r) => {
      const p = r as ImpactPerson;
      return (
        <span>
          {p.USER_NM} <span className="pb-mono pb-faint">{p.USER_ID}</span>
        </span>
      );
    },
  },
  { key: "GAIN_TXT", header: "얻음", width: 220, sortable: false, filter: false, meta: false, render: (v) => <span className="pb-p">{String(v ?? "")}</span> },
  { key: "LOSE_TXT", header: "잃음", width: 220, sortable: false, filter: false, meta: false, render: (v) => <span className="pb-m">{String(v ?? "")}</span> },
];

export interface ImpactBlockProps {
  changes: DraftMap;
  impact: ImpactResult | null;
  impactLoading: boolean;
  /** 저장 대기·저장 중(영향은 저장한 초안으로 센다). */
  pending: boolean;
  canEdit: boolean;
  /** 현재 값 퍼미션(바꾼 것 글의 「전」 값·화면 이름). */
  basePerms: ReadonlyMap<string, RolePermMap>;
  userId: string | null;
  onRevert: (key: string) => void;
  onSelectUser: (userId: string) => void;
  /** ④ 「권장안으로 변경」. 없으면 단추를 보이지 않는다. */
  onRecommend?: (row: SimCheckRow) => void;
  /** ④ 「새 추가 역할 만들기」 — 「역할 추가」 창의 줄을 넘긴다. 담았으면 true(창을 닫는다). 없으면 단추를 보이지 않는다. */
  onNewAddon?: (rows: PermChangeRow[], addon: NewAddonRow) => Promise<boolean>;
}

const SIM_CARD = { border: "1px solid var(--color-border-light)", borderRadius: "var(--radius-sm)", padding: "6px 8px", gap: 4 } as const;

const VerdictChip = ({ verdict }: { verdict: SimCheckRow["VERDICT"] }) =>
  verdict === "BLOCK" ? <span className="pb-st del">적용 불가</span> : <span className="pb-st mod">사유 입력 필요</span>;

/**
 * 비슷한 역할(②)·기존 역할 + 화면 추가(④) — 시안 장면 ②④. 판정은 서버 impact 의 similar 를 그대로 보인다.
 * similar 가 없는 서버·해당 줄이 없는 초안이면 아무것도 그리지 않는다.
 */
const SimilarBlock = memo(function SimilarBlock({ rows, newAddon, changes, names, canEdit, counting, onRecommend, onMakeAddon }: {
  /** ④ 「새 추가 역할 만들기」 창 열기. */
  onMakeAddon?: (addon: NewAddonRow) => void;
  rows: readonly SimCheckRow[];
  /** 대신 줄 추가 역할이 없는 줄의 새 추가 역할 제안(2단계 ④). */
  newAddon: readonly NewAddonRow[];
  changes: DraftMap;
  names: ChangeNames;
  canEdit: boolean;
  /** 저장 대기·다시 세는 중 — 앞 초안의 판정이라 단추를 막는다. */
  counting: boolean;
  onRecommend?: (row: SimCheckRow) => void;
}) {
  const { base } = useBench();
  /** 되돌릴 초안 퍼미션 줄이 있어 확인을 기다리는 역할. */
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const near = rows.filter(isNearRow);
  const plus = rows.filter(isPlusRow);
  if (!near.length && !plus.length) return null;
  const quoted = (ids: readonly string[], name: (id: string) => string) => ids.map((id) => `「${name(id)}」`).join(", ");
  return (
    <>
      {near.length > 0 && (
        <>
          <h4 className="pb-sub">
            비슷한 역할 <span className="pb-small pb-muted">고친 역할과 가장 비슷한 사용 중 역할</span>
          </h4>
          {near.map((r) => (
            <div key={r.ROLE_ID} className="pb-stack" style={SIM_CARD} data-testid="pb-sim-near">
              <span>
                <b>「{names.role(r.ROLE_ID)}」</b> <span className="pb-mono pb-faint">{r.ROLE_ID}</span> <VerdictChip verdict={r.VERDICT} />
              </span>
              <span className="pb-small">{verdictText(r, r.SIM_ROLE_ID ? names.role(r.SIM_ROLE_ID) : "-")}</span>
              {onRecommend && reuseSource(changes, r) && (
                <span>
                  <Button size="mini" variant="primary" disabled={!canEdit || counting} onClick={() => onRecommend(r)}>
                    이 역할 다시 쓰기
                  </Button>{" "}
                  <span className="pb-small pb-muted">나눈 새 부분 대신 「{names.role(r.SIM_ROLE_ID as string)}」을(를) 씁니다.</span>
                </span>
              )}
            </div>
          ))}
        </>
      )}
      {plus.length > 0 && (
        <>
          <h4 className="pb-sub">
            기존 역할 + 화면 추가 <span className="pb-small pb-muted">새 권한 묶음 대신 기존 역할과 더한 화면만 가진 역할을 함께 줄 수 있습니다</span>
          </h4>
          {plus.map((r) => {
            const baseId = r.PLUS_BASE_ROLE_ID as string;
            const screens = splitIds(r.PLUS_OBJECT_IDS);
            const rec = recommendOf(r, base, changes);
            const editCnt = roleEditKeys(changes, r.ROLE_ID).length;
            const locked = !canEdit || counting;
            const addon = newAddon.find((a) => a.ROLE_ID === r.ROLE_ID);
            return (
              <div key={r.ROLE_ID} className="pb-stack" style={SIM_CARD} data-testid="pb-sim-plus">
                <span>
                  <b>「{names.role(r.ROLE_ID)}」</b> = 기존 역할 「{names.role(baseId)}」 + 화면 {fmtNum(screens.length)}개{" "}
                  {r.REASON_CD === "PLUS" && <VerdictChip verdict={r.VERDICT} />}
                </span>
                <span className="pb-small pb-muted">
                  {/* CONTAIN_PCT·SIM_ROLE_ID 는 가장 비슷한 역할 기준이라, 기존 역할과 같을 때만 포함률을 보인다 */}
                  {r.SIM_ROLE_ID === baseId && r.CONTAIN_PCT != null ? `포함률 ${pctText(r.CONTAIN_PCT)} · ` : ""}추가한 화면: {screens.map(names.object).join(", ")}
                </span>
                {!splitIds(r.ALT_ROLE_IDS).length ? (
                  <>
                    <span className="pb-notice">대신 줄 역할 없음. 더한 화면만 가진 기존 역할이 없습니다.</span>
                    {addon && (
                      <span className="pb-small" data-testid="pb-new-addon">
                        더한 화면으로 새 역할 제안: 「{addon.SUGGEST_ROLE_NM}」 <span className="pb-mono pb-faint">{addon.SUGGEST_ROLE_ID}</span> · 화면{" "}
                        {splitIds(addon.ADDED_OBJECT_IDS).map(names.object).join(", ")} ·{" "}
                        {addon.GROUP_IDS ? `넣을 그룹 ${quoted(splitIds(addon.GROUP_IDS), names.group)}` : "이 역할을 받는 그룹이 없습니다."}
                      </span>
                    )}
                    {addon && onMakeAddon && (
                      <span>
                        <Button size="mini" variant="primary" disabled={locked} onClick={() => onMakeAddon(addon)}>
                          더한 화면으로 새 역할 만들기
                        </Button>
                      </span>
                    )}
                  </>
                ) : rec && rec.groupIds.length > 0 ? (
                  <>
                    <span className="pb-small">
                      권장안: {quoted(rec.groupIds, names.group)} 그룹에서 「{names.role(r.ROLE_ID)}」을(를) 빼고 {quoted(rec.addRoleIds, names.role)} 역할을 넣습니다. 달라지는 권한은 아래
                      「영향받는 사람」에서 확인합니다.
                    </span>
                    {onRecommend &&
                      (confirmId === r.ROLE_ID && editCnt > 0 ? (
                        <>
                          <span className="pb-notice" role="alert">
                            역할 「{names.role(r.ROLE_ID)}」의 초안 변경 {fmtNum(editCnt)}줄을 되돌립니다.
                          </span>
                          <span>
                            <Button
                              size="mini"
                              variant="primary"
                              disabled={locked}
                              onClick={() => {
                                setConfirmId(null);
                                onRecommend(r);
                              }}
                            >
                              되돌리고 변경
                            </Button>{" "}
                            <Button size="mini" onClick={() => setConfirmId(null)}>
                              취소
                            </Button>
                          </span>
                        </>
                      ) : (
                        <span>
                          <Button size="mini" variant="primary" disabled={locked} onClick={() => (editCnt ? setConfirmId(r.ROLE_ID) : onRecommend(r))}>
                            권장안으로 변경
                          </Button>
                        </span>
                      ))}
                  </>
                ) : (
                  <span className="pb-small pb-muted">
                    이 역할을 받는 그룹이 없습니다.{editCnt ? " 이 역할의 퍼미션 변경은 남아 있습니다. 남아 있으면 적용할 때 이 판정이 그대로 걸립니다. 필요 없으면 「바꾼 것」에서 × 로 되돌립니다." : ""}
                  </span>
                )}
              </div>
            );
          })}
        </>
      )}
    </>
  );
});

/** 같은 권한 그룹(D22)·역할 이름·폴더 경고(D23·D24) — 서버 impact 의 groupSame·roleWarn. 막지 않는다. 둘 다 비면 그리지 않는다. */
const WarnBlock = memo(function WarnBlock({ groupSame, roleWarn, names }: {
  groupSame: readonly GroupSameRow[];
  roleWarn: readonly RoleWarnRow[];
  names: ChangeNames;
}) {
  if (!groupSame.length && !roleWarn.length) return null;
  return (
    <>
      <h4 className="pb-sub">
        적용 전 확인 <span className="pb-small pb-muted">저장은 막지 않습니다</span>
      </h4>
      {groupSame.map((g) => (
        <div key={`${g.ROLE_GROUP_ID}:${g.SAME_GROUP_ID}`} className="pb-stack" style={SIM_CARD} data-testid="pb-group-same">
          <span>
            <b>그룹 「{names.group(g.ROLE_GROUP_ID)}」</b> <span className="pb-mono pb-faint">{g.ROLE_GROUP_ID}</span> <span className="pb-st mod">사유 입력 필요</span>
          </span>
          <span className="pb-small">
            권한이 동일한 그룹이 이미 있습니다: 「{names.group(g.SAME_GROUP_ID)}」. 새 그룹 대신 그 그룹에 사람을 넣습니다.
          </span>
        </div>
      ))}
      {roleWarn.map((w) => (
        <div key={`${w.ROLE_ID}:${w.WARN_CD}`} className="pb-stack" style={SIM_CARD} data-testid="pb-role-warn">
          <span>
            <b>「{names.role(w.ROLE_ID)}」</b> <span className="pb-mono pb-faint">{w.ROLE_ID}</span>{" "}
            <span className="pb-st mod">경고</span>
          </span>
          <span className="pb-small">
            이름에 쓰지 않는 말이 있습니다{w.DETAIL ? `: ${w.DETAIL}` : ""}. 업무가 드러나는 이름으로 바꿉니다.
          </span>
        </div>
      ))}
    </>
  );
});

/** 합치기·나누기·사용 안 함으로 없애는 역할 — 서버 impact 의 retire. FAIL_CD 면 빨강과 이유. 비면 그리지 않는다. */
const RetireBlock = memo(function RetireBlock({ rows, names, counting }: { rows: readonly RetireRow[]; names: ChangeNames; counting: boolean }) {
  if (!rows.length) return null;
  return (
    <>
      <h4 className="pb-sub">
        없애는 역할 <span className="pb-small pb-muted">「사용 안 함」이 되는 역할(합치기·나누기 포함){counting ? " · 다시 세는 중" : ""}</span>
      </h4>
      {rows.map((r) => {
        const t = retireText(r, names.role);
        return (
          <div key={r.ROLE_ID} className="pb-stack" style={SIM_CARD} data-testid="pb-retire">
            <span className={t.fail ? "pb-m" : undefined}>
              {t.text}
              {t.fail && (
                <>
                  {" "}
                  <span className={r.RETIRE_TP ? "pb-st del" : "pb-st mod"}>{r.RETIRE_TP ? "적용 불가" : "경고"}</span>
                </>
              )}
            </span>
            {t.fail && <span className="pb-small pb-m">{t.fail}</span>}
          </div>
        );
      })}
    </>
  );
});

const NO_RETIRE: readonly RetireRow[] = [];
const NO_ADDON: readonly NewAddonRow[] = [];
const NO_SAME: readonly GroupSameRow[] = [];
const NO_WARN: readonly RoleWarnRow[] = [];

interface ChangeItem {
  key: string;
  op: PermChangeOp;
  text: string;
}

/**
 * 바꾼 것 목록. 따로 memo 해 저장 상태(pending·impactLoading)만 바뀔 때는 다시 그리지 않는다
 * (모듈 일괄 등록 뒤 줄 약 1,000개, f3 리뷰 9). list 는 ImpactBlock 이 초안·현재 값이 바뀔 때만 새로 만든다.
 */
const ChangeList = memo(function ChangeList({ list, canEdit, onRevert }: { list: readonly ChangeItem[]; canEdit: boolean; onRevert: (key: string) => void }) {
  return (
    <ul className="pb-chlist">
      {list.map((c) => (
        <li key={c.key}>
          <span className={`pb-st ${c.op === "ADD" ? "add" : c.op === "DEL" ? "del" : "mod"}`}>{c.op === "ADD" ? "더함" : c.op === "DEL" ? "뺌" : "바꿈"}</span>
          <span>{c.text}</span>
          <button type="button" className="pb-x" aria-label={`되돌리기: ${c.text}`} title="되돌리기" disabled={!canEdit} onClick={() => onRevert(c.key)}>
            <IconX size={14} aria-hidden />
          </button>
        </li>
      ))}
    </ul>
  );
});

export const ImpactBlock = memo(function ImpactBlock(p: ImpactBlockProps) {
  const { base, bench } = useBench();
  const { basePerms, changes, impact, onSelectUser } = p;
  const names = useMemo<ChangeNames>(
    () => ({
      user: (id) => base.userById.get(id)?.USER_NM ?? id,
      // 초안에만 있는 새 그룹·역할 이름은 초안을 얹은 색인(bench)에 있다
      group: (id) => (base.groupById.get(id) ?? bench.groupById.get(id))?.ROLE_GROUP_NM ?? id,
      role: (id) => (base.roleById.get(id) ?? bench.roleById.get(id))?.ROLE_NM ?? id,
      dept: (id) => base.teams?.deptNames.get(id) ?? id,
      userTeam: (id) => {
        const t = base.teams?.rowById.get(id);
        return t ? { user: base.userById.get(t.USER_ID)?.USER_NM ?? t.USER_ID, dept: t.DEPT_NM ?? t.DEPT_CD } : undefined;
      },
      object: (id) => {
        for (const m of basePerms.values()) {
          const row = m.get(id);
          if (row) return row.OBJECT_NM;
        }
        return id;
      },
    }),
    [base, bench, basePerms],
  );
  const list = useMemo<ChangeItem[]>(
    () =>
      [...changes.values()].map((c) => {
        const m = c.TP === "ROLE_OBJ" ? basePerms.get(c.KEY1) : undefined;
        return { key: keyOf(c), op: c.OP, text: changeText(c, names, m ? permBaseOf(m.get(c.KEY2)) : undefined) };
      }),
    [changes, basePerms, names],
  );
  const people = useMemo(() => impactPeople(impact?.impacts ?? []), [impact]);
  const simRows = useMemo(() => similarRows(impact), [impact]);
  const onRow = useCallback((r: Record<string, unknown>) => onSelectUser(String(r.USER_ID)), [onSelectUser]);
  // ④ 「새 추가 역할 만들기」 창 — 연 때의 제안값을 갖고 있는다. 담는 중에는 다시 받지 않는다
  const [addonFor, setAddonFor] = useState<NewAddonRow | null>(null);
  const adding = useRef(false);
  const { onNewAddon } = p;
  // 담는 중에는 닫지 않는다 — 취소로 보이는데 뒤늦게 초안에 담기는 일이 없게
  const closeAddon = useCallback(() => {
    if (!adding.current) setAddonFor(null);
  }, []);
  const confirmAddon = useCallback(
    (rows: PermChangeRow[]) => {
      if (!addonFor || !onNewAddon || adding.current) return;
      adding.current = true;
      void onNewAddon(rows, addonFor).then((ok) => {
        adding.current = false;
        if (ok) setAddonFor(null);
      });
    },
    [addonFor, onNewAddon],
  );
  const sum = impact?.summary[0];
  const counting = p.pending || p.impactLoading;

  if (!changes.size) {
    return (
      <div className="pb-pad pb-stack pb-draftstrip">
        <h4 className="pb-sub">
          초안 영향 <span className="pb-small pb-muted">초안을 적용하면 생기는 일 · 이 사람 밖의 영향까지</span>
        </h4>
        <div className="pb-empty-note">
          아직 초안에 바꾼 것이 없습니다. 왼쪽 칸의 체크나 화면 안 퍼미션의 칩으로 고치면 여기에 영향이 나옵니다.
        </div>
      </div>
    );
  }
  return (
    <div className="pb-pad pb-stack pb-draftstrip">
      <h4 className="pb-sub">
        초안 영향 <span className="pb-small pb-muted">초안을 적용하면 생기는 일 · 이 사람 밖의 영향까지{counting ? " · 저장한 뒤 다시 셉니다" : ""}</span>
      </h4>
      <div className="pb-tiles">
        <div>
          <b>{fmtNum(changes.size)}</b>
          <span>바꾼 것</span>
        </div>
        <div className="pb-p">
          <b>{sum && !counting ? fmtNum(sum.GAIN_USER_CNT) : "…"}</b>
          <span>얻는 사람</span>
        </div>
        <div className="pb-m">
          <b>{sum && !counting ? fmtNum(sum.LOSE_USER_CNT) : "…"}</b>
          <span>잃는 사람</span>
        </div>
        <div>
          <b>{sum && !counting ? fmtNum(sum.SCREEN_CNT) : "…"}</b>
          <span>바뀌는 화면</span>
        </div>
      </div>
      <RetireBlock rows={impact?.retire ?? NO_RETIRE} names={names} counting={counting} />
      <SimilarBlock rows={simRows} newAddon={impact?.newAddon ?? NO_ADDON} changes={changes} names={names} canEdit={p.canEdit} counting={counting} onRecommend={p.onRecommend} onMakeAddon={onNewAddon ? setAddonFor : undefined} />
      {addonFor && (
        <RoleAddModal
          roles={bench.roles}
          groups={bench.groups}
          initial={{ roleId: addonFor.SUGGEST_ROLE_ID, roleNm: addonFor.SUGGEST_ROLE_NM }}
          note="새 역할은 초안에만 담기고, 적용하면 만들어집니다. 더한 화면의 퍼미션은 함께 담깁니다. 넣을 그룹이 있으면 그 그룹에 새 역할과 기존 역할을 넣습니다."
          onConfirm={confirmAddon}
          onClose={closeAddon}
        />
      )}
      <WarnBlock groupSame={impact?.groupSame ?? NO_SAME} roleWarn={impact?.roleWarn ?? NO_WARN} names={names} />
      <h4 className="pb-sub">
        바꾼 것 <span className="pb-small pb-muted">× 로 하나씩 되돌립니다</span>
      </h4>
      <ChangeList list={list} canEdit={p.canEdit} onRevert={p.onRevert} />
      <h4 className="pb-sub">
        영향받는 사람 <span className="pb-small pb-muted">이름을 누르면 그 사람 기준으로 확인합니다{impact && impact.impacts.length >= 500 ? " · 앞 500줄(사람 × 화면)만 받았습니다" : ""}</span>
      </h4>
      <AgDataGrid
        title="영향받는 사람"
        ariaLabel="영향받는 사람"
        columns={PEOPLE_COLUMNS}
        data={people}
        rowKey="USER_ID"
        height={260}
        columnSizing="fit"
        sortable={false}
        personalize={false}
        loading={counting && !impact}
        highlightedRowKey={p.userId}
        onRowClick={onRow}
        publishScreenContext={false}
      />
    </div>
  );
});
