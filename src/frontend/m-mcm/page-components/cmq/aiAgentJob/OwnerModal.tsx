"use client";

/** 담당자 변경 창(업무 인수인계). 후보는 이 예약을 자기 권한으로 실행할 수 있는 사용자만 서버가 준다. */
import { useCallback, useState } from "react";

import { Button, NoticeBox } from "@dk-oasis/shared/form";
import { DETAIL_LABEL_CELL, DETAIL_TABLE_STYLE, DETAIL_VALUE_CELL } from "@dk-oasis/shared/layout";
import { LookupModal, LookupTextField, type LookupFetchFn, type LookupRow } from "@dk-oasis/shared/lookup";
import { useMessage } from "@dk-oasis/shared/message-provider";
import { Modal } from "@dk-oasis/shared/modal";

import { changeOwner, searchOwners } from "./api";
import { errorText } from "./model";
import type { JobRow } from "./types";

const MIN_KEYWORD = 2;

export interface OwnerModalProps {
  job: Pick<JobRow, "jobId" | "jobNm" | "ownerNm" | "ver">;
  onClose: () => void;
  onChanged: () => void;
}

/** 열 때마다 새로 마운트한다(부모가 닫으면 그리지 않는다). */
export function OwnerModal({ job, onClose, onChanged }: OwnerModalProps) {
  const { showMessage } = useMessage();
  const [owner, setOwner] = useState<LookupRow | null>(null);
  const [finding, setFinding] = useState(false);
  const [saving, setSaving] = useState(false);

  const fetchOwners = useCallback<LookupFetchFn>(
    async ({ keyword, page, size }) => {
      const said = keyword.trim();
      if (said.length < MIN_KEYWORD) return { rows: [], totalElements: 0 };
      try {
        const rows = (await searchOwners(job.jobId, said)).map((u) => ({ code: u.userId, name: u.userNm || u.userId }));
        return { rows: rows.slice(page * size, (page + 1) * size), totalElements: rows.length };
      } catch (e) {
        showMessage({ title: "오류", message: errorText(e), alertType: "error" });
        return { rows: [], totalElements: 0 };
      }
    },
    [job.jobId, showMessage],
  );

  const handleSave = async () => {
    if (!owner) {
      showMessage({ message: "새 담당자를 선택하세요.", alertType: "warning" });
      return;
    }
    setSaving(true);
    try {
      await changeOwner(job.jobId, owner.code, job.ver);
      showMessage({ message: `담당자를 ${owner.name}(으)로 변경했습니다.`, alertType: "success", toast: true });
      onChanged();
      onClose();
    } catch (e) {
      showMessage({ title: "오류", message: errorText(e), alertType: "error" });
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      title="담당자 변경"
      size="md"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>취소</Button>
          <Button variant="primary" onClick={() => void handleSave()} disabled={saving || !owner}>
            변경
          </Button>
        </>
      }
    >
      <table style={DETAIL_TABLE_STYLE}>
        <tbody>
          <tr>
            <th style={DETAIL_LABEL_CELL}>예약 이름</th>
            <td style={DETAIL_VALUE_CELL}>{job.jobNm}</td>
          </tr>
          <tr>
            <th style={DETAIL_LABEL_CELL}>지금 담당자</th>
            <td style={DETAIL_VALUE_CELL}>{job.ownerNm}</td>
          </tr>
          <tr>
            <th style={DETAIL_LABEL_CELL}>새 담당자 *</th>
            <td style={DETAIL_VALUE_CELL}>
              <LookupTextField
                value={owner ? `${owner.name} (${owner.code})` : ""}
                onChange={() => undefined}
                onOpenPopup={() => setFinding(true)}
                placeholder="이름이나 사번으로 찾으세요"
                readOnly
                disabled={saving}
                buttonAriaLabel="새 담당자 검색"
              />
            </td>
          </tr>
        </tbody>
      </table>
      <NoticeBox tone="primary">
        다음 실행부터 새 담당자의 권한으로 조회하고 결과도 새 담당자가 받습니다. 이미 받은 결과는 지금 담당자에게 남습니다.
      </NoticeBox>
      <LookupModal
        gridId="modal-ai-job-owner"
        open={finding}
        title="새 담당자 검색"
        placeholder="이름이나 사번 2자 이상"
        fetchFn={fetchOwners}
        onSelect={setOwner}
        onClose={() => setFinding(false)}
      />
    </Modal>
  );
}
