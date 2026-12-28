"use client";
import { useState, useRef, useEffect } from "react";
import { FileUp, Download, LockKeyhole } from "lucide-react";
import type { ToolId } from "@/lib/catalog";
import {
  cryptPdf,
  watermarkPdf,
  readPdfForm,
  fillPdfForm,
  scanPdf,
  type FormField,
} from "@/lib/pdf-advanced";
import { saveBlob, safeName } from "@/lib/download";
import { transformImage, type Crop } from "@/lib/image-tools";
import { imageCanvas, canvasBlob } from "@/lib/image";
import { pdfText, processPdf } from "@/lib/pdf-tools";
import JSZip from "jszip";
import { validateOfficeArchive } from "@/lib/office-archive";

export default function AdvancedTools({ id }: { id: ToolId }) {
  const [files, setFiles] = useState<File[]>([]),
    [busy, setBusy] = useState(false),
    [status, setStatus] = useState(""),
    [error, setError] = useState(""),
    [result, setResult] = useState<{ blob: Blob; name: string }>(),
    [text, setText] = useState<string>(),
    [password, setPassword] = useState(""),
    [confirmed, setConfirmed] = useState(false);
  const [watermark, setWatermark] = useState("CONFIDENTIAL"),
    [opacity, setOpacity] = useState(0.25),
    [size, setSize] = useState(48),
    [angle, setAngle] = useState(35),
    [color, setColor] = useState("#64748b");
  const [fields, setFields] = useState<FormField[]>([]),
    [flatten, setFlatten] = useState(false);
  const [crop, setCrop] = useState<Crop>({ x: 0, y: 0, width: 1, height: 1 }),
    [dimensions, setDimensions] = useState({ width: 1, height: 1 }),
    [outputSize, setOutputSize] = useState({ width: 1, height: 1 }),
    [mime, setMime] = useState<"image/png" | "image/jpeg" | "image/webp">(
      "image/png",
    ),
    [preview, setPreview] = useState("");
  const [bulk, setBulk] = useState("image-jpeg");
  const input = useRef<HTMLInputElement>(null);
  const image = id === "resize-image",
    isBulk = id === "bulk-convert",
    isPassword = id === "protect-pdf" || id === "unlock-pdf",
    isForm = id === "fill-pdf",
    accept = image
      ? "image/png,image/jpeg,image/webp"
      : isBulk
        ? ".pdf,.docx,.png,.jpg,.jpeg,.webp"
        : ".pdf,application/pdf";
  useEffect(() => {
    if (!files[0] || !image) return;
    const url = URL.createObjectURL(files[0]);
    const clean = window.setTimeout(() => setPreview(url), 0);
    return () => {
      clearTimeout(clean);
      URL.revokeObjectURL(url);
    };
  }, [files, image]);
  function reset() {
    setResult(undefined);
    setText(undefined);
    setError("");
    setStatus("");
  }
  async function choose(incoming: File[]) {
    if (busy || !incoming.length) return;
    const selected = isBulk ? incoming : incoming.slice(0, 1);
    if (
      selected.length > 20 ||
      selected.some((f) => !f.size || f.size > 100 * 1024 * 1024) ||
      selected.reduce((n, f) => n + f.size, 0) > 150 * 1024 * 1024
    ) {
      setError("Use 1–20 non-empty files, up to 100 MB each and 150 MB total.");
      return;
    }
    setBusy(true);
    reset();
    setFiles(selected);
    setFields([]);
    setConfirmed(false);
    try {
      if (image) {
        const img = await createImageBitmap(selected[0]);
        const d = { width: img.width, height: img.height };
        img.close();
        setDimensions(d);
        setCrop({ x: 0, y: 0, ...d });
        const scale = Math.min(
          1,
          4096 / Math.max(d.width, d.height),
          Math.sqrt(12_000_000 / (d.width * d.height)),
        );
        setOutputSize({
          width: Math.max(1, Math.round(d.width * scale)),
          height: Math.max(1, Math.round(d.height * scale)),
        });
      }
      if (isForm) {
        const data = await readPdfForm(selected[0]);
        setFields(data);
        if (!data.length)
          setStatus(
            "No supported editable AcroForm fields. XFA and scanned forms are not supported.",
          );
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to open file.");
      setFiles([]);
    } finally {
      setBusy(false);
    }
  }
  async function run() {
    const file = files[0];
    if (!file || busy) return;
    reset();
    setBusy(true);
    try {
      const base = safeName(file.name);
      if (isPassword) {
        const blob = await cryptPdf(
          file,
          id === "protect-pdf" ? "protect" : "unlock",
          password,
        );
        setResult({
          blob,
          name:
            base + (id === "protect-pdf" ? "-protected.pdf" : "-unlocked.pdf"),
        });
        setPassword("");
      } else if (id === "watermark-pdf")
        setResult({
          blob: await watermarkPdf(
            file,
            watermark,
            opacity,
            size,
            angle,
            color,
          ),
          name: base + "-watermarked.pdf",
        });
      else if (isForm)
        setResult({
          blob: await fillPdfForm(file, fields, flatten),
          name: base + "-filled.pdf",
        });
      else if (id === "ocr-pdf") {
        const pages = await scanPdf(file, setStatus);
        setText(pages.map((p, i) => `Page ${i + 1}\n${p}`).join("\n\n"));
        setStatus("Review the recognized text before downloading.");
      } else if (image) {
        const blob = await transformImage(
          file,
          crop,
          outputSize.width,
          outputSize.height,
          mime,
        );
        setResult({
          blob,
          name: base + "-edited." + mime.split("/")[1].replace("jpeg", "jpg"),
        });
      } else if (isBulk) {
        const zip = new JSZip();
        let success = 0;
        const errors: string[] = [];
        for (const [i, f] of files.entries()) {
          setStatus(`Converting ${i + 1}/${files.length}`);
          try {
            const prefix =
              String(i + 1).padStart(2, "0") + "-" + safeName(f.name);
            if (bulk.startsWith("image-")) {
              if (!/\.(png|jpe?g|webp)$/i.test(f.name))
                throw Error("Expected an image");
              const canvas = await imageCanvas(f, 2400);
              const type = bulk === "image-jpeg" ? "image/jpeg" : "image/png";
              zip.file(
                prefix + (type === "image/jpeg" ? ".jpg" : ".png"),
                await (await canvasBlob(canvas, type, 0.88)).arrayBuffer(),
              );
            } else if (bulk === "pdf-text") {
              if (!/\.pdf$/i.test(f.name)) throw Error("Expected PDF");
              zip.file(prefix + ".txt", (await pdfText(f)).join("\n\n"));
            } else if (bulk === "docx-text") {
              if (!/\.docx$/i.test(f.name)) throw Error("Expected DOCX");
              const buffer = await f.arrayBuffer();
              validateOfficeArchive(buffer);
              const mammoth = await import("mammoth");
              zip.file(
                prefix + ".txt",
                (await mammoth.extractRawText({ arrayBuffer: buffer })).value,
              );
            } else {
              if (!/\.pdf$/i.test(f.name)) throw Error("Expected PDF");
              const output = await processPdf("pdf-to-image", [f], {
                range: "1",
                angle: 0,
                text: "",
                page: 1,
                x: 0,
                y: 0,
                quality: 0.8,
              });
              zip.file(prefix + ".zip", await output.blob.arrayBuffer());
            }
            success++;
          } catch (e) {
            errors.push(
              f.name + ": " + (e instanceof Error ? e.message : "failed"),
            );
          }
        }
        if (!success) throw Error(errors.join("; "));
        if (errors.length) zip.file("conversion-errors.txt", errors.join("\n"));
        setResult({
          blob: await zip.generateAsync({ type: "blob" }),
          name: "docufree-batch.zip",
        });
        setStatus(
          `${success}/${files.length} converted. ${errors.length ? "See conversion-errors.txt in the ZIP." : ""}`,
        );
      }
      if (id !== "ocr-pdf" && !isBulk)
        setStatus("Your result is ready to download.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Processing failed.");
    } finally {
      setBusy(false);
    }
  }
  const field = (
    label: string,
    value: number,
    set: (v: number) => void,
    min = 0,
    max = 100000,
  ) => (
    <label className="field-label">
      {label}
      <input
        className="form-control mt-1"
        type="number"
        min={min}
        max={max}
        value={value}
        onChange={(e) => {
          set(Number(e.target.value));
          reset();
        }}
        disabled={busy}
      />
    </label>
  );
  return (
    <div className="advanced-grid">
      <section className="workspace-panel p-5">
        <div
          className="upload-zone"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            void choose(Array.from(e.dataTransfer.files));
          }}
        >
          <FileUp size={32} />
          <p className="mt-3">Drop {isBulk ? "files" : "a file"} here</p>
          <button
            className="button-primary mt-3"
            disabled={busy}
            onClick={() => input.current?.click()}
          >
            Browse files
          </button>
          <input
            ref={input}
            type="file"
            className="sr-only"
            aria-label="Select files"
            accept={accept}
            multiple={isBulk}
            onChange={(e) => {
              void choose(Array.from(e.target.files || []));
              e.target.value = "";
            }}
          />
        </div>
        {files.length > 0 && (
          <ul className="mt-4 space-y-1">
            {files.map((f, i) => (
              <li className="text-sm break-all" key={i}>
                {f.name} · {Math.round(f.size / 1024)} KB
              </li>
            ))}
          </ul>
        )}
        {image && preview && files.length > 0 && (
          <div className="crop-preview mt-5">
            <div
              className="crop-image"
              style={{
                aspectRatio: `${dimensions.width}/${dimensions.height}`,
                backgroundImage: `url("${preview}")`,
              }}
              role="img"
              aria-label="Original image crop preview"
            >
              <span
                style={{
                  left: `${(crop.x / dimensions.width) * 100}%`,
                  top: `${(crop.y / dimensions.height) * 100}%`,
                  width: `${(crop.width / dimensions.width) * 100}%`,
                  height: `${(crop.height / dimensions.height) * 100}%`,
                }}
              />
            </div>
          </div>
        )}
        {id === "watermark-pdf" && (
          <div className="watermark-sample mt-5">
            <span
              style={{
                transform: `rotate(${-angle}deg)`,
                opacity,
                color,
                fontSize: Math.min(44, size),
              }}
            >
              {watermark}
            </span>
          </div>
        )}
        {isForm && fields.length > 0 && (
          <div className="mt-5 grid gap-4">
            {fields.map((f, i) => (
              <label className="field-label" key={f.name}>
                {f.name}
                {f.kind === "checkbox" ? (
                  <input
                    type="checkbox"
                    checked={f.value === "true"}
                    onChange={(e) => {
                      setFields((old) =>
                        old.map((v, n) =>
                          n === i
                            ? { ...v, value: String(e.target.checked) }
                            : v,
                        ),
                      );
                      reset();
                    }}
                  />
                ) : f.kind === "select" ? (
                  <select
                    className="form-control mt-1"
                    value={f.value}
                    onChange={(e) => {
                      setFields((old) =>
                        old.map((v, n) =>
                          n === i ? { ...v, value: e.target.value } : v,
                        ),
                      );
                      reset();
                    }}
                  >
                    <option value="">Choose</option>
                    {f.options?.map((o) => (
                      <option key={o}>{o}</option>
                    ))}
                  </select>
                ) : (
                  <input
                    className="form-control mt-1"
                    value={f.value}
                    onChange={(e) => {
                      setFields((old) =>
                        old.map((v, n) =>
                          n === i ? { ...v, value: e.target.value } : v,
                        ),
                      );
                      reset();
                    }}
                  />
                )}
              </label>
            ))}
          </div>
        )}
        {text !== undefined && (
          <textarea
            aria-label="Recognized PDF text"
            className="conversion-text mt-5"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        )}
      </section>
      <aside className="workspace-panel p-5 self-start">
        <h2 className="font-semibold">Settings</h2>
        <div className="grid gap-4 mt-4">
          {isPassword && (
            <>
              <label className="field-label">
                PDF password
                <input
                  type="password"
                  autoComplete="new-password"
                  className="form-control mt-1"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    reset();
                  }}
                />
              </label>
              {id === "unlock-pdf" ? (
                <label className="text-sm flex gap-2">
                  <input
                    type="checkbox"
                    checked={confirmed}
                    onChange={(e) => setConfirmed(e.target.checked)}
                  />{" "}
                  I own this document or have permission to unlock it.
                </label>
              ) : (
                <p className="field-hint">
                  256-bit encryption. Save your password; DocuFree cannot
                  retrieve it.
                </p>
              )}
            </>
          )}
          {id === "watermark-pdf" && (
            <>
              <label className="field-label">
                Watermark text
                <input
                  className="form-control mt-1"
                  maxLength={120}
                  value={watermark}
                  onChange={(e) => {
                    setWatermark(e.target.value);
                    reset();
                  }}
                />
              </label>
              {field("Font size", size, setSize, 10, 96)}
              {field("Angle", angle, setAngle, -90, 90)}
              <label className="field-label">
                Opacity {Math.round(opacity * 100)}%
                <input
                  className="w-full"
                  type="range"
                  min=".05"
                  max=".9"
                  step=".05"
                  value={opacity}
                  onChange={(e) => {
                    setOpacity(+e.target.value);
                    reset();
                  }}
                />
              </label>
              <label className="field-label">
                Color{" "}
                <input
                  type="color"
                  value={color}
                  onChange={(e) => {
                    setColor(e.target.value);
                    reset();
                  }}
                />
              </label>
            </>
          )}
          {isForm && (
            <label className="flex gap-2 text-sm">
              <input
                type="checkbox"
                checked={flatten}
                onChange={(e) => {
                  setFlatten(e.target.checked);
                  reset();
                }}
              />{" "}
              Flatten fields (make values non-editable)
            </label>
          )}
          {id === "ocr-pdf" && (
            <p className="field-hint">
              English recognition, up to 20 pages. A text file, not a searchable
              PDF.
            </p>
          )}
          {image && (
            <>
              <p className="field-hint">
                Original {dimensions.width} × {dimensions.height} px
              </p>
              <div className="grid grid-cols-2 gap-2">
                {field(
                  "Crop X",
                  crop.x,
                  (v) => setCrop((c) => ({ ...c, x: v })),
                  0,
                  dimensions.width,
                )}
                {field(
                  "Crop Y",
                  crop.y,
                  (v) => setCrop((c) => ({ ...c, y: v })),
                  0,
                  dimensions.height,
                )}
                {field(
                  "Crop width",
                  crop.width,
                  (v) => setCrop((c) => ({ ...c, width: v })),
                  1,
                  dimensions.width,
                )}
                {field(
                  "Crop height",
                  crop.height,
                  (v) => setCrop((c) => ({ ...c, height: v })),
                  1,
                  dimensions.height,
                )}
                {field(
                  "Output width",
                  outputSize.width,
                  (v) => setOutputSize((d) => ({ ...d, width: v })),
                  1,
                  4096,
                )}
                {field(
                  "Output height",
                  outputSize.height,
                  (v) => setOutputSize((d) => ({ ...d, height: v })),
                  1,
                  4096,
                )}
              </div>
              <label className="field-label">
                Format
                <select
                  aria-label="Output image format"
                  className="form-control mt-1"
                  value={mime}
                  onChange={(e) => {
                    setMime(e.target.value as typeof mime);
                    reset();
                  }}
                >
                  <option value="image/png">PNG</option>
                  <option value="image/jpeg">JPEG</option>
                  <option value="image/webp">WebP</option>
                </select>
              </label>
            </>
          )}
          {isBulk && (
            <label className="field-label">
              Conversion
              <select
                aria-label="Conversion"
                className="form-control mt-1"
                value={bulk}
                onChange={(e) => {
                  setBulk(e.target.value);
                  reset();
                }}
              >
                <option value="image-jpeg">Images → JPEG</option>
                <option value="image-png">Images → PNG</option>
                <option value="pdf-text">PDF → text</option>
                <option value="docx-text">DOCX → text</option>
                <option value="pdf-png">PDF → PNG ZIP</option>
              </select>
            </label>
          )}
          <button
            className="button-primary justify-center"
            disabled={
              busy ||
              !files.length ||
              (isPassword &&
                (!password || (id === "unlock-pdf" && !confirmed))) ||
              (isForm && !fields.length)
            }
            onClick={() => void run()}
          >
            {busy
              ? "Processing…"
              : id === "ocr-pdf"
                ? "Recognize text"
                : isPassword
                  ? "Process PDF"
                  : "Generate file"}
          </button>
          {status && (
            <p role="status" className="text-sm text-zinc-400">
              {status}
            </p>
          )}
          {error && (
            <p role="alert" className="text-red-400 text-sm">
              {error}
            </p>
          )}
          {result && (
            <button
              className="button-primary justify-center"
              onClick={() => saveBlob(result.blob, result.name)}
            >
              <Download size={16} /> Download file
            </button>
          )}
          {text !== undefined && (
            <button
              className="button-primary justify-center"
              onClick={() =>
                saveBlob(
                  new Blob([text], { type: "text/plain" }),
                  safeName(files[0].name) + "-ocr.txt",
                )
              }
            >
              <Download size={16} /> Download TXT
            </button>
          )}
          <p className="field-hint flex gap-2">
            <LockKeyhole size={15} /> Processed on your device.
          </p>
        </div>
      </aside>
    </div>
  );
}
