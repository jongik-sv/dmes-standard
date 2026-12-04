/**
 * domainRegPop(새 도메인 팝업)의 OASIS 호출 래퍼(D-168).
 * `POST /api/mdm/oasis/domainRegPop/{search|reg}` — 봉투 해제 규칙은 columnMng 과 같다.
 */
import { callOasis } from "../columnMng/api";

/** 도메인 한 줄 — 종류·타입·길이·소수·단위는 부모에서 받은 유효 값이다. */
export interface RegDomainRow {
  domainId: number;
  domainName: string | null;
  stdName: string;
  parentDomainId: number | null;
  domainKind: string | null;
  dataType: "BOOLEAN" | "NUMBER" | "STRING" | "DATE";
  length: number | null;
  scale: number | null;
  unitCode: string | null;
}

export interface SimilarDomainRow extends RegDomainRow {
  reason: "SAME_STD" | "SAME_NAME" | "STD_TAIL" | "NAME_PARTIAL";
}

export interface DomainSearchResult {
  similar: SimilarDomainRow[];
  parent: RegDomainRow | null;
}

export interface DomainRegParams {
  domainName: string;
  stdName: string;
  parentDomainId: number | null;
  domainKind: string;
  dataType: string;
  length: number | null;
  scale: number | null;
  unitCode: string | null;
  stdRule: string | null;
  description: string | null;
}

export function searchSimilarDomains(domainName: string, stdName: string): Promise<DomainSearchResult> {
  return callOasis<DomainSearchResult>("domainRegPop", "search", {
    domainName: domainName.trim() === "" ? null : domainName.trim(),
    stdName: stdName.trim() === "" ? null : stdName.trim(),
  });
}

export async function regDomain(params: DomainRegParams): Promise<RegDomainRow> {
  const result = await callOasis<{ domain: RegDomainRow }>("domainRegPop", "reg", { ...params });
  return result.domain;
}
