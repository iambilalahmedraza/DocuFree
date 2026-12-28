import { describe, expect, it } from "vitest";
import {
  parseCSV,
  isExcelNumber,
  safeCsvValue,
  safeSpreadsheetFormula,
  writeWorkbook,
} from "../../src/lib/spreadsheet";
import { calculateSheet } from "../../src/lib/sheet-formulas";
import JSZip from "jszip";

describe("spreadsheet data integrity", () => {
  it("preserves CSV BOM handling, escaped quotes and empty quoted fields", () => {
    expect(parseCSV('\uFEFF"","x""y"\r\n"multiline\ncell",')).toEqual([
      ["", 'x"y'],
      ["multiline\ncell", ""],
    ]);
    expect(parseCSV('""')).toEqual([[""]]);
    expect(() => parseCSV('"bad"tail')).toThrow("invalid quoted");
    expect(() => parseCSV('un"quoted')).toThrow("invalid quoted");
  });
  it("retains long identifiers and does not emit untrusted external formulas", async () => {
    const large = "123456789012345678";
    expect(isExcelNumber(large)).toBe(false);
    expect(isExcelNumber("-2.5")).toBe(true);
    expect(safeCsvValue("@external")).toBe("'@external");
    expect(safeCsvValue("-2.5")).toBe("-2.5");
    expect(
      safeSpreadsheetFormula('=HYPERLINK("https://example.invalid","click")'),
    ).toBe(false);
    const blob = await writeWorkbook([
      {
        name: "QA",
        rows: [
          [
            large,
            "=SUM(A2:A3)",
            '=HYPERLINK("https://example.invalid","click")',
            "'=A1",
          ],
        ],
      },
    ]);
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    const xml = await zip.file("xl/worksheets/sheet1.xml")!.async("text");
    expect(xml).toContain('<c r="A1" t="inlineStr">');
    expect(xml).toContain(large);
    expect(xml).toContain("<f>SUM(A2:A3)</f>");
    expect(xml).not.toContain("<f>HYPERLINK");
    expect(xml).toContain("> =A1<".replace(" ", ""));
  });
  it("rejects invalid workbook names and illegal XML controls", async () => {
    await expect(
      writeWorkbook([{ name: "Invalid/name", rows: [["x"]] }]),
    ).rejects.toThrow("worksheet name");
    await expect(
      writeWorkbook([{ name: "QA", rows: [["\x00"]] }]),
    ).rejects.toThrow("control characters");
  });
  it("evaluates a dependency graph and limits circular formulas", () => {
    const result = calculateSheet([
      ["2", "=A1+3", "=B1*2"],
      ["=B2", "=A2", "=SUM(A1:C1)"],
    ]);
    expect(result).toEqual([
      ["2", "5", "10"],
      ["#CYCLE!", "#CYCLE!", "17"],
    ]);
  });
});
