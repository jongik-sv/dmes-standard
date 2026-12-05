import { describe, expect, it } from "vitest";
import {
  addGroup,
  candidateGroups,
  canExecuteSave,
  changeCardKey,
  changeCardLines,
  changeText,
  daysLeft,
  errorText,
  filterTeams,
  liveMembers,
  stdReceiveText,
  memberChip,
  overlaps,
  periodOf,
  pickOptions,
  reconcile,
  removeGroup,
  saveWarningText,
  stdLines,
  teamChip,
  type PendingChanges,
} from "./model";
import { FIXTURE_MEMBERS, FIXTURE_TEAMS, fixtureStdGroups } from "./teamStd.fixture";

const none: PendingChanges = new Map();

describe("팀 목록", () => {
  it("상태 칩 네 가지", () => {
    expect(FIXTURE_TEAMS.map((t) => teamChip(t).label)).toEqual(["맞음", "겹치는 개인 소속 1", "팀 표준 없음 · 7명", "부서 기준 정보에 없음"]);
  });

  it("팀 코드·팀명 거르기는 대소문자 무시 AND", () => {
    expect(filterTeams(FIXTURE_TEAMS, "prd", "2").map((t) => t.DEPT_CD)).toEqual(["PRD2"]);
    expect(filterTeams(FIXTURE_TEAMS, "", "품질").map((t) => t.DEPT_CD)).toEqual(["QC"]);
  });
});

describe("저장 안 한 변경", () => {
  const rows = fixtureStdGroups(["G_QMDM"]);

  it("저장된 값으로 되돌리면 고친 팀에서 빠진다", () => {
    let p = removeGroup(none, "QC", "G_QMDM");
    p = addGroup(p, "QC", "G_VIEW", ["G_QMDM"]);
    expect(stdLines(rows, p.get("QC")!).map((l) => [l.group.ROLE_GROUP_ID, l.kind])).toEqual([["G_QMDM", "del"], ["G_VIEW", "add"]]);
    p = addGroup(p, "QC", "G_QMDM", ["G_QMDM"]);
    p = removeGroup(p, "QC", "G_VIEW");
    expect(p.size).toBe(0);
  });

  it("다시 읽은 저장 값에 이미 반영된 변경은 지운다", () => {
    const p = addGroup(none, "QC", "G_VIEW", []);
    expect(reconcile(p, "QC", ["G_VIEW"]).size).toBe(0);
    expect(reconcile(p, "QC", [])).toBe(p);
  });

  it("SYSADMIN 그룹 후보는 비활성이고 「팀 표준 불가」", () => {
    const sys = pickOptions(rows, { add: [], del: [] }).find((o) => o.value === "G_ADMIN")!;
    expect(sys.disabled).toBe(true);
    expect(sys.label).toContain("팀 표준 불가");
  });

  it("후보 = 계산 제외가 아닌 소속의 절반 이상이 끝 없이 가진 그룹", () => {
    // 문서준(G_VIEW 끝 없음, G_QMDM 끝 있음)·김민수(없음). 장하린은 휴직이라 분모에서 빠진다
    expect(candidateGroups(FIXTURE_MEMBERS, fixtureStdGroups([]))).toEqual([{ groupId: "G_VIEW", groupNm: "현업 조회", count: 1, of: 2 }]);
  });
});

describe("저장 창", () => {
  const loss = [{ impact: { GAIN_USER_CNT: 0, LOSE_USER_CNT: 2, SCREEN_CNT: 1 } }];

  it("줄어드는 사람이 있으면 경고하고 확인 체크 전에는 실행할 수 없다", () => {
    expect(saveWarningText(loss)).toContain("잃는 사람");
    expect(canExecuteSave(loss, "업무 이관 요청", false)).toBe(false);
    expect(canExecuteSave(loss, "업무 이관 요청", true)).toBe(true);
    expect(canExecuteSave(loss, "  짧음  ", true)).toBe(false);
  });

  it("변경 글은 뺌 다음 넣음", () => {
    expect(changeText({ add: ["a"], del: ["b"] }, (g) => g.toUpperCase())).toBe("− B, + A");
  });
});

