"use client";

import React, { memo, useEffect, useId, useMemo, useRef, useState } from "react";
import { Tree as MTree, useTree, type RenderTreeNodePayload, type TreeNodeData } from "@mantine/core";
import { IconChevronRight } from "@tabler/icons-react";
import clsx from "clsx";
import { useIsomorphicLayoutEffect } from "../../hooks/use-isomorphic-layout-effect";
import { useTabPage } from "../../portal-shell/tab-page-context";
import { isVisible, placeTitle } from "../../screen-ops/auto-form";
import { useScreenFillOff } from "../../screen-ops/ScreenFillOff";
import { screenOpsStore } from "../../screen-ops/store";
import type { ScreenTreeNode } from "../../screen-ops/types";
import "./tree.css";

export interface TreeNode {
  id: string | number;
  label: string;
  children?: TreeNode[];
  [key: string]: unknown;
}

export interface TreeProps {
  items?: TreeNode[];
  expandedItems?: (string | number)[];
  selectedItems?: (string | number)[] | string;
  onExpandedItemsChange?: (event: null, newExpanded: (string | number)[]) => void;
  onSelectedItemsChange?: (event: null, nodeId: string) => void;
  className?: string;
  /**
   * 끌어 놓기 대상으로 강조할 노드 id. 끄는 쪽(그리드 `rowDropZones` 등)이 마우스 아래 노드를 `treeNodeIdAt` 으로 찾아 넘긴다.
   * null·생략이면 강조하지 않는다. 놓을 수 없는 노드면 `dropBlocked` 를 함께 준다.
   */
  dropTargetId?: string | number | null;
  /** `dropTargetId` 노드에 놓을 수 없음을 보인다(빨간 점선). */
  dropBlocked?: boolean;
  /** AI 도우미가 부르는 이름. 없으면 "main". 한 화면에 트리가 여럿이면 준다. */
  treeId?: string;
  /** AI 도우미에게 보이는 트리 제목. 없으면 놓인 자리(GridPanel·ContentPanel·대화 상자)의 제목. */
  title?: string;
}

/**
 * 화면 좌표 아래에 있는 트리 노드 id 를 찾는다(끌어 놓기용). 트리 밖이거나 노드가 없으면 null.
 * `root` 를 주면 그 요소 안의 노드만 찾는다 — 한 화면에 트리가 여럿일 때 쓴다.
 */
export function treeNodeIdAt(point: { clientX: number; clientY: number }, root?: Element | null): string | null {
  if (typeof document === "undefined") return null;
  // 끄는 동안에는 마우스 바로 아래에 끌기 그림(ag-grid 의 drag ghost 등)이 떠 있다. 맨 위 요소만 보면 그 그림이 잡히므로
  // 그 지점의 요소를 위에서부터 모두 보고 처음 만나는 트리 노드를 쓴다. 중첩 노드는 가장 안쪽(먼저 나오는) 것이 잡힌다.
  for (const el of document.elementsFromPoint(point.clientX, point.clientY)) {
    const item = el.closest?.('.cm-tree [role="treeitem"][data-value]') as HTMLElement | null;
    if (!item) continue;
    if (root && !root.contains(item)) return null;
    return item.dataset.value ?? null;
  }
  return null;
}

function toNodeData(items: TreeNode[]): TreeNodeData[] {
  return items.map((n) => ({
    value: String(n.id),
    label: n.label,
    children: n.children ? toNodeData(n.children) : undefined,
  }));
}

/** 자식을 가진 노드의 id 집합을 모은다(`aria-expanded` 부여 대상 판정용). */
function collectParentIds(items: TreeNode[], acc: Set<string> = new Set()): Set<string> {
  for (const node of items) {
    if (node.children && node.children.length > 0) {
      acc.add(String(node.id));
      collectParentIds(node.children, acc);
    }
  }
  return acc;
}

/** 노드를 부모가 먼저 오게 펼쳐 놓는다(AI 도우미용). */
function flatNodes(items: TreeNode[], expanded: Set<string>, selected: Set<string>, depth = 0, parentId: string | null = null, acc: ScreenTreeNode[] = []): ScreenTreeNode[] {
  for (const n of items) {
    const id = String(n.id);
    const hasChildren = !!n.children && n.children.length > 0;
    acc.push({ id, label: n.label, depth, parentId, expanded: hasChildren && expanded.has(id), selected: selected.has(id), hasChildren });
    if (n.children) flatNodes(n.children, expanded, selected, depth + 1, id, acc);
  }
  return acc;
}

