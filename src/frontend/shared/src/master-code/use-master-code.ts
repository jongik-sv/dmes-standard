"use client";

/**
 * MDM 마스터 코드 항목 조회 훅 — 조회 칸·입력 칸 선택지와 표 열의 코드 → 이름 표시가 함께 쓴다.
 *
 * - 조회: `apiLovMaster(module, code, group?)` → `GET /api/{module}/lov/master/{code}[/{group}]`.
 *   응답은 REST 봉투 `{ data: [{ value, displayValue, alterName?, attrs? }] }`. `attrs` 는 MDM 항목의 값이 있는 속성 칸
 *   (`{ ATTR01: "danger" }`)이다(2026-12-15). 선택지에는 값이 있을 때만 `alterName`·`attrs` 를 싣고, `attrOf(값, "ATTR01")` 로 읽는다.
 * - 보관: (module, code, group) 마다 모듈 수준에서 약속 하나를 둔다. 같은 키를 동시에 부르면 그 약속을 함께 본다.
 * - 시간 상한 `MASTER_CODE_TIMEOUT_MS`(8초). 실패·시간 초과·빈 결과는 보관하지 않아 다음 마운트에서 다시 조회한다
 *   (시드 전에 한 번 비어 돌아온 결과가 화면을 닫을 때까지 「없음」 으로 굳는 일을 막는다).
 * - 실패해도 던지지 않고 빈 목록을 돌려준다(코드는 부가 정보 — 화면을 멈추지 않는다).
 * - 조회 결과가 비어 있는 동안(조회 중·실패·빈 결과)은 화면이 준 `fallback` 이름을 쓴다.
 *
 * 바탕: m-mcm `widget-types/_query/use-code-options.ts`(그룹 단위 약속 보관·8초 상한·빈 결과 미보관)를 모듈·그룹까지 넓혔다.
 */
import { useCallback, useEffect, useMemo, useState } from "react";

import { apiLovMaster } from "../http";

/** 선택지 한 건 — `Select`·`ComboBox` 의 `data` 에 그대로 넣는다. */
export interface MasterCodeOption {
  value: string;
  label: string;
  /** 다른 이름(영문 이름 등). 조회 결과에 값이 있을 때만 있다. */
  alterName?: string;
  /** 속성 칸 이름(`ATTR01`~`ATTR10`) → 값. 조회 결과에 값이 있는 칸이 있을 때만 있다. */
  attrs?: Readonly<Record<string, string>>;
}

/** 조회가 비었을 때 쓸 이름 — `{ 코드: 이름 }` 표 또는 선택지 배열. 모듈 상수로 둔다. */
export type MasterCodeFallback = Readonly<Record<string, string>> | readonly MasterCodeOption[];

/** 응답이 이 시간 안에 오지 않으면 포기하고 다음 마운트에서 다시 조회한다. */
export const MASTER_CODE_TIMEOUT_MS = 8000;

/** REST ApiResponse 봉투({success, data, …}) — data 가 Lov[{value, displayValue, alterName?, attrs?}] 행. */
interface LovRow {
  value: string;
  displayValue: string;
  alterName?: string | null;
  attrs?: Record<string, unknown> | null;
}
interface LovResponse {
  data?: LovRow[] | null;
}

/** 행 → 선택지. 다른 이름·속성은 값이 있을 때만 싣는다(옛 모양 `{ value, label }` 그대로 두려고). */
function toOption(d: LovRow): MasterCodeOption {
  const o: MasterCodeOption = { value: d.value, label: d.displayValue || d.value };
  if (typeof d.alterName === "string" && d.alterName.trim()) o.alterName = d.alterName;
  if (d.attrs && typeof d.attrs === "object") {
    const attrs: Record<string, string> = {};
    for (const [k, v] of Object.entries(d.attrs)) if (typeof v === "string" && v.trim()) attrs[k] = v;
    if (Object.keys(attrs).length > 0) o.attrs = attrs;
  }
  return o;
}

const NO_OPTIONS: MasterCodeOption[] = [];
const NO_LABELS: Record<string, string> = {};
const fetching = new Map<string, Promise<MasterCodeOption[]>>();

/** group 이 없을 때와 빈 문자열일 때를 같은 키로 본다(apiLovMaster 도 둘을 같게 부른다). */
function cacheKey(module: string, code: string, group?: string): string {
  return `${module}\u0000${code}\u0000${group ?? ""}`;
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("master code lookup timeout")), ms);
    p.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e) => {
        clearTimeout(timer);
        reject(e);
      }
    );
  });
}

/**
 * 마스터 코드 항목을 선택지로 받는다(훅 밖에서 쓸 때). 실패·시간 초과는 빈 배열로 끝난다.
 * 성공한 비지 않은 결과만 보관한다.
 */
export function fetchMasterCode(module: string, code: string, group?: string): Promise<MasterCodeOption[]> {
  const key = cacheKey(module, code, group);
  const current = fetching.get(key);
  if (current) return current;
  const mine: Promise<MasterCodeOption[]> = withTimeout(apiLovMaster<LovResponse>(module, code, group || undefined), MASTER_CODE_TIMEOUT_MS)
    .then((res) => {
      const rows = (res?.data ?? []).filter((d) => d && d.value).map(toOption);
      // 빈 결과는 보관하지 않는다 — 다음 마운트에서 다시 조회한다.
      if (rows.length === 0 && fetching.get(key) === mine) fetching.delete(key);
      return rows;
    })
    .catch(() => {
      // 실패·시간 초과는 보관하지 않는다 — 일시 오류에서 스스로 회복한다.
      if (fetching.get(key) === mine) fetching.delete(key);
      return [] as MasterCodeOption[];
    });
  fetching.set(key, mine);
  return mine;
}

