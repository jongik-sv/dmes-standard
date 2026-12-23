/**
 * Excel export utility
 *
 * xlsx 만 사용한다(호스트 m-mcm 설치본). `XLSX.writeFile` 이 브라우저에서 직접 다운로드를
 * 트리거하므로 file-saver 는 불필요하다.
 *
 * 과거 `await import("file-saver")` 를 썼으나 file-saver 는 워크스페이스에 설치된 적이 없어
 * 이 유틸을 참조하는 화면이 포털에 배선되는 순간 번들이 깨졌다
 * ("Module not found: Can't resolve 'file-saver'"). 동적 import 라 정적 검색에도 잘 잡히지 않아
 * m-mls(common/excel.ts) · m-mcm(cia/interfaceList) 은 각각 XLSX.writeFile
 * 직접 호출로 우회해 왔다. 본 유틸을 같은 방식으로 정리해 우회 사유 자체를 제거한다.
 */

export interface ExcelColumn {
  key: string;
  header: string;
  width?: number;
  /** 엑셀에서 숨긴 열로 둔다(열은 있고 접혀 있다 — 사용자가 그리드에서 숨긴 열). */
  hidden?: boolean;
}

export async function exportToExcel(
  data: Record<string, unknown>[],
  fileName: string = "export.xlsx",
  sheetName: string = "Sheet1",
  columns?: ExcelColumn[],
): Promise<void> {
  if (!data || data.length === 0) {
    console.warn("엑셀로 내보낼 데이터가 없습니다.");
    return;
  }

  const XLSX = await import("xlsx");

  let sheetData: Record<string, unknown>[];

  if (columns) {
    // 컬럼 정의가 있으면 헤더명 매핑
    sheetData = data.map((row) => {
      const mapped: Record<string, unknown> = {};
      for (const col of columns) {
        mapped[col.header] = row[col.key];
      }
      return mapped;
    });
  } else {
    sheetData = data;
  }

  // 컬럼 정의가 있으면 열 순서를 header 로 못박는다. 행을 제목을 키로 한 객체로 만들기 때문에, 「2026」「1」처럼 정수 모양인 제목은
  // 객체 키 순서 규칙상 맨 앞으로 와서 엑셀 열 순서가 컬럼 정의(그리드)와 달라진다.
  const worksheet = XLSX.utils.json_to_sheet(sheetData, columns ? { header: columns.map((c) => c.header) } : undefined);

  if (columns) {
    worksheet["!cols"] = columns.map((col) => (col.hidden ? { wch: col.width || 15, hidden: true } : { wch: col.width || 15 }));
  }

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, sheetName);

  XLSX.writeFile(workbook, fileName);
}


/** 제목이 없을 때 쓰는 파일 이름. 화면은 자기 이름(예: 「작업지시」)을 `excelFileName` 의 fallback 으로 넘긴다. */
export const EXCEL_DEFAULT_NAME = "목록";

/**
 * 「{제목}_{yyyyMMdd}.xlsx」 — 파일 이름에 못 쓰는 글자는 _ 로 바꾸고 제목은 80자로 자른다.
 * 제목이 없거나 공백뿐이면 fallback(기본 「목록」)을 쓴다.
 */
export function excelFileName(title: string | undefined, ymd: string, fallback: string = EXCEL_DEFAULT_NAME): string {
  // eslint-disable-next-line no-control-regex
  const base = (title ?? "").replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").trim().slice(0, 80);
  return `${base || fallback}_${ymd}.xlsx`;
}

/** 한글 등 넓은 글자는 2칸으로 센다. */
function textWidth(v: unknown): number {
  if (v === null || v === undefined) return 0;
  let n = 0;
  for (const ch of String(v)) n += ch.charCodeAt(0) > 0xff ? 2 : 1;
  return n;
}

/**
 * 엑셀 컬럼 — 그리드 컬럼 순서·제목 그대로, 폭은 제목과 앞 100행 값의 길이로 어림(8~50).
 * `excludeKeys` 에 든 key 의 컬럼은 뺀다(화면이 그리드용으로만 쓰는 행 키 같은 칸). `hidden` 인 컬럼은 숨긴 열로 넘긴다.
 * `exportToExcel` 은 제목을 행 객체의 키로 쓰므로, 겹치는 제목은 뒤 컬럼에 「(2)」처럼 번호를 붙여 값이 덮이지 않게 한다.
 * 번호는 보이는 컬럼이 먼저 받는다 — 앞 컬럼을 숨겨도 보이는 컬럼이 「제목(2)」가 되지 않게, 숨긴 컬럼이 번호를 받는다.
 */
