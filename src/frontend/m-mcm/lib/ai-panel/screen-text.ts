import type { ScreenDescription } from "@dk-oasis/shared/screen-ops";

const OPTIONS_MAX = 60;
const COLUMNS_MAX = 120;

/** 화면 설명 JSON — 행은 싣지 않는다. 빈 칸은 빼서 짧게 한다. */
export function screenText(d: ScreenDescription, page: { pageId: string; title: string }, today: string, editedCount: number): string {
  const options = (list: readonly { value: string; label: string }[] | undefined) => {
    if (!list || list.length === 0) return undefined;
    return list.slice(0, OPTIONS_MAX).map((o) => (o.value === o.label ? o.value : { value: o.value, label: o.label }));
  };
  return JSON.stringify({
    today,
    pageId: page.pageId,
    title: page.title,
    conditions: d.conditions.map((c) => ({
      key: c.key,
      label: c.label,
      type: c.valueType,
      value: c.value,
      options: options(c.options),
      moreOptions: c.options && c.options.length > OPTIONS_MAX ? c.options.length - OPTIONS_MAX : undefined,
      dependsOn: c.dependsOn,
      settable: c.settable ? undefined : false,
    })),
    canSearch: d.canSearch,
    limited: d.limited || undefined,
    editedCells: editedCount || undefined,
    grids: d.grids.map((g) => ({
      gridId: g.gridId,
      title: g.title || undefined,
      rowKey: g.rowKey,
      rowCount: g.rowCount,
      columns: g.columns.slice(0, COLUMNS_MAX).map((c) => ({
        key: c.key,
        label: c.label === c.key ? undefined : c.label,
        type: c.type === "string" ? undefined : c.type,
        editable: c.editable && g.canFill ? true : undefined,
        options: options(c.options),
        sort: c.sort,
        meaning: c.meaning,
      })),
    })),
  });
}
