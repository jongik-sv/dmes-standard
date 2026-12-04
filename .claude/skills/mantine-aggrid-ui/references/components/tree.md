# Tree

메뉴·코드 계층처럼 부모-자식 구조를 접고 펼치는 트리로 보여 주고 한 노드를 고르게 할 때 쓴다.

- import: `import { Tree, treeNodeIdAt, type TreeNode, type TreeProps } from "@dk-oasis/shared/tree";` 와 `import "@dk-oasis/shared/tree.css";`
- 소스: `src/frontend/shared/src/components/tree/Tree.tsx` (스타일은 `tree.css`)
- 내부 구현: Mantine `Tree` + `useTree`(단일 선택, 클릭으로 펼침 대신 화살표 아이콘으로 펼침). Part B 에서 SHOULD. 옛 오기 `TreeView` 는 존재하지 않는 심볼이라 import 하지 않는다

## 언제 쓰나

- 쓴다: 메뉴 트리, 코드 계층 트리처럼 단일 선택 계층 표현.
- 쓰지 않는다: 계층이 없는 목록 → [AgDataGrid](ag-data-grid.md). 계층 데이터를 표 형태로 보여야 하면 펼침 상태를 호출자가 관리하는 평탄화 목록 + `onRowExpandCollapse` 를 쓴다.
- 다중 선택은 지원하지 않는다(`multiple: false` 고정).

## 표준 사용

```tsx
import { useMemo, useState } from "react";
import { Tree, type TreeNode } from "@dk-oasis/shared/tree";
import "@dk-oasis/shared/tree.css";

type CateRow = { cateId: string; cateNm: string; parentId: string | null };

function toTree(rows: CateRow[], parentId: string | null = null): TreeNode[] {
  return rows
    .filter((r) => r.parentId === parentId)
    .map((r) => ({ id: r.cateId, label: r.cateNm, children: toTree(rows, r.cateId) }));
}

export function CateTree({ rows, onPick }: { rows: CateRow[]; onPick: (id: string) => void }) {
  const items = useMemo(() => toTree(rows), [rows]); // items 는 메모이즈한다
  const [expanded, setExpanded] = useState<string[]>([]);
  const [selected, setSelected] = useState<string | null>(null);

  return (
    <div style={{ flex: 1, minHeight: 0, overflowY: "auto" }}>
      <Tree
        items={items}
        expandedItems={expanded}
        selectedItems={selected ? [selected] : []}
        onExpandedItemsChange={(_e, next) => setExpanded(next.map(String))}
        onSelectedItemsChange={(_e, id) => { setSelected(id); onPick(id); }}
      />
    </div>
  );
}
```

## 변형

### 제어 없이 쓰기

`expandedItems`·`selectedItems` 와 콜백을 모두 생략하면 트리가 펼침·선택 상태를 스스로 관리한다. 선택 값을 화면이 읽어야 하면 제어형으로 쓴다.

### 끌어 놓기 대상(2026-11-26)

그리드 행을 트리 노드에 끌어 놓게 하려면 트리를 감싼 상자를 그리드 `rowDropZones` 의 `getContainer` 로 주고, 끄는 동안 `treeNodeIdAt(event, 상자)` 로 마우스 아래 노드 id 를 찾아 `dropTargetId` 로 넘긴다. 놓을 수 없는 노드면 `dropBlocked` 를 함께 준다(빨간 점선). 트리는 놓기를 스스로 처리하지 않는다 — 무엇을 할지는 그리드 `onDrop` 에서 화면이 정한다.

```tsx
const boxRef = useRef<HTMLDivElement>(null);
const [drop, setDrop] = useState<string | null>(null);
<div ref={boxRef} style={{ overflowY: "auto" }}>
  <Tree items={nodes} dropTargetId={drop} /* … */ />
</div>
<AgDataGrid
  rowDragField="name"
  rowDropZones={[{
    getContainer: () => boxRef.current,
    onDragging: (_rows, e) => setDrop(treeNodeIdAt(e, boxRef.current)),
    onDragLeave: () => setDrop(null),
    onDrop: (rows, e) => { setDrop(null); const id = treeNodeIdAt(e, boxRef.current); if (id) moveRows(rows, id); },
  }]}
  /* … */
/>
```

### 키보드

방향키로 이동·펼침·접힘, Space 로 펼침 토글, Enter 로 선택한다. 트리 자체는 스크롤하지 않으므로 바깥 요소에 `overflowY: "auto"` 를 준다.

## Props

