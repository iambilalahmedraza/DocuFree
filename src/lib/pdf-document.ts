import type { JSONContent } from "@tiptap/react";
import { openPdf } from "./pdf-tools";

export type DocumentFormat = {
  width: number;
  height: number;
  marginX: number;
  marginY: number;
};
export type PdfRun = {
  text: string;
  x: number;
  y: number;
  width: number;
  size: number;
  family: string;
  bold: boolean;
  italic: boolean;
  dir: string;
};
export type PdfTextPage = { width: number; height: number; runs: PdfRun[] };
export type EditablePdf = {
  content: JSONContent;
  format: DocumentFormat;
  pageCount: number;
  omittedPages: number;
};

const nearest = (n: number, min: number, max: number) =>
  Math.max(min, Math.min(max, n));
const fontFamily = (name: string) =>
  /mono|courier/i.test(name)
    ? "Courier New"
    : /sans|arial|helvetica/i.test(name)
      ? "Arial"
      : /serif|times/i.test(name)
        ? "Times New Roman"
        : "Arial";
const textNode = (text: string, run: PdfRun): JSONContent => ({
  type: "text",
  text,
  marks: [
    {
      type: "textStyle",
      attrs: {
        fontFamily: run.family,
        fontSize: `${Math.round(run.size * 10) / 10}pt`,
      },
    },
    ...(run.bold ? [{ type: "bold" }] : []),
    ...(run.italic ? [{ type: "italic" }] : []),
  ],
});

type Line = {
  runs: PdfRun[];
  y: number;
  left: number;
  right: number;
  size: number;
};
function groupLines(runs: PdfRun[]): Line[] {
  const lines: Line[] = [];
  for (const run of runs) {
    if (!run.text.trim()) continue;
    const last = lines.at(-1);
    // PDF.js emits text in source reading order; only join adjacent runs on the same baseline.
    if (
      last &&
      Math.abs(last.y - run.y) <=
        Math.max(2, Math.min(last.size, run.size) * 0.45) &&
      (run.dir !== "ltr" || run.x >= last.left - 3)
    ) {
      last.runs.push(run);
      last.right = Math.max(last.right, run.x + run.width);
      last.left = Math.min(last.left, run.x);
      last.size = Math.max(last.size, run.size);
    } else
      lines.push({
        runs: [run],
        y: run.y,
        left: run.x,
        right: run.x + run.width,
        size: run.size,
      });
  }
  return lines;
}
function lineText(line: Line): JSONContent[] {
  const nodes: JSONContent[] = [];
  line.runs.forEach((run, index) => {
    let text = run.text;
    const previous = line.runs[index - 1];
    if (
      previous &&
      !/\s$/.test(previous.text) &&
      !/^\s/.test(text) &&
      (run.dir !== "ltr" ||
        run.x - (previous.x + previous.width) > Math.max(0.8, run.size * 0.12))
    )
      text = " " + text;
    nodes.push(textNode(text, run));
  });
  return nodes;
}

