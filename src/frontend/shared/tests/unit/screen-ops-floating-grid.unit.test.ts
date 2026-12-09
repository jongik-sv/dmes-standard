/** @vitest-environment happy-dom */

// 화면이 띄운 떠 있는 창(FloatingPanel) 안 목록도 도우미가 화면 목록처럼 본다 — 설정 메뉴 엑셀 내려받기를 할 수 있다.
// 창을 여닫는 단추는 「… 닫기」 를 도우미가 누르지 않는다(2026-12-09 로그 뷰어 「서비스 목록 닫기 (29건)」 을 누른 일).
import { act, createElement, useState, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MantineProvider } from "@mantine/core";
import { Button } from "../../src/components/form/Button";
import { AgDataGrid } from "../../src/components/grid/AgDataGrid";
import { FloatingPanel } from "../../src/components/floating-panel";
import { TabPageContext } from "../../src/portal-shell/tab-page-context";
import { createScreenSession, screenOpsStore } from "../../src/screen-ops";

// 파일을 실제로 쓰지 않는다 — 내려받기를 불렀는지만 본다.
const { exportToExcel } = vi.hoisted(() => ({ exportToExcel: vi.fn() }));
vi.mock("../../src/utils/libExcel", async (orig) => ({ ...(await orig<typeof import("../../src/utils/libExcel")>()), exportToExcel }));

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const TAB = { pageId: "anl:logViewer", serviceId: "", tabId: "t-float" };
const h = createElement;
let container: HTMLDivElement;
let root: Root;

const settle = (ms = 60) =>
  act(async () => {
    await new Promise((r) => setTimeout(r, ms));
  });

async function render(node: ReactNode) {
  await act(async () => {
    root.render(h(MantineProvider, null, h(TabPageContext.Provider, { value: TAB }, node)));
  });
  await settle();
}

const session = () => createScreenSession(() => screenOpsStore.get("t-float"), {});

beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

const ROWS = [
  { id: "a", serviceName: "jobDispatch", action: "run" },
  { id: "b", serviceName: "aiPanel", action: "step" },
];

/** 로그 뷰어처럼 — 옆 막대의 [서비스 목록 보기/닫기 (N건)] 단추와 떠 있는 창 안 서비스 목록(제목 없는 AgDataGrid). */
function Screen() {
  const [open, setOpen] = useState(true);
  return h(
    "div",
    null,
    h(Button, { onClick: () => setOpen((v) => !v) }, `서비스 목록 ${open ? "닫기" : "보기"} (${ROWS.length}건)`),
    h(
      FloatingPanel,
      { title: "서비스 목록", open, onClose: () => setOpen(false) } as never,
      h(AgDataGrid, {
        columns: [
          { key: "serviceName", header: "서비스명" },
          { key: "action", header: "Action" },
        ],
        data: ROWS,
        rowKey: "id",
        height: "auto",
        ariaLabel: "서비스 목록",
      } as never),
    ),
  );
}

describe("떠 있는 창(FloatingPanel) 안 목록", () => {
  it("도우미에게 보이고 창 제목이 자리·제목이 되며 설정 메뉴에 excel 이 있다", async () => {
    await render(h(Screen));
    const d = session().describe();
    const grid = d?.grids.find((g) => g.place === "서비스 목록");
    expect(grid).toBeTruthy();
    expect(grid?.title).toBe("서비스 목록");
    expect(grid?.rowCount).toBe(2);
    expect(grid?.menu?.items).toContain("excel");
  });

  it("gridMenu(excel) 은 그 목록의 엑셀 내려받기를 부른다", async () => {
    exportToExcel.mockClear();
    await render(h(Screen));
    const s = session();
    const grid = s.describe()?.grids.find((g) => g.place === "서비스 목록");
    const out = await act(async () => s.gridMenu(grid?.gridId, "excel"));
    expect(out.rowCount).toBe(2);
    expect(exportToExcel).toHaveBeenCalledTimes(1);
  });

  it("「서비스 목록 닫기 (2건)」 은 도우미 단추 목록에 없다 — 「… 보기」 는 확인 뒤 누른다", async () => {
    await render(h(Screen));
    expect(session().buttons().map((b) => b.label)).not.toContain("서비스 목록 닫기 (2건)");
    expect(() => session().findButton("서비스 목록 닫기 (2건)")).toThrow();
    // 사람이 닫으면 「보기」 가 보인다 — 여는 단추는 사람이 말하면 확인 뒤 누를 수 있다.
    await act(async () => {
      [...document.querySelectorAll("button")].find((b) => b.textContent?.includes("서비스 목록 닫기"))?.click();
    });
    await settle();
    const open = session().buttons().find((b) => b.label === "서비스 목록 보기 (2건)");
    expect(open?.kind).toBe("confirm");
  });
});
