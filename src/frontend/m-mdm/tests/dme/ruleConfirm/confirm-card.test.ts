/** @vitest-environment happy-dom */

// 「버전 확정」 창이 열려 있을 때 [확인] 카드가 확정 대상(버전 포함)과 적용 시작 일시를 싣는다 — 되돌릴 수 없는 확정 앞의 마지막 카드.
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TabPageContext } from "@dk-oasis/shared";
import { createScreenSession, screenOpsStore } from "@dk-oasis/shared/screen-ops";
import { DmesUiProvider } from "@dk-oasis/shared/ui-provider";
import { ConfirmModal as CodeConfirmModal } from "../../../pages/dmc/codeConfirm/ConfirmModal";
import { ConfirmModal as RuleConfirmModal } from "../../../pages/dme/ruleConfirm/ConfirmModal";

const TAB = { pageId: "mdm:dme/ruleConfirm", serviceId: "", tabId: "t-confirm-card" };
let root: Root | null = null;
let container: HTMLDivElement;

afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  container?.remove();
});

async function mount(modal: unknown, props: Record<string, unknown>) {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  const base = { warnings: [], contractWarnings: [], futureApplyFrom: false, onClose: vi.fn(), onSubmit: vi.fn(), ...props };
  await act(async () => {
    root!.render(createElement(DmesUiProvider, null, createElement(TabPageContext.Provider, { value: TAB }, createElement(modal as never, base))));
  });
  return createScreenSession(() => screenOpsStore.get(TAB.tabId)).describe()?.forms ?? [];
}

/** 확인 카드가 싣는 줄 — 폼 제목과 「칸 이름: 값」. */
const cardText = (forms: Awaited<ReturnType<typeof mount>>) =>
  forms.map((f) => `${f.title}\n${f.fields.map((c) => `${c.label}: ${String(c.value ?? "")}`).join("\n")}`).join("\n");

describe("버전 확정 창 카드", () => {
  it("코드 확정 — 대상 버전과 적용 시작 일시가 폼으로 오르고 제목이 창 제목과 같다", async () => {
    const forms = await mount(CodeConfirmModal, { open: true, target: "PROC_CD v2.000", applyFrom: "2026-09-10 08:00" });
    expect(forms.map((f) => f.title)).toContain("버전 확정");
    const text = cardText(forms);
    expect(text).toContain("PROC_CD v2.000");
    expect(text).toContain("2026-09-10 08:00");
  });

  it("룰 확정(룰 세트도 같은 창) — 대상 버전과 적용 시작 일시", async () => {
    const forms = await mount(RuleConfirmModal, { open: true, target: "RULE_A 버전 3.001", applyFrom: "2026-09-10 08:00" });
    expect(forms.map((f) => f.title)).toContain("버전 확정");
    const text = cardText(forms);
    expect(text).toContain("RULE_A 버전 3.001");
    expect(text).toContain("2026-09-10 08:00");
  });

  it("창이 닫혀 있으면 폼이 없다", async () => {
    const forms = await mount(RuleConfirmModal, { open: false, target: "RULE_A 버전 3.001", applyFrom: "2026-09-10 08:00" });
    expect(forms.some((f) => f.title === "버전 확정" && f.fields.some((c) => c.value))).toBe(false);
  });
});
