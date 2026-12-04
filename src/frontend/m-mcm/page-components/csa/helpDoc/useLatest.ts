import { useCallback, useEffect, useState } from "react";

import { startLoad } from "./model";

type Load<T> = (signal: AbortSignal) => Promise<T>;

interface Settled<T> {
  load: Load<T>;
  retryNo: number;
  data: T | null;
  error: string | null;
}

export interface Latest<T> {
  /** 마지막으로 받은 값. 새로 받는 동안에는 앞의 값이 남는다. */
  data: T | null;
  loading: boolean;
  error: string | null;
  retry: () => void;
}

/** load 가 바뀔 때마다 다시 받는다. 앞 요청은 멈추고 늦게 온 응답은 버린다. load 는 안정 참조(useCallback)여야 한다. */
export function useLatest<T>(load: Load<T> | null): Latest<T> {
  const [retryNo, setRetryNo] = useState(0);
  const [settled, setSettled] = useState<Settled<T> | null>(null);
  // 부를 것이 없어지면 앞의 값도 버린다(다시 부를 때 옛 값이 잠깐 보이지 않게).
  if (load === null && settled !== null) setSettled(null);

  useEffect(() => {
    if (!load) return;
    return startLoad(
      load,
      (data) => setSettled({ load, retryNo, data, error: null }),
      (error) => setSettled({ load, retryNo, data: null, error }),
    );
  }, [load, retryNo]);

  const done = settled !== null && settled.load === load && settled.retryNo === retryNo;
  const retry = useCallback(() => setRetryNo((n) => n + 1), []);
  return { data: settled?.data ?? null, loading: load !== null && !done, error: done ? settled.error : null, retry };
}
