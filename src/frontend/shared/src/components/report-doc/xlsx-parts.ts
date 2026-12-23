/**
 * xlsx 꾸러미를 직접 쓰는 부품 — 서식 등록부, 시트 XML, 차트 그림판, 압축.
 * 시트 안 요소 순서는 스키마 순서를 지킨다(sheetPr·dimension·sheetViews·sheetFormatPr·cols·sheetData·autoFilter·mergeCells·pageMargins·pageSetup·headerFooter·rowBreaks·ignoredErrors·drawing).
 */
import { PALETTE, REPORT_FONT } from "./palette";
import { cleanText, escapeXml, quoteSheet } from "./text";

const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const NS_MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const NS_REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const NS_PKG_REL = "http://schemas.openxmlformats.org/package/2006/relationships";
const CT = "application/vnd.openxmlformats-officedocument";
export const XLSX_MIME = `${CT}.spreadsheetml.sheet`;

/** 엑셀이 한 칸에 받는 글자 수. */
const CELL_TEXT_MAX = 32767;
const DEFAULT_ROW_PT = 16.5;

/** 0부터 센 열 번호 → A, B, … AA. */
export function colName(index: number): string {
  let n = index + 1;
  let name = "";
  while (n > 0) {
    name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
    n = Math.floor((n - 1) / 26);
  }
  return name;
}

/** 0부터 센 열·행 → A1. */
export const cellRef = (col: number, row: number): string => `${colName(col)}${row + 1}`;

export interface CellStyle {
  size?: number;
  bold?: boolean;
  color?: string;
  fill?: string;
  /** 테두리를 그을 변. t 위, b 아래, l 왼쪽, r 오른쪽. */
  edges?: string;
  edgeColor?: string;
  align?: "left" | "center" | "right";
  valign?: "top" | "center" | "bottom";
  wrap?: boolean;
  indent?: number;
  numFmt?: string;
}

/** 같은 서식을 한 번만 적는 등록부. */
export class StyleBook {
  private fonts = [this.font({})];
  private fills = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>'];
  private borders = ["<border><left/><right/><top/><bottom/><diagonal/></border>"];
  private formats: string[] = [];
  private xfs = ['<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'];

  private font({ size = 10, bold, color = PALETTE.ink }: CellStyle): string {
    return `<font>${bold ? "<b/>" : ""}<sz val="${size}"/><color rgb="FF${color}"/><name val="${REPORT_FONT}"/><family val="3"/><charset val="129"/></font>`;
  }

  private static at(pool: string[], xml: string): number {
    const found = pool.indexOf(xml);
    return found >= 0 ? found : pool.push(xml) - 1;
  }

  private known = new WeakMap<CellStyle, [number?, number?]>();

  /** 서식 번호. 같은 서식 객체는 한 번만 계산한다(자료 시트는 칸이 많다). */
  id(style: CellStyle, quote = false): number {
    const found = this.known.get(style) ?? [];
    this.known.set(style, found);
    return (found[quote ? 1 : 0] ??= this.make(style, quote));
  }

  /** `quote` 는 =·+·-·@ 로 시작하는 글을 고쳐 쓸 때도 수식이 되지 않게 하는 표시다. */
  private make(style: CellStyle, quote: boolean): number {
    const { fill, edges = "", edgeColor = PALETTE.line, align, valign = "center", wrap, indent, numFmt } = style;
    const font = StyleBook.at(this.fonts, this.font(style));
    const fillId = fill ? StyleBook.at(this.fills, `<fill><patternFill patternType="solid"><fgColor rgb="FF${fill}"/><bgColor indexed="64"/></patternFill></fill>`) : 0;
    const side = (key: string, tag: string) => (edges.includes(key) ? `<${tag} style="thin"><color rgb="FF${edgeColor}"/></${tag}>` : `<${tag}/>`);
    const border = edges ? StyleBook.at(this.borders, `<border>${side("l", "left")}${side("r", "right")}${side("t", "top")}${side("b", "bottom")}<diagonal/></border>`) : 0;
    const format = !numFmt ? 0 : numFmt === "@" ? 49 : 164 + StyleBook.at(this.formats, numFmt);
    const alignment = `<alignment${align ? ` horizontal="${align}"` : ""} vertical="${valign}"${wrap ? ' wrapText="1"' : ""}${indent ? ` indent="${indent}"` : ""}/>`;
    return StyleBook.at(
      this.xfs,
      `<xf numFmtId="${format}" fontId="${font}" fillId="${fillId}" borderId="${border}" xfId="0"${format ? ' applyNumberFormat="1"' : ""} applyFont="1"${fillId ? ' applyFill="1"' : ""}${border ? ' applyBorder="1"' : ""} applyAlignment="1"${quote ? ' quotePrefix="1"' : ""}>${alignment}</xf>`,
    );
  }

