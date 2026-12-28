import { imageCanvas } from "./image";

// OCR is local and uses same-origin static assets. A worker failure must not
// leave the UI stuck in a permanent processing state.
export async function recognizeImage(
  file: File,
  onProgress: (progress: number) => void,
) {
  const { createWorker } = await import("tesseract.js");
  const root = new URL("/ocr/", window.location.origin).href;
  let failed = false;
  let rejectFailure!: (error: Error) => void;
  const failure = new Promise<never>((_resolve, reject) => {
    rejectFailure = reject;
  });
  const fail = (message: string) => {
    failed = true;
    rejectFailure(new Error(message));
  };
  const timer = setTimeout(
    () => fail("OCR timed out. Try a smaller image or reload the page."),
    90_000,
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
        onProgress(message.progress);
    },
  });
  let worker: Awaited<typeof pending> | undefined;
  // If initialization finishes after a timeout, still release the worker.
  void pending.then(
    (w) => {
      if (failed) void w.terminate();
    },
    () => {},
  );
  try {
    worker = await Promise.race([pending, failure]);
    const canvas = await imageCanvas(file, 2400);
    const result = await Promise.race([worker.recognize(canvas), failure]);
    return result.data.text;
  } finally {
    clearTimeout(timer);
    failed = true;
    if (worker) await worker.terminate();
  }
}