export function toExcelColumns(
  columns: readonly { key: string; header?: string; hidden?: boolean }[],
  rows: readonly Record<string, unknown>[],
  excludeKeys: readonly string[] = [],
): ExcelColumn[] {
  const sample = rows.slice(0, 100);
  const kept = columns.filter((c) => !excludeKeys.includes(c.key));
  const used = new Set<string>();
  const headers = new Map<number, string>();
  const claim = (c: (typeof kept)[number], i: number) => {
    const base = c.header || c.key;
    let header = base;
    for (let n = 2; used.has(header); n += 1) header = `${base}(${n})`;
    used.add(header);
    headers.set(i, header);
  };
  kept.forEach((c, i) => !c.hidden && claim(c, i));
  kept.forEach((c, i) => c.hidden && claim(c, i));
  return kept.map((c, i) => {
    const header = headers.get(i)!;
    const widest = Math.max(textWidth(header), ...sample.map((r) => textWidth(r[c.key])));
    const col: ExcelColumn = { key: c.key, header, width: Math.min(50, Math.max(8, widest + 2)) };
    if (c.hidden) col.hidden = true;
    return col;
  });
}

/** @deprecated 같은 모듈의 `exportToExcel` 을 쓴다. */
export const gfn_exportToExcel = exportToExcel;

/** `importExcel` 선택 값. */
export interface ImportExcelOptions {
  /** 읽을 시트. 이름(문자열) 또는 0부터 센 순번(숫자). 기본은 첫 시트(0). */
  sheet?: string | number;
  /** 머리 줄의 엑셀 줄 번호(1부터). 기본 1. 이 줄 위의 줄은 버린다. */
  headerRow?: number;
}

/** `importExcel` 결과. */
export interface ImportExcelResult {
  /** 파일의 시트 이름 전체(파일 순서). */
  sheetNames: string[];
  /** 읽은 시트 이름. */
  sheet: string;
  /** 머리 줄 이름(앞뒤 공백 뺌). 빈 칸은 「열n」(n = 1부터 센 열 번호), 겹치는 이름은 뒤 열에 「(2)」 를 붙인다. */
  header: string[];
  /** 머리 줄 아래 행. 키는 `header` 이름이고 빈 칸은 `""` 이다. 모든 칸이 빈 행은 뺀다. */
  rows: Record<string, unknown>[];
}

/** BOM(U+FEFF)을 뗀다. 엑셀이 저장한 UTF-8 CSV 앞에 붙는다. */
function stripBom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

/** File·Blob 을 ArrayBuffer 로 읽는다. `arrayBuffer()` 가 없는 환경은 FileReader 로 읽는다. */
function readArrayBuffer(file: Blob): Promise<ArrayBuffer> {
  if (typeof file.arrayBuffer === "function") return file.arrayBuffer();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error ?? new Error("파일을 읽지 못했습니다."));
    reader.readAsArrayBuffer(file);
  });
}

/** File·Blob 을 UTF-8 글로 읽는다. */
function readText(file: Blob): Promise<string> {
  if (typeof file.text === "function") return file.text();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(reader.error ?? new Error("파일을 읽지 못했습니다."));
    reader.readAsText(file, "UTF-8");
  });
}

/** 칸 값이 비었는지(null·undefined·공백뿐인 글). */
function isBlankCell(v: unknown): boolean {
  return v === null || v === undefined || (typeof v === "string" && v.trim() === "");
}

/**
 * 머리 줄 이름 목록을 만든다. 앞뒤 공백을 빼고, 빈 칸은 「열n」, 겹치는 이름은 뒤 열에 「(2)」「(3)」 을 붙인다.
 * `importExcel` 안에서 쓰며, 시험을 위해 내보낸다.
 */
