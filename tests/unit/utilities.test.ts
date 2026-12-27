import { describe, expect, it } from "vitest";
import { parsePages } from "../../src/lib/download";
import { parseCSV } from "../../src/lib/spreadsheet";
import { toolById, tools } from "../../src/lib/catalog";

describe("PDF page selection", () => {
  it("supports ranges and custom ordering", () => expect(parsePages("3,1-2,2", 4)).toEqual([2, 0, 1, 1]));
  it("rejects out-of-range pages", () => expect(() => parsePages("5", 4)).toThrow());
  it("rejects empty selections", () => expect(() => parsePages("", 4)).toThrow());
});

describe("CSV parser", () => {
  it("handles quoted commas and newlines", () => expect(parseCSV('name,notes\r\nAlice,"one,two"\r\nBob,"line1\nline2"')).toEqual([["name", "notes"], ["Alice", "one,two"], ["Bob", "line1\nline2"]]));
  it("rejects malformed quotation", () => expect(() => parseCSV('"unfinished')).toThrow());
});

describe("catalog", () => {
  it("uses unique slugs", () => expect(new Set(tools.map((item) => item.id)).size).toBe(tools.length));
  it("resolves tools", () => expect(toolById("merge-pdf")?.title).toBe("Merge PDF"));
});
