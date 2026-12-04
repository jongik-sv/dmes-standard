/** 막는 대화 상자 글에 싣는 본문 글자 수. */
const TEXT_MAX = 200;

const clean = (s: string | null | undefined): string => (s ?? "").replace(/\s+/g, " ").trim();

/** 창 제목 — aria-labelledby 가 가리키는 글, 없으면 Mantine 제목. */
function dialogTitle(d: Element): string {
  const ids = d.getAttribute("aria-labelledby");
  const byId = ids ? clean(ids.split(/\s+/).map((id) => document.getElementById(id)?.textContent ?? "").join(" ")) : "";
  return byId || clean(d.querySelector(".mantine-Modal-title")?.textContent);
}

/** 창 본문 글 — 바닥 단추 줄·도구 막대는 뺀다. 공통 Modal 이 아니면 창 글 전체. */
function dialogBody(d: Element): string {
  const body = d.querySelector(".cm-modal-body");
  if (!body) return clean(d.textContent);
  return clean([...body.children].filter((c) => !c.matches(".cm-modal-footer, .cm-modal-toolbar")).map((c) => c.textContent).join(" "));
}

/**
 * 업무 화면 위에 모달이 떠 있으면 그 창 밖은 만지지 않는다 — 사람도 그때는 창 밖을 만질 수 없다. `dialogs` 는 열려 있어도 되는 창 수.
 * AI 가 읽고 다음 일을 고르게 맨 위 창의 제목·글을 싣는다. 창의 단추(오류 창 [확인] 등)가 목록에 있으면 AI 가 눌러 닫거나 이어서 한다.
 */
export function blockedReason(dialogs = 0): string | null {
  const open = [...document.querySelectorAll('[aria-modal="true"]')].filter((el) => el.getClientRects().length > 0);
  if (open.length <= dialogs) return null;
  const top = open[open.length - 1];
  const title = dialogTitle(top);
  const text = dialogBody(top).slice(0, TEXT_MAX);
  return [
    `화면에 대화 상자${title ? ` 「${title}」` : ""}가 열려 있어 그 창 밖은 조작할 수 없습니다.`,
    text ? `창 글: ${text}` : "",
    "buttons() 에 그 창의 단추가 있으면 press 로 닫거나 이어서 하고, 없으면 사용자에게 창을 닫아 달라고 안내하세요.",
  ]
    .filter(Boolean)
    .join(" ");
}