/** 두 id 목록이 순서와 무관하게 같은 집합인지 판정한다. */
function isSameIdSet(a: (string | number)[], b: (string | number)[]): boolean {
  if (a.length !== b.length) return false;
  const set = new Set(a.map(String));
  return b.every((id) => set.has(String(id)));
}

function TreeComponent({
  items = [],
  expandedItems: controlledExpanded,
  selectedItems: controlledSelected,
  onExpandedItemsChange,
  onSelectedItemsChange,
  className = "",
  dropTargetId = null,
  dropBlocked = false,
  treeId = "main",
  title,
}: TreeProps) {
  const dropId = dropTargetId == null ? null : String(dropTargetId);
  const [internalExpanded, setInternalExpanded] = useState<(string | number)[]>([]);
  const [internalSelected, setInternalSelected] = useState<string[]>([]);

  const expandedItems = controlledExpanded !== undefined ? controlledExpanded : internalExpanded;
  const selectedItems: string[] =
    controlledSelected !== undefined
      ? Array.isArray(controlledSelected)
        ? controlledSelected.map(String)
        : [String(controlledSelected)]
      : internalSelected;

  const data = useMemo(() => toNodeData(items), [items]);

  const emitExpanded = (next: (string | number)[]) => {
    if (onExpandedItemsChange) {
      onExpandedItemsChange(null, next);
    } else {
      setInternalExpanded(next);
    }
  };

  const toggle = (id: string) => {
    emitExpanded(
      expandedItems.map(String).includes(id)
        ? expandedItems.filter((x) => String(x) !== id)
        : [...expandedItems, id],
    );
  };

  const select = (id: string) => {
    if (onSelectedItemsChange) {
      onSelectedItemsChange(null, id);
    } else {
      setInternalSelected([id]);
    }
  };

  const tree = useTree({
    expandedState: Object.fromEntries(expandedItems.map((id) => [String(id), true])),
    selectedState: selectedItems,
    multiple: false,
    // `useTree` 는 제어 모드(`expandedState`/`selectedState` 를 넘긴 경우)에서 상태를 스스로
    // 갱신하지 않고 오직 아래 콜백만 호출한다(use-tree.mjs 의 `useUncontrolled`). Mantine 의
    // 키보드 핸들러(TreeNode.mjs)는 ArrowRight 에서 `controller.expand`, ArrowLeft 에서
    // `controller.collapse`, Space 에서 `controller.toggleExpanded` 를 부르므로, 이 콜백을
    // 연결하지 않으면 키보드 확장·축소가 전부 무반응이 된다.
    onExpandedStateChange: (state) => {
      const next = Object.keys(state).filter((key) => state[key]);
      // Mantine `Tree` 는 마운트 시점과 `data` 가 바뀔 때마다 `controller.initialize(data)` 로
      // 전체 노드의 확장 상태를 되돌려 준다(Tree.mjs 의 useEffect). 값이 그대로인 통지까지
      // 흘려보내면 소비처가 사용자 조작으로 오인하고, 그 결과 `items` 를 다시 만들면 순환한다.
      // 집합이 실제로 달라졌을 때만 상위로 알린다.
      if (isSameIdSet(next, expandedItems)) return;
      emitExpanded(next);
    },
    // 참고: `selectOnClick={false}` 라 현재 Mantine 이 `controller.select` 를 부르는 경로가 없어
    // 이 콜백은 실사용되지 않는다. 제어 모드 계약을 온전히 갖추기 위한 연결이다.
    onSelectedStateChange: (state) => {
      const id = state[state.length - 1];
      if (id === undefined || isSameIdSet(state, selectedItems)) return;
      select(id);
    },
  });

  // Mantine 의 TreeNode 는 ArrowUp/Down/Left/Right 와 Space 만 다루고 Enter 분기가 없다
  // (TreeNode.mjs 의 handleKeyDown). base 의 Tree 는 Enter 로 선택했으므로 그 동작을 복원한다.
  // 포커스를 받는 요소는 `<li role="treeitem">` 이고 `renderNode` 의 div 는 그 자손이라
  // 이벤트 경로에 오르지 않는다. 따라서 핸들러는 이벤트가 실제로 올라오는 root `<ul>` 에 건다
  // (Tree.mjs 가 나머지 props 를 root 요소로 전개한다).
  // base 의 `<li role="treeitem" aria-expanded aria-level>` 복원.
  // Mantine 의 중첩 `TreeNode` 는 `li` 에 `aria-expanded`·`aria-level` 을 붙이지 않고
  // (`aria-expanded` 는 flat 모드인 `FlatTreeNode` 전용), `renderNode` 는 `li` 에 props 를 주입할 수
  // 없다. 그래서 DOM 커밋 이후 `treeitem` 요소에 직접 반영한다(Radio·MultiSelectComboBox 와 동형).
  // `aria-level` 은 Mantine 이 `li` 에 남기는 `data-level`(루트가 1) 을 그대로 쓴다.
  const rootRef = useRef<HTMLUListElement>(null);
  const parentIds = useMemo(() => collectParentIds(items), [items]);

  // AI 도우미 등록 — 렌더를 일으키지 않는다. 값은 부를 때 ref 로 읽는다.
  const { tabId, pageId } = useTabPage();
  const fillOff = useScreenFillOff();
  const screenKey = fillOff ? "" : tabId || pageId;
  const owner = useId();
  const latest = useRef({ items, expandedItems, selectedItems, title, onSelectedItemsChange, onExpandedItemsChange });
  latest.current = { items, expandedItems, selectedItems, title, onSelectedItemsChange, onExpandedItemsChange };
  // 한 코드 안에서 연달아 펼치면 그 사이 다시 그려지지 않는다 — 앞서 보낸 목록을 이어 받는다. 다시 그리면 화면 값으로 돌아간다.
  const sentExpanded = useRef<string[] | null>(null);
  sentExpanded.current = null;
  const canSelect = !!onSelectedItemsChange;
  const canExpand = !!onExpandedItemsChange;
  useEffect(() => {
    if (!screenKey) return undefined;
    return screenOpsStore.registerTree(screenKey, owner, {
      treeId,
      title: () => latest.current.title ?? (rootRef.current ? placeTitle(rootRef.current) : ""),
      nodes: () => {
        const cur = latest.current;
        return flatNodes(cur.items, new Set(cur.expandedItems.map(String)), new Set(cur.selectedItems));
      },
      visible: () => !!rootRef.current && isVisible(rootRef.current),
      ...(canSelect ? { select: (id: string) => latest.current.onSelectedItemsChange?.(null, id) } : {}),
      ...(canExpand
        ? {
            expand: (id: string, open: boolean) => {
              const from = sentExpanded.current ?? latest.current.expandedItems.map(String);
              const next = open ? (from.includes(id) ? from : [...from, id]) : from.filter((x) => x !== id);
              sentExpanded.current = next;
              latest.current.onExpandedItemsChange?.(null, next);
              return next;
            },
          }
        : {}),
    });
  }, [screenKey, owner, treeId, canSelect, canExpand]);
  useIsomorphicLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    root.querySelectorAll<HTMLElement>('[role="treeitem"][data-value]').forEach((li) => {
      const value = li.dataset.value;
      if (value === undefined) return;
      if (parentIds.has(value)) {
        li.setAttribute("aria-expanded", String(expandedItems.map(String).includes(value)));
      } else {
        li.removeAttribute("aria-expanded");
      }
      const level = li.dataset.level;
      if (level) li.setAttribute("aria-level", level);
    });
  }, [data, parentIds, expandedItems]);

  const handleRootKeyDown = (event: React.KeyboardEvent<HTMLUListElement>) => {
    if (event.key !== "Enter") return;
    const target = event.target as HTMLElement | null;
    const item = target?.closest?.("[role=treeitem]") as HTMLElement | null;
    const value = item?.dataset.value;
    if (!value) return;
    event.preventDefault();
    select(value);
  };

  const renderNode = ({ node, expanded, hasChildren, selected, level, elementProps }: RenderTreeNodePayload) => (
    <div
      {...elementProps}
      className={clsx(
        "tree-item",
        selected && "selected",
        dropId === node.value && (dropBlocked ? "tree-item--drop-blocked" : "tree-item--drop-target"),
        elementProps.className,
      )}
      style={{ paddingLeft: level * 16 }}
      // `aria-expanded`·`aria-level` 은 role 이 없는 이 div 가 아니라 실제 `li[role="treeitem"]` 에
      // 있어야 보조기술이 읽는다 — 위 layout effect 가 담당한다.
      onClick={(e) => {
        e.stopPropagation();
        select(node.value);
      }}
    >
      {hasChildren ? (
        <IconChevronRight
          size={14}
          className={clsx("tree-item__toggle", expanded && "expanded")}
          onClick={(e) => {
            e.stopPropagation();
            toggle(node.value);
          }}
        />
      ) : (
        <span className="tree-item__toggle tree-item__toggle--leaf" />
      )}
      <span className="tree-item__label">{node.label}</span>
    </div>
  );

  return (
    <MTree
      ref={rootRef}
      data={data}
      tree={tree}
      renderNode={renderNode}
      expandOnClick={false}
      selectOnClick={false}
      onKeyDown={handleRootKeyDown}
      className={clsx("cm-tree", className)}
    />
  );
}

export const Tree = memo(TreeComponent);
