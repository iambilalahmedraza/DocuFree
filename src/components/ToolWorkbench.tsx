"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  ArrowRight,
  CheckCircle2,
  Download,
  File,
  FileUp,
  LockKeyhole,
  X,
  AlertCircle,
  ChevronUp,
  ChevronDown,
  Copy,
} from "lucide-react";
import type { Tool } from "@/lib/catalog";
import { saveBlob, safeName } from "@/lib/download";
import { compressImage } from "@/lib/image";
import {
  openPdf,
  processPdf,
  pdfText,
  type PdfAction,
  type PdfOptions,
  type Output,
} from "@/lib/pdf-tools";
import PdfInlineEditor from "./PdfInlineEditor";
import PdfDocumentWorkspace from "./PdfDocumentWorkspace";
import PdfPageOrganizer from "./PdfPageOrganizer";
import WordEditor from "./WordEditor";
import SheetEditor from "./SheetEditor";
import dynamic from "next/dynamic";
// The tool controls must not appear interactive before their handlers attach.
function LoadingTool() {
  return (
    <div className="workspace-panel p-6" role="status" aria-live="polite">
      Preparing your local document workspace…
    </div>
  );
}
const subscribe = () => () => {};
const clientSnapshot = () => true;
const serverSnapshot = () => false;
const AdvancedTools = dynamic(() => import("./AdvancedTools"), {
  ssr: false,
  loading: LoadingTool,
});
const ResumeBuilder = dynamic(() => import("./ResumeBuilder"), {
  ssr: false,
  loading: LoadingTool,
});

export default function ToolWorkbench({ tool }: { tool: Tool }) {
  const ready = useSyncExternalStore(subscribe, clientSnapshot, serverSnapshot);
  if (!ready) return <LoadingTool />;
  if (tool.id === "resume-builder") return <ResumeBuilder />;
  if (
    [
      "protect-pdf",
      "unlock-pdf",
      "watermark-pdf",
      "fill-pdf",
      "ocr-pdf",
      "resize-image",
      "bulk-convert",
    ].includes(tool.id)
  )
    return <AdvancedTools key={tool.id} id={tool.id} />;
  if (tool.id === "edit-pdf" || tool.id === "pdf-to-word")
    return <PdfDocumentWorkspace docxOutput={tool.id === "pdf-to-word"} />;
  if (tool.id === "sign-pdf") return <PdfInlineEditor signing />;
  if (
    tool.id === "merge-pdf" ||
    tool.id === "split-pdf" ||
    tool.id === "rotate-pdf" ||
    tool.id === "organize-pdf"
  )
    return <PdfPageOrganizer action={tool.id} />;
  if (tool.id === "edit-word" || tool.id === "word-to-pdf")
    return <WordEditor printOnly={tool.id === "word-to-pdf"} />;
  if (tool.id === "edit-excel") return <SheetEditor />;
  return <ConversionWorkbench key={tool.id} tool={tool} />;
}

