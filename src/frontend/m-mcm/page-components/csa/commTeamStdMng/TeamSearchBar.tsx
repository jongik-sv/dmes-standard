/**
 * 팀 목록 조회 칸. 입력 값은 이 컴포넌트가 갖는다 — 글자마다 화면 루트가 다시 그려지지 않게 한다(성능 가이드 §5).
 * 화면은 조회·초기화 때 ref 로 값을 읽고 쓴다.
 */
import { useImperativeHandle, useRef, useState, type Ref } from "react";
import { SearchArea, SearchField } from "@dk-oasis/shared/layout";
import type { TeamStFilter } from "./types";
import { EMPTY_FILTERS, type TeamFilters } from "./useTeamStd";

const ST_OPTIONS = [
  { value: "all", label: "전체" },
  { value: "todo", label: "할 일 있음" },
  { value: "nobase", label: "팀 표준 없음" },
  { value: "dup", label: "겹치는 개인 소속 있음" },
  { value: "nomaster", label: "부서 기준 정보에 없음" },
];

export interface TeamSearchBarHandle {
  get: () => TeamFilters;
  set: (next: TeamFilters) => void;
}

export function TeamSearchBar({ ref, onSearch }: { ref: Ref<TeamSearchBarHandle>; onSearch: (filters: TeamFilters) => void }) {
  const [filters, setFilters] = useState<TeamFilters>(EMPTY_FILTERS);
  // 조회 기본값을 넣은 바로 뒤나 버튼 클릭에서도 최신 값을 읽도록, 값은 ref 를 먼저 고친다
  const latest = useRef(filters);
  const apply = (next: TeamFilters) => {
    latest.current = next;
    setFilters(next);
  };
  const setField = (key: keyof TeamFilters, value: string) => apply({ ...latest.current, [key]: value } as TeamFilters);
  useImperativeHandle(ref, () => ({ get: () => latest.current, set: apply }), []);

  return (
    <SearchArea onSearch={() => onSearch(latest.current)} autoSearch>
      <SearchField label="팀 코드" defaultKey="deptCd" value={filters.code} onChange={(v) => setField("code", v)} />
      <SearchField label="팀명" defaultKey="deptNm" value={filters.name} onChange={(v) => setField("name", v)} />
      <SearchField label="상태" defaultKey="st" type="select" options={ST_OPTIONS} value={filters.st} onChange={(v) => setField("st", v as TeamStFilter)} />
    </SearchArea>
  );
}
