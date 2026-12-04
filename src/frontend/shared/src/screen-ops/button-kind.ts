import words from "./button-words.json";

/** 새로 쓰기를 시작하는 단추 이름인가 — 「신규」「추가」「행추가」「새 …」「… 추가」「… 등록」. 「등록」은 저장일 수 있어 같은 자리에 「저장」이 따로 있을 때만 친다. 「새 버전」은 누르면 바로 만들어져 뺀다. */
export function isNewButtonLabel(label: string, siblings: readonly string[] = []): boolean {
  const t = label.replace(/\s+/g, " ").replace(/^\+ ?/, "").trim();
  if (t === "등록") return siblings.some((s) => s.trim() === "저장");
  return !/버전/.test(t) && /^(신규|새 .+|.*추가|.+ (등록|추가))$/.test(t);
}

/** AI 가 단추를 누르는 방식 — 바로 / 채팅창 확인 뒤 / 금지. */
export type AiPress = "direct" | "confirm" | "never";

/** 단추가 놓인 곳 — 화면·목록 머리(header) 또는 본문·대화 상자·그리드 칸(body). */
export type ButtonSource = "header" | "body";

/**
 * 단추 종류를 정한다. 순서: 화면이 정한 aiPress → 새로 쓰기 단추 → 바로 누르는 action → 바로 누르는 이름 → 확인.
 * 이름은 똑같을 때만 맞춘다(「승인 취소」는 「취소」로 끝나도 확인). 모르는 이름은 확인(안전 쪽).
 * 본문 단추는 새로 쓰기 이름(신규·추가·… 등록)으로 바로 누르지 않는다 — 대화 상자의 [추가]는 저장일 수 있다.
 */
export function buttonKind(
  label: string,
  opts: { action?: string; aiPress?: AiPress; siblings?: readonly string[]; source?: ButtonSource } = {},
): AiPress {
  if (opts.aiPress) return opts.aiPress;
  const body = opts.source === "body";
  if (!body && isNewButtonLabel(label, opts.siblings)) return "direct";
  if (opts.action && words.directActions.includes(opts.action)) return "direct";
  const name = label.replace(/\s+/g, " ").replace(/^\+ ?/, "").trim();
  if (body && words.newWords.includes(name)) return "confirm";
  return words.direct.includes(name) ? "direct" : "confirm";
}
