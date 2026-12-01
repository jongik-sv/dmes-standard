"use client";

/**
 * 고른 사람의 팀 소속(4단계, 시안 「권한 작업대」 renderBenchUser). 인사 결과라 읽기 전용이고, 이전 팀만 「바로 끝내기」(초안 USER_TEAM UPD, 사유 필수).
 * 업무(팀 소속) 자료를 읽으므로 화면 폴더에 둔다.
 */
import { memo, useState } from "react";
import { Modal } from "@dk-oasis/shared/modal";
import { Button, Input } from "@dk-oasis/shared/form";
import { changeKey, endPrevTeamRow } from "./draft";
import { TEAM_TP_LABEL, deptName, hrExcluded, liveTeamsOf, mainNoStdNotice } from "./team";
import { StatusTag, useBench } from "./parts";
import type { BenchTeamRow, PermChangeRow } from "./types";

/** 사유 최대 길이(RSN 300 에서 「바로 끝내기: 」를 뺀 여유). */
const RSN_MAX = 200;

const md = (v: string | null): string => (v ? `${v.slice(5, 7)}/${v.slice(8, 10)}` : "");

function EndPrevModal({ title, onConfirm, onClose }: { title: string; onConfirm: (rsn: string) => void; onClose: () => void }) {
  const [rsn, setRsn] = useState("");
  const ok = !!rsn.trim();
  const submit = () => {
    if (ok) onConfirm(rsn.trim());
  };
  return (
    <Modal
      open
      title={title}
      size="sm"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>취소</Button>
          <Button variant="primary" onClick={submit} disabled={!ok}>
            초안에 담기
          </Button>
        </>
      }
    >
      <div className="pb-stack">
        <p className="pb-small" style={{ margin: 0 }}>
          이 이전 팀의 팀 표준으로 받던 권한을 바로 끝냅니다. 적용하기 전까지는 초안입니다.
        </p>
        <Input value={rsn} onChange={(v) => setRsn(v.slice(0, RSN_MAX))} placeholder="사유(필수)" aria-label="바로 끝내기 사유" autoComplete="off" />
      </div>
    </Modal>
  );
}

export const TeamTable = memo(function TeamTable({ userId, canEdit, onPutRows, onRevert }: {
  userId: string;
  canEdit: boolean;
  onPutRows?: (rows: PermChangeRow[]) => void;
  onRevert?: (key: string) => void;
}) {
  const { bench, base } = useBench();
  const [ending, setEnding] = useState<BenchTeamRow | null>(null);
  if (base.teamsFailed) {
    return (
      <div className="pb-err" role="alert">
        팀 소속을 읽지 못했습니다. 팀 표준으로 받는 권한이 이 칸에 보이지 않습니다.
      </div>
    );
  }
  if (!base.teams) return null;
  // 줄은 현재 값 기준 — 초안에서 끝낸 이전 팀도 남아 되돌릴 수 있다
  const rows = liveTeamsOf(base, userId);
  const excluded = hrExcluded(base.userById.get(userId)?.HR_ST);
  const groupNm = (g: string) => bench.groupById.get(g)?.ROLE_GROUP_NM ?? g;
  const notice = excluded ? null : mainNoStdNotice(rows, bench.teams?.deptGroups);
  return (
    <div className="pb-teams" data-testid="pb-teams">
      <div className="pb-teams__h" title="인사 결과라 여기서 바꿀 수 없습니다. 이전 팀만 「바로 끝내기」를 할 수 있습니다">
        팀 소속
      </div>
      {!rows.length && <span className="pb-empty-note">팀 소속이 없습니다.</span>}
      {excluded && <div className="pb-teams__warn">휴직·퇴사 — 팀 표준 계산에서 빠집니다.</div>}
      {notice === "none" && <div className="pb-teams__warn">주 팀의 팀 표준이 없어 팀 표준으로 받는 권한이 없습니다.</div>}
      {notice === "others" && <div className="pb-teams__warn">주 팀의 팀 표준이 없습니다. 보조 · 이전 팀 표준으로 받는 권한만 있습니다.</div>}
      <ul>
        {rows.map((r) => {
          const now = bench.teams?.rowById.get(r.USER_TEAM_ID) ?? r;
          const draftEnded = now.END_ACTIVE_DATE !== r.END_ACTIVE_DATE;
          const std = bench.teams?.deptGroups.get(r.DEPT_CD) ?? [];
          const name = deptName(base, r.DEPT_CD);
          return (
            <li key={r.USER_TEAM_ID} className={draftEnded ? "is-off" : undefined}>
              <span className={`pb-teamtp is-${r.TEAM_TP.toLowerCase()}`}>{TEAM_TP_LABEL[r.TEAM_TP]}</span>
              <b>{name}</b>
              <small>
                {md(r.START_ACTIVE_DATE)} ~ {md(r.END_ACTIVE_DATE)} · {std.length ? std.map(groupNm).join(", ") : "팀 표준 없음"}
              </small>
              {r.TEAM_TP === "PREV" &&
                (draftEnded ? (
                  <span className="pb-teams__act">
                    <StatusTag kind="del">{now.LIVE_YN === "N" ? "초안: 바로 끝냄" : `초안: ~${md(now.END_ACTIVE_DATE)} 끝`}</StatusTag>
                    {canEdit && onRevert && (
                      <Button size="mini" onClick={() => onRevert(changeKey("USER_TEAM", r.USER_TEAM_ID, ""))}>
                        되돌리기
                      </Button>
                    )}
                  </span>
                ) : (
                  canEdit &&
                  onPutRows && (
                    <span className="pb-teams__act">
                      <Button size="mini" ariaLabel={`${name} 이전 팀 바로 끝내기`} onClick={() => setEnding(r)}>
                        바로 끝내기
                      </Button>
                    </span>
                  )
                ))}
            </li>
          );
        })}
      </ul>
      {ending && (
        <EndPrevModal
          title={`이전 팀 바로 끝내기 — ${deptName(base, ending.DEPT_CD)}`}
          onClose={() => setEnding(null)}
          onConfirm={(rsn) => {
            onPutRows?.([endPrevTeamRow(ending.USER_TEAM_ID, rsn)]);
            setEnding(null);
          }}
        />
      )}
    </div>
  );
});