  xml(): string {
    const formats = this.formats.map((code, i) => `<numFmt numFmtId="${164 + i}" formatCode="${escapeXml(code)}"/>`).join("");
    const pool = (tag: string, items: string[]) => `<${tag} count="${items.length}">${items.join("")}</${tag}>`;
    return (
      `${HEAD}<styleSheet xmlns="${NS_MAIN}">${formats ? `<numFmts count="${this.formats.length}">${formats}</numFmts>` : ""}` +
      `${pool("fonts", this.fonts)}${pool("fills", this.fills)}${pool("borders", this.borders)}` +
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
      `${pool("cellXfs", this.xfs)}<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles><dxfs count="0"/><tableStyles count="0" defaultTableStyle="TableStyleMedium2" defaultPivotStyle="PivotStyleLight16"/></styleSheet>`
    );
  }
}

/** 글 칸 내용. 글은 늘 `inlineStr` 로 적으므로 `=` 로 시작해도 수식이 되지 않는다. */
function inlineText(text: string): string {
  // 엑셀은 _x0041_ 꼴을 글자 코드로 읽는다. 앞 밑줄을 코드로 바꿔 적힌 그대로 보이게 한다.
  const body = escapeXml(cleanText(text).slice(0, CELL_TEXT_MAX).replace(/_(?=x[0-9a-f]{4}_)/gi, "_x005F_"));
  return `<is><t xml:space="preserve">${body}</t></is>`;
}

export interface ChartAnchor {
  /** 0부터 센 왼쪽 위·오른쪽 아래(그 칸은 넣지 않음) 칸. */
  from: { col: number; row: number };
  to: { col: number; row: number };
  xml: string;
  name: string;
  description: string;
}

/** 시트 한 장 — 칸·병합·행 높이를 모아 XML 로 만든다. 행·열은 모두 0부터 센다. */
export class SheetBuilder {
  private rows = new Map<number, Map<number, string>>();
  private heights = new Map<number, number>();
  private merges: string[] = [];
  readonly charts: ChartAnchor[] = [];
  widths: number[] = [];
  /** 이 행 위를 고정한다. */
  freezeRow = 0;
  autoFilter = "";
  gridLines = true;
  footer = "";
  /** 이 행 앞에서 쪽을 나눈다. */
  breaks: number[] = [];
  private maxCol = 0;
  private maxRow = 0;

  constructor(
    readonly name: string,
    private readonly styles: StyleBook,
  ) {}

  /** 칸 하나. 수는 수로, 나머지는 글로 적는다. null 은 서식만 있는 빈 칸이다. */
  cell(col: number, row: number, value: string | number | null, style: CellStyle = {}): void {
    const quote = typeof value === "string" && /^[=+\-@]/.test(value);
    const attrs = `r="${cellRef(col, row)}" s="${this.styles.id(style, quote)}"`;
    const xml =
      typeof value === "number" ? `<c ${attrs}><v>${value}</v></c>` : value ? `<c ${attrs} t="inlineStr">${inlineText(value)}</c>` : `<c ${attrs}/>`;
    if (!this.rows.has(row)) this.rows.set(row, new Map());
    this.rows.get(row)!.set(col, xml);
    this.maxCol = Math.max(this.maxCol, col);
    this.maxRow = Math.max(this.maxRow, row);
  }