function Preview({ file, label }: { file: Blob; label: string }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    const objectUrl = URL.createObjectURL(file);
    const timer = window.setTimeout(() => setUrl(objectUrl), 0);
    return () => {
      window.clearTimeout(timer);
      URL.revokeObjectURL(objectUrl);
    };
  }, [file]);
  // A local Blob URL should not be sent to the Next.js image optimization service.
  return url ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img className="conversion-image" src={url} alt={label} />
  ) : null;
}
function ConversionWorkbench({ tool }: { tool: Tool }) {
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [quality, setQuality] = useState(0.65);
  const [view, setView] = useState<{ image: Blob; count: number }>();
  const [output, setOutput] = useState<Output>();
  const [text, setText] = useState<string>();
  const [page, setPage] = useState(1);
  const input = useRef<HTMLInputElement>(null);
  const pdf = files[0]?.name.toLowerCase().endsWith(".pdf");
  const image =
    files[0]?.type.startsWith("image/") ||
    /\.(jpe?g|png|webp)$/i.test(files[0]?.name || "");
  const textTool = ["extract-text", "image-to-text", "pdf-to-word"].includes(
    tool.id,
  );
  const qualityTool = ["compress-image", "compress-pdf"].includes(tool.id);
  useEffect(() => {
    if (!files[0] || !pdf) return;
    let live = true;
    void (async () => {
      let task: Awaited<ReturnType<typeof openPdf>> | undefined;
      try {
        task = await openPdf(files[0]);
        const doc = await task.promise;
        if (!live) return;
        const p = await doc.getPage(Math.min(page, doc.numPages));
        const base = p.getViewport({ scale: 1 });
        const viewport = p.getViewport({
          scale: Math.min(1.5, 950 / Math.max(base.width, base.height)),
        });
        const canvas = document.createElement("canvas");
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        const context = canvas.getContext("2d");
        if (!context) throw new Error("Canvas unavailable.");
        await p.render({ canvas, canvasContext: context, viewport }).promise;
        const blob = await new Promise<Blob>((resolve, reject) =>
          canvas.toBlob(
            (b) => (b ? resolve(b) : reject(new Error("Preview failed."))),
            "image/png",
          ),
        );
        if (live) setView({ image: blob, count: doc.numPages });
      } catch (e) {
        if (live)
          setError(e instanceof Error ? e.message : "Preview unavailable.");
      } finally {
        if (task) await task.destroy().catch(() => {});
      }
    })();
    return () => {
      live = false;
    };
  }, [files, pdf, page]);
  function resetResult() {
    setOutput(undefined);
    setText(undefined);
    setStatus("");
    setError("");
  }
  function select(chosen: File[]) {
    if (busy) return;
    const allowed = chosen.filter((f) =>
      tool.accepts
        .split(",")
        .some((a) =>
          a.trim().startsWith(".")
            ? f.name.toLowerCase().endsWith(a.trim())
            : f.type === a.trim(),
        ),
    );
    if (!allowed.length) {
      setError("Choose a supported file type.");
      return;
    }
    if (
      allowed.some((file) => file.size === 0 || file.size > 100 * 1024 * 1024)
    ) {
      setError("Use non-empty documents up to 100 MB per file.");
      return;
    }
    const next = tool.multiple ? [...files, ...allowed] : [allowed[0]];
    if (
      next.reduce((total, file) => total + file.size, 0) >
      200 * 1024 * 1024
    ) {
      setError("Combined input size must not exceed 200 MB.");
      return;
    }
    if (next.length > 60) {
      setError("Up to 60 files can be opened at once.");
      return;
    }
    setFiles(next);
    setPage(1);
    setView(undefined);
    resetResult();
  }
  function reorder(i: number, d: number) {
    const next = [...files];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    setFiles(next);
    resetResult();
  }
  async function run() {
    if (!files.length) return;
    setBusy(true);
    resetResult();
    setStatus("Processing locally…");
    try {
      if (tool.id === "compress-image") {
        const blob = await compressImage(files[0], quality);
        setOutput({
          blob,
          filename: `${safeName(files[0].name)}-optimized.jpg`,
        });
        setStatus("Preview ready. Review the result before downloading.");
      } else if (tool.id === "image-to-text") {
        const { recognizeImage } = await import("@/lib/ocr");
        const recognized = await recognizeImage(files[0], (progress) =>
          setStatus(`Recognizing text… ${Math.round(progress * 100)}%`),
        );
        setText(recognized);
        setStatus("Review and correct the recognized text before downloading.");
      } else if (textTool) {
        const pages = await pdfText(files[0]);
        setText(pages.join("\n\n"));
        setStatus(
          pages.some((p) => p.trim())
            ? "Text extracted. Edit the result before downloading."
            : "No selectable text detected. Try Image OCR for a scanned page.",
        );
      } else {
        const opts: PdfOptions = {
          range: "1",
          angle: 90,
          text: "",
          page: 1,
          x: 12,
          y: 16,
          quality,
        };
        const result = await processPdf(tool.id as PdfAction, files, opts);
        setOutput(result);
        setStatus(result.message || "Your file is ready to download.");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Processing failed.");
      setStatus("");
    } finally {
      setBusy(false);
    }
  }
  async function downloadText() {
    if (text === undefined) return;
    setBusy(true);
    try {
      const basename = safeName(files[0].name);
      if (tool.id === "pdf-to-word") {
        const { Document, Packer, Paragraph } = await import("docx");
        const doc = new Document({
          sections: [
            {
              children: text.split(/\r?\n/).map((line) => new Paragraph(line)),
            },
          ],
        });
        saveBlob(await Packer.toBlob(doc), `${basename}-text.docx`);
      } else
        saveBlob(
          new Blob([text], { type: "text/plain;charset=utf-8" }),
          `${basename}.txt`,
        );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Export failed.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_300px]">
      <div className="min-w-0 space-y-5">
        <div className="workspace-panel p-5">
          <div
            className={`upload-zone ${dragging ? "upload-active" : ""}`}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              select(Array.from(e.dataTransfer.files));
            }}
          >
            <FileUp size={30} className="text-emerald-300" />
            <p className="mt-3 font-medium">
              Drop {tool.multiple ? "your files" : "a file"} here
            </p>
            <button
              type="button"
              className="button-primary mt-4"
              disabled={busy}
              onClick={() => input.current?.click()}
            >
              Browse files <ArrowRight size={16} />
            </button>
            <input
              ref={input}
              className="sr-only"
              type="file"
              accept={tool.accepts}
              multiple={tool.multiple}
              aria-label="Select documents"
              onChange={(e) => {
                select(Array.from(e.target.files || []));
                e.target.value = "";
              }}
            />
          </div>
          {files.map((file, i) => (
            <div
              className="mt-3 flex items-center gap-2 rounded-lg border border-white/10 p-3"
              key={`${file.name}-${i}`}
            >
              <File size={18} />
              <span className="min-w-0 flex-1 truncate text-sm">
                {file.name}
              </span>
              <span className="text-xs text-zinc-400">
                {(file.size / 1024).toFixed(0)} KB
              </span>
              {tool.multiple && (
                <>
                  <button
                    className="editor-tool"
                    aria-label={`Move ${file.name} earlier`}
                    disabled={busy || i === 0}
                    onClick={() => reorder(i, -1)}
                  >
                    <ChevronUp size={16} />
                  </button>
                  <button
                    className="editor-tool"
                    aria-label={`Move ${file.name} later`}
                    disabled={busy || i === files.length - 1}
                    onClick={() => reorder(i, 1)}
                  >
                    <ChevronDown size={16} />
                  </button>
                </>
              )}
              <button
                className="editor-tool"
                aria-label={`Remove ${file.name}`}
                disabled={busy}
                onClick={() => {
                  setFiles(files.filter((_, n) => i !== n));
                  setView(undefined);
                  setPage(1);
                  resetResult();
                }}
              >
                <X size={16} />
              </button>
            </div>
          ))}
        </div>
        {(image || view) && files[0] && (
          <div className="workspace-panel overflow-hidden">
            <div className="editor-bar">
              <span className="text-sm font-semibold">Original preview</span>
              {view && (
                <div className="ml-auto flex items-center gap-2">
                  <button
                    className="editor-tool"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => p - 1)}
                  >
                    Previous
                  </button>
                  <span className="text-xs">
                    {page} / {view.count}
                  </span>
                  <button
                    className="editor-tool"
                    disabled={page >= view.count}
                    onClick={() => setPage((p) => p + 1)}
                  >
                    Next
                  </button>
                </div>
              )}
            </div>
            <div className="conversion-surface">
              {image ? (
                <Preview
                  key={files[0].name + files[0].lastModified}
                  file={files[0]}
                  label="Original image"
                />
              ) : (
                view && (
                  <Preview
                    key={`${page}:${view.image.size}`}
                    file={view.image}
                    label={`PDF page ${page}`}
                  />
                )
              )}
            </div>
          </div>
        )}
        {text !== undefined && (
          <div className="workspace-panel overflow-hidden">
            <div className="editor-bar">
              <span className="text-sm font-semibold">Editable text</span>
              <button
                className="editor-tool ml-auto"
                onClick={() => {
                  void navigator.clipboard
                    .writeText(text)
                    .then(() => setStatus("Text copied."))
                    .catch(() =>
                      setStatus(
                        "Clipboard unavailable; select the text to copy.",
                      ),
                    );
                }}
              >
                <Copy size={15} /> Copy
              </button>
            </div>
            <textarea
              aria-label="Extracted text"
              className="conversion-text"
              value={text}
              onChange={(e) => setText(e.target.value)}
              spellCheck
            />
            <div className="editor-bar text-xs text-zinc-400">
              {text.trim() ? text.trim().split(/\s+/).length : 0} words ·{" "}
              {text.length} characters
            </div>
          </div>
        )}
        {output?.blob.type.startsWith("image/") && (
          <div className="workspace-panel overflow-hidden">
            <div className="editor-bar">
              <span className="text-sm font-semibold">Optimized preview</span>
              <span className="ml-auto text-xs">
                {(output.blob.size / 1024).toFixed(0)} KB
              </span>
            </div>
            <div className="conversion-surface">
              <Preview
                key={output.blob.size}
                file={output.blob}
                label="Optimized image"
              />
            </div>
          </div>
        )}
      </div>
      <aside className="space-y-5">
        <div className="workspace-panel p-5">
          <h2 className="font-semibold">
            {qualityTool ? "Compression settings" : "Process file"}
          </h2>
          {qualityTool && (
            <label className="field-label mt-4">
              Quality: {Math.round(quality * 100)}%
              <input
                className="mt-3 w-full accent-emerald-400"
                type="range"
                min={0.25}
                max={0.95}
                step={0.05}
                value={quality}
                disabled={busy}
                onChange={(e) => {
                  setQuality(Number(e.target.value));
                  resetResult();
                }}
              />
              <span className="field-hint">
                Lower quality generally produces a smaller file.
              </span>
            </label>
          )}
          <button
            className="button-primary mt-5 w-full justify-center"
            disabled={busy || !files.length}
            onClick={() => void run()}
          >
            {busy
              ? "Processing…"
              : textTool
                ? "Extract text"
                : "Generate preview"}
          </button>
          {output && (
            <div className="mt-4">
              <p className="text-sm">
                Output: {(output.blob.size / 1024).toFixed(0)} KB
              </p>
              {qualityTool && files[0] && (
                <p className="mt-1 text-xs text-zinc-400">
                  {output.blob.size < files[0].size
                    ? `${Math.round((1 - output.blob.size / files[0].size) * 100)}% smaller`
                    : "Output is not smaller than the original."}
                </p>
              )}
              <button
                className="button-primary mt-3 w-full justify-center"
                onClick={() => saveBlob(output.blob, output.filename)}
              >
                <Download size={16} /> Download file
              </button>
            </div>
          )}
          {text !== undefined && (
            <button
              className="button-primary mt-4 w-full justify-center"
              disabled={busy}
              onClick={() => void downloadText()}
            >
              <Download size={16} /> Download{" "}
              {tool.id === "pdf-to-word" ? "DOCX" : "TXT"}
            </button>
          )}
          {error && (
            <p
              className="mt-4 flex items-start gap-2 text-sm text-red-400"
              role="alert"
            >
              <AlertCircle size={17} className="shrink-0" />
              {error}
            </p>
          )}
          {status && (
            <p
              className="mt-4 flex items-start gap-2 text-sm text-emerald-300"
              role="status"
            >
              <CheckCircle2 size={17} className="shrink-0" />
              {status}
            </p>
          )}
        </div>
        <div className="workspace-panel p-5">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-emerald-300">
            <LockKeyhole size={16} /> Private by design
          </h2>
          <p className="mt-2 text-sm leading-6 text-zinc-400">
            Your document is processed on this device.
          </p>
          {tool.note && (
            <p className="mt-4 text-xs leading-5 text-zinc-400">{tool.note}</p>
          )}
        </div>
      </aside>
    </section>
  );
}
