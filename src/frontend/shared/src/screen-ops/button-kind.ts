import words from "./button-words.json";
import { isNewButtonLabel } from "./useScreenActions";

/** AI 가 단추를 누르는 방식 — 바로 / 채팅창 확인 뒤 / 금지. */
export type AiPress = "direct" | "confirm" | "never";

/**
 * 단추 종류를 정한다. 순서: 화면이 정한 aiPress → 새로 쓰기 단추 → 바로 누르는 action → 바로 누르는 이름 → 확인.
 * 이름은 똑같을 때만 맞춘다(「승인 취소」는 「취소」로 끝나도 확인). 모르는 이름은 확인(안전 쪽).
 */
export function buttonKind(label: string, opts: { action?: string; aiPress?: AiPress; siblings?: readonly string[] } = {}): AiPress {
  if (opts.aiPress) return opts.aiPress;
  if (isNewButtonLabel(label, opts.siblings)) return "direct";
  if (opts.action && words.directActions.includes(opts.action)) return "direct";
  const name = label.replace(/\s+/g, " ").replace(/^\+ ?/, "").trim();
  return words.direct.includes(name) ? "direct" : "confirm";
}
