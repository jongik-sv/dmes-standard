import { describe, expect, it } from "vitest";
import {
  actionsOf,
  bandNote,
  checkErrorText,
  checkPermRows,
  cleanBlockReason,
  chipCodes,
  chipViews,
  errorCodeOf,
  mapCellTone,
  matchesFilter,
  mergeCounterpart,
  pctText,
  reasonHint,
  reasonOk,
  recommendText,
  saveGate,
  simPrefixLen,
  simReasonMax,
  splitInitialTp,
  verdictView,
} from "./check";
import { fixtureCheckPerms, fixtureChecks, fixtureCheckSummary, FIXTURE_ROLE_NAMES } from "./check.fixture";
import type { CheckReasonCd, RoleCheckRow } from "./check-types";
import { draftFromRows } from "./role-perm";

const nameOf = (id: string) => FIXTURE_ROLE_NAMES[id] ?? id;
const row = (id: string): RoleCheckRow => {
  const r = fixtureChecks.find((x) => x.ROLE_ID === id);
  if (!r) throw new Error(`fixture 에 ${id} 없음`);
  return r;
};

describe("fixture 범위", () => {
  it("칩 6종 · 정리 상태 4종 · 판정 이유 7종이 한 번씩 나온다", () => {
    const chips = new Set(fixtureChecks.flatMap((r) => chipCodes(r.CHIPS)));
    expect([...chips].sort()).toEqual(["FOLD", "INC", "NEAR", "NOUSE", "PLUS", "SAME"]);
    expect(new Set(fixtureChecks.map((r) => r.CLEAN_ST))).toEqual(new Set(["TODO", "KEEP", "DONE", "NONE"]));
    expect(Object.keys(fixtureCheckPerms).sort()).toEqual(["DIFF_SMALL", "EMPTY", "NEAR", "NONE", "PLUS", "SAME", "SUBSET"]);
  });
});

describe("칩", () => {
  it("모르는 코드는 버리고 중복을 없앤다", () => {
    expect(chipCodes("SAME, X ,NEAR,SAME,")).toEqual(["SAME", "NEAR"]);
    expect(chipCodes(null)).toEqual([]);
  });

  it("칩 글 — 동일 · 유사 n% · 화면만 추가 · 대부분 포함 · 사용자 없음 · 폴더 n곳", () => {
    const text = (id: string) => chipViews(row(id), nameOf).map((c) => c.text);
    expect(text("MDM_STEWARD_2")).toEqual(["동일"]);
    expect(text("MDM_STEWARD_QC")).toEqual(["유사 93.3%", "화면만 추가"]);
    expect(text("MDM_VIEW_OLD")).toEqual(["대부분 포함"]);
    expect(text("LOG_ANALYST")).toEqual(["사용자 없음", "폴더 2곳"]);
  });

  it("폴더 칩은 참고라 색이 옅다", () => {
    expect(chipViews(row("LOG_ANALYST"), nameOf).find((c) => c.code === "FOLD")?.tone).toBe("line");
  });
});

describe("권장 · 작업 버튼", () => {
  it("같고 받은 사람 0 → 사용 안 함이 주 버튼", () => {
    const r = row("MDM_STEWARD_2");
    expect(recommendText(r)).toBe("사용 안 함 — 받은 사람이 없고 같은 역할이 있음");
    const acts = actionsOf(r);
    expect(acts.map((a) => a.id)).toEqual(["cmp", "merge", "off", "keep"]);
    expect(acts.find((a) => a.primary)?.id).toBe("off");
  });

  it("유사 + 화면만 추가 → 나누기 권장, 합치기 상대 = 기존 역할", () => {
    const r = row("MDM_STEWARD_QC");
    expect(recommendText(r)).toContain("나누기");
    expect(actionsOf(r).find((a) => a.primary)?.id).toBe("split");
    expect(mergeCounterpart(r)).toBe("MDM_STEWARD");
    expect(splitInitialTp(r)).toBe("PLUS");
  });

  it("대부분 포함 → 비교 후 합치기, 상대 = 큰 쪽", () => {
    const r = row("MDM_VIEW_OLD");
    expect(recommendText(r)).toBe("비교 후 합치기");
    expect(mergeCounterpart(r)).toBe("MDM_VIEW");
    expect(actionsOf(r).find((a) => a.primary)?.id).toBe("merge");
  });

  it("사용자 없음 → 사용 안 함, 폴더 여러 곳이면 나누기 버튼도 있고 처음 방법 = 폴더", () => {
    const r = row("LOG_ANALYST");
    expect(recommendText(r)).toBe("사용 안 함");
    expect(actionsOf(r).map((a) => a.id)).toEqual(["off", "split", "keep"]);
    expect(splitInitialTp(r)).toBe("FOLDER");
  });

  it("폴더 1곳 · 칩 없음이면 나누기 처음 방법 = 화면", () => {
    expect(splitInitialTp(row("QC_INSP"))).toBe("SCREEN");
  });
});

