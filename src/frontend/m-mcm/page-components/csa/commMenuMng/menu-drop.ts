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
