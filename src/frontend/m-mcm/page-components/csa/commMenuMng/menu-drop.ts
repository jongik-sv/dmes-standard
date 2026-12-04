/**
 * 메뉴 관리 — 행을 트리 폴더에 놓을 때 막는 규칙(2026-12-04).
 *
 * 마우스로 끌어 놓기와 AI 도우미 놓기(`screen.dropRows`)가 같은 규칙을 쓴다. 화면(page.tsx)의
 * `dropMenusToFolder`·`dropUnplacedToFolder` 가 이 함수로 먼저 확인한다.
 */

/** 트리의 폴더 순서와 모듈(최상위) 폴더(`folderOrder` 결과). */
export interface FolderTree {
  index: Map<string, number>;
  roots: Set<string>;
}

/** 놓을 수 없는 폴더면 까닭, 놓을 수 있으면 null. 모듈(최상위) 폴더에는 화면을 바로 두지 않는다. */
export function folderDropError(folders: FolderTree, folderId: string): string | null {
  if (folders.roots.has(folderId)) return "모듈(최상위) 폴더에는 화면을 바로 둘 수 없습니다. 그 아래 그룹 폴더에 놓으세요.";
  if (!folders.index.has(folderId)) return `트리에 없는 폴더입니다: ${folderId}.`;
  return null;
}

/** 메뉴 행 놓기 — 옮길 행 키. 삭제 표시한 행과 이미 그 폴더에 있는 행은 뺀다. */
export function planMenuDrop<T extends { PARENT_MENU_ID?: unknown; nativeeditor_status?: unknown }>(
  folders: FolderTree,
  rows: T[],
  folderId: string,
  keyOf: (r: T) => string,
): { error: string } | { keys: Set<string> } {
  const error = folderDropError(folders, folderId);
  if (error) return { error };
  const keys = rows.filter((r) => r.nativeeditor_status !== "deleted" && String(r.PARENT_MENU_ID ?? "") !== folderId).map(keyOf);
  return { keys: new Set(keys) };
}

/** 「메뉴에 없는 오브젝트」 놓기 — 넣을 오브젝트. */
export function planUnplacedDrop<T>(folders: FolderTree, objects: T[], folderId: string): { error: string } | { objects: T[] } {
  const error = folderDropError(folders, folderId);
  return error ? { error } : { objects };
}

/**
 * 상세 폼 「상위 폴더」 선택지 — 왼쪽 트리와 같은 원천(TB_MCM_SEC_MENU_FLD). 라벨은 `{MENU_NM} ({MENU_ID})`.
 * 모듈(최상위) 폴더에는 메뉴를 바로 두지 않으므로 뺀다(서버도 거부한다). 이미 모듈 폴더 아래 있는 옛 행은
 * 지금 값만 남겨 칸이 빈칸으로 보이지 않게 한다.
 */
export function parentFolderChoices(
  treeRows: readonly { MENU_ID?: unknown; MENU_NM?: unknown }[],
  folders: FolderTree,
  current = "",
): { value: string; label: string }[] {
  return treeRows
    .map((r) => ({ value: String(r.MENU_ID ?? ""), label: `${String(r.MENU_NM ?? r.MENU_ID ?? "")} (${String(r.MENU_ID ?? "")})` }))
    .filter((o) => o.value.length > 0 && (!folders.roots.has(o.value) || o.value === current))
    .sort((a, b) => a.value.localeCompare(b.value));
}
