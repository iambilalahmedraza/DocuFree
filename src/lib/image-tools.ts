import { canvasBlob } from "./image";

export type Crop = { x: number; y: number; width: number; height: number };
export async function transformImage(
  file: File,
  crop: Crop,
  width: number,
  height: number,
  mime: "image/png" | "image/jpeg" | "image/webp",
) {
  if (!file.size || file.size > 30 * 1024 * 1024)
    throw Error("Choose an image up to 30 MB.");
  const bitmap = await createImageBitmap(file);
  try {
    const x = Math.round(crop.x),
      y = Math.round(crop.y),
      w = Math.round(crop.width),
      h = Math.round(crop.height);
    width = Math.round(width);
    height = Math.round(height);
    if (
      [x, y, w, h, width, height].some((n) => !Number.isFinite(n)) ||
      x < 0 ||
      y < 0 ||
      w < 1 ||
      h < 1 ||
      x + w > bitmap.width ||
      y + h > bitmap.height ||
      width < 1 ||
      height < 1 ||
      width > 4096 ||
      height > 4096 ||
      width * height > 12_000_000
    )
      throw Error(
        "Crop must be inside the image; output up to 4096 pixels per side and 12 megapixels.",
      );
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d")!;
    if (mime === "image/jpeg") {
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, width, height);
    }
    ctx.drawImage(bitmap, x, y, w, h, 0, 0, width, height);
    const blob = await canvasBlob(canvas, mime, 0.9);
    if (blob.type !== mime)
      throw Error("This browser cannot export the chosen image format.");
    return blob;
  } finally {
    bitmap.close();
  }
}
