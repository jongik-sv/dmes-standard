"use client";

/**
 * 「기간 소속 추가」 창(지원 근무, 시나리오 2·7) — 사람을 그룹에 종료일을 두고 넣는다(초안 USER_GRP ADD 1줄).
 * 종료일·사유 필수, 최대 3개월, 시작일은 선택. SYSADMIN 역할을 주는 그룹은 기간을 줄 수 없어 잠그고 이유를 보인다.
 * 입력은 창 안 상태. 검사·줄 만들기는 roleAddForm.ts(checkMemberAdd·memberAddRows).
 */
import { memo, useMemo, useState } from "react";
import { Modal } from "@dk-oasis/shared/modal";
import { Button, DatePicker, FormGroup, Input, Select } from "@dk-oasis/shared/form";
import type { PermChangeRow } from "./types";
import type { BenchIndex } from "./model";
import { groupGivesSysadmin } from "./draft";
import { PERIOD_MAX_MONTHS, TEXT_MAX, addMonthsYmd, defaultEndDate } from "./roleRules";
import { checkMemberAdd, memberAddRows } from "./roleAddForm";

export interface MemberAddModalProps {
  /** 초안을 얹은 색인. */
  bench: BenchIndex;
  /** 처음에 고른 사람·그룹(없으면 창에서 고른다). */
  userId: string | null;
  groupId?: string | null;
  today: string;
  onConfirm: (rows: PermChangeRow[]) => void;
  onClose: () => void;
}

export const MemberAddModal = memo(function MemberAddModal({ bench, userId, groupId, today, onConfirm, onClose }: MemberAddModalProps) {
  const [uid, setUid] = useState(userId ?? "");
  const [gid, setGid] = useState(groupId && !(bench.userGroups.get(userId ?? "") ?? []).includes(groupId) ? groupId : "");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState(() => defaultEndDate(today));
  const [rsn, setRsn] = useState("");
  const [tried, setTried] = useState(false);
  const maxEnd = useMemo(() => addMonthsYmd(today, PERIOD_MAX_MONTHS), [today]);
  const sysGroup = !!gid && groupGivesSysadmin(bench, gid);
  const check = useMemo(() => checkMemberAdd({ userId: uid, groupId: gid, startDate, endDate, rsn }, today, sysGroup), [uid, gid, startDate, endDate, rsn, today, sysGroup]);
  const userOptions = useMemo(() => bench.users.map((u) => ({ value: u.USER_ID, label: `${u.USER_NM} (${u.USER_ID})` })), [bench.users]);
  const mine = useMemo(() => new Set(bench.userGroups.get(uid) ?? []), [bench.userGroups, uid]);
  const groupOptions = useMemo(
    () => bench.groups.filter((g) => g.USE_TP === "Y" && !mine.has(g.ROLE_GROUP_ID)).map((g) => ({ value: g.ROLE_GROUP_ID, label: g.ROLE_GROUP_NM })),
    [bench.groups, mine],
  );

  const submit = () => {
    setTried(true);
    if (!check.ok) return;
    onConfirm(memberAddRows({ userId: uid, groupId: gid, startDate, endDate, rsn }));
  };

  return (
    <Modal
      open
      title="기간 소속 추가"
      size="md"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>취소</Button>
          <Button variant="primary" onClick={submit} disabled={sysGroup}>
            초안에 담기
          </Button>
        </>
      }
    >
      <div className="pb-stack">
        <p className="pb-small" style={{ margin: 0 }}>
          지원 근무처럼 정해진 기간만 그룹에 넣습니다. 종료일은 오늘부터 최대 {PERIOD_MAX_MONTHS}개월({maxEnd})까지이고 사유가 필요합니다.
        </p>
        <FormGroup label="사람" required>
          <Select value={uid} onChange={(v) => { setUid(v); setGid(""); }} options={userOptions} placeholder="사람 고르기" error={tried ? check.user : undefined} aria-label="소속을 추가할 사람" />
        </FormGroup>
        <FormGroup label="그룹" required>
          <Select value={gid} onChange={setGid} options={groupOptions} placeholder="넣을 그룹" error={tried ? check.group : undefined} aria-label="넣을 그룹" />
        </FormGroup>
        {check.locked && (
          <div className="pb-err" role="alert">
            {check.locked}
          </div>
        )}
        <FormGroup label="시작일(선택)">
          <DatePicker value={startDate} min={today} max={maxEnd} onChange={setStartDate} disabled={sysGroup} error={tried ? check.startDate : undefined} aria-label="소속 시작일" />
        </FormGroup>
        <FormGroup label="종료일" required>
          <DatePicker value={endDate} min={today} max={maxEnd} onChange={setEndDate} disabled={sysGroup} error={tried ? check.endDate : undefined} aria-label="소속 종료일" />
          <span className="pb-small pb-muted">최대 {PERIOD_MAX_MONTHS}개월({maxEnd})까지입니다. 넘으면 고르지 못합니다.</span>
        </FormGroup>
        <FormGroup label="사유" required>
          <Input value={rsn} onChange={setRsn} maxLength={TEXT_MAX} disabled={sysGroup} error={tried ? check.rsn : undefined} placeholder="사유(이력에 남습니다)" aria-label="기간 소속 사유" autoComplete="off" />
        </FormGroup>
      </div>
    </Modal>
  );
});
