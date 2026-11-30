"use client";

/**
 * 「팀 이동」 창(⑦, 2단계 F2b, D26) — 사람을 새 그룹에 상시로 넣고, 옛 그룹마다 종료일·사유를 정한다.
 * 확인 = 초안 USER_GRP ADD(새 그룹) + 옛 그룹마다 USER_GRP UPD(종료일). 종료일 기본 = 오늘 + 1개월, 최대 3개월.
 * 입력은 창 안 상태. 검사·줄 만들기는 roleAddForm.ts.
 */
import { memo, useMemo, useState } from "react";
import { Modal } from "@dk-oasis/shared/modal";
import { Button, Checkbox, DatePicker, FormGroup, Input, Select } from "@dk-oasis/shared/form";
import type { PermChangeRow } from "./types";
import type { BenchIndex } from "./model";
import { groupGivesSysadmin } from "./draft";
import { PERIOD_MAX_MONTHS, SYSADMIN_GROUP_PERIOD_TEXT, TEXT_MAX, addMonthsYmd, defaultEndDate } from "./roleRules";
import { checkTeamMove, initialOlds, moveCandidates, teamMoveRows, type TeamMoveForm, type TeamMoveOld } from "./roleAddForm";

export interface TeamMoveModalProps {
  /** 초안을 얹은 색인(고른 사람의 지금 소속을 본다). */
  bench: BenchIndex;
  /** 처음에 고른 사람. */
  userId: string | null;
  /** 오늘(yyyy-MM-dd). */
  today: string;
  onConfirm: (rows: PermChangeRow[]) => void;
  onClose: () => void;
}

export const TeamMoveModal = memo(function TeamMoveModal({ bench, userId, today, onConfirm, onClose }: TeamMoveModalProps) {
  const [uid, setUid] = useState(userId ?? "");
  const [newGroupId, setNewGroupId] = useState("");
  // 사람·새 그룹이 바뀌면 옛 그룹 목록을 다시 만든다 — 손으로 고친 값은 그룹 ID 가 같으면 이어 둔다
  const [edits, setEdits] = useState<Record<string, Partial<TeamMoveOld>>>({});
  const defEnd = useMemo(() => defaultEndDate(today), [today]);
  const maxEnd = useMemo(() => addMonthsYmd(today, PERIOD_MAX_MONTHS), [today]);
  const candidates = useMemo(() => (uid ? moveCandidates(bench, uid, newGroupId, today) : []), [bench, uid, newGroupId, today]);
  // SYSADMIN 역할을 주는 옛 그룹은 종료일을 줄 수 없다(칸 잠금)
  const locked = useMemo(() => new Set(candidates.filter((g) => groupGivesSysadmin(bench, g))), [candidates, bench]);
  const olds = useMemo(
    () => initialOlds(candidates, defEnd).map((o) => ({ ...o, ...(edits[o.groupId] ?? {}), ...(locked.has(o.groupId) ? { on: false } : {}) })),
    [candidates, defEnd, edits, locked],
  );
  const [newStartDate, setNewStartDate] = useState("");
  const form: TeamMoveForm = useMemo(() => ({ userId: uid, newGroupId, olds, newStartDate }), [uid, newGroupId, olds, newStartDate]);
  const [tried, setTried] = useState(false);
  const check = useMemo(() => checkTeamMove(form, today), [form, today]);

  const userOptions = useMemo(() => bench.users.map((u) => ({ value: u.USER_ID, label: `${u.USER_NM} (${u.USER_ID})` })), [bench.users]);
  const mine = useMemo(() => new Set(bench.userGroups.get(uid) ?? []), [bench.userGroups, uid]);
  const groupOptions = useMemo(
    () => bench.groups.filter((g) => g.USE_TP === "Y" && !mine.has(g.ROLE_GROUP_ID)).map((g) => ({ value: g.ROLE_GROUP_ID, label: g.ROLE_GROUP_NM })),
    [bench.groups, mine],
  );
  const patch = (gid: string, p: Partial<TeamMoveOld>) => setEdits((e) => ({ ...e, [gid]: { ...e[gid], ...p } }));
  const nameOf = (gid: string) => bench.groupById.get(gid)?.ROLE_GROUP_NM ?? gid;

  const submit = () => {
    setTried(true);
    if (!check.ok) return;
    onConfirm(teamMoveRows(form));
  };

  return (
    <Modal
      open
      title="팀 이동"
      size="md"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>취소</Button>
          <Button variant="primary" onClick={submit}>
            초안에 담기
          </Button>
        </>
      }
    >
      <div className="pb-stack">
        <p className="pb-small" style={{ margin: 0 }}>
          새 그룹에는 종료일 없이(시작일을 주면 그날부터) 넣고, 옛 그룹은 종료일까지만 둡니다. 종료일은 오늘부터 최대 {PERIOD_MAX_MONTHS}개월({maxEnd})까지입니다.
        </p>
        <FormGroup label="사람" required>
          <Select value={uid} onChange={(v) => { setUid(v); setNewGroupId(""); setEdits({}); }} options={userOptions} placeholder="사람 고르기" error={tried ? check.user : undefined} aria-label="이동할 사람" />
        </FormGroup>
        <FormGroup label="새 그룹" required>
          <Select value={newGroupId} onChange={setNewGroupId} options={groupOptions} placeholder="새로 들어갈 그룹" error={tried ? check.newGroup : undefined} aria-label="새 그룹" />
        </FormGroup>
        <FormGroup label="새 그룹 시작일(선택)">
          <DatePicker value={newStartDate} min={today} onChange={setNewStartDate} error={tried ? check.newStart : undefined} aria-label="새 그룹 소속 시작일" />
          <span className="pb-small pb-muted">비우면 바로 시작합니다.</span>
        </FormGroup>
        {uid && olds.length === 0 && <span className="pb-small pb-muted">종료일을 줄 옛 소속이 없습니다.</span>}
        {olds.map((o) => (
          <div key={o.groupId} className="pb-notice" style={{ display: "grid", gap: 6 }}>
            <Checkbox checked={o.on} disabled={locked.has(o.groupId)} onChange={(v) => patch(o.groupId, { on: v })} label={`옛 그룹 「${nameOf(o.groupId)}」에 종료일을 둡니다`} />
            {locked.has(o.groupId) && <span className="pb-small pb-muted">{SYSADMIN_GROUP_PERIOD_TEXT}</span>}
            {o.on && (
              <>
                <DatePicker value={o.endDate} min={today} max={maxEnd} onChange={(v) => patch(o.groupId, { endDate: v })} error={tried ? check.olds[o.groupId]?.endDate : undefined} aria-label={`${nameOf(o.groupId)} 종료일`} />
                <span className="pb-small pb-muted">최대 {PERIOD_MAX_MONTHS}개월({maxEnd})까지입니다. 넘으면 고르지 못합니다.</span>
                <Input value={o.rsn} onChange={(v) => patch(o.groupId, { rsn: v })} maxLength={TEXT_MAX} placeholder="사유(이력에 남습니다)" error={tried ? check.olds[o.groupId]?.rsn : undefined} aria-label={`${nameOf(o.groupId)} 종료 사유`} autoComplete="off" />
              </>
            )}
          </div>
        ))}
      </div>
    </Modal>
  );
});