// Best-effort flowing paragraphs, not a reconstruction of a PDF content stream.
// Preserve source order; only join apparent wrapped lines in the same paragraph.
export function reconstructPdf(pages: PdfTextPage[]): EditablePdf {
  const populated = pages.filter((page) =>
    page.runs.some((run) => run.text.trim()),
  );
  if (!populated.length)
    throw new Error(
      "This PDF has no selectable text. It may be a scan. Use Original page tools or Image OCR instead.",
    );
  const first = populated[0];
  const firstLines = groupLines(first.runs);
  const inferredMargin = Math.min(
    ...firstLines.map((line) => line.left).filter(Number.isFinite),
  );
  const format: DocumentFormat = {
    width: nearest(first.width, 300, 1200),
    height: nearest(first.height, 350, 1800),
    marginX: nearest(
      inferredMargin || 36,
      18,
      Math.min(90, first.width * 0.19),
    ),
    marginY: nearest(firstLines[0].y - firstLines[0].size, 18, 100),
  };
  const blocks: JSONContent[] = [];
  for (const [pageIndex, page] of populated.entries()) {
    const lines = groupLines(page.runs);
    if (!lines.length) continue;
    const rightBoundary = Math.max(...lines.map((line) => line.right));
    let previous: Line | undefined;
    let paragraph: JSONContent | undefined;
    for (const line of lines) {
      const text = line.runs
        .map((r) => r.text)
        .join("")
        .trim();
      const center =
        Math.abs((line.left + line.right) / 2 - page.width / 2) <
          page.width * 0.045 && line.right - line.left < page.width * 0.7;
      const startsList = /^(?:[•●▪◦‣]|[-–]\s|\d+[.)]\s)/.test(text);
      const canJoin = Boolean(
        previous &&
        paragraph &&
        !center &&
        paragraph.attrs?.textAlign !== "center" &&
        !startsList &&
        line.y > previous.y &&
        line.y - previous.y <= Math.max(line.size, previous.size) * 1.6 &&
        Math.abs(line.size - previous.size) <=
          Math.max(1, previous.size * 0.13) &&
        Math.abs(line.left - previous.left) <= Math.max(10, line.size * 1.5) &&
        previous.right >=
          rightBoundary - Math.max(previous.size * 3, page.width * 0.1),
      );
      if (canJoin && paragraph?.content && previous) {
        const lastNode = paragraph.content.at(-1);
        if (lastNode && !/\s$/.test(lastNode.text || ""))
          paragraph.content.push(textNode(" ", previous.runs.at(-1)!));
        paragraph.content.push(...lineText(line));
      } else {
        paragraph = {
          type: "paragraph",
          attrs: {
            textAlign: center
              ? "center"
              : line.left > format.marginX + page.width * 0.18 &&
                  Math.abs(line.right - rightBoundary) < 12
                ? "right"
                : "left",
            indentLeft:
              center ||
              (line.left > format.marginX + page.width * 0.18 &&
                Math.abs(line.right - rightBoundary) < 12)
                ? 0
                : Math.round(nearest(line.left - format.marginX, 0, 120)),
            pageBreakBefore: pageIndex > 0 && !previous,
            // Preserve section breathing room without fixing the next line's position.
            spaceBefore: previous
              ? Math.round(
                  nearest(
                    line.y -
                      previous.y -
                      Math.max(line.size, previous.size) * 1.25 -
                      3,
                    0,
                    36,
                  ),
                )
              : blocks.length
                ? 12
                : 0,
          },
          content: lineText(line),
        };
        blocks.push(paragraph);
      }
      previous = line;
    }
  }
  return {
    content: { type: "doc", content: blocks },
    format,
    pageCount: pages.length,
    omittedPages: pages.length - populated.length,
  };
}

export async function importEditablePdf(file: File): Promise<EditablePdf> {
  if (file.size > 100 * 1024 * 1024)
    throw new Error("Text editing supports PDFs up to 100 MB.");
  const task = await openPdf(file);
  try {
    const pdf = await task.promise;
    if (pdf.numPages > 200)
      throw new Error("Text editing supports up to 200 PDF pages.");
    const pages: PdfTextPage[] = [];
    for (let index = 1; index <= pdf.numPages; index++) {
      const page = await pdf.getPage(index);
      // Use the native orientation to recover text even on a page rotated for display.
      const viewport = page.getViewport({ scale: 1, rotation: 0 });
      const content = await page.getTextContent();
      // The display operator list can resolve font traits. If unavailable, keep text usable.
      if (pdf.numPages <= 40)
        await page.getOperatorList().catch(() => undefined);
      const runs: PdfRun[] = [];
      for (const item of content.items) {
        if (!("str" in item) || !item.str.trim()) continue;
        const [a, b, c, d, e, f] = viewport.transform;
        const [, , tc, td, tx, ty] = item.transform;
        const size = nearest(
          Math.hypot(a * tc + c * td, b * tc + d * td) || item.height || 11,
          4,
          96,
        );
        const x = a * tx + c * ty + e,
          y = b * tx + d * ty + f;
        if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
        const font = page.commonObjs.has(item.fontName)
          ? page.commonObjs.get(item.fontName)
          : null;
        const style = content.styles[item.fontName];
        runs.push({
          text: item.str,
          x,
          y,
          width: Math.abs(item.width),
          size,
          family: fontFamily(
            style?.fontFamily || font?.fallbackName || "Arial",
          ),
          bold: Boolean(font?.bold || font?.black),
          italic: Boolean(font?.italic),
          dir: item.dir,
        });
      }
      pages.push({ width: viewport.width, height: viewport.height, runs });
      page.cleanup();
    }
    return reconstructPdf(pages);
  } finally {
    await task.destroy();
  }
}