describe("AI 확인 카드에 싣는 변경(#35)", () => {
  const item = { deptCd: "D7", deptNm: "품질팀", changeText: "+ 물류 그룹", memberCnt: 4 };

  it("저장 전 — 팀마다 바뀌는 그룹과 소속 수, 그리고 전원 바로 적용 안내", () => {
    expect(changeCardLines([item])).toEqual([
      { key: "apply", label: "적용", value: "저장하면 소속(주 · 보조 · 이전) 전원 권한이 바로 바뀝니다" },
      { key: "D7", label: "품질팀 (D7)", value: "+ 물류 그룹 · 소속 4명" },
    ]);
  });

  it("팀이 13곳이어도 적용 안내가 맨 앞이라 확인 카드의 12줄 한도에 안 잘린다", () => {
    const many = Array.from({ length: 13 }, (_, i) => ({ ...item, deptCd: `D${i}`, deptNm: `팀${i}` }));
    const lines = changeCardLines(many);
    expect(lines).toHaveLength(14);
    expect(lines.slice(0, 12).map((l) => l.key)).toContain("apply");
    expect(lines[0].key).toBe("apply");
  });

  it("저장 창 — 늘어나고 줄어드는 사람 수와 잃는 사람 경고", () => {
    const lines = changeCardLines([{ ...item, impact: { GAIN_USER_CNT: 1, LOSE_USER_CNT: 2, SCREEN_CNT: 3 } }]);
    expect(lines[1].value).toBe("+ 물류 그룹 · 늘어나는 사람 1명 · 줄어드는 사람 2명");
    expect(lines[0].value).toContain("잃는 사람");
  });

  it("변경이 없으면 줄이 없다", () => {
    expect(changeCardLines([])).toEqual([]);
  });

  it("카드 폼의 건 이름은 바뀌는 팀 코드다 — 「(건 팀 1곳)」 처럼 읽히지 않게(13e W6)", () => {
    const one = changeCardLines([item]);
    expect(changeCardKey(one)).toBe("D7");
    const three = changeCardLines([item, { ...item, deptCd: "D8" }, { ...item, deptCd: "D9" }]);
    expect(changeCardKey(three)).toBe("D7 외 2곳");
    expect(changeCardKey([])).toBe("");
  });
});

describe("소속 탭", () => {
  it("상태 칩과 겹치는 개인 소속", () => {
    expect(FIXTURE_MEMBERS.map((m) => memberChip(m).label)).toEqual(["맞음", "휴직 · 계산 제외", "곧 끝남"]);
    expect(overlaps(FIXTURE_MEMBERS)).toEqual([{ userId: "D2501", groupId: "G_VIEW" }]);
  });

  it("서버의 공백 없는 이름 목록은 「, 」 로 보인다", () => {
    expect(stdReceiveText({ HR_ST: "ACTIVE", STD_GRP_NMS: "생산1팀 MDM,현업 조회" })).toBe("생산1팀 MDM, 현업 조회");
  });

  it("기간 글과 남은 일수", () => {
    expect(periodOf(FIXTURE_MEMBERS[2], "2026-12-01")).toEqual({ text: "03/01 ~ 12/05", left: 4 });
    expect(daysLeft(null, "2026-12-01")).toBeNull();
  });
});

describe("닫힌 소속 줄", () => {
  const row = (r: object) => ({ ...FIXTURE_MEMBERS[0], ...r });
  const now = "2026-12-01 15:00:00";

  it("LIVE_YN 이 있으면 기간과 상관없이 그 값을 따른다", () => {
    const rows = [row({ USER_ID: "A", LIVE_YN: "N" }), row({ USER_ID: "B", LIVE_YN: "Y", END_ACTIVE_DATE: "2026-11-30 00:00:00" })];
    expect(liveMembers(rows, now).map((m) => m.USER_ID)).toEqual(["B"]);
  });

  it("LIVE_YN 이 없으면 기간으로 거른다(자정 종료는 그날 끝까지)", () => {
    const rows = [
      row({ USER_ID: "closed", START_ACTIVE_DATE: "2026-12-01 00:00:00", END_ACTIVE_DATE: "2026-11-30 00:00:00" }),
      row({ USER_ID: "today", END_ACTIVE_DATE: "2026-12-01 00:00:00" }),
      row({ USER_ID: "future", START_ACTIVE_DATE: "2026-12-02 00:00:00" }),
      row({ USER_ID: "open", END_ACTIVE_DATE: null }),
    ];
    expect(liveMembers(rows, now).map((m) => m.USER_ID)).toEqual(["today", "open"]);
  });
});

describe("오류 문구", () => {
  it("코드별 안내, 모르는 오류는 상세 그대로", () => {
    expect(errorText(new Error("PERM_TEAM_STD_SENSITIVE: G_ADMIN"))).toContain("넣을 수 없습니다: G_ADMIN");
    expect(errorText(Object.assign(new Error("대기 초과"), { code: "PERM_BUSY" }))).toContain("다른 변경이 진행 중");
    expect(errorText(new Error("그냥 실패"))).toBe("그냥 실패");
    // 실서버 문구
    const sentence = "시스템관리자 · 민감 권한이 든 역할 그룹은 팀 표준에 넣을 수 없습니다 (G_ADMIN)";
    expect(errorText(new Error(`PERM_TEAM_STD_SENSITIVE: ${sentence}`))).toBe(sentence);
    expect(errorText(new Error("NOT_FOUND: 변경 대상이 없습니다: dept:IT"))).toBe("변경 대상이 없습니다: dept:IT");
  });
});
