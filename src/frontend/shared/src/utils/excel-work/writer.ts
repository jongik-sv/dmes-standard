/**
 * 표(build.ts)를 xlsx 부품 XML 로 쓴다 — 데이터 시트(머리글·계산 열·필터·숨긴 행·합계 행)와 피벗 시트(미리 채운 결과 + 피벗 정의).
 * 글 칸은 늘 글(inlineStr)로 쓴다: `=` 로 시작해도 수식이 되지 않는다. 수식은 계산 열·합계 행에서 이 모듈이 만든 것만 쓴다.
 * 피벗 캐시는 레코드 없이(saveData 0) 열 때 새로 계산(refreshOnLoad 1)하게 하고, 결과는 시트 칸에 미리 써 둔다.
 */
import { FormulaError, toExcel, type CellValue } from "./formula";
import { pivotGrid, BLANK_ITEM } from "./pivot";
import type { Table, TablePivot, TableValue } from "./build";
import type { ZipEntry } from "./zip";

const NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const NS_R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const NS_PR = "http://schemas.openxmlformats.org/package/2006/relationships";
const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/";
const CT = "application/vnd.openxmlformats-officedocument.spreadsheetml.";
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

const XF_NORMAL = 0;
const XF_BOLD = 1;
const XF_NUMBER = 2;
const XF_NUMBER_BOLD = 3;

