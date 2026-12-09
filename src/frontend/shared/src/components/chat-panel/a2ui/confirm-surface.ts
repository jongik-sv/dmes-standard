import type { A2uiComponent, A2uiSurface } from "./surface";

/** 확인 카드 단추의 action 이름. */
export const CONFIRM_YES = "confirm_yes";
export const CONFIRM_NO = "confirm_no";

/** 확인 카드에 그릴 것 — ChatPanelConfirm 의 onYes·onNo 를 뺀 것. */
export interface ConfirmSurfaceInput {
  text: string;
  /** 글 대신 보일 작은 화면(보이기만 함). */
  surface?: A2uiSurface;
  /** 글 아래 흐린 안내 한 줄. */
  note?: string;
}

/** 덧붙이는 부품 id 앞 글자 — 넘겨받은 화면의 id 와 겹치지 않게. */
const P = "cf_";

/**
 * 확인 카드를 작은 화면(A2UI)으로 만든다 — 다른 작은 화면과 같은 모양으로 그리기 위해서다(2026-12-09 사용자 요청).
 * 글이면 줄마다 Text(첫 줄은 제목 모양, 「AI 설명:」 줄은 흐린 글), 작은 화면이면 그 내용을 그대로 싣는다.
 * 끝에 안내 줄과 [아니요]·[계속] 단추를 붙인다 — 단추는 CONFIRM_NO·CONFIRM_YES action 을 낸다.
 * 코드가 만든 화면이라 parseA2uiSurface·normalizeSurface 를 거치지 않는다.
 */
export function confirmSurface({ text, surface, note }: ConfirmSurfaceInput): A2uiSurface {
  const components: Record<string, A2uiComponent> = {};
  const children: string[] = [];
  const put = (c: A2uiComponent) => {
    components[c.id] = c;
  };
  const add = (c: A2uiComponent) => {
    put(c);
    children.push(c.id);
  };

  if (surface) {
    for (const c of Object.values(surface.components)) put(c);
    const root = surface.components.root;
    if (root?.component === "Column" && Array.isArray(root.children)) {
      // 넘겨받은 화면의 줄을 그대로 잇는다 — 첫 Text 가 카드 제목이 된다.
      delete components.root;
      for (const id of root.children) if (typeof id === "string") children.push(id);
    } else if (root) {
      delete components.root;
      put({ ...root, id: `${P}body` });
      children.push(`${P}body`);
    }
  } else {
    text
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean)
      .forEach((line, i) => add({ id: `${P}l${i}`, component: "Text", text: line, ...(i > 0 && line.startsWith("AI 설명:") ? { variant: "caption" } : {}) }));
  }

  if (note) add({ id: `${P}note`, component: "Text", text: note, variant: "caption", testId: "chat-confirm-note" });

  const button = (key: "no" | "yes", label: string, name: string, primary: boolean) => {
    put({ id: `${P}${key}_t`, component: "Text", text: label });
    add({ id: `${P}${key}`, component: "Button", child: `${P}${key}_t`, ...(primary ? { variant: "primary" } : {}), action: { event: { name } } });
  };
  button("no", "아니요", CONFIRM_NO, false);
  button("yes", "계속", CONFIRM_YES, true);

  components.root = { id: "root", component: "Column", children };
  return { surfaceId: surface ? `${surface.surfaceId}_confirm` : "confirm", components, dataModel: surface?.dataModel ?? {} };
}
