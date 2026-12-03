/**
 * AgDataGrid 칸 범위 고르기·복사·붙여넣기(`cellRangeClipboard`, 2026-12-02) — 순수 함수 모음.
 *
 * ag-grid-community 33 에는 칸 범위(cellSelection)·클립보드(Clipboard)가 없다(둘 다 Enterprise). 그래서 shared 가 직접 만든다.
 * 이 파일은 DOM·ag-grid 없이 시험할 수 있는 계산만 둔다. 이벤트 배선은 `useGridRangeClipboard.ts`.
 *
 * 설계
 * - 범위 = 기준 칸(anchor) + 끝 칸(end). 행은 「지금 보이는 순서」(정렬·필터 뒤 표시 번호), 열은 「지금 보이는 데이터 열 순서」
 *   (왼쪽 고정 → 가운데 → 오른쪽 고정, 열 그룹은 잎 열). 행 선택 체크박스·행번호·행 끌기 손잡이 열은 범위에 넣지 않는다.
 * - 복사 글자 = 칸의 값(valueGetter 를 거친 원래 값). 화면에 다른 글자로 보이는 칸은 둘로 나눈다:
 *   · 코드 → 라벨(refData, `cellEditorValueLabels`) 칸은 보이는 라벨을 복사한다. 붙여넣을 때 라벨을 코드로 되돌리므로 그리드 안에서 오간다.
 *   · 숫자 천 단위 쉼표(valueFormatter) 같은 표시 서식은 복사하지 않는다. 「1,234」 는 숫자 칸에 다시 붙여넣으면 숫자로 읽히지 않는다.
 * - TSV = 칸 사이 탭, 행 사이 \n. 탭·줄바꿈·큰따옴표가 든 칸은 엑셀처럼 큰따옴표로 감싸고 안의 큰따옴표는 두 번 쓴다.
 * - 붙여넣기는 범위의 왼쪽 위 칸부터 붙인다. 붙일 글이 1칸이고 범위가 여러 칸이면 범위 전체를 그 값으로 채운다(엑셀).
 *   그 밖에는 붙일 글 크기만큼 붙인다. 마지막 행·마지막 열을 넘는 부분은 버린다(행을 새로 만들지 않는다) — 버린 행·열 수를 알린다.
 */

/** 범위 붙여넣기·지우기로 바꾼 칸의 ag-grid 이벤트 source — useGridEditing 이 이것으로 한 번에 넘긴 칸을 가린다. */
export const GRID_RANGE_EDIT_SOURCE = "rangePaste";

/** 범위에 칠하는 칸 클래스 — grid.css 가 의미 토큰으로 칠한다. */
export const GRID_RANGE_CELL_CLASS = "cm-grid-range-cell";

/** 범위에 넣지 않는 열 — ag-grid 자동 열(행 선택 체크박스 등 `ag-Grid-` 로 시작)·AgDataGrid 행번호 열·행 끌기 손잡이 열. */
export function isRangeColumnId(colId: string, rowNumberColId: string, rowDragField?: string): boolean {
  if (colId.startsWith("ag-Grid-")) return false;
  if (colId === rowNumberColId) return false;
  if (rowDragField && colId === rowDragField) return false;
  return true;
}

/** 칸 위치 — 행은 표시 번호, 열은 데이터 열 순서 번호. */
export interface RangeCell {
  row: number;
  col: number;
}

/** 범위 상자(양 끝 포함). */
export interface RangeBox {
  r0: number;
  r1: number;
  c0: number;
  c1: number;
}

/** 두 칸으로 상자를 만든다(어느 쪽이 위·왼쪽이든). */
export function boxOf(a: RangeCell, b: RangeCell): RangeBox {
  return {
    r0: Math.min(a.row, b.row),
    r1: Math.max(a.row, b.row),
    c0: Math.min(a.col, b.col),
    c1: Math.max(a.col, b.col),
  };
}

export function boxCellCount(box: RangeBox): number {
  return (box.r1 - box.r0 + 1) * (box.c1 - box.c0 + 1);
}

