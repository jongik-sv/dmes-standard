import { useCallback, useRef, useState } from "react";
import { editCell, type EditRow } from "./grid-state";

/**
 * 코드 그리드 행 상태.
 *
 * <p>칸 편집이 한 틱에 여러 번 와도(AI·프로그램이 칸 여러 개를 한꺼번에 넣을 때) 앞 편집이 사라지지 않게 한다.
 * 옛 코드는 렌더 때 잡은 `rows` 로 다음 값을 만들어서 마지막 칸만 남았다. 여기서는 ref 에 쌓인 최신 행에
 * 편집을 얹고, 그 결과를 state 에 넣는다.
 */
export function useEditRows() {
  const [rows, setRowsState] = useState<EditRow[]>([]);
  const latest = useRef<EditRow[]>(rows);

  const setRows = useCallback((next: EditRow[] | ((rs: EditRow[]) => EditRow[])) => {
    const value = typeof next === "function" ? next(latest.current) : next;
    latest.current = value;
    setRowsState(value);
  }, []);

  /** 칸 하나를 고치고 새 행 목록을 돌려준다(검증 호출이 이 값을 쓴다). */
  const editCellNow = useCallback((key: string, field: string, value: unknown): EditRow[] => {
    const next = editCell(latest.current, key, field, value);
    latest.current = next;
    setRowsState(next);
    return next;
  }, []);

  return { rows, setRows, editCellNow };
}
