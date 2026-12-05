/** 저장 안 한 팀 표준 변경을 AI 확인 카드에 싣는다(#35). */
import { useMemo } from "react";
import { useFormScreenOps } from "@dk-oasis/shared/screen-ops";
import { changeCardKey, type CardLine } from "./model";

const noop = () => {};

/**
 * 변경 줄을 읽기 전용 입력 폼으로 화면 조작 등록소에 올린다 — AI 는 칸을 고칠 수 없고, 확인 카드가 이 줄을 싣는다.
 * 팀 표준 변경은 목록·폼이 아닌 화면 상태라 올리지 않으면 [저장] 카드에 바뀌는 그룹과 전원 적용 안내가 빠진다.
 * 대화 상자 폼은 title 을 대화 상자 제목과 같게 짓는다 — 그 안 단추의 카드가 같은 자리의 폼으로 싣는다.
 * 칸이 모두 읽기 전용이라 「그룹 고르기」·「사유」 같은 자동 폼을 밀어내지 않는다(shared store).
 */
export function useChangeCard(formId: string, title: string, lines: readonly CardLine[], dialog = false): void {
  const fields = useMemo(() => lines.map((l) => ({ key: l.key, label: l.label, readOnly: true })), [lines]);
  const values = useMemo(() => (lines.length > 0 ? Object.fromEntries(lines.map((l) => [l.key, l.value])) : null), [lines]);
  // 건 이름은 바뀌는 팀 코드다 — 카드에 「(건 DEPT_007)」 로 보인다(「(건 팀 1곳)」 은 깨진 글로 읽혔다, 13e W6).
  useFormScreenOps({ formId, title, fields, values, recordKey: changeCardKey(lines), dirty: false, dialog, onChange: noop });
}
