export async function imageCanvas(file: File, maximumDimension = 2400): Promise<HTMLCanvasElement> {
  const image = await createImageBitmap(file);
  try {
    const scale = Math.min(1, maximumDimension / Math.max(image.width, image.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas unavailable.");
    context.fillStyle = "white";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas;
  } finally {
    image.close();
  }
}

export function canvasBlob(canvas: HTMLCanvasElement, mime: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("Could not encode image.")), mime, quality);
  });
}

export async function compressImage(file: File, quality: number): Promise<Blob> {
  const canvas = await imageCanvas(file, 1920);
  return canvasBlob(canvas, "image/jpeg", quality);
}