| Prop | 타입 | 기본값 | 설명 |
|---|---|---|---|
| items | `TreeNode[]` | `[]` | 노드 목록. `useMemo` 로 고정한다 |
| expandedItems | `(string \| number)[]` | 내부 상태 | 펼친 노드 id. 주면 제어형 |
| selectedItems | `(string \| number)[] \| string` | 내부 상태 | 선택 노드 id. 주면 제어형 |
| onExpandedItemsChange | `(event: null, newExpanded: (string \| number)[]) => void` | - | 펼침 변경. 두 번째 인자의 id 는 문자열이다 |
| onSelectedItemsChange | `(event: null, nodeId: string) => void` | - | 노드 클릭·Enter 선택. id 는 문자열이다 |
| className | `string` | `""` | 루트에 덧붙일 클래스(`cm-tree` 는 항상 붙는다) |
| dropTargetId | `string | number | null` | `null` | 끌어 놓기 대상으로 강조할 노드 id(파란 테두리) |
| dropBlocked | `boolean` | `false` | `dropTargetId` 노드에 놓을 수 없음을 보인다(빨간 점선) |
| treeId | `string` | `"main"` | AI 도우미가 부르는 트리 이름. 한 화면에 트리가 여럿이면 준다. 겹치면 등록소가 `#2` 를 붙인다 |
| title | `string` | 놓인 자리 제목 | AI 도우미에게 보이는 트리 제목. 없으면 대화 상자·`GridPanel`·`ContentPanel` 제목 |

`treeNodeIdAt(point, root?)`: 화면 좌표(`clientX`·`clientY`) 아래 트리 노드 id. 트리 밖이면 null. `root` 를 주면 그 요소 안 노드만 찾는다.

`TreeNode`: `id: string | number`, `label: string`, `children?: TreeNode[]`, 그 밖의 임의 필드(`[key: string]: unknown`)를 담을 수 있다.

## AI 도우미 등록(2026-12-04)

포털 탭 안의 `Tree` 는 스스로 [화면 조작 등록소](screen-ops.md)에 오른다. 화면은 `treeId`·`title` 만 필요할 때 준다.

- 오르는 것: 모든 노드의 id·이름·깊이·부모·펼침·선택·자식 유무. 화면 설명에는 뿌리와 펼친 노드의 자식까지 최대 200개, 나머지는 「외 N개」로 수만 싣는다.
- AI 가 노드를 고르면(`screen.selectNode`) `onSelectedItemsChange(null, id)` 를 부른다. 펼치거나 접으면(`screen.expandNode`) `onExpandedItemsChange(null, 새 목록)` 을 부른다. 사람이 누른 것과 같다.
- 콜백이 없으면 그 조작을 하지 못한다. 제어 없이 쓰는 트리는 읽기만 된다.
- 고르기 전에 그리드에 저장하지 않은 칸이나 입력 폼에 고친 것이 남아 있으면 채팅창이 한 번 묻는다(조회와 같다). 노드를 고르면 목록을 다시 읽는 화면이 있기 때문이다.
- 오르지 않는 곳: `ScreenFillOff` 안, 포털 탭 밖, 보이지 않는 트리.

```tsx
<Tree treeId="menuTree" title="메뉴" items={nodes} /* … */ />
```

## 표준값: 모든 화면 동일

- `tree.css` 를 함께 import 한다.
- id 비교는 문자열로 한다(`next.map(String)`).
- 색·크기를 주지 않는다(이 컴포넌트에는 `size`·색 prop 이 없다).

## 흔한 실수

| 실수 | 바로잡기 |
|---|---|
| `expandedItems` 만 주고 `onExpandedItemsChange` 를 안 준다 | 제어형인데 갱신할 곳이 없어 펼침이 바뀌지 않는다. 둘을 함께 준다. 선택도 같다 |
| 렌더마다 새 `items` 배열을 만든다 | 매번 트리 데이터를 다시 변환한다. `useMemo` 로 고정한다 |
| 콜백 id 를 숫자로 비교한다 | 콜백으로 오는 id 는 문자열이다 |
| `tree.css` 를 빼먹는다 | 들여쓰기·선택 표시가 없는 목록처럼 보인다 |
| `TreeView` 를 import 한다 | 존재하지 않는다. `Tree` 를 쓴다 |

## 실제 사용 예

- `src/frontend/m-mdm/pages/dmd/dataItemMng/ItemTreePanel.tsx:80-92`: 제어형 `Tree` + 스크롤 래퍼(`overflowY: "auto"`).
- `src/frontend/m-mdm/pages/dmc/codeItemEdit/page.tsx:540-542`: `next.map(String)` 으로 펼침을 받는 표준 모양.
- `src/frontend/m-mcm/page-components/csa/commMenuMng/page.tsx`: 메뉴 트리(`treeId="menuTree"`·`title="메뉴"`). 메뉴 목록·「메뉴 셋에 없는 오브젝트」 그리드의 행을 폴더에 끌어 놓는 대상(`dropTargetId`·`dropBlocked`·`treeNodeIdAt`). 단, 트리 머리줄의 인라인 색(`#888`)은 표준과 다름.