/** XML 에 못 쓰는 제어 글자를 빼고 이스케이프한다. 엑셀 칸 글 상한 32,767자. */
export function xmlText(s: string): string {
  return s
    .slice(0, 32_767)
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** 0 → A, 25 → Z, 26 → AA. */
export function colName(i: number): string {
  let s = "";
  let n = i + 1;
  while (n > 0) {
    const m = (n - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

const quoteSheet = (name: string) => `'${name.replace(/'/g, "''")}'`;
const numText = (n: number) => (Number.isInteger(n) ? String(n) : String(Number(n.toPrecision(15))));

function valueCell(ref: string, v: TableValue, style = XF_NORMAL): string {
  const s = style ? ` s="${style}"` : "";
  if (v === null || v === "") return style ? `<c r="${ref}"${s}/>` : "";
  if (v instanceof FormulaError) return `<c r="${ref}"${s} t="e"><v>${v.code}</v></c>`;
  if (typeof v === "number") return Number.isFinite(v) ? `<c r="${ref}"${s}><v>${numText(v)}</v></c>` : "";
  if (typeof v === "boolean") return `<c r="${ref}"${s} t="b"><v>${v ? 1 : 0}</v></c>`;
  const text = xmlText(v);
  const space = /^\s|\s$/.test(v) ? ' xml:space="preserve"' : "";
  return `<c r="${ref}"${s} t="inlineStr"><is><t${space}>${text}</t></is></c>`;
}

function formulaCell(ref: string, formula: string, v: TableValue, style = XF_NORMAL): string {
  const s = style ? ` s="${style}"` : "";
  const f = `<f>${xmlText(formula)}</f>`;
  if (v instanceof FormulaError) return `<c r="${ref}"${s} t="e">${f}<v>${v.code}</v></c>`;
  if (typeof v === "number") return `<c r="${ref}"${s}>${f}<v>${Number.isFinite(v) ? numText(v) : 0}</v></c>`;
  if (typeof v === "boolean") return `<c r="${ref}"${s} t="b">${f}<v>${v ? 1 : 0}</v></c>`;
  return `<c r="${ref}"${s} t="str">${f}<v>${xmlText(v === null ? "" : String(v))}</v></c>`;
}

function colsXml(widths: readonly { width: number; hidden?: boolean }[]): string {
  if (widths.length === 0) return "";
  return `<cols>${widths
    .map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${Math.min(80, Math.max(4, w.width))}" customWidth="1"${w.hidden ? ' hidden="1"' : ""}/>`)
    .join("")}</cols>`;
}

const FILTER_OPERATOR: Record<string, string> = { "=": "equal", "<>": "notEqual", ">": "greaterThan", ">=": "greaterThanOrEqual", "<": "lessThan", "<=": "lessThanOrEqual" };

function dataSheetXml(t: Table, selected: boolean): string {
  const n = t.rows.length;
  const lastCol = colName(t.cols.length - 1);
  const rows: string[] = [];
  rows.push(`<row r="1">${t.cols.map((c, i) => valueCell(`${colName(i)}1`, c.header, XF_BOLD)).join("")}</row>`);
  t.rows.forEach((r, ri) => {
    const rn = ri + 2;
    const cells = t.cols
      .map((c, ci) => {
        const ref = `${colName(ci)}${rn}`;
        if (c.formula && c.refs) {
          const refs = c.refs;
          return formulaCell(ref, toExcel(c.formula, (k) => `${colName(refs.get(k)!)}${rn}`), r[ci], c.number ? XF_NUMBER : XF_NORMAL);
        }
        return valueCell(ref, r[ci], c.number ? XF_NUMBER : XF_NORMAL);
      })
      .join("");
    rows.push(`<row r="${rn}"${t.hidden[ri] ? ' hidden="1"' : ""}>${cells}</row>`);
  });
  if (t.totalRow) {
    // 데이터 바로 밑에 붙이면 엑셀이 열 때 필터 범위를 합계 행까지 늘린다 — 빈 줄 하나를 둔다.
    const rn = n + 3;
    const labelAt = t.cols.findIndex((_c, i) => !t.totalCols.has(i));
    const cells = t.cols
      .map((c, ci) => {
        const ref = `${colName(ci)}${rn}`;
        if (t.totalCols.has(ci)) {
          const sum = t.rows.reduce((s, r, ri) => (t.hidden[ri] || typeof r[ci] !== "number" ? s : s + (r[ci] as number)), 0);
          return formulaCell(ref, `SUBTOTAL(109,${colName(ci)}2:${colName(ci)}${n + 1})`, sum, XF_NUMBER_BOLD);
        }
        return ci === labelAt ? valueCell(ref, "합계", XF_BOLD) : "";
      })
      .join("");
    rows.push(`<row r="${rn}">${cells}</row>`);
  }
  const filterCols = t.filters
    .map((f) => {
      if (f.kind === "values") {
        const vals = f.texts.map((x) => {
          // 칸에 보이는 글과 같은 대소문자로 적는다.
          const hit = t.rows.find((r) => String(r[f.col] ?? "").trim().toLowerCase() === x);
          return `<filter val="${xmlText(hit ? String(hit[f.col]).trim() : x)}"/>`;
        });
        return `<filterColumn colId="${f.col}"><filters${f.blank ? ' blank="1"' : ""}>${vals.join("")}</filters></filterColumn>`;
      }
      return `<filterColumn colId="${f.col}"><customFilters><customFilter operator="${FILTER_OPERATOR[f.op]}" val="${xmlText(String(f.value))}"/></customFilters></filterColumn>`;
    })
    .join("");
  const autoFilter = `<autoFilter ref="A1:${lastCol}${n + 1}">${filterCols}</autoFilter>`;
  const view = `<sheetViews><sheetView workbookViewId="0"${selected ? ' tabSelected="1"' : ""}><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>`;
  const dim = `<dimension ref="A1:${lastCol}${n + (t.totalRow ? 3 : 1)}"/>`;
  return `${HEAD}<worksheet xmlns="${NS}" xmlns:r="${NS_R}">${dim}${view}<sheetFormatPr defaultRowHeight="16.5"/>${colsXml(t.cols)}<sheetData>${rows.join("")}</sheetData>${autoFilter}</worksheet>`;
}

const PIVOT_TOP = 3; // 엑셀 기본처럼 A3 에서 시작(위 두 줄은 설명).

function pivotSheetXml(t: Table, p: TablePivot, selected: boolean): string {
  const headers = t.cols.map((c) => c.header);
  const grid = pivotGrid(p.result, p.spec, headers);
  const headRows = p.spec.columns.length > 0 && p.spec.values.length > 1 ? 2 : 1;
  const note = `${t.sheetName} 피벗 — 행: ${p.spec.rows.map((f) => headers[f]).join(", ")}${p.spec.columns.length ? ` / 열: ${p.spec.columns.map((f) => headers[f]).join(", ")}` : ""} / 값: ${p.spec.values.map((v) => v.name).join(", ")}`;
  const rows: string[] = [`<row r="1">${valueCell("A1", note)}</row>`];
  grid.forEach((line, i) => {
    const rn = PIVOT_TOP + i;
    const bold = i < headRows || i === grid.length - 1;
    const cells = line
      .map((v, ci) => valueCell(`${colName(ci)}${rn}`, v, typeof v === "number" ? (bold ? XF_NUMBER_BOLD : XF_NUMBER) : bold ? XF_BOLD : XF_NORMAL))
      .join("");
    rows.push(`<row r="${rn}">${cells}</row>`);
  });
  const width = Math.max(...grid.map((l) => l.length));
  const widths = Array.from({ length: width }, (_, ci) => ({
    width: Math.min(40, Math.max(10, ...grid.map((l) => [...String(l[ci] ?? "")].reduce((w, ch) => w + (ch.charCodeAt(0) > 0x2e80 ? 2 : 1), 0) + 2))),
  }));
  const view = `<sheetViews><sheetView workbookViewId="0"${selected ? ' tabSelected="1"' : ""}/></sheetViews>`;
  return `${HEAD}<worksheet xmlns="${NS}" xmlns:r="${NS_R}">${view}<sheetFormatPr defaultRowHeight="16.5"/>${colsXml(widths)}<sheetData>${rows.join("")}</sheetData></worksheet>`;
}

function sharedItemsXml(items: readonly CellValue[] | undefined, t: Table, field: number): string {
  if (items) {
    const hasBlank = items.some((v) => v === null || v === "");
    const nums = items.filter((v): v is number => typeof v === "number");
    const strs = items.filter((v) => typeof v === "string" && v !== "");
    const bools = items.filter((v) => typeof v === "boolean");
    const attrs: string[] = [];
    if (strs.length === 0 && bools.length === 0) attrs.push('containsSemiMixedTypes="0"', 'containsString="0"');
    if (nums.length > 0) {
      attrs.push('containsNumber="1"');
      if (nums.every(Number.isInteger)) attrs.push('containsInteger="1"');
      attrs.push(`minValue="${numText(Math.min(...nums))}"`, `maxValue="${numText(Math.max(...nums))}"`);
      if (strs.length > 0 || bools.length > 0) attrs.push('containsMixedTypes="1"');
    }
    if (hasBlank) attrs.push('containsBlank="1"');
    const body = items
      .map((v) => (v === null || v === "" ? "<m/>" : typeof v === "number" ? `<n v="${numText(v)}"/>` : typeof v === "boolean" ? `<b v="${v ? 1 : 0}"/>` : `<s v="${xmlText(v)}"/>`))
      .join("");
    return `<sharedItems ${[...attrs, `count="${items.length}"`].join(" ")}>${body}</sharedItems>`;
  }
  const col = t.cols[field];
  const vals = t.rows.map((r) => r[field]);
  const blank = vals.some((v) => v === null || v === "");
  if (col.number) {
    const nums = vals.filter((v): v is number => typeof v === "number");
    if (nums.length === 0) return `<sharedItems containsBlank="1"/>`;
    return `<sharedItems containsSemiMixedTypes="0" containsString="0" containsNumber="1"${nums.every(Number.isInteger) ? ' containsInteger="1"' : ""} minValue="${numText(Math.min(...nums))}" maxValue="${numText(Math.max(...nums))}"${blank ? ' containsBlank="1"' : ""}/>`;
  }
  return blank ? `<sharedItems containsBlank="1"/>` : "<sharedItems/>";
}

function pivotCacheXml(t: Table, p: TablePivot): string {
  const lastCol = colName(t.cols.length - 1);
  const fields = t.cols
    .map((c, i) => `<cacheField name="${xmlText(c.header)}" numFmtId="0">${sharedItemsXml(p.result.items.get(i), t, i)}</cacheField>`)
    .join("");
  return (
    `${HEAD}<pivotCacheDefinition xmlns="${NS}" xmlns:r="${NS_R}" refreshOnLoad="1" saveData="0" recordCount="0" createdVersion="3" refreshedVersion="3" minRefreshableVersion="3">` +
    `<cacheSource type="worksheet"><worksheetSource ref="A1:${lastCol}${t.rows.length + 1}" sheet="${xmlText(t.sheetName)}"/></cacheSource>` +
    `<cacheFields count="${t.cols.length}">${fields}</cacheFields></pivotCacheDefinition>`
  );
}

function pivotTableXml(t: Table, p: TablePivot, cacheId: number): string {
  const { spec, result } = p;
  const grid = pivotGrid(result, spec, t.cols.map((c) => c.header));
  const headRows = spec.columns.length > 0 && spec.values.length > 1 ? 2 : 1;
  const width = Math.max(...grid.map((l) => l.length));
  const ref = `A${PIVOT_TOP}:${colName(width - 1)}${PIVOT_TOP + grid.length - 1}`;
  const dataFields = new Set(spec.values.map((v) => v.field));
  const pivotFields = t.cols
    .map((_c, i) => {
      const axis = spec.rows.includes(i) ? "axisRow" : spec.columns.includes(i) ? "axisCol" : null;
      const df = dataFields.has(i) ? ' dataField="1"' : "";
      if (!axis) return `<pivotField${df} showAll="0"/>`;
      const items = result.items.get(i) ?? [];
      return `<pivotField axis="${axis}"${df} showAll="0"><items count="${items.length + 1}">${items.map((_v, x) => `<item x="${x}"/>`).join("")}<item t="default"/></items></pivotField>`;
    })
    .join("");
  const rowFields = `<rowFields count="${spec.rows.length}">${spec.rows.map((f) => `<field x="${f}"/>`).join("")}</rowFields>`;
  const colList = [...spec.columns, ...(spec.values.length > 1 ? [-2] : [])];
  const colFields = colList.length ? `<colFields count="${colList.length}">${colList.map((f) => `<field x="${f}"/>`).join("")}</colFields>` : "";
  const dataXml = `<dataFields count="${spec.values.length}">${spec.values
    .map((v) => `<dataField name="${xmlText(v.name)}" fld="${v.field}"${v.func === "sum" ? "" : ` subtotal="${v.func}"`} baseField="0" baseItem="0"/>`)
    .join("")}</dataFields>`;
  return (
    `${HEAD}<pivotTableDefinition xmlns="${NS}" name="${xmlText(p.name)}" cacheId="${cacheId}" applyNumberFormats="0" applyBorderFormats="0" applyFontFormats="0" applyPatternFormats="0" applyAlignmentFormats="0" applyWidthHeightFormats="1" dataCaption="값" updatedVersion="3" minRefreshableVersion="3" createdVersion="3" useAutoFormatting="1" itemPrintTitles="1" indent="0" outline="1" outlineData="1">` +
    `<location ref="${ref}" firstHeaderRow="1" firstDataRow="${headRows}" firstDataCol="${spec.rows.length}"/>` +
    `<pivotFields count="${t.cols.length}">${pivotFields}</pivotFields>${rowFields}${colFields}${dataXml}` +
    `<pivotTableStyleInfo name="PivotStyleLight16" showRowHeaders="1" showColHeaders="1" showRowStripes="0" showColStripes="0" showLastColumn="1"/></pivotTableDefinition>`
  );
}

const STYLES =
  `${HEAD}<styleSheet xmlns="${NS}">` +
  `<fonts count="2"><font><sz val="11"/><name val="맑은 고딕"/><family val="3"/></font><font><b/><sz val="11"/><name val="맑은 고딕"/><family val="3"/></font></fonts>` +
  `<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>` +
  `<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>` +
  `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>` +
  `<cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>` +
  `<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs>` +
  `<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

const rels = (list: readonly [string, string, string][]) =>
  `${HEAD}<Relationships xmlns="${NS_PR}">${list.map(([id, type, target]) => `<Relationship Id="${id}" Type="${REL}${type}" Target="${target}"/>`).join("")}</Relationships>`;

/** 표를 xlsx 부품 목록으로. 첫 피벗 시트(없으면 데이터 시트)를 열어 둔다. */
export function workbookEntries(t: Table): ZipEntry[] {
  const enc = new TextEncoder();
  const files: [string, string][] = [];
  const np = t.pivots.length;
  const activeSheet = np > 0 ? 1 : 0;
  files.push(["xl/worksheets/sheet1.xml", dataSheetXml(t, activeSheet === 0)]);
  t.pivots.forEach((p, i) => {
    files.push([`xl/worksheets/sheet${i + 2}.xml`, pivotSheetXml(t, p, activeSheet === i + 1)]);
    files.push([`xl/worksheets/_rels/sheet${i + 2}.xml.rels`, rels([["rId1", "pivotTable", `../pivotTables/pivotTable${i + 1}.xml`]])]);
    files.push([`xl/pivotTables/pivotTable${i + 1}.xml`, pivotTableXml(t, p, i + 1)]);
    files.push([`xl/pivotTables/_rels/pivotTable${i + 1}.xml.rels`, rels([["rId1", "pivotCacheDefinition", `../pivotCache/pivotCacheDefinition${i + 1}.xml`]])]);
    files.push([`xl/pivotCache/pivotCacheDefinition${i + 1}.xml`, pivotCacheXml(t, p)]);
  });
  const sheets = [t.sheetName, ...t.pivots.map((p) => p.sheet)];
  const lastCol = colName(t.cols.length - 1);
  const workbook =
    `${HEAD}<workbook xmlns="${NS}" xmlns:r="${NS_R}">` +
    `<bookViews><workbookView activeTab="${activeSheet}"/></bookViews>` +
    `<sheets>${sheets.map((s, i) => `<sheet name="${xmlText(s)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets>` +
    `<definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">${xmlText(`${quoteSheet(t.sheetName)}!$A$1:$${lastCol}$${t.rows.length + 1}`)}</definedName></definedNames>` +
    `<calcPr calcId="191029" fullCalcOnLoad="1"/>` +
    (np > 0 ? `<pivotCaches>${t.pivots.map((_p, i) => `<pivotCache cacheId="${i + 1}" r:id="rId${sheets.length + 2 + i}"/>`).join("")}</pivotCaches>` : "") +
    `</workbook>`;
  const wbRels: [string, string, string][] = [
    ...sheets.map((_s, i): [string, string, string] => [`rId${i + 1}`, "worksheet", `worksheets/sheet${i + 1}.xml`]),
    [`rId${sheets.length + 1}`, "styles", "styles.xml"],
    ...t.pivots.map((_p, i): [string, string, string] => [`rId${sheets.length + 2 + i}`, "pivotCacheDefinition", `pivotCache/pivotCacheDefinition${i + 1}.xml`]),
  ];
  const overrides = [
    `<Override PartName="/xl/workbook.xml" ContentType="${CT}sheet.main+xml"/>`,
    `<Override PartName="/xl/styles.xml" ContentType="${CT}styles+xml"/>`,
    ...sheets.map((_s, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${CT}worksheet+xml"/>`),
    ...t.pivots.flatMap((_p, i) => [
      `<Override PartName="/xl/pivotTables/pivotTable${i + 1}.xml" ContentType="${CT}pivotTable+xml"/>`,
      `<Override PartName="/xl/pivotCache/pivotCacheDefinition${i + 1}.xml" ContentType="${CT}pivotCacheDefinition+xml"/>`,
    ]),
  ];
  const contentTypes =
    `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
    `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>` +
    `${overrides.join("")}</Types>`;
  const all: [string, string][] = [
    ["[Content_Types].xml", contentTypes],
    ["_rels/.rels", rels([["rId1", "officeDocument", "xl/workbook.xml"]])],
    ["xl/workbook.xml", workbook],
    ["xl/_rels/workbook.xml.rels", rels(wbRels)],
    ["xl/styles.xml", STYLES],
    ...files,
  ];
  return all.map(([name, xml]) => ({ name, data: enc.encode(xml) }));
}

export { BLANK_ITEM };
