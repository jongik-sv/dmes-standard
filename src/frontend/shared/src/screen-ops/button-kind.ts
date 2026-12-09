import words from "./button-words.json";

const cleanLabel = (label: string) => label.replace(/\s+/g, " ").replace(/^\+ ?/, "").trim();

/**
 * 새로 쓰기를 시작하는 단추 이름인가 — newWords(「신규」「추가」「행추가」「행복사」)와 「새 …」「… 추가」「… 등록」.
 * 「등록」은 저장일 수 있어 같은 자리에 「저장」이 따로 있을 때만 친다. 「새 버전」은 누르면 바로 만들어져 뺀다.
 */
export function isNewButtonLabel(label: string, siblings: readonly string[] = []): boolean {
  const t = cleanLabel(label);
  if (t === "등록") return siblings.some((s) => s.trim() === "저장");
  if (words.newWords.includes(t)) return true;
  return !/버전/.test(t) && /^(신규|새 .+|.*추가|.+ (등록|추가))$/.test(t);
}

/** 글자·숫자 없이 기호뿐인 이름인가(◀·▶·+·× 등). 이런 이름은 사람이 카드에서 단추를 알아볼 수 없다. */
export function isSymbolOnly(label: string): boolean {
  const t = label.trim();
  return t !== "" && !/[\p{L}\p{N}]/u.test(t);
}

/** 고른 행을 본떠 새 행을 만드는 단추인가(「행복사」). 빈 행을 더하는 addRow 는 이 단추를 누르지 않는다. */
export function isCopyButtonLabel(label: string): boolean {
  return words.copyWords.includes(cleanLabel(label));
}

/**
 * 창·목록을 닫거나 숨기는 단추인가 — 「서비스 목록 닫기 (29건)」「위젯 숨기기」. 이름 앞에 무엇을 닫는지가 붙고 neverEndings 로 끝난다(뒤 「(N건)」 은 뗀다).
 * 한 낱말 「닫기」(대화 상자 닫기)는 아니다. 사람이 보던 창을 치우는 일이라 도우미가 누르지 않는다(2026-12-09, 로그 뷰어 서비스 목록을 닫은 일).
 * 모달 대화 상자 안 단추(inDialog)는 뺀다 — 그 창을 닫아야 뒤 화면으로 돌아가므로 이름대로 다룬다.
 */
export function isCloseViewLabel(label: string): boolean {
  const t = cleanLabel(label).replace(/\s*\([^)]*\)$/, "");
  const sp = t.lastIndexOf(" ");
  return sp > 0 && words.neverEndings.includes(t.slice(sp + 1));
}

/**
 * 보거나 내려받기만 하는 단추인가 — 「서비스 목록 보기 (15건)」「다운로드」「엑셀 내려받기」. directEndings 로 끝나거나 그 낱말 하나다(뒤 「(N건)」 은 뗀다).
 * 저장·서버 처리가 없어 확인 카드 없이 바로 누른다(2026-12-09 사용자: 할 때마다 묻는 건 의미 없다). 화면이 aiPress 로 막을 수 있다.
 */
export function isViewOnlyLabel(label: string): boolean {
  const t = cleanLabel(label).replace(/\s*\([^)]*\)$/, "");
  const last = t.slice(t.lastIndexOf(" ") + 1);
  return (words.directEndings ?? []).includes(last);
}

/** AI 가 단추를 누르는 방식 — 바로 / 채팅창 확인 뒤 / 금지. */
export type AiPress = "direct" | "confirm" | "never";

/** 단추가 놓인 곳 — 화면·목록 머리(header) 또는 본문·대화 상자·그리드 칸(body). */
export type ButtonSource = "header" | "body";

/**
 * 단추 종류를 정한다. 순서: 화면이 정한 aiPress → 창·목록 닫기(금지) → 보기·내려받기(바로) → 새로 쓰기 단추 → 바로 누르는 action → 바로 누르는 이름 → 확인.
 * 이름은 똑같을 때만 맞춘다(「승인 취소」는 「취소」로 끝나도 확인). 모르는 이름은 확인(안전 쪽).
 * 본문 단추(source body)는 읽기만 하는 이름(bodyDirect)만 바로 누른다. 적용·분해·추가처럼 화면마다 저장일 수 있는 이름은
 * 확인 뒤 누른다. 저장하지 않는 것이 확실하면 화면이 aiPress="direct" 를 준다.
 */
export function buttonKind(
  label: string,
  opts: { action?: string; aiPress?: AiPress; siblings?: readonly string[]; source?: ButtonSource; inDialog?: boolean } = {},
): AiPress {
  if (opts.aiPress) return opts.aiPress;
  if (!opts.inDialog && isCloseViewLabel(label)) return "never";
  if (isViewOnlyLabel(label)) return "direct";
  const name = cleanLabel(label);
  if (opts.source === "body") return words.bodyDirect.includes(name) ? "direct" : "confirm";
  if (isNewButtonLabel(label, opts.siblings)) return "direct";
  if (opts.action && words.directActions.includes(opts.action)) return "direct";
  return words.direct.includes(name) ? "direct" : "confirm";
}