  /** 여러 칸을 합친 칸. 테두리가 이어지도록 안쪽 칸에도 서식을 준다. */
  merged(col: number, row: number, cols: number, rowsCount: number, value: string | number | null, style: CellStyle = {}): void {
    const edges = style.edges ?? "";
    for (let r = 0; r < rowsCount; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        const keep = [...edges].filter((e) => (e === "t" && r === 0) || (e === "b" && r === rowsCount - 1) || (e === "l" && c === 0) || (e === "r" && c === cols - 1));
        this.cell(col + c, row + r, r === 0 && c === 0 ? value : null, { ...style, edges: keep.join("") });
      }
    }
    if (cols * rowsCount > 1) this.merges.push(`${cellRef(col, row)}:${cellRef(col + cols - 1, row + rowsCount - 1)}`);
  }

  height(row: number, points: number): void {
    this.heights.set(row, Math.min(409, Math.max(points, this.heights.get(row) ?? 0)));
    this.maxRow = Math.max(this.maxRow, row);
  }

  heightOf(row: number): number {
    return this.heights.get(row) ?? DEFAULT_ROW_PT;
  }

  xml(active: boolean, drawingRel: string): string {
    const numbers = [...new Set([...this.rows.keys(), ...this.heights.keys()])].sort((a, b) => a - b);
    const data = numbers
      .map((r) => {
        const cells = [...(this.rows.get(r) ?? [])].sort((a, b) => a[0] - b[0]).map(([, xml]) => xml);
        const ht = this.heights.get(r);
        return `<row r="${r + 1}"${ht ? ` ht="${ht.toFixed(2)}" customHeight="1"` : ""}>${cells.join("")}</row>`;
      })
      .join("");
    const pane = this.freezeRow
      ? `<pane ySplit="${this.freezeRow}" topLeftCell="A${this.freezeRow + 1}" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A${this.freezeRow + 1}" sqref="A${this.freezeRow + 1}"/>`
      : "";
    const cols = this.widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w.toFixed(2)}" customWidth="1"/>`).join("");
    return (
      `${HEAD}<worksheet xmlns="${NS_MAIN}" xmlns:r="${NS_REL}"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><dimension ref="A1:${cellRef(this.maxCol, this.maxRow)}"/>` +
      `<sheetViews><sheetView${this.gridLines ? "" : ' showGridLines="0"'}${active ? ' tabSelected="1"' : ""} workbookViewId="0">${pane}</sheetView></sheetViews>` +
      `<sheetFormatPr defaultRowHeight="${DEFAULT_ROW_PT}"/>${cols ? `<cols>${cols}</cols>` : ""}<sheetData>${data}</sheetData>` +
      (this.autoFilter ? `<autoFilter ref="${this.autoFilter}"/>` : "") +
      (this.merges.length ? `<mergeCells count="${this.merges.length}">${this.merges.map((m) => `<mergeCell ref="${m}"/>`).join("")}</mergeCells>` : "") +
      '<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.55" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/>' +
      `<headerFooter><oddFooter>${escapeXml(this.footer || "&C&P / &N")}</oddFooter></headerFooter>` +
      (this.breaks.length ? `<rowBreaks count="${this.breaks.length}" manualBreakCount="${this.breaks.length}">${this.breaks.map((r) => `<brk id="${r}" max="16383" man="1"/>`).join("")}</rowBreaks>` : "") +
      // 글로 적은 수(「0012」 등)에 초록 세모가 붙지 않게 한다.
      `<ignoredErrors><ignoredError sqref="A1:${cellRef(this.maxCol, this.maxRow)}" numberStoredAsText="1"/></ignoredErrors>${drawingRel ? `<drawing r:id="${drawingRel}"/>` : ""}</worksheet>`
    );
  }
}

const relsXml = (items: { id: string; type: string; target: string }[]) =>
  `${HEAD}<Relationships xmlns="${NS_PKG_REL}">${items.map((r) => `<Relationship Id="${r.id}" Type="${r.type}" Target="${r.target}"/>`).join("")}</Relationships>`;

function drawingXml(charts: readonly ChartAnchor[]): string {
  const point = (tag: string, p: { col: number; row: number }) =>
    `<xdr:${tag}><xdr:col>${p.col}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${p.row}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:${tag}>`;
  const frames = charts
    .map(
      (c, i) =>
        `<xdr:twoCellAnchor>${point("from", c.from)}${point("to", c.to)}<xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="${i + 2}" name="${escapeXml(c.name)}" descr="${escapeXml(c.description)}"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr>` +
        '<xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart">' +
        `<c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" r:id="rId${i + 1}"/></a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:twoCellAnchor>`,
    )
    .join("");
  return `${HEAD}<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="${NS_REL}">${frames}</xdr:wsDr>`;
}

export interface WorkbookMeta {
  title?: string;
  author?: string;
  /** 인쇄할 때 쪽마다 되풀이할 행(시트 번호 → 1부터 센 행 번호). */
  printTitleRows?: Map<number, number>;
}

