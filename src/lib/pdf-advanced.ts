import {
  PDFDocument,
  PDFTextField,
  PDFCheckBox,
  PDFDropdown,
  PDFRadioGroup,
  PDFOptionList,
  StandardFonts,
  rgb,
  degrees,
} from "pdf-lib";
import { asBlob } from "./download";
import { openPdf } from "./pdf-tools";
import { recognizeImages } from "./ocr";

function validate(file: File) {
  if (!/\.pdf$/i.test(file.name) || !file.size || file.size > 100 * 1024 * 1024)
    throw Error("Choose a valid PDF up to 100 MB.");
}
export async function cryptPdf(
  file: File,
  mode: "protect" | "unlock",
  password: string,
) {
  validate(file);
  if (!password || password.includes("\0") || password.length > 127)
    throw Error(
      "Enter a password of 1–127 characters without null characters.",
    );
  if (mode === "protect" && password.length < 8)
    throw Error("Use at least 8 characters for protection.");
  const bytes = await file.arrayBuffer();
  const owner = Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
  return new Promise<Blob>((resolve, reject) => {
    const worker = new Worker("/pdf-engine/worker.js");
    const finish = () => {
      clearTimeout(timer);
      worker.terminate();
    };
    const timer = setTimeout(() => {
      finish();
      reject(Error("PDF operation timed out."));
    }, 60000);
    worker.onmessage = ({ data }) => {
      finish();
      if (data.error) reject(Error(data.error));
      else resolve(new Blob([data.bytes], { type: "application/pdf" }));
    };
    worker.onerror = () => {
      finish();
      reject(Error("PDF engine could not start. Reload and try again."));
    };
    worker.postMessage({ bytes, mode, password, owner }, [bytes]);
  });
}
export async function watermarkPdf(
  file: File,
  text: string,
  opacity: number,
  size: number,
  angle: number,
  color: string,
) {
  validate(file);
  if (!text.trim() || text.length > 120)
    throw Error("Enter watermark text (1–120 characters).");
  if (!/^#[0-9a-f]{6}$/i.test(color)) throw Error("Invalid color.");
  if (
    ![opacity, size, angle].every(Number.isFinite) ||
    size < 10 ||
    size > 96 ||
    angle < -90 ||
    angle > 90 ||
    opacity < 0.05 ||
    opacity > 0.9
  )
    throw Error("Choose valid watermark settings.");
  const pdf = await PDFDocument.load(await file.arrayBuffer()),
    font = await pdf.embedFont(StandardFonts.HelveticaBold);
  if (pdf.getPageCount() > 300) throw Error("Up to 300 pages supported.");
  const value = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16) / 255);
  for (const p of pdf.getPages()) {
    const box = p.getCropBox(),
      w = box.width,
      h = box.height;
    // Center the rotated text within the visible crop box.
    const effective = Math.min(
      size,
      (w * 0.8) / Math.max(1, font.widthOfTextAtSize(text, 1)),
    );
    const width = font.widthOfTextAtSize(text, effective),
      theta = (angle * Math.PI) / 180;
    p.drawText(text, {
      font,
      size: effective,
      color: rgb(value[0], value[1], value[2]),
      opacity: Math.max(0.05, Math.min(0.9, opacity)),
      rotate: degrees(angle),
      x:
        box.x +
        w / 2 -
        (Math.cos(theta) * width) / 2 +
        Math.sin(theta) * effective * 0.3,
      y:
        box.y +
        h / 2 -
        (Math.sin(theta) * width) / 2 -
        Math.cos(theta) * effective * 0.3,
    });
  }
  return asBlob(await pdf.save(), "application/pdf");
}
export type FormField = {
  name: string;
  kind: "text" | "checkbox" | "select";
  value: string;
  options?: string[];
};
export async function readPdfForm(file: File): Promise<FormField[]> {
  validate(file);
  const pdf = await PDFDocument.load(await file.arrayBuffer());
  return pdf
    .getForm()
    .getFields()
    .flatMap<FormField>((field) => {
      if (field.isReadOnly()) return [];
      const name = field.getName();
      if (field instanceof PDFTextField)
        return [{ name, kind: "text", value: field.getText() || "" }];
      if (field instanceof PDFCheckBox)
        return [{ name, kind: "checkbox", value: String(field.isChecked()) }];
      if (
        (field instanceof PDFDropdown || field instanceof PDFOptionList) &&
        field.isMultiselect()
      )
        return [];
      if (
        field instanceof PDFDropdown ||
        field instanceof PDFOptionList ||
        field instanceof PDFRadioGroup
      )
        return [
          {
            name,
            kind: "select",
            value:
              field instanceof PDFRadioGroup
                ? field.getSelected() || ""
                : field.getSelected()[0] || "",
            options: field.getOptions(),
          },
        ];
      return [];
    });
}
export async function fillPdfForm(
  file: File,
  fields: FormField[],
  flatten: boolean,
) {
  validate(file);
  const pdf = await PDFDocument.load(await file.arrayBuffer()),
    form = pdf.getForm();
  for (const field of fields) {
    const target = form.getField(field.name);
    if (target.isReadOnly()) continue;
    if (target instanceof PDFTextField) target.setText(field.value);
    else if (target instanceof PDFCheckBox) {
      if (field.value === "true") target.check();
      else target.uncheck();
    } else if (
      target instanceof PDFDropdown ||
      target instanceof PDFOptionList ||
      target instanceof PDFRadioGroup
    ) {
      if (field.value) target.select(field.value);
      else target.clear();
    }
  }
  if (flatten) form.flatten();
  return asBlob(await pdf.save(), "application/pdf");
}
export async function scanPdf(file: File, progress: (text: string) => void) {
  validate(file);
  const task = await openPdf(file);
  try {
    const pdf = await task.promise;
    if (pdf.numPages > 20)
      throw Error("Scanned PDF OCR supports up to 20 pages per job.");
    return await recognizeImages(
      pdf.numPages,
      async (i) => {
        const p = await pdf.getPage(i + 1),
          base = p.getViewport({ scale: 1 }),
          viewport = p.getViewport({
            scale: Math.min(3, 2400 / Math.max(base.width, base.height)),
          });
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.ceil(viewport.width));
        canvas.height = Math.max(1, Math.ceil(viewport.height));
        await p.render({
          canvas,
          canvasContext: canvas.getContext("2d")!,
          viewport,
        }).promise;
        p.cleanup();
        return canvas;
      },
      (i, p) =>
        progress(`Page ${i + 1}/${pdf.numPages} · ${Math.round(p * 100)}%`),
    );
  } finally {
    await task.destroy();
  }
}