describe("조회 조건 거르기", () => {
  it("정리할 것만 = CLEAN_ST TODO. 폴더만 있는 역할은 안 나온다", () => {
    const todo = fixtureChecks.filter((r) => matchesFilter(r, "todo")).map((r) => r.ROLE_ID);
    expect(todo).toEqual(["MDM_STEWARD_2", "MDM_STEWARD_QC", "LOG_ANALYST", "PRD_VIEW"]);
    expect(matchesFilter(row("MDM_STEWARD"), "todo")).toBe(false);
    expect(matchesFilter(row("MDM_STEWARD"), "fold")).toBe(true);
  });

  it("유사·동일은 SAME 이나 NEAR", () => {
    const sim = fixtureChecks.filter((r) => matchesFilter(r, "sim")).map((r) => r.ROLE_ID);
    expect(sim).toEqual(["MDM_STEWARD_2", "MDM_STEWARD_QC", "PRD_VIEW"]);
  });

  it("점검 행이 없으면(새 행) 전체만 남는다", () => {
    expect(matchesFilter(undefined, "all")).toBe(true);
    expect(matchesFilter(undefined, "todo")).toBe(false);
  });
});

describe("띠 · 지도", () => {
  it("기준 글은 서버 기준값으로 만든다", () => {
    expect(bandNote(fixtureCheckSummary)).toBe("기준: 권한 90% 이상 같음 · 사용자 0명 · 기존 역할 + 화면 3개 이하");
    expect(bandNote(undefined)).toBe("");
  });

  it("지도 색 경계 — 100 빨강 · 90 주황 · 50 옅은 파랑", () => {
    expect(mapCellTone(100)).toBe("bad");
    expect(mapCellTone(99.9)).toBe("warn");
    expect(mapCellTone(90)).toBe("warn");
    expect(mapCellTone(89.9)).toBe("acc");
    expect(mapCellTone(50)).toBe("acc");
    expect(mapCellTone(49.9)).toBe("none");
  });

  it("일치율 글", () => {
    expect(pctText(93.33)).toBe("93.3%");
    expect(pctText(100)).toBe("100%");
    expect(pctText(null)).toBe("-");
  });
});

describe("저장 전 확인 글", () => {
  const view = (cd: CheckReasonCd, isNew = true) => verdictView(fixtureCheckPerms[cd], nameOf, isNew);

  it("퍼미션 0줄 — 안내만", () => {
    const v = view("EMPTY");
    expect(v?.blocks).toBe(false);
    expect(v?.needReason).toBe(false);
    expect(v?.text).toContain("화면을 넣으면 바로 확인합니다");
  });

  it("같음 — 막음", () => {
    const v = view("SAME");
    expect(v?.blocks).toBe(true);
    expect(v?.title).toBe("저장할 수 없음");
    expect(v?.text).toContain("「MDM 담당자」와 권한이 같습니다");
  });

  it("포함 — 새 역할과 기존 역할 글이 다르다, 둘 다 사유", () => {
    const n = view("SUBSET", true);
    const e = view("SUBSET", false);
    expect(n?.title).toBe("새 역할이 필요 없을 수 있음");
    expect(e?.title).toBe("바꾸면 「MDM 담당자」에 모두 들어감");
    expect(n?.needReason && e?.needReason).toBe(true);
    expect(n?.blocks || e?.blocks).toBe(false);
  });

  it("유사 · 차이 적음 — 사유", () => {
    expect(view("NEAR")?.text).toContain("93.3% 같습니다");
    expect(view("DIFF_SMALL")?.text).toContain("권한 2개만 다릅니다");
    expect(view("NEAR")?.needReason).toBe(true);
    expect(view("DIFF_SMALL")?.needReason).toBe(true);
  });

  it("화면만 추가 — 안내만, 사유 없음", () => {
    const v = view("PLUS");
    expect(v?.needReason).toBe(false);
    expect(v?.text).toContain("「MDM 담당자」 + 화면 1개(QCS)");
  });

  it("비슷한 역할 없음 — 폴더 2곳 이상이면 참고 글", () => {
    expect(view("NONE")?.tone).toBe("ok");
    const folded = verdictView({ ...fixtureCheckPerms.NONE, FOLDER_CNT: 3 }, nameOf, true);
    expect(folded?.text).toContain("메뉴 폴더 3곳");
  });

  it("판정 없음 = null", () => {
    expect(verdictView(null, nameOf, true)).toBeNull();
  });
});

