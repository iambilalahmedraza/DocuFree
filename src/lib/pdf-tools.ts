import { PDFDocument, degrees, rgb, StandardFonts } from "pdf-lib";
import JSZip from "jszip";
import { asBlob, parsePages } from "./download";
import { canvasBlob, imageCanvas } from "./image";

const pdfMime = "application/pdf";
export type PdfAction =
  | "merge-pdf"
  | "split-pdf"
  | "organize-pdf"
  | "rotate-pdf"
  | "edit-pdf"
  | "sign-pdf"
  | "compress-pdf"
  | "image-to-pdf"
  | "pdf-to-image"
  | "pdf-to-word"
  | "word-to-pdf"
  | "extract-text";

async function pdfjs() {
  const mod = await import("pdfjs-dist");
  mod.GlobalWorkerOptions.workerSrc = new URL(
    "pdfjs-dist/build/pdf.worker.min.mjs",
    import.meta.url,
  ).toString();
  return mod;
}

export async function pageCount(file: File): Promise<number> {
  return (await PDFDocument.load(await file.arrayBuffer())).getPageCount();
}

export async function openPdf(file: File) {
  if (file.size === 0 || file.size > 100 * 1024 * 1024)
    throw new Error("Use a non-empty PDF up to 100 MB.");
  const data = new Uint8Array(await file.arrayBuffer());
  if (!new TextDecoder().decode(data.subarray(0, 1024)).includes("%PDF-"))
    throw new Error("Invalid PDF file.");
  const mod = await pdfjs();
  return mod.getDocument({ data });
}

function boundedRenderScale(width: number, height: number, requested: number) {
  if (!(width > 0 && height > 0 && Number.isFinite(width * height)))
    throw new Error("Invalid PDF page dimensions.");
  return Math.min(
    requested,
    4096 / Math.max(width, height),
    Math.sqrt(12_000_000 / (width * height)),
  );
}

export async function renderPdfPage(
  file: File,
  pageNumber: number,
  scale = 1.35,
): Promise<HTMLCanvasElement> {
  const loadingTask = await openPdf(file);
  try {
    const doc = await loadingTask.promise;
    const page = await doc.getPage(pageNumber);
    const base = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({
      scale: boundedRenderScale(base.width, base.height, scale),
    });
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.ceil(viewport.width));
    canvas.height = Math.max(1, Math.ceil(viewport.height));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas is not supported.");
    await page.render({ canvas, canvasContext: context, viewport }).promise;
    return canvas;
  } finally {
    await loadingTask.destroy();
  }
}

export async function pdfText(file: File) {
  const loadingTask = await openPdf(file);
  try {
    const doc = await loadingTask.promise;
    if (doc.numPages > 200)
      throw new Error("Text extraction is limited to 200 pages per document.");
    const pages: string[] = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const content = await page.getTextContent();
      const text = content.items
        .map((item) =>
          "str" in item ? item.str + (item.hasEOL ? "\n" : " ") : "",
        )
        .join("")
        .trim();
      pages.push(text);
    }
    return pages;
  } finally {
    await loadingTask.destroy();
  }
}

export type PdfOptions = {
  range: string;
  angle: number;
  text: string;
  page: number;
  x: number;
  y: number;
  quality: number;
  signature?: string;
};

export type Output = { blob: Blob; filename: string; message?: string };

