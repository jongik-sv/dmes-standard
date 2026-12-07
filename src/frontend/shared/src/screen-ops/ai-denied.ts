/** AI 권한이 없어 도우미가 누르지 않는 단추(D48, disabledBy 「AI 권한」)를 고르면 던지는 글. 사람에게 직접 누르라고 안내한다. */
export const AI_DENIED_TEXT = "AI 권한이 없어 누를 수 없습니다. 직접 눌러 주세요.";

/** 단추 이름을 붙인 AI 권한 막힘 글 — 도우미가 확인 카드를 띄우지 않고 사용자에게 알리게 한다. */
export function aiDeniedText(name: string): string {
  return `단추 「${name}」: ${AI_DENIED_TEXT}(막힘: AI 권한) 확인 카드를 띄우지 말고 사용자에게 AI 권한이 없어 누르지 않았다고 알리세요.`;
}
