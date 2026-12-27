import JSZip from "jszip";

export type Matrix = string[][];

export function parseCSV(input: string): Matrix {
  const rows: Matrix = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (quoted) {
      if (ch === '"' && input[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && input[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += ch;
  }
  if (quoted) throw new Error("CSV contains an unclosed quoted field.");
  if (row.length || cell) { row.push(cell); rows.push(row); }
  return rows;
}

const escapeXml = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");

function columnLabel(index: number) {
  let name = "";
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
  return name;
}

function columnIndex(address: string) {
  const letters = address.replace(/\d/g, "").toUpperCase();
  return [...letters].reduce((n, letter) => n * 26 + letter.charCodeAt(0) - 64, 0) - 1;
}

export async function readSpreadsheet(file: File): Promise<Matrix> {
  if (file.name.toLowerCase().endsWith(".csv")) return parseCSV(await file.text());
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const sst = zip.file("xl/sharedStrings.xml") ? new DOMParser().parseFromString(await zip.file("xl/sharedStrings.xml")!.async("text"), "application/xml") : null;
  const strings = sst ? Array.from(sst.getElementsByTagName("si"), (node) => Array.from(node.getElementsByTagName("t"), (t) => t.textContent || "").join("")) : [];
  const worksheet = Object.keys(zip.files).filter((name) => /^xl\/worksheets\/sheet\d+\.xml$/.test(name)).sort()[0];
  if (!worksheet) throw new Error("No readable worksheet found. This editor supports basic XLSX files only.");
  const xml = new DOMParser().parseFromString(await zip.file(worksheet)!.async("text"), "application/xml");
  if (xml.getElementsByTagName("parsererror").length) throw new Error("Invalid worksheet XML.");
  const table: Matrix = [];
  const rows = Array.from(xml.getElementsByTagName("row")).slice(0, 500);
  for (const row of rows) {
    const rowIndex = Math.max(0, Number(row.getAttribute("r") || table.length + 1) - 1);
    if (rowIndex > 499) break;
    while (table.length <= rowIndex) table.push([]);
    for (const cell of Array.from(row.getElementsByTagName("c"))) {
      const column = columnIndex(cell.getAttribute("r") || "A1");
      if (column < 0 || column > 49) continue;
      const type = cell.getAttribute("t");
      const raw = cell.getElementsByTagName("v")[0]?.textContent || "";
      const inline = cell.getElementsByTagName("is")[0];
      const value = type === "s" ? strings[Number(raw)] || "" : type === "inlineStr" ? inline?.textContent || "" : raw;
      table[rowIndex][column] = value;
    }
  }
  return table.length ? table : [[""]];
}

export async function writeXlsx(matrix: Matrix): Promise<Blob> {
  const zip = new JSZip();
  const rows = matrix.slice(0, 500).map((row, r) => {
    const cells = row.slice(0, 50).map((value, c) => `<c r="${columnLabel(c)}${r + 1}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(String(value ?? ""))}</t></is></c>`).join("");
    return `<row r="${r + 1}">${cells}</row>`;
  }).join("");
  zip.file("[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`);
  zip.file("_rels/.rels", `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`);
  zip.file("xl/workbook.xml", `<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="DocuFree" sheetId="1" r:id="rId1"/></sheets></workbook>`);
  zip.file("xl/_rels/workbook.xml.rels", `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`);
  zip.file("xl/worksheets/sheet1.xml", `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rows}</sheetData></worksheet>`);
  return zip.generateAsync({ type: "blob", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}