export function toExcelHeader(cells: readonly unknown[]): string[] {
  const used = new Set<string>();
  return cells.map((c, i) => {
    const base = isBlankCell(c) ? `열${i + 1}` : String(c).trim();
    let name = base;
    for (let n = 2; used.has(name); n += 1) name = `${base}(${n})`;
    used.add(name);
    return name;
  });
}

/**
 * 머리 줄에 없는 필수 이름을 돌려준다. 대소문자와 앞뒤 공백은 무시한다. 다 있으면 빈 배열.
 * 예: `missingExcelHeaders(header, ["OWNER", "TABLE_NAME"])`.
 */
export function missingExcelHeaders(header: readonly string[], required: readonly string[]): string[] {
  const have = new Set(header.map((h) => h.trim().toUpperCase()));
  return required.filter((r) => !have.has(r.trim().toUpperCase()));
}

/**
 * 엑셀(.xlsx·.xls)·CSV 파일을 브라우저에서 읽어 시트 하나를 머리 줄 이름을 키로 한 행 목록으로 돌려준다.
 *
 * - `xlsx`(SheetJS)를 호출 시점에 불러온다(`exportToExcel` 과 같다).
 * - CSV(파일 이름이 `.csv`)는 UTF-8 글로 읽는다. 앞의 BOM 은 뗀다. CSV 값은 모두 글(string)이다(00123 이 123 이 되지 않는다).
 * - 엑셀 값은 칸의 값 그대로다(숫자는 number, 글은 string). 날짜 칸은 엑셀 일련번호(number)로 온다.
 * - 시트가 없거나 머리 줄 번호가 범위 밖이면 Error 를 던진다.
 */
export async function importExcel(file: File, opts: ImportExcelOptions = {}): Promise<ImportExcelResult> {
  const XLSX = await import("xlsx");
  const isCsv = /\.csv$/i.test(file.name ?? "");
  const workbook = isCsv
    ? // raw: true — CSV 값을 숫자·날짜로 바꾸지 않는다(00123 → 123, 1-2 → 날짜 일련번호가 되지 않게). CSV 값은 모두 글이다.
      XLSX.read(stripBom(await readText(file)), { type: "string", raw: true })
    : XLSX.read(await readArrayBuffer(file), { type: "array" });

  const sheetNames = [...workbook.SheetNames];
  const want = opts.sheet ?? 0;
  const sheet = typeof want === "number" ? sheetNames[want] : sheetNames.find((n) => n === want);
  if (sheet === undefined || !workbook.Sheets[sheet]) {
    throw new Error(`시트 「${String(want)}」 이(가) 파일에 없습니다.`);
  }

  const headerRow = opts.headerRow ?? 1;
  if (!Number.isInteger(headerRow) || headerRow < 1) {
    throw new Error(`머리 줄 번호는 1 이상의 정수여야 합니다(받은 값: ${String(headerRow)}).`);
  }

  // header: 1 → 줄마다 칸 배열. blankrows: true 로 받아야 줄 번호가 엑셀 줄 번호와 맞는다(빈 줄은 아래에서 뺀다).
  // 시트 범위(!ref)가 A1 이 아닌 곳에서 시작하면 앞의 빈 줄을 채워 줄 번호를 맞춘다.
  const ws = workbook.Sheets[sheet];
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: "", blankrows: true, raw: true });
  const range = ws["!ref"] ? XLSX.utils.decode_range(ws["!ref"]) : null;
  const firstRow = range ? range.s.r : 0;
  const firstCol = range ? range.s.c : 0;
  const lines: unknown[][] = [
    ...Array.from({ length: firstRow }, () => [] as unknown[]),
    ...matrix.map((line) => [...Array.from({ length: firstCol }, () => ""), ...line]),
  ];

  if (headerRow > lines.length) {
    throw new Error(`머리 줄 ${headerRow} 번 줄이 시트에 없습니다(시트 줄 수: ${lines.length}).`);
  }
  const header = toExcelHeader(lines[headerRow - 1]);

  const rows: Record<string, unknown>[] = [];
  for (const line of lines.slice(headerRow)) {
    if (line.every(isBlankCell)) continue;
    const row: Record<string, unknown> = {};
    header.forEach((name, i) => {
      const v = line[i];
      row[name] = v === null || v === undefined ? "" : v;
    });
    rows.push(row);
  }
  return { sheetNames, sheet, header, rows };
}
