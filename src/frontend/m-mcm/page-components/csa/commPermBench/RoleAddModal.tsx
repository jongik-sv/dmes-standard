"use client";

/**
 * 「역할 추가」 창(2단계 F2b, D6·D17·D22·D23·D24) — 새 역할을 초안에 담는다(ROLE ADD, 선택하면 ROLEGROUP ADD + GRP_ROLE ADD).
 * 퍼미션은 만든 뒤 권한 칸에서 붙인다. 사람은 붙이지 않는다. 입력은 창 안 상태 — 한 글자마다 화면 루트를 다시 그리지 않는다.
 * 검사·줄 만들기는 roleAddForm.ts. 서버 검사가 최종이다(PERM_DUP_ID·PERM_BAD_VALUE).
 */
import { memo, useMemo, useState, type ReactNode } from "react";
import { Modal } from "@dk-oasis/shared/modal";
import { Button, Checkbox, FormGroup, Input, MultiSelectComboBox, Radio, Textarea } from "@dk-oasis/shared/form";
import type { BenchGroupRow, BenchRoleRow, PermChangeRow, RoleKindTp } from "./types";
import { DESC_MIN, NAME_MAX, ROLE_ID_MAX, TEXT_MAX } from "./roleRules";
import { checkRoleAdd, emptyRoleAddForm, roleAddRows, type RoleAddForm } from "./roleAddForm";

export interface RoleAddModalProps {
  roles: readonly BenchRoleRow[];
  groups: readonly BenchGroupRow[];
  /** 처음 값(④ 「새 추가 역할 만들기」가 종류 A·이름·화면을 미리 채울 때). */
  initial?: Partial<RoleAddForm>;
  /** 이 역할이 갖게 될 최하위 폴더 수(안 주면 0 — 만든 직후엔 화면이 없다). 2 이상이고 종류 B 면 예외 사유 칸이 보인다. */
  folderCnt?: number;
  /** 맨 위 안내 글. 안 주면 기본 글(④ 는 퍼미션이 함께 담겨 글이 다르다). */
  note?: ReactNode;
  onConfirm: (rows: PermChangeRow[]) => void;
  onClose: () => void;
}

const KINDS = [
  { value: "B", label: "기본 역할" },
  { value: "A", label: "추가 역할(더한 화면만)" },
];

export const RoleAddModal = memo(function RoleAddModal({ roles, groups, initial, folderCnt = 0, note, onConfirm, onClose }: RoleAddModalProps) {
  const [f, setF] = useState<RoleAddForm>(() => emptyRoleAddForm(initial));
  const [tried, setTried] = useState(false);
  const set = <K extends keyof RoleAddForm>(k: K, v: RoleAddForm[K]) => setF((p) => ({ ...p, [k]: v }));
  const roleIds = useMemo(() => roles.map((r) => r.ROLE_ID), [roles]);
  const groupIds = useMemo(() => groups.map((g) => g.ROLE_GROUP_ID), [groups]);
  const check = useMemo(() => checkRoleAdd(f, { roleIds, groupIds }, folderCnt), [f, roleIds, groupIds, folderCnt]);
  const bad = Object.keys(check.errors).length > 0;
  // 확인을 한 번 누르기 전에는 빈 칸 오류를 보이지 않는다(적는 중에 빨갛지 않게). ID 중복은 바로 알린다
  const err = (k: keyof typeof check.errors) => (tried || (k === "roleId" && f.roleId.trim()) || (k === "groupId" && f.groupId.trim()) ? check.errors[k] : undefined);
  const usable = useMemo(() => roles.filter((r) => r.USE_TP === "Y" && !r.isNew), [roles]);

  const submit = () => {
    setTried(true);
    if (bad) return;
    onConfirm(roleAddRows(f, folderCnt));
  };

  return (
    <Modal
      open
      title="역할 추가"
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
          {note ?? "비슷한 역할이 이미 있는지 먼저 봅니다. 새 역할은 초안에만 담기고, 적용하면 만들어집니다. 퍼미션은 만든 뒤 권한 칸에서 붙입니다."}
        </p>
        <FormGroup label="역할 ID" required>
          <Input value={f.roleId} onChange={(v) => set("roleId", v)} maxLength={ROLE_ID_MAX} error={err("roleId")} aria-label="역할 ID" autoComplete="off" />
        </FormGroup>
        <FormGroup label="역할 이름" required>
          <Input value={f.roleNm} onChange={(v) => set("roleNm", v)} maxLength={NAME_MAX} error={err("roleNm")} aria-label="역할 이름" autoComplete="off" />
        </FormGroup>
        {check.nameWarn && (
          <div className="pb-notice" role="status">
            {check.nameWarn} (막지는 않습니다)
          </div>
        )}
        <FormGroup label="목적" required>
          <Textarea value={f.roleDesc} onChange={(v) => set("roleDesc", v)} rows={2} maxLength={TEXT_MAX} error={err("roleDesc")} placeholder={`누가 무엇을 하려고 쓰는 역할인지 ${DESC_MIN}자 이상`} aria-label="역할 목적" />
        </FormGroup>
        <FormGroup label="종류">
          <Radio value={f.roleKindTp} onChange={(v) => set("roleKindTp", v as RoleKindTp)} options={KINDS} aria-label="역할 종류" />
        </FormGroup>
        {check.showExcept && (
          <FormGroup label="예외 사유">
            <Textarea
              value={f.exceptRsn}
              onChange={(v) => set("exceptRsn", v)}
              rows={2}
              maxLength={TEXT_MAX}
              error={err("exceptRsn")}
              placeholder="기본 역할이 폴더 여러 곳에 걸치는 이유(적용 때 사유를 다시 물을 수 있습니다)"
              aria-label="예외 사유"
            />
          </FormGroup>
        )}
        <Checkbox checked={f.makeGroup} onChange={(v) => set("makeGroup", v)} label="새 역할 그룹도 만듭니다" />
        {f.makeGroup && (
          <>
            <FormGroup label="그룹 ID" required>
              <Input value={f.groupId} onChange={(v) => set("groupId", v)} maxLength={ROLE_ID_MAX} error={err("groupId")} aria-label="역할 그룹 ID" autoComplete="off" />
            </FormGroup>
            <FormGroup label="그룹 이름" required>
              <Input value={f.groupNm} onChange={(v) => set("groupNm", v)} maxLength={NAME_MAX} error={err("groupNm")} aria-label="역할 그룹 이름" autoComplete="off" />
            </FormGroup>
            <FormGroup label="같이 담을 기존 역할">
              <MultiSelectComboBox
                data={usable}
                valueField="ROLE_ID"
                labelField="ROLE_NM"
                value={[...f.groupRoleIds]}
                onChange={(v) => set("groupRoleIds", v)}
                placeholder="없으면 새 역할만 담깁니다"
                aria-label="그룹에 같이 담을 기존 역할"
              />
            </FormGroup>
          </>
        )}
      </div>
    </Modal>
  );
});
