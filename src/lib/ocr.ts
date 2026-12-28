import { imageCanvas } from "./image";

export async function recognizeImages(
  count: number,
  getCanvas: (index: number) => Promise<HTMLCanvasElement>,
  onProgress: (index: number, progress: number) => void,
) {
  const { createWorker } = await import("tesseract.js"),
    root = new URL("/ocr/", window.location.origin).href;
  let failed = false,
    index = 0;
  let rejectFailure!: (error: Error) => void;
  const failure = new Promise<never>((_, reject) => {
    rejectFailure = reject;
  });
  const fail = (message: string) => {
    failed = true;
    rejectFailure(Error(message));
  };
  const timeout = setTimeout(
    () => fail("OCR timed out. Try fewer pages or a smaller image."),
    Math.min(300_000, 90_000 * count),
  );
  const pending = createWorker("eng", undefined, {
    workerPath: root + "worker.min.js",
    corePath: root,
    langPath: root,
    cacheMethod: "none",
    workerBlobURL: false,
    errorHandler: (error) => fail("OCR could not finish: " + String(error)),
    logger: (message) => {
      if (!failed && message.status === "recognizing text")
        onProgress(index, message.progress);
    },
  });
  let worker: Awaited<typeof pending> | undefined;
  void pending.then(
    (w) => {
      if (failed) void w.terminate();
    },
    () => {},
  );
  try {
    worker = await Promise.race([pending, failure]);
    const pages: string[] = [];
    for (index = 0; index < count; index++) {
      const canvas = await Promise.race([getCanvas(index), failure]);
      const result = await Promise.race([worker.recognize(canvas), failure]);
      pages.push(result.data.text);
      canvas.width = 1;
      canvas.height = 1;
    }
    return pages;
  } finally {
    clearTimeout(timeout);
    failed = true;
    if (worker) await worker.terminate();
  }
}
export async function recognizeImage(
  file: File,
  onProgress: (progress: number) => void,
) {
  return (
    await recognizeImages(
      1,
      () => imageCanvas(file, 2400),
      (_, p) => onProgress(p),
    )
  )[0];
}
