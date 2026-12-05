/** 팀 표준 저장 창(P-001). 고친 팀별 영향 · 경고 · 줄어드는 사람 확인 · 사유(5자 이상). */
import { useMemo, useState } from "react";
import { Button, Checkbox, Textarea } from "@dk-oasis/shared/form";
import { AgDataGrid, type GridColumn } from "@dk-oasis/shared/grid";
import { Modal } from "@dk-oasis/shared/modal";
import { MEMO_MAX, MEMO_MIN, canExecuteSave, changeCardLines, hasLoss, saveWarningText, type SaveItem } from "./model";
import { useChangeCard } from "./useChangeCard";

const COLUMNS: GridColumn[] = [
  { key: "deptNm", header: "팀", width: 100, align: "left", meta: false },
  { key: "changeText", header: "변경", width: 220, align: "left", meta: false, tooltip: true },
  { key: "memberCnt", header: "소속", width: 60, align: "right", meta: false },
  { key: "gain", header: "늘어나는 사람", width: 90, align: "right", meta: false, render: (v) => `${v}명` },
  { key: "lose", header: "줄어드는 사람", width: 90, align: "right", meta: false, render: (v) => <span className={Number(v) ? "tsm-loss" : undefined}>{String(v)}명</span> },
  { key: "fail", header: "저장 실패 사유", width: 180, align: "left", meta: false, tooltip: true, render: (v) => <span className="tsm-fail">{String(v)}</span> },
];

export interface SaveModalProps {
  /** 아직 저장하지 않은 팀. */
  items: readonly SaveItem[];
  /** DEPT_CD → 실패 사유. */
  failures: ReadonlyMap<string, string>;
  saving: boolean;
  onClose: () => void;
  onExecute: (memo: string, lossChecked: boolean) => void;
}

export function SaveModal({ items, failures, saving, onClose, onExecute }: SaveModalProps) {
  const [memo, setMemo] = useState("");
  const [checked, setChecked] = useState(false);
  const loss = hasLoss(items);
  const rows = useMemo(
    () =>
      items.map((x) => ({
        deptCd: x.deptCd,
        deptNm: x.deptNm,
        changeText: x.changeText,
        memberCnt: x.memberCnt,
        gain: x.impact.GAIN_USER_CNT,
        lose: x.impact.LOSE_USER_CNT,
        fail: failures.get(x.deptCd) ?? "",
      })),
    [items, failures],
  );
  const columns = useMemo(() => (failures.size ? COLUMNS : COLUMNS.slice(0, -1)), [failures]);
  // [저장 실행] 확인 카드에 팀마다 늘어나고 줄어드는 사람과 전원 적용 안내를 싣는다 — 제목을 창 제목과 같게 지어 같은 자리의 폼이 된다.
  const cardLines = useMemo(() => changeCardLines(items), [items]);
  useChangeCard("teamStdSave", "팀 표준 저장", cardLines, true);
  const close = saving ? () => undefined : onClose;
  return (
    <Modal
      open
      title="팀 표준 저장"
      size="lg"
      onClose={close}
      showCloseButton={!saving}
      footer={
        <>
          <Button onClick={close} disabled={saving}>취소</Button>
          <Button variant="primary" onClick={() => onExecute(memo, checked)} disabled={saving || !canExecuteSave(items, memo, checked)}>
            {saving ? "저장 중..." : "저장 실행"}
          </Button>
        </>
      }
    >
      <div className="tsm-side">
        <AgDataGrid title="저장 영향" rowKey="deptCd" columns={columns} data={rows} columnSizing="fit" height="auto" personalize={false} />
        <div className={`tsm-box ${loss ? "tsm-box--bad" : "tsm-box--info"}`}>{saveWarningText(items)}</div>
        {loss && <Checkbox label="줄어드는 사람을 확인했습니다" checked={checked} onChange={setChecked} disabled={saving} />}
        <label htmlFor="tsm-memo">사유 *</label>
        <Textarea id="tsm-memo" value={memo} onChange={setMemo} disabled={saving} rows={3} maxLength={MEMO_MAX} />
        <span className="tsm-faint">
          {memo.trim().length}자 / {MEMO_MIN}자 이상
        </span>
      </div>
    </Modal>
  );
}
