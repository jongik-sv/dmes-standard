/** @vitest-environment happy-dom */
/** 역할 그룹 칸의 팀 소속 표·팀 표준 줄(4단계). */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MantineProvider } from "@mantine/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createMockPermBenchApi } from "./bench.fixture";
import { GroupCol } from "./GroupCol";
import { indexBench } from "./model";
import { TeamStdCol } from "./TeamStdCol";
import { BenchContext } from "./parts";
import { overlayBench, parseChangesJson } from "./draft";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLDivElement;

beforeEach(() => {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  host.remove();
});

describe("역할 그룹 칸 — 팀 표준", () => {
  it("팀 그룹은 잠긴 체크 + 「팀」 칩, 겹치는 개인 소속은 「개인 소속 빼기」, 이전 팀은 「바로 끝내기」", async () => {
    const bench = indexBench(await createMockPermBenchApi().searchBench({}));
    const onToggle = vi.fn();
    const noop = () => {};
    await act(async () =>
      root!.render(
        createElement(
          MantineProvider,
          null,
          createElement(
            BenchContext.Provider,
            { value: { bench, base: bench, canLink: false, isSysadmin: false } },
            createElement(GroupCol, { userId: "u0007", groupId: null, canEdit: true, onSelect: noop, onToggleMember: onToggle, onPutRows: noop, onRevert: noop }),
          ),
        ),
      ),
    );
    const teams = host.querySelector('[data-testid="pb-teams"]')!;
    expect(teams.textContent).toContain("냉연생산팀");
    expect(teams.querySelector('[aria-label="냉연생산팀 이전 팀 바로 끝내기"]')).not.toBeNull();
    const box = host.querySelector<HTMLInputElement>('input[aria-label$="생산관리팀에 넣기"]')!;
    expect([box.checked, box.disabled]).toEqual([true, true]);
    expect(host.querySelectorAll(".pb-teamchip").length).toBe(3);
    const drop = host.querySelectorAll<HTMLButtonElement>('[aria-label$="개인 소속 빼기"]');
    expect(drop.length).toBe(1);
    await act(async () => drop[0].click());
    expect(onToggle).toHaveBeenCalledWith("RG_MDM_TEAM", false);
  });

  it("팀 모드: 체크하면 팀 표준을 바꾸고, 시스템 관리자 그룹은 넣을 수 없다", async () => {
    const bench = indexBench(await createMockPermBenchApi().searchBench({}));
    const onToggle = vi.fn();
    await act(async () =>
      root!.render(
        createElement(
          MantineProvider,
          null,
          createElement(
            BenchContext.Provider,
            { value: { bench, base: bench, canLink: false, isSysadmin: true } },
            createElement(TeamStdCol, { teamCd: "MDM1", canEdit: true, onToggle }),
          ),
        ),
      ),
    );
    const admin = host.querySelector<HTMLInputElement>('input[aria-label="기준정보팀 팀 표준에 관리자 그룹 넣기"]')!;
    expect(admin.disabled).toBe(true);
    await act(async () => host.querySelector<HTMLInputElement>('input[aria-label="기준정보팀 팀 표준에 품질 관리자 넣기"]')!.click());
    expect(onToggle).toHaveBeenCalledWith("MDM1", "RG_QC_LEAD", true);
  });

  it("서버 초안의 USER_TEAM 줄(팀 화면이 만든 것도)을 받아 팀 소속 표에 보인다", async () => {
    const base = indexBench(await createMockPermBenchApi().searchBench({}));
    const draft = parseChangesJson(
      JSON.stringify([{ tp: "USER_TEAM", key1: "UT_u0007_P", key2: null, op: "UPD", btnPerm: null, popupPerm: null, attrs: { endDate: "2000-01-01", periodRsn: "보안" } }]),
    );
    await act(async () =>
      root!.render(
        createElement(
          MantineProvider,
          null,
          createElement(
            BenchContext.Provider,
            { value: { bench: overlayBench(base, draft), base, canLink: false, isSysadmin: false } },
            createElement(GroupCol, { userId: "u0007", groupId: null, canEdit: true, onSelect: () => {}, onToggleMember: () => {}, onRevert: () => {} }),
          ),
        ),
      ),
    );
    expect(host.querySelector('[data-testid="pb-teams"]')!.textContent).toContain("초안: 바로 끝냄");
  });
});
