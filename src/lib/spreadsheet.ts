import JSZip from "jszip";
import { columnLabel } from "./sheet-formulas";

export type Matrix = string[][];

export function parseCSV(input: string): Matrix {
  const rows: Matrix = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (quoted) {
      if (ch === '"' && input[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && input[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (quoted) throw new Error("CSV contains an unclosed quoted field.");
  if (row.length || cell) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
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

export type WorkbookSheet = { name: string; rows: Matrix };
const xmlParser = (text: string) => {
  const xml = new DOMParser().parseFromString(text, "application/xml");
  if (xml.getElementsByTagName("parsererror").length)
    throw new Error("Invalid spreadsheet XML.");
  return xml;
};
export async function readWorkbook(file: File): Promise<WorkbookSheet[]> {
  if (file.name.toLowerCase().endsWith(".csv")) {
    const rows = parseCSV(await file.text());
    if (rows.length > 500 || rows.some((row) => row.length > 50))
      throw new Error("This editor supports up to 500 rows and 50 columns.");
    return [{ name: "Sheet 1", rows }];
  }
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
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
        const type = cell.getAttribute("t");
        const raw = cell.getElementsByTagName("v")[0]?.textContent || "";
        const inline = cell.getElementsByTagName("is")[0];
        const value =
          type === "s"
            ? strings[Number(raw)] || ""
            : type === "inlineStr"
              ? inline?.textContent || ""
              : raw;
        const formula = cell.getElementsByTagName("f")[0]?.textContent;
        table[rowIndex][column] = formula ? `=${formula}` : value;
      }
    }
    sheets.push({
      name: tab.getAttribute("name") || `Sheet ${sheets.length + 1}`,
      rows: table.length ? table : [[""]],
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
  const contentTypes: string[] = [],
    rels: string[] = [],
    names: string[] = [];
  sheets.forEach(({ name, rows: matrix }, index) => {
    const id = index + 1;
    if (matrix.length > 500 || matrix.some((row) => row.length > 50))
      throw new Error("Sheet exceeds 500 rows and 50 columns.");
    const rows = matrix
      .map((row, r) => {
        const cells = row
          .map((value, c) => {
            const ref = `${columnLabel(c)}${r + 1}`;
            if (!value) return "";
            if (value.startsWith("=") && value.length > 1)
              return `<c r="${ref}"><f>${escapeXml(value.slice(1))}</f></c>`;
            if (
              /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(value) &&
              Number.isFinite(Number(value))
            )
              return `<c r="${ref}"><v>${value}</v></c>`;
            return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(String(value))}</t></is></c>`;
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
