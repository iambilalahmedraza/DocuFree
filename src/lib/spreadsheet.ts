import JSZip from "jszip";
import { validateOfficeArchive } from "./office-archive";
import { styleRegistry, readCellStyles, type CellStyle } from "./sheet-styles";
import { columnLabel } from "./sheet-formulas";

export type Matrix = string[][];

export function parseCSV(input: string): Matrix {
  input = input.replace(/^\uFEFF/, "");
  const rows: Matrix = [];
  let row: string[] = [],
    cell = "",
    quoted = false,
    closed = false,
    started = false;
  const pushCell = () => {
    row.push(cell);
    cell = "";
    closed = false;
    started = false;
  };
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (quoted) {
      if (ch === '"' && input[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        quoted = false;
        closed = true;
      } else cell += ch;
    } else if (ch === ",") pushCell();
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && input[i + 1] === "\n") i++;
      pushCell();
      rows.push(row);
      row = [];
    } else if (ch === '"' && !started && !closed) {
      quoted = true;
      started = true;
    } else {
      if (closed || ch === '"')
        throw new Error("CSV contains an invalid quoted field.");
      started = true;
      cell += ch;
    }
  }
  if (quoted) throw new Error("CSV contains an unclosed quoted field.");
  if (row.length || started || closed) {
    pushCell();
    rows.push(row);
  }
  return rows;
}

// Keep account numbers and IDs with more than Excel's 15 significant digits as text.
// A leading apostrophe explicitly requests text in the editor.
export function isExcelNumber(value: string) {
  return (
    /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(value) &&
    Number.isFinite(Number(value)) &&
    value.replace(/[^0-9]/g, "").replace(/^0+/, "").length <= 15
  );
}
export function safeSpreadsheetFormula(value: string) {
  if (!value.startsWith("=")) return false;
  const input = value.slice(1).toUpperCase().replace(/\s/g, "");
  const tokens =
    input.match(/\$?[A-Z]+\$?\d+|[A-Z]+|\d*\.\d+|\d+\.?\d*|[()+*/,:-]/g) || [];
  // Only our local arithmetic grammar can be emitted as an active Excel formula.
  return (
    tokens.length > 0 &&
    tokens.length <= 500 &&
    tokens.join("") === input &&
    tokens.every(
      (t) =>
        !/^[A-Z]+$/.test(t) ||
        ["SUM", "AVERAGE", "MIN", "MAX", "COUNT"].includes(t),
    )
  );
}
export function safeCsvValue(value: string) {
  // CSV consumers may interpret quoted fields as executable formulas.
  const text = value.startsWith("'=") ? value.slice(1) : value;
  return /^\s*[=+@-]/.test(text) && !isExcelNumber(text) ? "'" + text : text;
}

const escapeXml = (value: string) =>
  value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");

function columnIndex(address: string) {
  const letters = address.replace(/\d/g, "").toUpperCase();
  return (
    [...letters].reduce((n, letter) => n * 26 + letter.charCodeAt(0) - 64, 0) -
    1
  );
}

