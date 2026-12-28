import { describe, expect, it } from "vitest";
import { reconstructPdf, type PdfRun } from "../../src/lib/pdf-document";

const run = (
  text: string,
  x: number,
  y: number,
  width: number,
  size = 12,
  bold = false,
): PdfRun => ({
  text,
  x,
  y,
  width,
  size,
  bold,
  italic: false,
  family: "Arial",
  dir: "ltr",
});
describe("editable PDF reconstruction", () => {
  it("merges wrapped body lines into flowing paragraphs while preserving heading styles", () => {
    const document = reconstructPdf([
      {
        width: 595,
        height: 842,
        runs: [
          run("Project overview", 54, 72, 210, 22, true),
          run("We build software that", 54, 112, 470),
          run("helps people.", 54, 126, 80),
          run("• Another item", 54, 148, 100),
        ],
      },
    ]);
    const blocks = document.content.content!;
    expect(blocks).toHaveLength(3);
    expect(blocks[0].content![0].marks).toContainEqual({ type: "bold" });
    expect(blocks[1].content!.map((n) => n.text).join("")).toBe(
      "We build software that helps people.",
    );
    expect(document.format.marginX).toBe(54);
  });
  it("reports omitted scanned pages and rejects entirely non-text PDFs", () => {
    const scanned = { width: 595, height: 842, runs: [] };
    expect(() => reconstructPdf([scanned])).toThrow("no selectable text");
    expect(
      reconstructPdf([scanned, { ...scanned, runs: [run("Text", 54, 72, 30)] }])
        .omittedPages,
    ).toBe(1);
  });
});
