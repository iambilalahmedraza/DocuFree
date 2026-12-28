import { describe, it, expect } from "vitest";
import { Schema } from "@tiptap/pm/model";
import { textMatches } from "../../src/lib/document-editing";
import {
  emptyResume,
  keywordComparison,
  resumeChecks,
} from "../../src/lib/resume";
import {
  formatCell,
  styleRegistry,
  normalizedStyle,
} from "../../src/lib/sheet-styles";
describe("professional editing", () => {
  it("matches across text marks without matching across paragraphs", () => {
    const schema = new Schema({
      nodes: {
        doc: { content: "paragraph+" },
        paragraph: { content: "text*" },
        text: {},
      },
      marks: { bold: {} },
    });
    const doc = schema.node("doc", null, [
      schema.node("paragraph", null, [
        schema.text("Hello ", [schema.mark("bold")]),
        schema.text("world"),
      ]),
      schema.node("paragraph", null, [schema.text("Hello")]),
    ]);
    expect(textMatches(doc, "hello world")).toEqual([{ from: 1, to: 12 }]);
    expect(textMatches(doc, "hello", true)).toEqual([]);
    expect(textMatches(doc, "worldHello")).toEqual([]);
  });
  it("matches literal punctuation rather than regex", () => {
    const schema = new Schema({
      nodes: {
        doc: { content: "paragraph+" },
        paragraph: { content: "text*" },
        text: {},
      },
    });
    const doc = schema.node("doc", null, [
      schema.node("paragraph", null, [schema.text("C++ C# C++")]),
    ]);
    expect(textMatches(doc, "C++")).toHaveLength(2);
  });
  it("uses safe normalized cell styles and preserves exact numeric semantics", () => {
    expect(normalizedStyle({ color: "url(evil)", bold: true })).toEqual({
      bold: true,
    });
    const registry = styleRegistry();
    expect(registry.index({ bold: true })).toBe(1);
    expect(registry.index({ bold: true })).toBe(1);
    expect(registry.xml()).toContain("<b/>");
    expect(formatCell("0.125", { numberFormat: "percent" })).toBe("12.5%");
    expect(formatCell("0.125")).toBe("0.125");
  });
  it("checks CV rules and keyword overlap without claiming ATS ranking", () => {
    const resume = {
      ...emptyResume,
      skills: "React, Node.js, TypeScript, Testing",
      job: "React Python TypeScript",
    };
    expect(keywordComparison(resume)).toEqual({
      matched: ["react", "typescript"],
      missing: ["python"],
      coverage: 67,
    });
    expect(
      resumeChecks(resume).find((c) => c.label === "Skills section")?.pass,
    ).toBe(true);
    expect(keywordComparison(emptyResume).coverage).toBeNull();
  });
});

import { validateOfficeArchive } from "../../src/lib/office-archive";
import JSZip from "jszip";
describe("untrusted Office archives", () => {
  it("accepts an ordinary archive and rejects invalid central directory and expansion", async () => {
    const zip = new JSZip();
    zip.file("word/document.xml", "<document/>");
    const buffer = await zip.generateAsync({ type: "arraybuffer" });
    expect(() => validateOfficeArchive(buffer)).not.toThrow();
    expect(() => validateOfficeArchive(new ArrayBuffer(16))).toThrow(
      "Invalid Office",
    );
    const view = new DataView(buffer);
    let pos = 0;
    while (
      pos < buffer.byteLength - 4 &&
      view.getUint32(pos, true) !== 0x02014b50
    )
      pos++;
    view.setUint32(pos + 24, 101 * 1024 * 1024, true);
    expect(() => validateOfficeArchive(buffer)).toThrow("expands beyond");
  });
});