/** 시트들을 xlsx 파일 바이트로 묶는다. */
export async function packWorkbook(sheets: readonly SheetBuilder[], styles: StyleBook, meta: WorkbookMeta = {}): Promise<ArrayBuffer> {
  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  /** 폴더 항목은 만들지 않는다 — 오피스가 쓰는 꾸러미에는 파일만 있다. */
  const put = (path: string, xml: string) => zip.file(path, xml, { createFolders: false });
  const overrides: [string, string][] = [
    ["/xl/workbook.xml", `${CT}.spreadsheetml.sheet.main+xml`],
    ["/xl/styles.xml", `${CT}.spreadsheetml.styles+xml`],
    ["/docProps/core.xml", "application/vnd.openxmlformats-package.core-properties+xml"],
    ["/docProps/app.xml", `${CT}.extended-properties+xml`],
  ];
  let chartNo = 0;
  let drawingNo = 0;
  sheets.forEach((sheet, i) => {
    const path = `xl/worksheets/sheet${i + 1}.xml`;
    overrides.push([`/${path}`, `${CT}.spreadsheetml.worksheet+xml`]);
    put(path, sheet.xml(i === 0, sheet.charts.length ? "rId1" : ""));
    if (sheet.charts.length === 0) return;
    drawingNo += 1;
    put(`xl/worksheets/_rels/sheet${i + 1}.xml.rels`, relsXml([{ id: "rId1", type: `${NS_REL}/drawing`, target: `../drawings/drawing${drawingNo}.xml` }]));
    put(`xl/drawings/drawing${drawingNo}.xml`, drawingXml(sheet.charts));
    overrides.push([`/xl/drawings/drawing${drawingNo}.xml`, `${CT}.drawing+xml`]);
    const links = sheet.charts.map((chart, k) => {
      chartNo += 1;
      put(`xl/charts/chart${chartNo}.xml`, chart.xml);
      overrides.push([`/xl/charts/chart${chartNo}.xml`, `${CT}.drawingml.chart+xml`]);
      return { id: `rId${k + 1}`, type: `${NS_REL}/chart`, target: `../charts/chart${chartNo}.xml` };
    });
    put(`xl/drawings/_rels/drawing${drawingNo}.xml.rels`, relsXml(links));
  });

  const defined = sheets.flatMap((sheet, i) => {
    const absolute = sheet.autoFilter.replace(/([A-Z]+)(\d+)/g, "$$$1$$$2");
    const titleRow = meta.printTitleRows?.get(i);
    return [
      sheet.autoFilter ? `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">${escapeXml(`${quoteSheet(sheet.name)}!${absolute}`)}</definedName>` : "",
      titleRow ? `<definedName name="_xlnm.Print_Titles" localSheetId="${i}">${escapeXml(`${quoteSheet(sheet.name)}!$${titleRow}:$${titleRow}`)}</definedName>` : "",
    ];
  });
  put(
    "xl/workbook.xml",
    `${HEAD}<workbook xmlns="${NS_MAIN}" xmlns:r="${NS_REL}"><workbookPr defaultThemeVersion="124226"/><bookViews><workbookView xWindow="0" yWindow="0" windowWidth="28800" windowHeight="15000"/></bookViews>` +
      `<sheets>${sheets.map((s, i) => `<sheet name="${escapeXml(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets>` +
      `${defined.join("") ? `<definedNames>${defined.join("")}</definedNames>` : ""}</workbook>`,
  );
  put(
    "xl/_rels/workbook.xml.rels",
    relsXml([
      ...sheets.map((_, i) => ({ id: `rId${i + 1}`, type: `${NS_REL}/worksheet`, target: `worksheets/sheet${i + 1}.xml` })),
      { id: `rId${sheets.length + 1}`, type: `${NS_REL}/styles`, target: "styles.xml" },
    ]),
  );
  put("xl/styles.xml", styles.xml());
  const now = new Date().toISOString().replace(/\.\d+Z$/, "Z");
  put(
    "docProps/core.xml",
    `${HEAD}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">` +
      `<dc:title>${escapeXml(meta.title)}</dc:title><dc:creator>${escapeXml(meta.author)}</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${now}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${now}</dcterms:modified></cp:coreProperties>`,
  );
  put("docProps/app.xml", `${HEAD}<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>Microsoft Excel</Application></Properties>`);
  put(
    "_rels/.rels",
    relsXml([
      { id: "rId1", type: `${NS_REL}/officeDocument`, target: "xl/workbook.xml" },
      { id: "rId2", type: "http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties", target: "docProps/core.xml" },
      { id: "rId3", type: `${NS_REL}/extended-properties`, target: "docProps/app.xml" },
    ]),
  );
  put(
    "[Content_Types].xml",
    `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>` +
      `${overrides.map(([part, type]) => `<Override PartName="${part}" ContentType="${type}"/>`).join("")}</Types>`,
  );
  return zip.generateAsync({ type: "arraybuffer", compression: "DEFLATE" });
}
