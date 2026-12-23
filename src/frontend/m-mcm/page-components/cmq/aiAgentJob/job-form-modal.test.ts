/** @vitest-environment happy-dom */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ draftDoc: vi.fn(), listReports: vi.fn(), getJob: vi.fn(), previewJob: vi.fn(), saveJob: vi.fn(), showMessage: vi.fn() }));
type P = Record<string, unknown> & { children?: unknown };
vi.mock("@dk-oasis/shared/form", async () => {
  const { createElement: el } = await import("react");
  return {
    Button: (p: P) => el("button", { type: "button", disabled: !!p.disabled, onClick: p.onClick as () => void }, p.children as never),
    Checkbox: (p: P) => el("input", { type: "checkbox", "aria-label": p.label as string, checked: !!p.checked, onChange: () => (p.onChange as (v: boolean) => void)(!p.checked) }),
    DatePicker: (p: P) => el("input", { "aria-label": p["aria-label"] as string, value: p.value as string, readOnly: true }),
    Input: (p: P) => el("input", { "aria-label": p["aria-label"] as string, value: p.value as string, disabled: !!p.disabled, readOnly: true }),
    Select: (p: P) =>
      el(
        "select",
        { "aria-label": p["aria-label"] as string, value: p.value as string, disabled: !!p.disabled, onChange: (e: { target: { value: string } }) => (p.onChange as (v: string) => void)(e.target.value) },
        (p.options as { value: string; label: string }[]).map((o) => el("option", { key: o.value, value: o.value }, o.label)),
      ),
    Textarea: (p: P) =>
      el("textarea", { "aria-label": p["aria-label"] as string, value: p.value as string, disabled: !!p.disabled, onChange: (e: { target: { value: string } }) => (p.onChange as (v: string) => void)(e.target.value) }),
    MultiSelectComboBox: () => null,
    NoticeBox: (p: P) => el("div", { "data-testid": p.testId as string }, p.children as never),
  };
});
vi.mock("@dk-oasis/shared/cron-input", async () => {
  const { createElement: el } = await import("react");
  return { CronInput: (p: P) => el("input", { "aria-label": "주기 식", value: p.value as string, "data-min-gap": p.minGapMin as number, onChange: (e: { target: { value: string } }) => (p.onChange as (v: string) => void)(e.target.value) }) };
});
vi.mock("@dk-oasis/shared/modal", async () => {
  const { createElement: el } = await import("react");
  return { Modal: (p: P) => el("div", null, el("h2", null, p.title as string), p.children as never, p.footer as never) };
});
vi.mock("@dk-oasis/shared/layout", () => ({ DETAIL_TABLE_STYLE: {}, DETAIL_LABEL_CELL: {}, DETAIL_VALUE_CELL: {} }));
vi.mock("@dk-oasis/shared/message-provider", () => ({ useMessage: () => ({ showMessage: mocks.showMessage }) }));
vi.mock("./api", () => ({ draftDoc: mocks.draftDoc, listReports: mocks.listReports, getJob: mocks.getJob, previewJob: mocks.previewJob, saveJob: mocks.saveJob }));

import { JobFormModal, type JobFormModalProps } from "./JobFormModal";
import { repeatForm } from "./model";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const onClose = vi.fn();
const onSaved = vi.fn();
const NEXT = ["2026-12-24T07:00:00", "2026-12-25T07:00:00", "2026-12-26T07:00:00"];
let host: HTMLDivElement;
let root: Root;
const open = (jobId = "", more: Partial<JobFormModalProps> = {}) => act(async () => root.render(createElement(JobFormModal, { jobId, onClose, onSaved, ...more })));
const settle = () => act(async () => void (await vi.advanceTimersByTimeAsync(1000)));
const next = () => host.querySelector('[data-testid="ai-job-next"]')?.textContent;
const problem = () => host.querySelector('[data-testid="ai-job-problem"]')?.textContent;
const pick = (label: string, value: string) =>
  act(async () => {
    const el = host.querySelector<HTMLSelectElement>(`select[aria-label="${label}"]`)!;
    el.value = value;
    el.dispatchEvent(new Event("change", { bubbles: true }));
  });
