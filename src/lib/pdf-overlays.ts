import { PDFDocument, degrees } from "pdf-lib";
import { asBlob } from "./download";

export type Overlay = {
  id: string;
  page: number;
  kind: "text" | "replace" | "highlight" | "cover" | "signature";
  x: number;
  y: number;
  w: number;
  h: number;
  text: string;
  color: string;
  fontSize: number;
  image?: string;
};
export type TextRegion = {
  text: string;
  x: number;
  y: number;
  w: number;
  h: number;
  fontSize: number;
};
export type PageView = {
  width: number;
  height: number;
  image: string;
  regions: TextRegion[];
};

// Coordinates are in displayed page fractions (top-left origin), independent of zoom.
export function overlayAnchor(
  box: { x: number; y: number; width: number; height: number },
  rotation: number,
) {
  const { x, y, width, height } = box;
  switch (((rotation % 360) + 360) % 360) {
    case 90:
      return { x: x + width, y, width: height, height: width, rotation: 90 };
    case 180:
      return { x: x + width, y: y + height, width, height, rotation: 180 };
    case 270:
      return { x, y: y + height, width: height, height: width, rotation: 270 };
    default:
      return { x, y, width, height, rotation: 0 };
  }
}

export async function exportOverlays(file: File, overlays: Overlay[]) {
  const pdf = await PDFDocument.load(await file.arrayBuffer());
  const groups = new Map<number, Overlay[]>();
  for (const mark of overlays)
    groups.set(mark.page, [...(groups.get(mark.page) || []), mark]);
  for (const [pageIndex, marks] of groups) {
    const page = pdf.getPage(pageIndex - 1);
    const anchor = overlayAnchor(page.getCropBox(), page.getRotation().angle);
    const scale = Math.min(3, 2400 / Math.max(anchor.width, anchor.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(anchor.width * scale));
    canvas.height = Math.max(1, Math.round(anchor.height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas unavailable.");
    for (const mark of marks) {
      const x = mark.x * canvas.width,
        y = mark.y * canvas.height,
        w = mark.w * canvas.width,
        h = mark.h * canvas.height;
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, w, h);
      ctx.clip();
      if (mark.kind === "cover" || mark.kind === "replace") {
        ctx.fillStyle = "white";
        ctx.fillRect(x, y, w, h);
      }
      if (mark.kind === "highlight") {
        ctx.globalAlpha = 0.35;
        ctx.fillStyle = mark.color;
        ctx.fillRect(x, y, w, h);
      }
      if (mark.kind === "signature" && mark.image) {
        const img = new Image();
        img.src = mark.image;
        await img.decode();
        ctx.drawImage(img, x, y, w, h);
      }
      if (mark.kind === "text" || mark.kind === "replace") {
        ctx.fillStyle = mark.color;
        ctx.font = `${mark.fontSize * canvas.width}px Arial, sans-serif`;
        ctx.textBaseline = "top";
        ctx.fillText(mark.text, x, y);
      }
      ctx.restore();
    }
    const image = await pdf.embedPng(canvas.toDataURL("image/png"));
    page.drawImage(image, {
      x: anchor.x,
      y: anchor.y,
      width: anchor.width,
      height: anchor.height,
      rotate: degrees(anchor.rotation),
    });
  }
  return asBlob(await pdf.save(), "application/pdf");
}
