"use client";

/**
 * 「사용자 편집」 창 — 사용자 관리 상세와 같은 CommUserDetailForm 을 창 안에 둔다. 권한 작업대 사람 칸 연필이 연다.
 * 사용자 생성은 하지 않는다(2026-12-01 사용자 결정) — 새 계정은 사용자 관리에서 만든다.
 * 저장은 바로 반영한다(saveCmUser, 사용자 관리와 같은 검사·보낼 칸 = userSave.ts). 서버가 commUserMng 버튼 권한을 검사한다.
 * 계정 상태 처리(잠금 해제·비활성화·퇴직 등)·비밀번호 초기화·역할그룹 복사는 확인 창·결과 안내가 사용자 관리 화면에 있어 그 화면에서 연다.
 * 사람 ↔ 그룹 소속은 작업대 체크(초안)로 바꾼다 — 이 창은 사용자 정보만 고친다.
 */
import { memo, useEffect, useMemo, useRef, useState } from "react";
import { Modal } from "@dk-oasis/shared/modal";
import { Button } from "@dk-oasis/shared/form";
import { canDoButton, useCurrentUserId, useUserButtonRbac } from "@dk-oasis/shared/portal-shell";
import { bizErrorText } from "@/lib/utils/biz-error";
import { saveCmUser, searchCmUser, searchCmUserDetail } from "./api";
import { CommUserDetailForm, type CommUserDetailHandle } from "./CommUserDetailForm";
import { todayYmd } from "./detailUtils";
import { userSaveError, userSaveMessage, userSavePayload } from "./userSave";
import type { CommUserMngGridRow } from "./types";
import type { StateAction } from "./userState";

/** 사용자 관리 화면 ID(버튼 권한 objId). */
export const USER_MNG_OBJ_ID = "commUserMng";

export interface UserEditModalProps {
  /** 고칠 사용자 ID. */
  userId: string;
  /** 저장한 뒤(창을 닫기 전) 부른다 — 안내 글을 넘긴다. 부른 쪽이 다시 읽는다. */
  onSaved: (message: string) => void;
  onClose: () => void;
  /** 사용자 관리에서 그 사용자를 연다. */
  onOpenFull: (userId: string) => void;
}

export const UserEditModal = memo(function UserEditModal({ userId, onSaved, onClose, onOpenFull }: UserEditModalProps) {
  const rbac = useUserButtonRbac();
  const me = useCurrentUserId();
  const canSave = canDoButton(rbac, USER_MNG_OBJ_ID, "save");
  const statePerms = useMemo<Record<StateAction, boolean>>(
    () => ({
      unlock: canDoButton(rbac, USER_MNG_OBJ_ID, "unlock"),
      suspend: canDoButton(rbac, USER_MNG_OBJ_ID, "suspend"),
      resume: canDoButton(rbac, USER_MNG_OBJ_ID, "resume"),
      retire: canDoButton(rbac, USER_MNG_OBJ_ID, "retire"),
      handover: canDoButton(rbac, USER_MNG_OBJ_ID, "handover"),
      reRegCmUser: canDoButton(rbac, USER_MNG_OBJ_ID, "reRegCmUser"),
    }),
    [rbac],
  );
  const formRef = useRef<CommUserDetailHandle>(null);
  /** blur 때 반영된 고침이 있었는가 — 반영 뒤에는 폼의 isDirty 가 다시 false 가 된다. */
  const touchedRef = useRef(false);
  const [row, setRow] = useState<CommUserMngGridRow | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // 고칠 사용자 = 목록 행(상태 칸) + 상세(SSO ID·전화 등). 사용자 관리가 행을 고를 때와 같은 두 조회다
  useEffect(() => {
    let alive = true;
    Promise.all([searchCmUser({ edt_USER_ID: userId }), searchCmUserDetail(userId)])
      .then(([list, detail]) => {
        if (!alive) return;
        const hit = (list.ds_main ?? []).find((r) => String(r.USER_ID ?? "") === userId);
        if (!hit) {
          setError("사용자를 찾지 못했습니다. 사용자 관리에서 확인하세요.");
          return;
        }
        setRow({ ...hit, ...(detail ?? {}), __rowId: `bench-${userId}`, nativeeditor_status: "" } as CommUserMngGridRow);
      })
      .catch((e: unknown) => alive && setError(bizErrorText(e, "사용자를 읽지 못했습니다.")))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [userId]);

  const goFull = () => {
    onOpenFull(userId);
    onClose();
  };

  const save = async () => {
    const h = formRef.current;
    const draft = h?.getDraft();
    if (!h || !draft || !row) return;
    if (!h.isDirty() && !touchedRef.current) {
      setError("바뀐 칸이 없습니다.");
      return;
    }
    const changed = { ...draft, nativeeditor_status: "updated" } as CommUserMngGridRow;
    const invalid = userSaveError([changed], me, todayYmd());
    if (invalid) {
      setError(invalid);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await saveCmUser(userSavePayload([changed]));
      onSaved(userSaveMessage(res.cnt_save, false));
    } catch (e) {
      setError(bizErrorText(e, "저장 실패 하였습니다."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      title={`사용자 편집 — ${String(row?.USER_NM || userId)}`}
      size="lg"
      onClose={saving ? undefined : onClose}
      footer={
        <>
          <Button title="계정 상태 처리·비밀번호 초기화·역할그룹 복사는 사용자 관리에서 합니다" onClick={goFull} disabled={saving}>
            사용자 관리에서 열기 ↗
          </Button>
          <Button onClick={onClose} disabled={saving}>
            취소
          </Button>
          <Button
            variant="primary"
            onClick={() => void save()}
            disabled={!canSave || saving || loading || !row}
            title={canSave ? undefined : "사용자 관리 저장 권한이 없습니다"}
          >
            {saving ? "저장 중…" : "저장"}
          </Button>
        </>
      }
    >
      <p style={{ margin: "0 0 8px", fontSize: 12 }}>
        저장하면 바로 반영됩니다(초안에 담기지 않습니다). 소속 그룹은 작업대 그룹 칸 체크로 바꿉니다.
      </p>
      {loading ? (
        <p style={{ fontSize: 12 }}>불러오는 중…</p>
      ) : (
        <CommUserDetailForm
          ref={formRef}
          row={row}
          saving={saving}
          onCommit={(d) => {
            touchedRef.current = true;
            setRow(d);
          }}
          onRoleCopy={async () => goFull()}
          onReset={async () => {
            goFull();
            return true;
          }}
          onStateAction={goFull}
          statePerms={statePerms}
          ownedCnt={null}
          ownedError={null}
        />
      )}
      {error && (
        <div role="alert" style={{ marginTop: 8, color: "var(--color-danger)", fontSize: 12 }}>
          {error}
        </div>
      )}
    </Modal>
  );
});
