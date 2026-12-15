/** @vitest-environment happy-dom */
/**
 * 공지 분류 훅 — 이름·배지 색을 MDM 마스터코드 NOTICE_CTG 에서 받는다. 배지 색은 「배지 색」(ATTR01) 속성,
 * 받지 못하거나 모르는 값이면 코드 기본 색(NOTICE_CATEGORY_TONE).
 */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mdmAttrs: Record<string, Record<string, string>> = {};
const calls: { code: string; attr?: string }[] = [];
vi.mock("@dk-oasis/shared/master-code", () => ({
  useMasterCode: (_module: string, code: string, opts?: { fallback?: Record<string, string> }) => {
    calls.push({ code });
    const fallback = opts?.fallback ?? {};
    return {
      options: Object.entries(fallback).map(([value, label]) => ({ value, label })),
      labelOf: (v: string | null | undefined) => (v ? (fallback[v] ?? v) : ""),
      attrOf: (v: string | null | undefined, attr: string) => {
        calls.push({ code: String(v), attr });
        return v ? mdmAttrs[v]?.[attr] : undefined;
      },
    };
  },
}));

import { useNoticeCategories, type NoticeCategories } from "../../../page-components/lsh/noticeMgmt/use-notice-categories";

let host: HTMLDivElement;
let root: Root;
let seen: NoticeCategories | null = null;

function Probe() {
  seen = useNoticeCategories();
  return null;
}

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  for (const k of Object.keys(mdmAttrs)) delete mdmAttrs[k];
  calls.length = 0;
  act(() => root.render(createElement(Probe)));
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe("useNoticeCategories 배지 색", () => {
  it("마스터코드 NOTICE_CTG 의 ATTR01 을 배지 색으로 읽는다", () => {
    mdmAttrs.NORMAL = { ATTR01: "warning" };
    mdmAttrs.NEWS = { ATTR01: "danger" };
    expect(seen!.toneOf("NORMAL")).toBe("warning");
    expect(seen!.toneOf("NEWS")).toBe("danger");
    expect(calls).toContainEqual({ code: "NOTICE_CTG" });
    expect(calls).toContainEqual({ code: "NORMAL", attr: "ATTR01" });
  });

  it("속성을 받지 못했거나 허용하지 않는 값이면 코드 기본 색이다", () => {
    expect(seen!.toneOf("URGENT")).toBe("danger");
    expect(seen!.toneOf("MAINT")).toBe("warning");
    expect(seen!.toneOf("NEWS")).toBe("neutral");
    mdmAttrs.URGENT = { ATTR01: "blue" };
    expect(seen!.toneOf("URGENT")).toBe("danger");
  });
});
