"use client";

/**
 * ruleEdit — 룰 화면 골격(TSK-08-02). 정본: docs/mdm/screens/ruleEdit/ruleEdit_기능설계서.md.
 *
 * 조회 영역(`SearchArea` — 룰 고르기 `RulePicker`·버전 고르기), 그 아래 정보 줄(잠금 배지·알림·도움말)과 `cards.ts` 의 카드를 순서대로 그린다. 룰 조회 화면에서 넘어오면
 * handoff 대상(`@/dme/rule-handoff`)을 한 번 읽어 그 룰을 연다. 이미 열린 탭은 대상 이벤트를 듣고 바꾼다(D9·I28). 대상에 룰 세트 디버깅이
 * 읽은 값(`inputs`)이 있으면 값 테스트 카드에 넘기고 테스트 팝업을 연다(`value-test/debug-prefill`).
 * 편집 여부는 서버 판정(`editable`·`headerEditable`)만 따른다(I7). 카드 목록은 카드 사이 공유 상태(`RuleWorkbenchProvider` — 편집 중인 표·
 * 값 테스트 결과, TSK-08-04)로 감싼다. 본문 카드는 표와 활용처이고, 값 테스트·결과·케이스는 표 머리 버튼으로 여는 `RuleTestsPopup` 에 있다.
 */
import { useCallback, useEffect, useState } from "react";

import { ErrorModal, SearchArea, SearchField, canDoButton, useUserButtonRbac } from "@dk-oasis/shared/layout";
import { Button, Select } from "@dk-oasis/shared/form";
import { DraftLockBadge, MdmPageLayout, VersionStatusBadge, badgeStyle, fmtVer, sameVer } from "@/shell";
import { RULE_EDIT_TARGET_EVENT, takeRuleEditTarget, type RuleEditTarget } from "@/dme/rule-handoff";

import { RULE_EDIT_CARDS, type RuleEditCardProps } from "./cards";
import { RuleTestsPopup } from "./cards/RuleTestsPopup";
import { RuleEditHelp } from "./help/RuleEditHelp";
import { RulePicker } from "./RulePicker";
import { useRuleEdit } from "./state/useRuleEdit";
import { RuleWorkbenchProvider } from "./state/workbench-context";
import { offerDebugPrefill } from "./value-test/debug-prefill";

const SCREEN_ID = "ruleEdit";