/** 상자를 표 안(행 0..rowCount-1, 열 0..colCount-1)으로 줄인다. 표가 비었으면 null. */
export function clampBox(box: RangeBox, rowCount: number, colCount: number): RangeBox | null {
  if (rowCount <= 0 || colCount <= 0) return null;
  const r0 = Math.min(Math.max(box.r0, 0), rowCount - 1);
  const r1 = Math.min(Math.max(box.r1, 0), rowCount - 1);
  const c0 = Math.min(Math.max(box.c0, 0), colCount - 1);
  const c1 = Math.min(Math.max(box.c1, 0), colCount - 1);
  return { r0, r1, c0, c1 };
}

/** Shift+화살표 — 끝 칸을 한 칸 옮긴다. 표 끝에서 멈춘다. 화살표가 아니면 null. */
export function moveRangeEnd(end: RangeCell, key: string, rowCount: number, colCount: number): RangeCell | null {
  const d =
    key === "ArrowUp" ? [-1, 0] : key === "ArrowDown" ? [1, 0] : key === "ArrowLeft" ? [0, -1] : key === "ArrowRight" ? [0, 1] : null;
  if (!d) return null;
  return {
    row: Math.min(Math.max(end.row + d[0], 0), Math.max(rowCount - 1, 0)),
    col: Math.min(Math.max(end.col + d[1], 0), Math.max(colCount - 1, 0)),
  };
}

/** 복사할 칸 글자 — 코드→라벨 칸은 라벨, 그 밖은 값 그대로(서식 없이). null·undefined 는 빈 글자, 객체는 JSON. */
export function copyCellText(value: unknown, refData?: Record<string, string> | null): string {
  if (value == null) return "";
  const label = refData?.[String(value)];
  if (label != null) return label;
  if (typeof value === "object") {
    try {
      return JSON.stringify(value);
    } catch {
      return String(value);
    }
  }
  return String(value);
}

/** 붙일 글자를 칸 값 글자로 — 코드→라벨 칸에서 코드가 아닌 라벨과 같은 글자면 그 코드로 되돌린다. 그 밖은 그대로. */
export function pasteCellText(text: string, refData?: Record<string, string> | null): string {
  if (!refData || Object.prototype.hasOwnProperty.call(refData, text)) return text;
  for (const [code, label] of Object.entries(refData)) {
    if (label === text) return code;
  }
  return text;
}

/**
 * 고르기 목록 칸(select 편집기)에 붙일 글자 → 목록 값. 값과 같으면 그 값, 라벨과 같으면 그 값, 목록에 없으면 undefined(건너뛴다).
 * 목록 밖 값은 편집기로는 넣을 수 없으므로 붙여넣기로도 넣지 않는다. 글자 입력 콤보 칸은 이 검사를 하지 않는다(목록 밖 값을 받는다).
 */
export function resolveChoice(text: string, options: readonly { value: string; label?: string }[]): string | undefined {
  for (const o of options) if (o.value === text) return o.value;
  for (const o of options) if (o.label != null && o.label === text) return o.value;
  return undefined;
}

