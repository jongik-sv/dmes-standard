import type { ScreenButtonDescription, ScreenDescription, ScreenTreeDescription } from "@dk-oasis/shared/screen-ops";

const OPTIONS_MAX = 60;
const COLUMNS_MAX = 120;
/** 폼 칸의 지금 값 — 본문처럼 긴 글은 앞만 싣는다. */
const VALUE_MAX = 300;

/** 트리 노드 이름 — 긴 이름은 앞만 싣는다. */
const LABEL_MAX = 80;

/** 트리 — 한 줄에 노드 하나, 깊이마다 두 칸 들여 쓴다. ▸ 접힘, ▾ 펼침, (선택) 고른 노드. */
function treeLines(t: ScreenTreeDescription): string[] {
  const lines = t.nodes.map((n) => `${"  ".repeat(n.depth)}${n.label.length > LABEL_MAX ? `${n.label.slice(0, LABEL_MAX)}…` : n.label} [${n.id}]${n.hasChildren ? (n.expanded ? " ▾" : " ▸") : ""}${n.selected ? " (선택)" : ""}`);
  return t.more > 0 ? [...lines, `외 ${t.more}개`] : lines;
}

/**
 * 단추 한 줄 — `조회 · 신규 · 저장(확인) · 분해 (분해 결과)`. (확인) 은 사용자 확인 뒤 눌리는 단추, (막힘) 은 지금 누를 수 없는 단추,
 * (막힘: 권한) 은 권한이 없어 막힌 단추, (막힘: AI 권한) 은 사람은 누를 수 있지만 AI 권한이 없어 도우미가 누르지 않는 단추(D48). (고른 행에 일함) 은 체크가 아니라 openRow 로 고른 행에 일하는 단추([행삭제]·[행복사], 13i).
 * 행마다 있는 단추는 한 번만 적는다(행 키는 buttons() 로 본다).
 */
function buttonLine(list: readonly ScreenButtonDescription[]): string | undefined {
  const seen = new Map<string, { b: ScreenButtonDescription; perRow: boolean; disabled: boolean; denied: boolean; aiDenied: boolean }>();
  for (const b of list) {
    const k = `${b.label}\n${b.place}\n${b.kind}\n${b.row === undefined ? "" : "row"}\n${b.acts ?? ""}`;
    const hit = seen.get(k);
    if (hit) {
      hit.disabled &&= b.disabled;
      hit.denied &&= b.disabledBy === "권한";
      hit.aiDenied &&= b.disabledBy === "AI 권한";
    } else seen.set(k, { b, perRow: b.row !== undefined, disabled: b.disabled, denied: b.disabledBy === "권한", aiDenied: b.disabledBy === "AI 권한" });
  }
  const words = [...seen.values()].map(({ b, perRow, disabled, denied, aiDenied }) => {
    const where = [b.place, perRow ? "행마다" : ""].filter(Boolean).join(", ");
    // 사람 권한 막힘이 먼저다. 행마다 까닭이 섞이면 그냥 (막힘).
    const blocked = disabled ? (denied ? "(막힘: 권한)" : aiDenied ? "(막힘: AI 권한)" : "(막힘)") : "";
    return `${b.label}${b.kind === "confirm" ? "(확인)" : ""}${blocked}${b.acts ? `(${b.acts})` : ""}${where ? ` (${where})` : ""}`;
  });
  return words.length > 0 ? words.join(" · ") : undefined;
}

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
    // 조회 영역이 여럿일 때만 — search("<영역>") 으로 고른다(13j J1).
    searchAreas: d.searchAreas,
    searchMenu: d.searchMenu.length > 0 ? d.searchMenu : undefined,
    limited: d.limited || undefined,
    // 맨 위 창에 누를 단추가 없어 막혔다 — 앞쪽에 둬 잘리지 않게 한다(이때 buttons 는 빈다).
    blockedBy: d.blockedBy,
    editedCells: editedCount || undefined,
    grids: d.grids.map((g) => ({
      gridId: g.gridId,
      title: g.title || undefined,
      // 창 안 목록이면 창 제목 — 그 창이 열린 동안만 오른다.
      place: g.place,
      // 행 키는 rows() 의 행마다 붙는 __key 다 — openRow·doubleClickRow·checkRows·moveRows·dropRows·fillCell 이 받는 값(13h H5).
      rowKey: "__key",
      // 행 키가 든 실제 열 — 정렬·필터(sort·columnFilter)는 이 이름을 쓴다. 화면이 만든 키(__rowId 등)는 싣지 않는다(13h 고침 1회 #5).
      keyColumn: g.rowKey.startsWith("__") ? undefined : g.rowKey,
      rowCount: g.rowCount,
      // 저장 전 지움 표시한 행 수 — 걸러 숨은 행 포함. 보이는 지움 표시 행은 목록에 남아 rowCount 에 들고 rows() 의 __deleted 가 true 다(13i I2).
      deleted: g.deleted || undefined,
      columns: g.columns.slice(0, COLUMNS_MAX).map((c) => ({
        key: c.key,
        label: c.label === c.key ? undefined : c.label,
        type: c.type === "string" ? undefined : c.type,
        editable: c.editable && g.canFill ? true : undefined,
        options: options(c.options),
        sort: c.sort,
        hidden: c.hidden,
        pinned: c.pinned,
        meaning: c.meaning,
      })),
      // 지시문이 가리키는 능력 — 참일 때만 싣는다(moveRows·checkRows·doubleClickRow·dropRows).
      canReorder: g.canReorder || undefined,
      checkable: g.checkable || undefined,
      // 행을 더블클릭해 일하는 목록(doubleClickRow) — 찾기 창 고르기·PO 붙이기 등.
      canDoubleClick: g.canDoubleClick || undefined,
      checkedHidden: g.checkedHidden || undefined,
      dropTo: g.dropTo && g.dropTo.length > 0 ? g.dropTo : undefined,
      menu: g.menu?.items,
      filters: g.menu && g.menu.filters.length > 0 ? g.menu.filters : undefined,
      switches: g.menu && { filterRow: g.menu.filterRow, autoSave: g.menu.autoSave, rangeMode: g.menu.rangeMode },
    })),
    newButtons: d.newButtons.length > 0 ? d.newButtons : undefined,
    forms:
      d.forms.length === 0
        ? undefined
        : d.forms.map((f) => ({
            gridId: f.gridId,
            title: f.title,
            key: f.key,
            canNew: f.canNew || undefined,
            fields: f.fields.map((c) => ({
              key: c.key,
              label: c.label === c.key ? undefined : c.label,
              type: c.type === "text" || c.type === "select" ? undefined : c.type,
              value: f.key === null ? undefined : c.value.length > VALUE_MAX ? `${c.value.slice(0, VALUE_MAX)}…(${c.value.length}자)` : c.value,
              options: options(c.options),
              moreOptions: c.options && c.options.length > OPTIONS_MAX ? c.options.length - OPTIONS_MAX : undefined,
              settable: c.editable ? undefined : false,
              required: (c.required && c.editable) || undefined,
              section: c.section,
              hint: c.hint,
            })),
          })),
    buttons: buttonLine(d.buttons),
    // 폼 뒤에 둔다 — 큰 트리가 잘려도 폼은 남는다.
    trees: d.trees.length === 0 ? undefined : d.trees.map((t) => ({ treeId: t.treeId, title: t.title || undefined, nodes: treeLines(t) })),
  });
}