export default function RuleEditPage() {
  const rbac = useUserButtonRbac();
  const state = useRuleEdit();
  const { open } = state;
  const [testsOpen, setTestsOpen] = useState(false);
  const openTests = useCallback(() => setTestsOpen(true), []);
  const closeTests = useCallback(() => setTestsOpen(false), []);

  // handoff — 마운트할 때 남은 대상을 읽고, 열린 뒤에는 이벤트로 받는다(읽은 대상은 지운다).
  // 디버깅 값은 열기 전에 올린다 — 값 테스트 카드가 그 룰을 그릴 때 받는다. 값이 있으면 테스트 팝업을 연다(채운 값이 바로 보이게).
  useEffect(() => {
    const receive = (t: RuleEditTarget) => {
      offerDebugPrefill(t.ruleId, t.inputs);
      if (t.inputs) setTestsOpen(true);
      void open(t.ruleId, t.ver);
    };
    const target = takeRuleEditTarget();
    if (target) receive(target);
    const onTarget = (e: Event) => {
      const detail = (e as CustomEvent<RuleEditTarget>).detail;
      takeRuleEditTarget();
      if (!detail?.ruleId) return;
      receive(detail);
    };
    window.addEventListener(RULE_EDIT_TARGET_EVENT, onTarget);
    return () => window.removeEventListener(RULE_EDIT_TARGET_EVENT, onTarget);
  }, [open]);

  const { view, opening } = state;
  const selected = view?.versions.find((v) => sameVer(v.ver, view.selectedVer)) ?? null;
  const canDo = useCallback((action: string) => canDoButton(rbac, SCREEN_ID, action), [rbac]);

  const cardProps: RuleEditCardProps | null = view
    ? {
        view,
        me: view.me,
        editable: view.editable,
        reload: state.reload,
        selectVer: state.selectVer,
        notify: state.notify,
        runWrite: state.runWrite,
        setDirty: state.setDirty,
        canDo,
        busy: state.loading,
        openTests,
      }
    : null;

  return (
    <MdmPageLayout group="dme" screenId={SCREEN_ID} title="룰 화면">
      <div data-testid="rule-edit-topbar">
        <SearchArea defaults={false} onSearch={() => { if (state.ruleId && !opening) void open(state.ruleId, view?.selectedVer); }}>
          <SearchField label="룰" className="span-2">
            <RulePicker
              currentId={opening?.ruleId ?? state.ruleId}
              onPick={(ruleId) => void open(ruleId)}
              onError={(text) => state.notify({ kind: "error", text })}
            />
          </SearchField>
          <SearchField label="버전">
            <Select
              data-testid="rule-ver-select"
              value={opening ? (opening.ver ?? "") : (view?.selectedVer ?? "")}
              disabled={!view || !!opening}
              options={(opening && opening.ruleId !== state.ruleId ? [] : (view?.versions ?? [])).map((v) => ({ value: v.ver, label: `${fmtVer(v.ver)} (${v.status})` }))}
              onChange={(v) => void state.selectVer(v)}
            />
          </SearchField>
        </SearchArea>
        <div
          data-testid="rule-edit-info"
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            gap: "var(--spacing-sm)",
            padding: "var(--spacing-xs) var(--spacing-sm)",
          }}
        >
          {view && !opening && (
            <>
              <span data-testid="rule-edit-current" style={{ fontWeight: 600 }}>
                {view.rule.maruRuleId}
              </span>
              <span data-testid="rule-edit-current-name">{view.rule.maruRuleName}</span>
              {selected && <VersionStatusBadge status={selected.status} applyFrom={selected.applyFrom} />}
              {selected && <DraftLockBadge status={selected.status} ownerId={selected.ownerId} currentUserId={view.me} />}
              {view.rule.sourceKind !== "MDM" && (
                <span data-testid="rule-readonly-badge" style={badgeStyle("muted")}>
                  조회 전용(외부 원천)
                </span>
              )}
            </>
          )}
          {state.conflict && !opening && (
            <Button onClick={() => void state.reload()} disabled={state.loading}>
              다시 불러오기
            </Button>
          )}
          {state.notice && (
            <span
              role="status"
              data-testid="rule-edit-notice"
              style={{ color: state.notice.kind === "error" ? "var(--color-danger)" : "var(--color-text-secondary)" }}
            >
              {state.notice.text}
            </span>
          )}
          <span style={{ marginLeft: "auto" }}>
            <RuleEditHelp />
          </span>
        </div>
      </div>

      {/* 본문 영역: PageLayout 은 children 에 스크롤 컨테이너를 두지 않고 overflow:hidden 이라
          카드 스택이 넘치면 잘려 스크롤할 수 없다(클래스 목록·인수표 등 하단이 도달 불가).
          flex:1 + minHeight:0 로 남는 공간을 흡수해 푸터를 맨 아래에 밀고, 넘칠 때만 이 div 가 스크롤된다
          (ContentBody 가 하는 역할의 로컬 버전). */}
      <div style={{ position: "relative", flex: "1 1 0", minHeight: 0, display: "flex", flexDirection: "column" }}>
        {opening && (
          <p
            role="status"
            data-testid="rule-edit-loading"
            style={{
              position: "absolute",
              inset: 0,
              zIndex: 10,
              margin: 0,
              padding: "var(--spacing-lg) var(--spacing-md)",
              background: "var(--color-bg)",
              color: "var(--color-text-muted)",
            }}
          >
            {opening.ruleId}
            {opening.ver ? ` ${fmtVer(opening.ver)}` : ""} 불러오는 중…
          </p>
        )}
        {/* 여는 동안에는 앞 룰의 카드를 내리지 않고 감춘다 — 불러오지 못하면 편집하던 그대로 돌아온다. display:none 은 그리드 크기를 0 으로 만들어 쓰지 않는다. */}
        <div
          data-testid="rule-edit-body"
          aria-hidden={opening ? true : undefined}
          style={{ flex: "1 1 0", minHeight: 0, overflowY: "auto", visibility: opening ? "hidden" : undefined }}
        >
          {!cardProps ? (
            <p data-testid="rule-edit-empty" style={{ padding: "var(--spacing-lg) var(--spacing-md)", color: "var(--color-text-muted)" }}>
              룰을 고르세요. 위 칸에 룰 ID·룰명 앞부분을 넣고 [찾기] 를 누르거나 룰 목록에서 룰 ID 를 누릅니다.
            </p>
          ) : (
            <RuleWorkbenchProvider>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(16, minmax(0, 1fr))",
                  gap: "var(--spacing-sm)",
                  padding: "var(--spacing-sm) var(--spacing-md)",
                }}
              >
                {RULE_EDIT_CARDS.map((slot) => (
                  <div key={slot.id} style={{ gridColumn: `span ${slot.span}`, minWidth: 0 }}>
                    <slot.Component {...cardProps} />
                  </div>
                ))}
              </div>
              <RuleTestsPopup {...cardProps} open={testsOpen && !opening} onClose={closeTests} />
            </RuleWorkbenchProvider>
          )}
        </div>
      </div>

      {state.error && <ErrorModal message={state.error} onClose={state.clearError} />}
    </MdmPageLayout>
  );
}
