import { describe, expect, it } from "vitest";
import { calculateCell, columnLabel } from "../../src/lib/sheet-formulas";
import { overlayAnchor } from "../../src/lib/pdf-overlays";
import { writeXlsx } from "../../src/lib/spreadsheet";
import JSZip from "jszip";

describe("Spreadsheet formulas", () => {
  it("supports references, arithmetic precedence and ranges", () => {
    const sheet = [
      ["2", "3", "=A1+B1*2"],
      ["4", "=SUM(A1:A2)", "=AVERAGE(A1:B1)"],
    ];
    expect(calculateCell(sheet, 0, 2)).toBe("8");
    expect(calculateCell(sheet, 1, 1)).toBe("6");
    expect(calculateCell(sheet, 1, 2)).toBe("2.5");
  });
  it("ignores blank and text cells in range aggregates", () => {
    expect(calculateCell([["1", "word", "", "=COUNT(A1:C1)"]], 0, 3)).toBe("1");
  });
  it("handles errors without running arbitrary code", () => {
    expect(calculateCell([["=A1"]], 0, 0)).toBe("#CYCLE!");
    expect(calculateCell([["=1/0"]], 0, 0)).toBe("#DIV/0!");
    expect(calculateCell([["=WEBSERVICE(1)"]], 0, 0)).toBe("#UNSUPPORTED!");
  });
  it("labels columns beyond Z", () =>
    expect([columnLabel(25), columnLabel(26), columnLabel(49)]).toEqual([
      "Z",
      "AA",
      "AX",
    ]));
  it("exports numbers and formulas as native XLSX cells", async () => {
    const blob = await writeXlsx([["123", "=A1*2", "001"]]);
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    const xml = await zip.file("xl/worksheets/sheet1.xml")!.async("text");
    expect(xml).toContain('<c r="A1"><v>123</v></c>');
    expect(xml).toContain('<c r="B1"><f>A1*2</f></c>');
    expect(xml).toContain(">001</t>");
  });
});
describe("PDF overlay placement", () => {
  const box = { x: 10, y: 20, width: 300, height: 500 };
  it("supports crop offsets and every quarter rotation", () => {
    expect(overlayAnchor(box, 0)).toEqual({
      x: 10,
      y: 20,
      width: 300,
      height: 500,
      rotation: 0,
    });
    expect(overlayAnchor(box, 90)).toEqual({
      x: 310,
      y: 20,
      width: 500,
      height: 300,
      rotation: 90,
    });
    expect(overlayAnchor(box, 180)).toEqual({
      x: 310,
      y: 520,
      width: 300,
      height: 500,
      rotation: 180,
    });
    expect(overlayAnchor(box, 270)).toEqual({
      x: 10,
      y: 520,
      width: 500,
      height: 300,
      rotation: 270,
    });
  });
});

it("writes multiple worksheets with distinct data", async () => {
  const { writeWorkbook } = await import("../../src/lib/spreadsheet");
  const workbook = await writeWorkbook([
    { name: "Budget", rows: [["10"]] },
    { name: "Notes", rows: [["test"]] },
  ]);
  const zip = await JSZip.loadAsync(await workbook.arrayBuffer());
  expect(await zip.file("xl/workbook.xml")!.async("text")).toContain(
    'name="Notes" sheetId="2"',
  );
  expect(await zip.file("xl/worksheets/sheet2.xml")!.async("text")).toContain(
    ">test</t>",
  );
});