describe("사유 길이", () => {
  it("앞말 길이 — 비슷함 / 포함", () => {
    expect(simPrefixLen("R", "S", "NEAR", 92)).toBe("[유사] R≈S 92.0% · 사유: ".length);
    expect(simPrefixLen("R", "S", "SUBSET", null)).toBe("[포함] R⊂S · 사유: ".length);
  });

  it("사유 최대 = 1,000 − 앞말", () => {
    const s = fixtureCheckPerms.NEAR;
    expect(simReasonMax("NEW_ROLE", s)).toBe(1000 - "[유사] NEW_ROLE≈MDM_STEWARD 93.3% · 사유: ".length);
  });

  it("5자 이상 최대 이하(앞뒤 공백 뺌)", () => {
    expect(reasonOk("    ")).toBe(false);
    expect(reasonOk("1234")).toBe(false);
    expect(reasonOk(" 12345 ")).toBe(true);
    expect(reasonOk("가".repeat(11), 10)).toBe(false);
    expect(reasonHint("12")).toBe("사유를 5자 이상 쓰세요");
    expect(reasonHint("가나다라마")).toBe("");
  });
});

describe("checkRolePerms 입력", () => {
  it("빼기 대기를 뺀 지금 퍼미션을 오브젝트 허용 값 안 버튼만 보낸다", () => {
    const draft = draftFromRows([
      { ROLE_ID: "R", OBJECT_ID: "A", OBJ_BTN_PERM: "search,save", OBJ_POPUP_PERM: "p1", BTN_PERM: "search,del", POPUP_PERM: "p1" },
      { ROLE_ID: "R", OBJECT_ID: "B", OBJ_BTN_PERM: "search", OBJ_POPUP_PERM: "", BTN_PERM: "search", POPUP_PERM: "" },
    ]);
    expect(checkPermRows(draft)).toEqual([
      { OBJECT_ID: "A", BTN_PERM: "search", POPUP_PERM: "p1" },
      { OBJECT_ID: "B", BTN_PERM: "search", POPUP_PERM: "" },
    ]);
  });
});

describe("오류 글", () => {
  it("앞 코드를 뽑는다", () => {
    expect(errorCodeOf("PERM_SIM_SAME: R=S")).toBe("PERM_SIM_SAME");
    expect(errorCodeOf("그냥 글")).toBe("");
  });

  it("코드별 사람 글, 모르는 코드는 그대로", () => {
    expect(checkErrorText("PERM_SIM_SAME: R=S")).toContain("같은 권한의 역할");
    expect(checkErrorText("PERM_SIM_REASON: 사유가 깁니다")).toContain("줄여서");
    expect(checkErrorText("PERM_SIM_REASON: R")).toContain("5자 이상");
    expect(checkErrorText("X: 뭔가")).toBe("X: 뭔가");
  });
});

describe("저장 관문(saveGate)", () => {
  const gate = (cd: CheckReasonCd, isNew = true) => saveGate(fixtureCheckPerms[cd], nameOf, isNew, "NEW_ROLE");

  it("같음 = 막음 — 아무것도 보내지 않는다", () => {
    const g = gate("SAME");
    expect(g.kind).toBe("block");
    expect(g.kind === "block" && g.message).toContain("저장할 수 없음");
  });

  it("포함 · 유사 · 차이 적음 = 사유 창, 비교 상대 · 최대 길이를 준다", () => {
    for (const cd of ["SUBSET", "NEAR", "DIFF_SMALL"] as const) {
      const g = gate(cd);
      expect(g.kind).toBe("ask");
      if (g.kind === "ask") {
        expect(g.compareRoleId).toBe(cd === "SUBSET" ? "MDM_STEWARD" : fixtureCheckPerms[cd].BEST_ROLE_ID);
        expect(g.maxLen).toBeLessThan(1000);
      }
    }
  });

  it("화면만 추가 · 없음 · 퍼미션 0줄 = 그냥 저장", () => {
    for (const cd of ["PLUS", "NONE", "EMPTY"] as const) expect(gate(cd).kind).toBe("go");
  });

  it("확인 결과가 없으면(호출 실패 · 퍼미션 안 바뀜) 막지 않고 이어 간다", () => {
    expect(saveGate(null, nameOf, true, "R").kind).toBe("go");
    expect(saveGate(undefined, nameOf, false, "R").kind).toBe("go");
  });
});

describe("합치기 · 나누기 진입 잠금", () => {
  const base = { canClean: true, isNew: false, pendingCnt: 0, rowsDirty: false };
  it("권한 없음이 먼저, 저장 안 한 변경이 다음, 아니면 열림", () => {
    expect(cleanBlockReason({ ...base, canClean: false, isNew: true })).toBe("이 작업 권한이 없습니다.");
    expect(cleanBlockReason({ ...base, isNew: true })).toBe("저장한 뒤 할 수 있습니다.");
    expect(cleanBlockReason({ ...base, pendingCnt: 2 })).toBe("저장한 뒤 할 수 있습니다.");
    expect(cleanBlockReason({ ...base, rowsDirty: true })).toBe("저장한 뒤 할 수 있습니다.");
    expect(cleanBlockReason(base)).toBeNull();
  });
});
