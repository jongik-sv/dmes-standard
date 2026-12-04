/**
 * 위젯 「?」 도움말(WidgetHelp.loadMarkdown)이 부르는 함수 — 서버(helpDoc)에서 사용자 문서의 글을 받는다.
 * 훅을 쓸 수 없는 자리라 권한을 한 번 물어보고, 권한이 없거나 문서가 없으면 안내 문구를 글로 돌려준다. 실패는 던져 위젯 모달이 오류를 보인다.
 * 위젯 모달(shared)은 문서 사이 링크를 열지 않으므로 상대 링크는 글자로만 보인다.
 */
import { getCurrentUser } from "@dk-oasis/shared/portal-shell";
import { createJsonApiClient } from "@/lib/http/json-api-client";

import { HELP_NOT_FOUND, loadHelpDoc } from "./help-doc";

interface ButtonRows {
  grids?: { buttons?: { rows?: { objId: string; action: string }[] } };
}

async function canRead(userId: string): Promise<boolean> {
  const res = await createJsonApiClient().request<ButtonRows>("/api/mcm/oasis/secUser/myButtonEndpoints", {
    method: "POST",
    body: { meta: { userId, menuId: "RBAC" }, params: { userId } },
  });
  const rows = res.grids?.buttons?.rows ?? [];
  return rows.some((r) => (r.objId === "*" && r.action === "*") || (r.objId === "helpDoc" && r.action === "read"));
}

export async function loadHelpMarkdown(ref: string): Promise<string> {
  const me = await getCurrentUser();
  const userId = me.ok ? me.user.id : "";
  if (!userId || !(await canRead(userId))) return HELP_NOT_FOUND;
  const doc = await loadHelpDoc(ref, "user", userId);
  return doc ? doc.text : HELP_NOT_FOUND;
}