export type WorkbookSheet = {
  name: string;
  rows: Matrix;
  styles?: Record<string, CellStyle>;
};
const xmlParser = (text: string) => {
  const xml = new DOMParser().parseFromString(text, "application/xml");
  if (xml.getElementsByTagName("parsererror").length)
    throw new Error("Invalid spreadsheet XML.");
  return xml;
};
export async function readWorkbook(file: File): Promise<WorkbookSheet[]> {
  if (!file.size || file.size > 30 * 1024 * 1024)
    throw new Error("Choose a non-empty spreadsheet up to 30 MB.");
  if (!/\.(xlsx|csv)$/i.test(file.name))
    throw new Error("Choose a CSV or XLSX spreadsheet.");
  if (file.name.toLowerCase().endsWith(".csv")) {
    const rows = parseCSV(await file.text());
    if (rows.length > 500 || rows.some((row) => row.length > 50))
      throw new Error("This editor supports up to 500 rows and 50 columns.");
    return [{ name: "Sheet 1", rows }];
  }
  const buffer = await file.arrayBuffer();
  validateOfficeArchive(buffer);
  const zip = await JSZip.loadAsync(buffer);
  const workbook = zip.file("xl/workbook.xml"),
    rels = zip.file("xl/_rels/workbook.xml.rels");
  if (!workbook || !rels) throw new Error("Workbook metadata is missing.");
  const wb = xmlParser(await workbook.async("text")),
    rel = xmlParser(await rels.async("text"));
  const map = new Map(
    Array.from(rel.getElementsByTagName("Relationship"), (node) => [
      node.getAttribute("Id"),
      node.getAttribute("Target"),
    ]),
  );
  const shared = zip.file("xl/sharedStrings.xml");
  const sst = shared ? xmlParser(await shared.async("text")) : null;
  const strings = sst
    ? Array.from(sst.getElementsByTagName("si"), (node) =>
        Array.from(
          node.getElementsByTagName("t"),
          (t) => t.textContent || "",
        ).join(""),
      )
    : [];
  const styleFile = zip.file("xl/styles.xml");
  const cellStyles = styleFile
    ? readCellStyles(xmlParser(await styleFile.async("text")))
    : [];
  const tabs = Array.from(wb.getElementsByTagName("sheet"));
  if (!tabs.length || tabs.length > 20)
    throw new Error("This editor supports 1–20 worksheets.");
  const sheets: WorkbookSheet[] = [];
  for (const tab of tabs) {
    const target = map.get(
      tab.getAttribute("r:id") ||
        tab.getAttributeNS(
          "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
          "id",
        ),
    );
    const path = target?.startsWith("/") ? target.slice(1) : `xl/${target}`;
    if (!target || !path.startsWith("xl/worksheets/") || path.includes(".."))
      throw new Error("Unsupported worksheet relationship.");
    const worksheet = zip.file(path);
    if (!worksheet) throw new Error("Worksheet is missing.");
    const xml = xmlParser(await worksheet.async("text"));
    const table: Matrix = [];
    const styles: Record<string, CellStyle> = {};
    for (const row of Array.from(xml.getElementsByTagName("row"))) {
      const rowIndex = Number(row.getAttribute("r") || table.length + 1) - 1;
      if (!Number.isInteger(rowIndex) || rowIndex < 0 || rowIndex > 499)
        throw new Error(
          "Worksheet exceeds the 500-row limit or has invalid rows.",
        );
      while (table.length <= rowIndex) table.push([]);
      for (const cell of Array.from(row.getElementsByTagName("c"))) {
        const column = columnIndex(cell.getAttribute("r") || "A1");
        if (column < 0) continue;
        if (column > 49)
          throw new Error("Worksheet exceeds the 50-column limit.");
        const style = cellStyles[Number(cell.getAttribute("s") || 0)];
        if (style && Object.keys(style).length)
          styles[columnLabel(column) + (rowIndex + 1)] = style;
        const type = cell.getAttribute("t");
        const raw = cell.getElementsByTagName("v")[0]?.textContent || "";
        const inline = cell.getElementsByTagName("is")[0];
        const value =
          type === "s"
            ? strings[Number(raw)] || ""
            : type === "inlineStr"
              ? inline?.textContent || ""
              : raw;
        const formulaNode = cell.getElementsByTagName("f")[0];
        const formula = formulaNode?.textContent;
        if (
          type === "s" &&
          (!/^\d+$/.test(raw) || Number(raw) >= strings.length)
        )
          throw new Error("Invalid shared string reference.");
        // Shared/array formula semantics cannot be round-tripped by this editor.
        if (
          formulaNode &&
          (!formula ||
            ["shared", "array", "dataTable"].includes(
              formulaNode.getAttribute("t") || "",
            ))
        )
          throw new Error(
            "This workbook contains shared or array formulas. Save a values-only copy before editing.",
          );
        table[rowIndex][column] = formula
          ? `=${formula}`
          : value.startsWith("=")
            ? "'" + value
            : value;
      }
    }
    sheets.push({
      name: tab.getAttribute("name") || `Sheet ${sheets.length + 1}`,
      rows: table.length ? table : [[""]],
      styles,
    });
  }
  return sheets;
}
export async function readSpreadsheet(file: File): Promise<Matrix> {
  return (await readWorkbook(file))[0].rows;
}

