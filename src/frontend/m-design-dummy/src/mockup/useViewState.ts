import { useEffect, useState } from "react";
import { normalizeState, type ViewState } from "./spec";

export type View = "host" | "customer" | "shot";

/**
 * 자기 view 의 상태만 받는다. state: undefined=아직 모름, null=파일 없음.
 * broken=true 면 파일을 읽지 못해 직전 화면을 그대로 보이는 중.
 */
export function useViewState(view: View) {
  const [result, setResult] = useState<{ state: ViewState | null | undefined; broken: boolean }>({
    state: undefined,
    broken: false,
  });

  useEffect(() => {
    const hot = import.meta.hot;
    if (!hot) return;
    const request = () => hot.send("mockup:get", { view });
    const receive = (data: { view: View; state?: unknown; error?: boolean }) => {
      if (data.view !== view) return;
      const next = data.error ? undefined : data.state === null ? null : (normalizeState(data.state) ?? undefined);
      setResult((prev) =>
        next === undefined ? { state: prev.state, broken: true } : { state: next, broken: false },
      );
    };
    hot.on("mockup:state", receive);
    hot.on("mockup:changed", request);
    hot.on("vite:ws:connect", request);
    request();
    return () => {
      hot.off("mockup:state", receive);
      hot.off("mockup:changed", request);
      hot.off("vite:ws:connect", request);
    };
  }, [view]);

  return result;
}