/** 시험용 — 보관한 조회를 모두 비운다. */
export function resetMasterCodeCache(): void {
  fetching.clear();
}

/** 선택지 → `{ 코드: 이름 }` 표. */
export function masterCodeLabels(options: readonly MasterCodeOption[]): Record<string, string> {
  const m: Record<string, string> = {};
  for (const o of options) m[o.value] = o.label;
  return m;
}

/** 선택지 → `{ 코드: { 속성 칸: 값 } }` 표. 속성이 없는 코드는 싣지 않는다. */
function masterCodeAttrs(options: readonly MasterCodeOption[]): Record<string, Readonly<Record<string, string>>> {
  const m: Record<string, Readonly<Record<string, string>>> = {};
  for (const o of options) if (o.attrs) m[o.value] = o.attrs;
  return m;
}

function normalizeFallback(fallback: MasterCodeFallback | undefined): MasterCodeOption[] {
  if (!fallback) return NO_OPTIONS;
  if (Array.isArray(fallback)) return (fallback as readonly MasterCodeOption[]).filter((o) => o && o.value).map((o) => ({ value: o.value, label: o.label || o.value }));
  return Object.entries(fallback as Readonly<Record<string, string>>)
    .filter(([v]) => v)
    .map(([value, label]) => ({ value, label: label || value }));
}

export interface UseMasterCodeOptions {
  /** 코드 묶음(그룹). 주면 `/lov/master/{code}/{group}` 을 부른다. */
  group?: string;
  /** 조회 중·실패·빈 결과일 때 쓸 이름. 조회가 비지 않으면 조회 결과가 이긴다. 모듈 상수로 둔다. */
  fallback?: MasterCodeFallback;
}

export interface MasterCodeState {
  /** 선택지. 조회 결과가 있으면 그것, 없으면 fallback(없으면 빈 배열). 같은 결과면 같은 참조. */
  options: MasterCodeOption[];
  /** `{ 코드: 이름 }` — fallback 위에 조회 결과를 덮는다. */
  labels: Record<string, string>;
  /** 코드 → 이름. 모르는 코드는 코드 그대로, 빈 값은 빈 문자열. */
  labelOf: (value: string | null | undefined) => string;
  /**
   * 코드의 속성 값(예: `attrOf("URGENT", "ATTR01")` → `"danger"`). 조회 결과에만 있다 — 조회 중·실패·빈 결과(fallback)·모르는 코드·빈 칸은
   * `undefined`. 화면은 `undefined` 일 때 쓸 값을 직접 정한다.
   */
  attrOf: (value: string | null | undefined, attr: string) => string | undefined;
  /** 조회가 아직 끝나지 않았다(code 가 비면 false). */
  loading: boolean;
  /** 조회 결과가 비어 fallback 을 보여 주고 있다. */
  fromFallback: boolean;
}

/**
 * 마스터 코드 선택지·이름 표. 첫 그림에는 fallback(없으면 빈 값), 조회가 끝나면 채워진다.
 * code 가 비면 조회하지 않는다.
 */
export function useMasterCode(module: string, code: string | null | undefined, opts?: UseMasterCodeOptions): MasterCodeState {
  const group = opts?.group;
  const key = code ? cacheKey(module, code, group) : "";
  const [loaded, setLoaded] = useState<{ key: string; options: MasterCodeOption[] } | null>(null);

  useEffect(() => {
    if (!code) return;
    let alive = true;
    const k = cacheKey(module, code, group);
    void fetchMasterCode(module, code, group).then((o) => {
      if (alive) setLoaded({ key: k, options: o });
    });
    return () => {
      alive = false;
    };
  }, [module, code, group]);

  // fallback 은 화면이 렌더마다 새 객체로 줄 수 있다 — 내용 문자열로 고정해 선택지·이름 표 참조를 지킨다.
  const fallbackSig = opts?.fallback ? JSON.stringify(normalizeFallback(opts.fallback)) : "";
  const fallbackOptions = useMemo<MasterCodeOption[]>(() => (fallbackSig ? (JSON.parse(fallbackSig) as MasterCodeOption[]) : NO_OPTIONS), [fallbackSig]);

  const fetched = key !== "" && loaded?.key === key ? loaded.options : NO_OPTIONS;
  const fromFallback = fetched.length === 0 && fallbackOptions.length > 0;
  const options = fetched.length > 0 ? fetched : fallbackOptions;

  const labels = useMemo<Record<string, string>>(() => {
    if (fetched.length === 0 && fallbackOptions.length === 0) return NO_LABELS;
    return { ...masterCodeLabels(fallbackOptions), ...masterCodeLabels(fetched) };
  }, [fetched, fallbackOptions]);

  const labelOf = useCallback((value: string | null | undefined) => (value ? (labels[value] ?? value) : ""), [labels]);

  const attrs = useMemo(() => masterCodeAttrs(fetched), [fetched]);
  const attrOf = useCallback(
    (value: string | null | undefined, attr: string) => (value ? attrs[value]?.[attr] : undefined),
    [attrs],
  );

  const loading = key !== "" && loaded?.key !== key;
  return useMemo(
    () => ({ options, labels, labelOf, attrOf, loading, fromFallback }),
    [options, labels, labelOf, attrOf, loading, fromFallback],
  );
}
