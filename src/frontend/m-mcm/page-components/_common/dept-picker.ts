/**
 * 부서 고르기 공용 도우미 — 부서 원장은 MDM 마루 코드 DEPT 다(2026-12-14, 옛 TB_MCM_DEPT_INFO 대체).
 * 팝업 그리기는 DeptPicker.tsx, 이 파일은 계산과 마스터코드 조회만 맡는다.
 * @dk-oasis/shared 를 런타임 import 하지 않는다(m-mcm vitest 가 shared dist 없이 시험한다).
 */
import { createJsonApiClient } from "@/lib/http/json-api-client";

/** 부서 한 건. */
export interface DeptOption {
  deptCd: string;
  deptNm: string;
}

/** 검색어로 부서 목록을 받는 함수 — 화면마다 자기 화면 action 을 붙인다(권한이 그 화면 OBJECT 로 판정된다). */
export type DeptSearchFn = (keyword: string) => Promise<DeptOption[]>;

/** 팝업 한 페이지 — 서버가 목록 전체(또는 상한 건수)를 주므로 페이지 나누기는 화면에서 자른다. */
export function pageDeptRows(
  depts: readonly DeptOption[],
  page: number,
  size: number
): { rows: { code: string; name: string }[]; totalElements: number } {
  const step = Math.max(1, size);
  const start = Math.max(0, page) * step;
  return {
    rows: depts.slice(start, start + step).map((d) => ({ code: d.deptCd, name: d.deptNm })),
    totalElements: depts.length,
  };
}

/** 코드 앞부분 또는 이름 포함(대소문자 무시) — 사용자 관리 부서 팝업(searchDeptLov)과 같은 규칙. 비면 전체. */
export function filterDepts(depts: readonly DeptOption[], keyword: string): DeptOption[] {
  const kw = keyword.trim().toUpperCase();
  if (!kw) return [...depts];
  return depts.filter((d) => d.deptCd.toUpperCase().startsWith(kw) || d.deptNm.toUpperCase().includes(kw));
}

interface LovEnvelope {
  data?: { value?: unknown; displayValue?: unknown }[] | null;
}

/** 마스터코드 콤보 응답(`{ data: [{ value, displayValue }] }`)을 부서 목록으로. 코드가 빈 줄은 뺀다. */
export function toDeptOptions(res: unknown): DeptOption[] {
  const rows = (res as LovEnvelope | null)?.data ?? [];
  return rows
    .filter((r) => r?.value != null && String(r.value) !== "")
    .map((r) => ({ deptCd: String(r.value), deptNm: r.displayValue == null ? "" : String(r.displayValue) }));
}

const api = createJsonApiClient();

/**
 * 부서 찾기 — MDM 마스터코드 콤보(`GET /api/mcm/lov/master/DEPT`, 로그인만 되면 호출)로 전체를 받아 검색어로 거른다.
 * 화면 action 이 따로 없는 화면(화면 사용 통계)이 쓴다.
 */
export const searchMasterDepts: DeptSearchFn = async (keyword) =>
  filterDepts(toDeptOptions(await api.request<unknown>("/api/mcm/lov/master/DEPT", { method: "GET" })), keyword);