function quoteTsvCell(s: string): string {
  return /[\t\n\r"]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** 칸 글자 2차원 배열 → TSV(칸 사이 탭, 행 사이 \n, 끝 줄바꿈 없음). 탭·줄바꿈·큰따옴표가 든 칸은 엑셀처럼 큰따옴표로 감싼다. */
export function formatTsv(rows: readonly (readonly string[])[]): string {
  return rows.map((r) => r.map(quoteTsvCell).join("\t")).join("\n");
}

const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** 엑셀이 숫자로 읽어도 글자가 바뀌지 않는 칸 — 앞자리 0·끝자리 0(`1.00`)이 없는 정수·소수(음수 포함). 그 밖의 칸은 엑셀에 글자 서식으로 넣는다. */
function isPlainNumber(s: string): boolean {
  return /^-?(0|[1-9]\d{0,14})(\.\d+)?$/.test(s) && String(Number(s)) === s;
}

/**
 * 칸 글자 2차원 배열 → 엑셀·구글 시트에 붙일 HTML 표(클립보드 `text/html`). 엑셀은 글(`text/plain`)보다 HTML 을 먼저 읽는다.
 * 글(TSV)만 주면 엑셀이 칸 글자를 다시 해석한다 — `=`·`=A1` 은 수식, `001` 은 1, `1-2` 는 날짜가 된다. 그래서 숫자 칸이 아닌 칸은 모두
 * 글자 서식(`mso-number-format:"\@"`)으로 넣어 그리드에 보이는 글자 그대로 붙게 한다. 숫자 칸은 숫자로 두어 엑셀에서 합계를 낼 수 있다.
 * 칸 안 줄바꿈은 `<br style="mso-data-placement:same-cell">` 로 한 칸에 둔다.
 * `headerRows` 만큼의 앞 행(머리글)은 숫자처럼 보여도(`2024` 같은 열 이름) 늘 글자 서식으로 넣는다.
 */
export function formatHtmlTable(rows: readonly (readonly string[])[], opts: { headerRows?: number } = {}): string {
  const headerRows = opts.headerRows ?? 0;
  const body = rows
    .map(
      (r, ri) =>
        "<tr>" +
        r
          .map((cell) =>
            ri >= headerRows && isPlainNumber(cell)
              ? `<td>${cell}</td>`
              : `<td style="mso-number-format:'\\@'">${escapeHtml(cell).replace(/\r\n|\r|\n/g, '<br style="mso-data-placement:same-cell">')}</td>`,
          )
          .join("") +
        "</tr>",
    )
    .join("");
  return `<html><head><meta charset="utf-8"></head><body><table>${body}</table></body></html>`;
}

/**
 * 클립보드 글이 여러 칸(행 2개 이상이거나 열 2개 이상)인가 — 편집기가 열린 칸에 붙일 때 편집기 대신 범위 붙여넣기로 돌릴지 본다.
 * 끝 줄바꿈 하나(엑셀 한 칸 복사)·쉼표 여러 값·큰따옴표 안 줄바꿈 한 칸은 한 칸이다(parseTsv 기준).
 */
export function isMultiCellText(text: string): boolean {
  if (!/[\t\r\n]/.test(text)) return false;
  const block = parseTsv(text);
  return block.length > 1 || (block[0]?.length ?? 0) > 1;
}

/**
 * TSV → 칸 글자 2차원 배열. 엑셀·구글 시트가 클립보드에 넣는 모양을 읽는다.
 * - 줄바꿈은 \r\n·\n·\r 모두 받는다. 끝의 줄바꿈 하나(엑셀이 붙인다)는 빈 행으로 치지 않는다.
 * - 큰따옴표로 시작하는 칸은 다음 홀로 선 큰따옴표까지가 칸이고(그 안의 탭·줄바꿈 포함), `""` 는 큰따옴표 하나다.
 *   닫는 큰따옴표 뒤에 칸 끝(탭·줄바꿈·글 끝)이 오지 않거나 닫히지 않으면 엑셀처럼 그 칸을 글자 그대로 읽는다.
 * - 행마다 칸 수가 다르면 가장 긴 행에 맞춰 빈 글자로 채운다. 빈 글이면 빈 배열.
 */
export function parseTsv(text: string): string[][] {
  if (text === "") return [];
  const rows: string[][] = [];
  let row: string[] = [];
  let i = 0;
  const n = text.length;
  const endRow = () => {
    rows.push(row);
    row = [];
  };
  /** i 가 줄바꿈이면 그 길이(1·2), 아니면 0. */
  const newlineAt = (k: number) => (text[k] === "\r" ? (text[k + 1] === "\n" ? 2 : 1) : text[k] === "\n" ? 1 : 0);
  /** 큰따옴표 없는 칸 — 다음 탭·줄바꿈까지. */
  const readPlain = (from: number) => {
    let k = from;
    while (k < n && text[k] !== "\t" && newlineAt(k) === 0) k++;
    return k;
  };
  for (;;) {
    let value: string;
    if (text[i] === '"') {
      // 큰따옴표 칸 — 닫는 큰따옴표 뒤가 칸 끝이어야 한다. 아니면 글자 그대로.
      let k = i + 1;
      let buf = "";
      let closed = -1;
      while (k < n) {
        if (text[k] === '"') {
          if (text[k + 1] === '"') {
            buf += '"';
            k += 2;
            continue;
          }
          closed = k;
          break;
        }
        buf += text[k];
        k++;
      }
      const after = closed + 1;
      if (closed >= 0 && (after >= n || text[after] === "\t" || newlineAt(after) > 0)) {
        value = buf;
        i = after;
      } else {
        const end = readPlain(i);
        value = text.slice(i, end);
        i = end;
      }
    } else {
      const end = readPlain(i);
      value = text.slice(i, end);
      i = end;
    }
    row.push(value);
    if (i >= n) {
      endRow();
      break;
    }
    if (text[i] === "\t") {
      i++;
      if (i >= n) {
        // 탭으로 끝나면 마지막 칸은 빈 글자다.
        row.push("");
        endRow();
        break;
      }
      continue;
    }
    const nl = newlineAt(i);
    i += nl;
    endRow();
    // 끝 줄바꿈 하나는 빈 행으로 치지 않는다.
    if (i >= n) break;
  }
  const width = rows.reduce((m, r) => Math.max(m, r.length), 0);
  for (const r of rows) while (r.length < width) r.push("");
  return rows;
}

/** 붙여넣을 칸 하나 — 표시 행 번호·데이터 열 번호·글자. */
export interface PasteCell {
  row: number;
  col: number;
  text: string;
}

export interface PastePlan {
  cells: PasteCell[];
  /** 실제로 붙인 영역(표 안). 붙일 칸이 없으면 null. */
  box: RangeBox | null;
  /** 마지막 행을 넘어 버린 행 수. */
  cutRows: number;
  /** 마지막 열을 넘어 버린 열 수. */
  cutCols: number;
  /** 1칸 글로 범위 전체를 채웠는가. */
  fill: boolean;
}

/**
 * 붙여넣기 계획 — `block` 을 `target` 범위의 왼쪽 위 칸부터 놓는다. 표 크기(rowCount·colCount)를 넘는 부분은 버린다.
 * 붙일 글이 1칸이고 범위가 여러 칸이면 범위 전체를 채운다(엑셀). 편집 가능 여부는 여기서 보지 않는다(호출자가 칸마다 거른다).
 */
export function planPaste(block: readonly (readonly string[])[], target: RangeBox, rowCount: number, colCount: number): PastePlan {
  const bh = block.length;
  const bw = bh > 0 ? block[0].length : 0;
  if (bh === 0 || bw === 0 || rowCount <= 0 || colCount <= 0) return { cells: [], box: null, cutRows: 0, cutCols: 0, fill: false };
  const fill = bh === 1 && bw === 1 && boxCellCount(target) > 1;
  const h = fill ? target.r1 - target.r0 + 1 : bh;
  const w = fill ? target.c1 - target.c0 + 1 : bw;
  const lastRow = Math.min(target.r0 + h - 1, rowCount - 1);
  const lastCol = Math.min(target.c0 + w - 1, colCount - 1);
  const cutRows = Math.max(0, target.r0 + h - rowCount);
  const cutCols = Math.max(0, target.c0 + w - colCount);
  const cells: PasteCell[] = [];
  for (let r = target.r0; r <= lastRow; r++) {
    for (let c = target.c0; c <= lastCol; c++) {
      cells.push({ row: r, col: c, text: fill ? block[0][0] : block[r - target.r0][c - target.c0] });
    }
  }
  const box = lastRow >= target.r0 && lastCol >= target.c0 ? { r0: target.r0, r1: lastRow, c0: target.c0, c1: lastCol } : null;
  return { cells, box, cutRows, cutCols, fill };
}

/** 붙여넣기·지우기 결과 — `onRangePaste` 로 화면에 알린다. */
export interface GridRangePasteResult {
  /** 값을 넣은 칸 수(값이 같아 바뀌지 않은 칸 포함). */
  pasted: number;
  /** 편집할 수 없거나 값으로 읽히지 않아 건너뛴 칸 수. */
  skipped: number;
  /** 마지막 행을 넘어 버린 행 수. */
  cutRows: number;
  /** 마지막 열을 넘어 버린 열 수. */
  cutCols: number;
}

/** 잘라 버린 행·열 안내 문구 — 버린 것이 없으면 null. */
export function pasteCutMessage(result: Pick<GridRangePasteResult, "cutRows" | "cutCols">): string | null {
  const parts: string[] = [];
  if (result.cutRows > 0) parts.push(`${result.cutRows}행`);
  if (result.cutCols > 0) parts.push(`${result.cutCols}열`);
  if (parts.length === 0) return null;
  return `표 끝을 넘은 ${parts.join("·")}은 붙여 넣지 않았습니다.`;
}
