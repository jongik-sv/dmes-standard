"use client";

/**
 * 그리드 칸 우클릭 메뉴(내부 부품) — 엑셀식 복사·붙여넣기가 켜진 그리드의 본문 칸을 우클릭하면 마우스 위치에
 * [복사]·[헤더 포함 복사]·[붙여넣기]·[지우기]·(구분선)·「엑셀식 복사·붙여넣기」(체크)·[엑셀 출력] 을 띄운다.
 *
 * - [붙여넣기]·[지우기] 는 편집 칸이 있는 그리드만 보인다(`editable`). 편집할 수 없는 칸은 붙여넣기·지우기가 건너뛴다.
 * - 「엑셀식 복사·붙여넣기」 를 누르면 끈다 — 꺼진 그리드는 이 메뉴 대신 브라우저 기본 메뉴(셀 글자 복사)가 뜬다.
 * - [엑셀 출력] 은 엑셀 출력이 켜진 그리드만(`onExportExcel`).
 * - 위치 잡기·닫기는 머리글 우클릭 메뉴(GridHeaderContextMenu)와 같다 — 마우스 위치의 크기 0 고정 요소를 Menu.Target 으로 한다.
 */
import type { ReactNode } from "react";
import { Menu, Text } from "@mantine/core";
import { IconCheck, IconClipboard, IconCopy, IconDownload, IconEraser, IconTableColumn } from "@tabler/icons-react";

import { CursorAnchor } from "./GridHeaderContextMenu";
import { GRID_SETTINGS_LABELS } from "./grid-settings-labels";

export interface GridCellContextMenuProps {
  /** 마우스 위치(viewport 좌표). */
  x: number;
  y: number;
  /** 우클릭마다 바뀌는 번호 — 열린 채 다시 우클릭하면 새 위치에 다시 띄운다. */
  nonce: number;
  /** 편집 칸이 있는 그리드인가 — [붙여넣기]·[지우기] 를 보인다. */
  editable: boolean;
  onCopy: () => void;
  /** 범위 열의 머리글 이름을 첫 행으로 더해 복사한다. 없으면 항목을 뺀다. */
  onCopyWithHeader?: () => void;
  onPaste: () => void;
  /** 메뉴로 붙여넣을 수 있는가(보안 연결에서만 클립보드를 읽는다). false 면 [붙여넣기] 를 비활성으로 두고 Ctrl+V 를 안내한다. */
  pasteAvailable?: boolean;
  onClear: () => void;
  /** 「엑셀식 복사·붙여넣기」 를 끈다. 없으면 항목을 뺀다(설정 메뉴가 없는 그리드). */
  onTurnOffRangeMode?: () => void;
  /** 엑셀 출력. 없으면 항목을 뺀다. */
  onExportExcel?: () => void;
  /** 엑셀 출력 항목을 비활성으로 둔다(행 0). */
  excelDisabled?: boolean;
  onClose: () => void;
}

const isMac = () => typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

function Shortcut({ children }: { children: ReactNode }) {
  return (
    <Text size="xs" c="dimmed">
      {children}
    </Text>
  );
}

export function GridCellContextMenu({
  x,
  y,
  nonce,
  editable,
  onCopy,
  onCopyWithHeader,
  onPaste,
  pasteAvailable = true,
  onClear,
  onTurnOffRangeMode,
  onExportExcel,
  excelDisabled = false,
  onClose,
}: GridCellContextMenuProps) {
  const mod = isMac() ? "⌘" : "Ctrl+";
  const run = (fn: () => void) => () => {
    onClose();
    fn();
  };
  return (
    <Menu
      key={nonce}
      opened
      onChange={(opened) => {
        if (!opened) onClose();
      }}
      position="bottom-start"
      shadow="md"
      width={200}
    >
      <Menu.Target>
        <CursorAnchor x={x} y={y} />
      </Menu.Target>
      <Menu.Dropdown data-testid="grid-cell-menu">
        {/* 복사는 메뉴가 닫히기 전에 한다 — 닫히며 포커스가 옮겨 가기 전에 숨은 칸에서 copy 명령을 내야 한다. */}
        <Menu.Item
          data-testid="grid-cell-menu-copy"
          leftSection={<IconCopy size={14} aria-hidden="true" />}
          rightSection={<Shortcut>{mod}C</Shortcut>}
          onClick={() => {
            onCopy();
            onClose();
          }}
        >
          {GRID_SETTINGS_LABELS.copy}
        </Menu.Item>
        {onCopyWithHeader ? (
          <Menu.Item
            data-testid="grid-cell-menu-copy-header"
            leftSection={<IconTableColumn size={14} aria-hidden="true" />}
            onClick={() => {
              onCopyWithHeader();
              onClose();
            }}
          >
            {GRID_SETTINGS_LABELS.copyWithHeader}
          </Menu.Item>
        ) : null}
        {editable ? (
          <>
            <Menu.Item
              data-testid="grid-cell-menu-paste"
              disabled={!pasteAvailable}
              title={pasteAvailable ? undefined : GRID_SETTINGS_LABELS.pasteByKey}
              leftSection={<IconClipboard size={14} aria-hidden="true" />}
              rightSection={<Shortcut>{mod}V</Shortcut>}
              onClick={run(onPaste)}
            >
              {GRID_SETTINGS_LABELS.paste}
            </Menu.Item>
            <Menu.Item
              data-testid="grid-cell-menu-clear"
              leftSection={<IconEraser size={14} aria-hidden="true" />}
              rightSection={<Shortcut>Delete</Shortcut>}
              onClick={run(onClear)}
            >
              {GRID_SETTINGS_LABELS.clear}
            </Menu.Item>
          </>
        ) : null}
        {onTurnOffRangeMode || onExportExcel ? <Menu.Divider /> : null}
        {onTurnOffRangeMode ? (
          <Menu.Item
            data-testid="grid-cell-menu-range-mode"
            title={GRID_SETTINGS_LABELS.rangeModeHint}
            aria-label={`${GRID_SETTINGS_LABELS.rangeMode} 켜짐`}
            leftSection={<IconCheck size={14} aria-hidden="true" />}
            onClick={run(onTurnOffRangeMode)}
          >
            {GRID_SETTINGS_LABELS.rangeMode}
          </Menu.Item>
        ) : null}
        {onExportExcel ? (
          <Menu.Item
            data-testid="grid-cell-menu-excel"
            disabled={excelDisabled}
            leftSection={<IconDownload size={14} aria-hidden="true" />}
            onClick={run(onExportExcel)}
          >
            {GRID_SETTINGS_LABELS.excel}
          </Menu.Item>
        ) : null}
      </Menu.Dropdown>
    </Menu>
  );
}
