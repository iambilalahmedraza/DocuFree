// Serve the OCR runtime and English language model from our static site,
// rather than executing/downloads from a third-party CDN at runtime.
import { mkdir, copyFile } from "node:fs/promises";
import { join } from "node:path";
const root = process.cwd();
const target = join(root, "public", "ocr");
await mkdir(target, { recursive: true });
const files = [
  ["tesseract.js/dist/worker.min.js", "worker.min.js"],
  ["tesseract.js/dist/worker.min.js.LICENSE.txt", "worker.min.js.LICENSE.txt"],
  ["tesseract.js-core/LICENSE", "core-LICENSE.txt"],
  ["@tesseract.js-data/eng/README.md", "language-README.md"],
  ["@tesseract.js-data/eng/package.json", "language-package.json"],
  [
    "tesseract.js-core/tesseract-core-lstm.wasm.js",
    "tesseract-core-lstm.wasm.js",
  ],
  [
    "tesseract.js-core/tesseract-core-simd-lstm.wasm.js",
    "tesseract-core-simd-lstm.wasm.js",
  ],
  [
    "tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js",
    "tesseract-core-relaxedsimd-lstm.wasm.js",
  ],
  [
    "@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz",
    "eng.traineddata.gz",
  ],
];
for (const [source, destination] of files)
  await copyFile(join(root, "node_modules", source), join(target, destination));

const engine = join(root, "public", "pdf-engine");
await mkdir(engine, { recursive: true });
for (const file of ["qpdf.js", "qpdf.wasm", "LICENSE"])
  await copyFile(
    join(root, "node_modules", "@jspawn/qpdf-wasm", file),
    join(engine, file),
  );
await copyFile(
  join(root, "scripts", "pdf-crypto-worker.js"),
  join(engine, "worker.js"),
);