const type = (selector: string, value: string) =>
  act(async () => {
    const el = host.querySelector<HTMLInputElement | HTMLTextAreaElement>(selector)!;
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value")!.set!.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
const press = (label: string) => act(async () => [...host.querySelectorAll("button")].find((b) => b.textContent === label)?.click());
const AI_REPORT = [{ rptId: "AI_DOC", rptNm: "AI가 구성하는 보고서", rptDesc: "", denyReason: "", ownerOnly: true, users: [] }];
const save = () => act(async () => [...host.querySelectorAll("button")].find((b) => b.textContent === "저장")?.click());

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 11, 23, 19, 50));
  mocks.listReports.mockResolvedValue([
    { rptId: "blocked", rptNm: "막힌 양식", rptDesc: "", denyReason: "맞춤 레포트가 할당되어 있지 않습니다", ownerOnly: false, users: [] },
    { rptId: "jobRunDaily", rptNm: "견본", rptDesc: "실행 건수", denyReason: "", ownerOnly: false, users: [] },
  ]);
  mocks.previewJob.mockResolvedValue({ scheduleDesc: "매일 07:00", nextRuns: NEXT, enabled: true });
  mocks.saveJob.mockResolvedValue(undefined);
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
  vi.resetAllMocks();
});

describe("AI 예약 등록 창", () => {
  it("열면 예약할 수 있는 양식과 「한 번」 을 고르고, 손대지 않아도 다음 실행을 보인다. [저장] 하면 닫힌다", async () => {
    await open();
    expect(next()).toBe("-");
    expect(host.querySelector('[data-testid="ai-job-report-desc"]')?.textContent).toBe("실행 건수");
    await settle();
    expect(mocks.previewJob).toHaveBeenCalledTimes(1);
    expect(next()?.split(", ")).toHaveLength(3);
    expect(next()).toContain("07:00");
    await save();
    expect(mocks.saveJob).toHaveBeenCalledWith(expect.objectContaining({ rptId: "jobRunDaily", repeatTp: "ONCE", runDate: "2026-12-24", time: "07:00" }));
    expect(onSaved).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("「반복」 을 고르면 실행 날짜·시각 대신 주기 식을 받는다. 식이 비면 서버를 부르지 않고 안내한다", async () => {
    await open();
    await settle();
    expect([...host.querySelectorAll('select[aria-label="반복"] option')].map((o) => o.textContent)).toEqual(["한 번", "반복"]);
    expect(host.querySelector<HTMLInputElement>('input[aria-label="실행 날짜"]')?.value).toBe("2026-12-24");
    await pick("반복", "CRON");
    expect(host.querySelector('input[aria-label="실행 날짜"]')).toBeNull();
    expect(host.querySelector('input[aria-label="실행 시각"]')).toBeNull();
    expect(host.querySelector<HTMLInputElement>('input[aria-label="주기 식"]')).toMatchObject({ value: "0 7 * * *", dataset: { minGap: "60" } });
    await type('input[aria-label="주기 식"]', "");
    await settle();
    const before = mocks.previewJob.mock.calls.length;
    expect(problem()).toBe("실행 주기를 입력하세요.");
    await save();
    expect(mocks.saveJob).not.toHaveBeenCalled();
    await type('input[aria-label="주기 식"]', "0 9 * * 1-5");
    await settle();
    expect(mocks.previewJob.mock.calls.length).toBe(before + 1);
    expect(problem()).toBeUndefined();
    await save();
    expect(mocks.saveJob).toHaveBeenCalledWith(expect.objectContaining({ repeatTp: "CRON", cronExpr: "0 9 * * 1-5" }));
  });

  it("저장이 거절되면 서버 문구를 보이고 창을 닫지 않는다", async () => {
    mocks.saveJob.mockRejectedValue(new Error("AI 예약은 한 사람이 5개까지 등록할 수 있습니다"));
    await open();
    await settle();
    await save();
    expect(mocks.showMessage).toHaveBeenCalledWith(expect.objectContaining({ alertType: "error", message: expect.stringContaining("5개까지") }));
    expect(onClose).not.toHaveBeenCalled();
  });

  it("AI 가 구성하는 보고서 — 요청만 적고 저장하면 구성한 뒤 저장하고, 프롬프트를 고치면 다시 구성한다", async () => {
    mocks.listReports.mockResolvedValue([{ rptId: "AI_DOC", rptNm: "AI가 구성하는 보고서", rptDesc: "", denyReason: "", ownerOnly: true, users: [] }]);
    mocks.draftDoc.mockResolvedValue({ title: "진행현황", prompt: "- 목적: 진행", planJson: "{}", outline: ["요약: 핵심 수치"], tables: ["기존 컬럼"], fixedDates: [] });
    const state = () => host.querySelector('[data-testid="ai-job-doc-state"]')?.textContent;
    await open();
    await settle();
    expect(problem()).toContain("요청을 입력하세요");
    await type('textarea[aria-label="요청"]', "진행현황을 정리해줘");
    await settle();
    expect(problem()).toBeUndefined();
    expect(mocks.previewJob).not.toHaveBeenCalled();
    await act(async () => [...host.querySelectorAll("button")].find((b) => b.textContent === "AI로 구성")?.click());
    expect(host.querySelector('[data-testid="ai-job-doc-outline"]')?.textContent).toBe("요약: 핵심 수치");
    expect(host.querySelector<HTMLTextAreaElement>('textarea[aria-label="기본 프롬프트"]')?.value).toBe("- 목적: 진행");
    expect(state()).toContain("기존 컬럼");
    await type('textarea[aria-label="추가 프롬프트"]', "보류 목록도 넣어줘");
    expect(state()).toContain("다시 구성합니다");
    await save();
    expect(mocks.draftDoc).toHaveBeenLastCalledWith(
      expect.objectContaining({ repeatTp: "ONCE", doc: expect.objectContaining({ request: "진행현황을 정리해줘", prompt: "- 목적: 진행", extra: "보류 목록도 넣어줘" }) }),
      expect.anything(),
    );
    expect(mocks.draftDoc).toHaveBeenCalledTimes(2);
    expect(mocks.saveJob.mock.calls[0][0]).toMatchObject({ rptId: "AI_DOC", doc: { extra: "보류 목록도 넣어줘", planJson: "{}", stale: false } });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("구성에 실패하면 안내하고 저장하지 않는다", async () => {
    mocks.getJob.mockResolvedValue({
      jobId: "a", jobNm: "", rptId: "AI_DOC", repeatTp: "CRON", days: [], dayOfMonth: "1", runDate: "", time: "07:00", cronExpr: "0 7 * * *", keepForm: true, receivers: [], ver: 1,
      doc: { request: "진행현황", prompt: "", extra: "", planJson: "", stale: false, outline: [], tables: [], fixedDates: [] },
    });
    mocks.listReports.mockResolvedValue([{ rptId: "AI_DOC", rptNm: "AI가 구성하는 보고서", rptDesc: "", denyReason: "", ownerOnly: true, users: [] }]);
    mocks.draftDoc.mockRejectedValue(new Error("요청에 맞는 자료를 찾지 못했습니다"));
    await open("a");
    await save();
    expect(mocks.showMessage).toHaveBeenCalledWith(expect.objectContaining({ alertType: "error", message: expect.stringContaining("자료를 찾지 못했습니다") }));
    expect(mocks.saveJob).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  const ORIGIN = {
    jobNm: "11월 현황", kept: true, repeats: false,
    doc: { request: "11월 현황", prompt: "- 기간: 11월", extra: "", planJson: '{"v":1}', stale: false, outline: ["요약"], tables: ["실적"], fixedDates: ["2026-11-01"] },
  };
  const keep = () => host.querySelector<HTMLInputElement>('input[aria-label="양식 고정"]');
  const fixed = () => host.querySelector('[data-testid="ai-job-fixed"]')?.textContent;

  it("결과에서 열면 AI 를 부르지 않고 같은 구성으로 저장한다. 정해진 날짜로 조회하면 알린다. 받는 사람은 묻지 않는다", async () => {
    mocks.listReports.mockResolvedValue(AI_REPORT);
    await open("", { initial: repeatForm(ORIGIN) });
    await settle();
    expect(host.querySelector<HTMLSelectElement>('select[aria-label="반복"]')?.value).toBe("CRON");
    expect(host.textContent).not.toContain("받는 사람");
    expect(fixed()).toContain("2026-11-01");
    expect(keep()?.checked).toBe(true);
    await save();
    expect(mocks.draftDoc).not.toHaveBeenCalled();
    expect(mocks.saveJob.mock.calls[0][0]).toMatchObject({ jobId: "", jobNm: "11월 현황", repeatTp: "CRON", cronExpr: "0 7 * * *", doc: { planJson: '{"v":1}' } });
  });

  it("양식 고정은 반복일 때만 있고, 다시 구성할 때 그 값을 함께 넘긴다", async () => {
    mocks.listReports.mockResolvedValue(AI_REPORT);
    mocks.draftDoc.mockResolvedValue({ title: "지난달 현황", prompt: "- 기간: 지난달", planJson: '{"v":2}', outline: ["요약"], tables: ["실적"], fixedDates: [] });
    await open("", { initial: repeatForm(ORIGIN) });
    await press("다시 구성");
    expect(mocks.draftDoc.mock.calls[0][0]).toMatchObject({ keepForm: true, repeatTp: "CRON", doc: { planJson: '{"v":1}' } });
    expect(fixed()).toBeUndefined();
    await act(async () => keep()?.click());
    await press("다시 구성");
    expect(mocks.draftDoc.mock.calls[1][0]).toMatchObject({ keepForm: false, doc: { planJson: '{"v":2}' } });
    await pick("반복", "ONCE");
    expect(keep()).toBeNull();
  });
});
