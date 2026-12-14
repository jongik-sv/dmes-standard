/** 팀 표준 역할 그룹 칸(G3, S-004, B-006-B-008, GB-001, GB-002). 서버를 부르지 않고 저장 안 한 변경만 만든다. */
import { memo, useState } from "react";
import { Badge, Button, Select } from "@dk-oasis/shared/form";
import { ChipBadge } from "./chips";
import { namesText, newScreenHint, pickOptions, splitNames, stdLines, type Candidate, type Chip, type StdLineKind, type TeamChange } from "./model";
import type { StdGroupRow, TeamRow } from "./types";

const KIND_CHIP: Record<Exclude<StdLineKind, "saved">, Chip> = {
  add: { tone: "ok", label: "넣음" },
  del: { tone: "bad", label: "뺌" },
};

export interface StdPanelProps {
  team: TeamRow | undefined;
  memberCnt: number;
  groups: readonly StdGroupRow[];
  change: TeamChange;
  candidates: readonly Candidate[];
  loading: boolean;
  canSave: boolean;
  onAdd: (groupId: string) => void;
  onRemove: (groupId: string) => void;
  onUseCandidates: () => void;
  onOpenUsers: () => void;
}

export const StdPanel = memo(function StdPanel(p: StdPanelProps) {
  // 팀을 바꾸면 부모가 key 를 바꿔 고른 값을 비운다
  const [pick, setPick] = useState("");
  const { team, groups, change, memberCnt, canSave } = p;

  if (!team) return <div className="tsm-side tsm-faint">팀을 고르세요</div>;

  const head = (
    <div className="tsm-row">
      <strong>팀 표준 역할 그룹</strong>
      <Badge variant="outline" label={team.DEPT_NM ? `${team.DEPT_NM} (${team.DEPT_CD})` : team.DEPT_CD} />
    </div>
  );

  if (team.ST_CD === "NOMASTER") {
    return (
      <div className="tsm-side">
        {head}
        <div className="tsm-box tsm-box--bad">
          <strong>부서 기준 정보에 없는 팀 코드</strong>
          <span>이 코드로 소속된 사람 {memberCnt}명</span>
          <span>팀 표준을 등록할 수 없음. 부서 기준 정보는 MDM 마스터코드 DEPT 다</span>
          <span>MDM 마스터코드 화면에서 DEPT 에 부서를 더한다. 발령은 받은 대로 반영됨</span>
        </div>
        <div className="tsm-row">
          <Button onClick={p.onOpenUsers}>사용자 관리에서 보기</Button>
        </div>
      </div>
    );
  }

  if (p.loading) {
    return (
      <div className="tsm-side">
        {head}
        <span className="tsm-faint">조회 중...</span>
      </div>
    );
  }

  const lines = stdLines(groups, change);
  const options = pickOptions(groups, change);
  const picked = options.some((o) => o.value === pick && !o.disabled) ? pick : "";
  const hint = newScreenHint(groups.find((g) => g.ROLE_GROUP_ID === picked));
  const dirty = change.add.length + change.del.length > 0;

  return (
    <div className="tsm-side">
      {head}
      {lines.length === 0 && (
        <div className="tsm-box tsm-box--warn">
          <span>
            <strong>팀 표준 없음</strong> — 소속 {memberCnt}명이 팀 표준으로 받는 권한 없음 · 등록하면 바로 받음
          </span>
          {p.candidates.length > 0 && (
            <div className="tsm-row">
              <span>후보(소속 절반 이상이 개인으로 가짐):</span>
              {p.candidates.map((c) => (
                <Badge key={c.groupId} variant="outline" label={`${c.groupNm} ${c.count}/${c.of}명`} />
              ))}
              <Button onClick={p.onUseCandidates} disabled={!canSave}>후보로 채우기</Button>
            </div>
          )}
        </div>
      )}
      {lines.map(({ group: g, kind }) => (
        <div key={g.ROLE_GROUP_ID} className={`tsm-line tsm-line--${kind}`} data-testid={`std-line-${g.ROLE_GROUP_ID}`}>
          <div className="tsm-row">
            <span className="tsm-line__name">{g.ROLE_GROUP_NM}</span>
            <span className="tsm-mono tsm-faint">{g.ROLE_GROUP_ID}</span>
            {kind !== "saved" && <ChipBadge chip={KIND_CHIP[kind]} />}
          </div>
          {/* 뺀 줄 = 되살리기(onAdd 가 뺌 표시를 지운다), 그 밖 = 빼기 */}
          {kind === "del" ? (
            <Button onClick={() => p.onAdd(g.ROLE_GROUP_ID)} disabled={!canSave}>되살리기</Button>
          ) : (
            <Button onClick={() => p.onRemove(g.ROLE_GROUP_ID)} disabled={!canSave}>빼기</Button>
          )}
          <div className="tsm-line__sub">
            {splitNames(g.ROLE_NMS).map((name) => (
              <Badge key={name} variant="outline" label={name} />
            ))}
            <span className="tsm-faint">화면 {g.SCREEN_CNT}개</span>
            {g.OTHER_TEAM_NMS && <span className="tsm-faint">· {namesText(g.OTHER_TEAM_NMS)}도 씀</span>}
          </div>
        </div>
      ))}
      <div className="tsm-row">
        <Select aria-label="그룹 고르기" placeholder="그룹 고르기" options={options} value={picked} onChange={setPick} disabled={!canSave} />
        <Button
          disabled={!canSave || !picked}
          onClick={() => {
            p.onAdd(picked);
            setPick("");
          }}
        >
          넣기
        </Button>
        {hint && <ChipBadge chip={hint} />}
      </div>
      {dirty && (
        <div className="tsm-box tsm-box--info">
          <strong>저장하면 바로 바뀜 (계산 방식)</strong>
          <span>이 팀 소속 {memberCnt}명(주 · 보조 · 이전) 모두에게 계산</span>
        </div>
      )}
      <span className="tsm-faint">팀 표준 = 이 팀 소속(주 · 보조 · 이전) 모두에게 바로 계산 · 사람 소속에 복사하지 않음 · 시스템관리자 · 데이터 권한 그룹은 넣을 수 없음</span>
    </div>
  );
});
