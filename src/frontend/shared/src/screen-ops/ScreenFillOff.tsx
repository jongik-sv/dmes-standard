"use client";

import { createContext, useContext, type Context, type ReactNode } from "react";

const GLOBAL_KEY = "__dkOasisScreenFillOffContext__";
interface GlobalCache {
  [GLOBAL_KEY]?: Context<boolean>;
}
const cache = globalThis as unknown as GlobalCache;

/** tsup entry 가 나뉘어도 하나가 되게 globalThis 에 둔다. */
const ScreenFillOffContext: Context<boolean> = cache[GLOBAL_KEY] ?? (cache[GLOBAL_KEY] = createContext(false));

/**
 * 이 안의 공통 입력 부품과 [신규] 단추는 AI 도우미에게 올리지 않는다(대화 상자처럼 포털로 그린 것도 포함).
 * 값을 바꾸면 바로 저장되는 화면, 사람이 확인했다는 표시, 다른 건을 여는 선택 칸에 쓴다.
 */
export function ScreenFillOff({ children }: { children?: ReactNode }) {
  return <ScreenFillOffContext.Provider value={true}>{children}</ScreenFillOffContext.Provider>;
}

export function useScreenFillOff(): boolean {
  return useContext(ScreenFillOffContext);
}