export async function writeWorkbook(sheets: WorkbookSheet[]): Promise<Blob> {
  if (!sheets.length || sheets.length > 20)
    throw new Error("Workbook must contain 1–20 sheets.");
  const zip = new JSZip();
  const registry = styleRegistry();
  const contentTypes: string[] = [],
    rels: string[] = [],
    names: string[] = [];
  sheets.forEach(({ name, rows: matrix, styles }, index) => {
    const id = index + 1;
    if (
      !name.trim() ||
      name.length > 31 ||
      /[\\/?*:\[\]]/.test(name) ||
      sheets
        .slice(0, index)
        .some((sheet) => sheet.name.toLowerCase() === name.toLowerCase())
    )
      throw new Error("Invalid or duplicate worksheet name.");
    if (matrix.length > 500 || matrix.some((row) => row.length > 50))
      throw new Error("Sheet exceeds 500 rows and 50 columns.");
    const rows = matrix
      .map((row, r) => {
        const cells = row
          .map((value, c) => {
            const ref = `${columnLabel(c)}${r + 1}`;
            const styleIndex = registry.index(styles?.[ref]);
            const styleAttr = styleIndex ? ` s="${styleIndex}"` : "";
            if (!value) return styleIndex ? `<c r="${ref}"${styleAttr}/>` : "";
            // Invalid XML control characters would create a corrupt workbook.
            if (
              [...value].some(
                (c) =>
                  c.charCodeAt(0) < 32 &&
                  c !== "\r" &&
                  c !== "\n" &&
                  c !== "\t",
              )
            )
              throw new Error(
                "A cell contains unsupported control characters.",
              );
            if (safeSpreadsheetFormula(value))
              return `<c r="${ref}"${styleAttr}><f>${escapeXml(value.slice(1))}</f></c>`;
            if (isExcelNumber(value))
              return `<c r="${ref}"${styleAttr}><v>${value}</v></c>`;
            return `<c r="${ref}"${styleAttr} t="inlineStr"><is><t xml:space="preserve">${escapeXml(value.startsWith("'=") ? value.slice(1) : value)}</t></is></c>`;
          })
          .join("");
        return `<row r="${r + 1}">${cells}</row>`;
      })
      .join("");
    contentTypes.push(
      `<Override PartName="/xl/worksheets/sheet${id}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
    );
    rels.push(
      `<Relationship Id="rId${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${id}.xml"/>`,
    );
    names.push(
      `<sheet name="${escapeXml(name)}" sheetId="${id}" r:id="rId${id}"/>`,
    );
    zip.file(
      `xl/worksheets/sheet${id}.xml`,
      `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rows}</sheetData></worksheet>`,
    );
  });
  zip.file("xl/styles.xml", registry.xml());
  contentTypes.push(
    '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>',
  );
  rels.push(
    '<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>',
  );
  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${contentTypes.join("")}</Types>`,
  );
  zip.file(
    "_rels/.rels",
    `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
  );
  zip.file(
    "xl/workbook.xml",
    `<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${names.join("")}</sheets><calcPr calcMode="auto" fullCalcOnLoad="1"/></workbook>`,
  );
  zip.file(
    "xl/_rels/workbook.xml.rels",
    `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels.join("")}</Relationships>`,
  );
  return zip.generateAsync({
    type: "blob",
    mimeType:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
}
export async function writeXlsx(matrix: Matrix): Promise<Blob> {
  return writeWorkbook([{ name: "DocuFree", rows: matrix }]);
}
