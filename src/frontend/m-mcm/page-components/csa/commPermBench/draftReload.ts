/**
 * 「다시 읽기」 때 초안도 다시 읽는다(4단계) — 팀 기본 권한 화면이 만든 초안(개인 소속 빼기 등)이 작업대에 보여야 한다.
 * 저장하지 않은 편집이 있으면 먼저 저장하고, 저장에 실패하면 화면 초안을 그대로 둔다.
 */
export function reloadDraftKeepingEdits(d: { status: string; flush: () => Promise<boolean>; reloadDraft: () => void }): Promise<void> {
  if (d.status === "loading") return Promise.resolve();
  if (d.status !== "ready") {
    d.reloadDraft();
    return Promise.resolve();
  }
  return d.flush().then((ok) => {
    if (ok) d.reloadDraft();
  });
}