export async function processPdf(
  action: PdfAction,
  files: File[],
  options: PdfOptions,
): Promise<Output> {
  if (!files.length) throw new Error("Choose a document first.");
  const base = files[0].name.replace(/\.[^.]+$/, "") || "document";

  if (action === "image-to-pdf") {
    const doc = await PDFDocument.create();
    if (files.length > 60)
      throw new Error("Please upload no more than 60 images at once.");
    for (const file of files) {
      const canvas = await imageCanvas(file, 2000);
      const blob = await canvasBlob(canvas, "image/jpeg", 0.88);
      const bytes = await blob.arrayBuffer();
      const image = await doc.embedJpg(bytes);
      const { width, height } = image.scale(1);
      const page = doc.addPage([width, height]);
      page.drawImage(image, { x: 0, y: 0, width, height });
    }
    return {
      blob: asBlob(await doc.save(), pdfMime),
      filename: `${base}-images.pdf`,
    };
  }

  if (action === "word-to-pdf") {
    const mammoth = await import("mammoth");
    const { value } = await mammoth.convertToHtml({
      arrayBuffer: await files[0].arrayBuffer(),
    });
    const html = new DOMParser().parseFromString(value, "text/html");
    const blocks = Array.from(
      html.body.querySelectorAll("h1,h2,h3,h4,h5,h6,p,li,blockquote,pre"),
    );
    const text = blocks.length
      ? blocks.map((block) => block.textContent || "").join("\n")
      : html.body.textContent || "";
    const { jsPDF } = await import("jspdf");
    const doc = new jsPDF({ unit: "pt", format: "a4" });
    const lines = doc.splitTextToSize(text, 505) as string[];
    let y = 55;
    doc.setFontSize(11);
    for (const line of lines) {
      if (y > 785) {
        doc.addPage();
        y = 55;
      }
      doc.text(line || " ", 45, y);
      y += 16;
    }
    return {
      blob: doc.output("blob"),
      filename: `${base}-text.pdf`,
      message:
        "Text-first PDF created. Complex Word formatting is not preserved.",
    };
  }

  if (action === "pdf-to-word" || action === "extract-text") {
    const pages = await pdfText(files[0]);
    const text = pages
      .map((item, index) => `Page ${index + 1}\n${item}`)
      .join("\n\n");
    if (action === "extract-text")
      return {
        blob: new Blob([text], { type: "text/plain;charset=utf-8" }),
        filename: `${base}.txt`,
      };
    const { Document, Packer, Paragraph, HeadingLevel } = await import("docx");
    const children = pages.flatMap((text, index) => [
      new Paragraph({
        text: `Page ${index + 1}`,
        heading: HeadingLevel.HEADING_2,
      }),
      ...text.split(/\n/).map((line) => new Paragraph(line)),
    ]);
    const doc = new Document({ sections: [{ children }] });
    return {
      blob: await Packer.toBlob(doc),
      filename: `${base}-text.docx`,
      message: "Selectable text only; original PDF layout is not retained.",
    };
  }

  if (action === "pdf-to-image") {
    const loadingTask = await openPdf(files[0]);
    try {
      const doc = await loadingTask.promise;
      if (doc.numPages > 40)
        throw new Error("PDF to PNG is limited to 40 pages per job.");
      const zip = new JSZip();
      for (let n = 1; n <= doc.numPages; n++) {
        const page = await doc.getPage(n);
        const base = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({
          scale: boundedRenderScale(base.width, base.height, 1.65),
        });
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.ceil(viewport.width));
        canvas.height = Math.max(1, Math.ceil(viewport.height));
        const context = canvas.getContext("2d");
        if (!context) throw new Error("Canvas unavailable.");
        await page.render({ canvas, canvasContext: context, viewport }).promise;
        const png = await canvasBlob(canvas, "image/png");
        zip.file(
          `page-${String(n).padStart(3, "0")}.png`,
          await png.arrayBuffer(),
        );
      }
      return {
        blob: await zip.generateAsync({ type: "blob" }),
        filename: `${base}-pages.zip`,
      };
    } finally {
      await loadingTask.destroy();
    }
  }

  if (action === "merge-pdf") {
    if (files.length < 2)
      throw new Error("Select at least two PDF files to merge.");
    const result = await PDFDocument.create();
    for (const file of files) {
      const doc = await PDFDocument.load(await file.arrayBuffer());
      const copies = await result.copyPages(doc, doc.getPageIndices());
      copies.forEach((page) => result.addPage(page));
    }
    return {
      blob: asBlob(await result.save(), pdfMime),
      filename: "merged.pdf",
    };
  }

  const pdfDocument = await PDFDocument.load(await files[0].arrayBuffer());
  const count = pdfDocument.getPageCount();
  if (count === 0) throw new Error("This PDF has no pages.");

  if (action === "split-pdf" || action === "organize-pdf") {
    const indexes = parsePages(options.range, count);
    if (indexes.length > 300) throw new Error("Select no more than 300 pages.");
    const result = await PDFDocument.create();
    const pages = await result.copyPages(pdfDocument, indexes);
    pages.forEach((page) => result.addPage(page));
    return {
      blob: asBlob(await result.save(), pdfMime),
      filename: `${base}-${action === "split-pdf" ? "extracted" : "organized"}.pdf`,
    };
  }

  if (action === "rotate-pdf") {
    for (const page of pdfDocument.getPages())
      page.setRotation(
        degrees((page.getRotation().angle + options.angle) % 360),
      );
    return {
      blob: asBlob(await pdfDocument.save(), pdfMime),
      filename: `${base}-rotated.pdf`,
    };
  }

  if (action === "edit-pdf" || action === "sign-pdf") {
    const pageIndex = options.page - 1;
    if (pageIndex < 0 || pageIndex >= count)
      throw new Error(`Choose a page from 1 to ${count}.`);
    const page = pdfDocument.getPage(pageIndex);
    const { width, height } = page.getSize();
    const x = Math.max(
      0,
      Math.min(
        width - 20,
        (Math.min(100, Math.max(0, options.x)) / 100) * width,
      ),
    );
    const y = Math.max(
      0,
      Math.min(
        height - 20,
        (Math.min(100, Math.max(0, options.y)) / 100) * height,
      ),
    );
    if (action === "edit-pdf") {
      if (!options.text.trim())
        throw new Error("Type some text to add to the PDF.");
      const font = await pdfDocument.embedFont(StandardFonts.Helvetica);
      try {
        page.drawText(options.text.slice(0, 500), {
          x,
          y,
          size: 13,
          font,
          color: rgb(0.1, 0.12, 0.17),
          maxWidth: Math.max(30, width - x - 8),
          lineHeight: 18,
        });
      } catch {
        throw new Error(
          "This basic PDF text tool supports Latin characters only.",
        );
      }
    } else {
      if (!options.signature) throw new Error("Draw your signature first.");
      const binary = Uint8Array.from(
        atob(options.signature.split(",")[1] || ""),
        (c) => c.charCodeAt(0),
      );
      const image = await pdfDocument.embedPng(binary);
      const signatureWidth = Math.min(180, width - x);
      page.drawImage(image, {
        x,
        y,
        width: signatureWidth,
        height: signatureWidth / 3,
      });
    }
    return {
      blob: asBlob(await pdfDocument.save(), pdfMime),
      filename: `${base}-${action === "sign-pdf" ? "signed" : "annotated"}.pdf`,
    };
  }

  if (action === "compress-pdf") {
    if (count > 30)
      throw new Error("Raster compression is limited to 30 pages per job.");
    const loadingTask = await openPdf(files[0]);
    const out = await PDFDocument.create();
    try {
      const source = await loadingTask.promise;
      for (let n = 1; n <= source.numPages; n++) {
        const page = await source.getPage(n);
        const original = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({
          scale: boundedRenderScale(
            original.width,
            original.height,
            Math.max(0.7, options.quality * 1.6),
          ),
        });
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.ceil(viewport.width));
        canvas.height = Math.max(1, Math.ceil(viewport.height));
        const context = canvas.getContext("2d");
        if (!context) throw new Error("Canvas unavailable.");
        context.fillStyle = "white";
        context.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvas, canvasContext: context, viewport }).promise;
        const jpeg = await canvasBlob(canvas, "image/jpeg", options.quality);
        const image = await out.embedJpg(await jpeg.arrayBuffer());
        const newPage = out.addPage([original.width, original.height]);
        newPage.drawImage(image, {
          x: 0,
          y: 0,
          width: original.width,
          height: original.height,
        });
      }
    } finally {
      await loadingTask.destroy();
    }
    const blob = asBlob(await out.save(), pdfMime);
    return {
      blob,
      filename: `${base}-compressed.pdf`,
      message: `Raster PDF size: ${(blob.size / 1024 / 1024).toFixed(2)} MB (original ${(files[0].size / 1024 / 1024).toFixed(2)} MB). Text and vectors are flattened. File size may increase.`,
    };
  }

  throw new Error("Tool not recognized.");
}
