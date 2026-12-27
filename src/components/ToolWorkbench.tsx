"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowRight, CheckCircle2, Download, File, FileUp, LockKeyhole, X, AlertCircle } from "lucide-react";
import type { Tool } from "@/lib/catalog";
import { saveBlob } from "@/lib/download";
import { compressImage } from "@/lib/image";
import { pageCount, processPdf, renderPdfPage, type PdfAction, type PdfOptions } from "@/lib/pdf-tools";
import SignatureCanvas from "./SignatureCanvas";
import WordEditor from "./WordEditor";
import SheetEditor from "./SheetEditor";

const imageIds = new Set(["image-to-text", "compress-image"]);
const pdfIds = new Set(["edit-pdf", "merge-pdf", "split-pdf", "compress-pdf", "rotate-pdf", "organize-pdf", "sign-pdf", "pdf-to-image", "image-to-pdf", "pdf-to-word", "word-to-pdf", "extract-text"]);

export default function ToolWorkbench({ tool }: { tool: Tool }) {
  const [files, setFiles] = useState<File[]>([]);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [count, setCount] = useState<number | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [opts, setOpts] = useState<PdfOptions>({ range: "1", angle: 90, text: "", page: 1, x: 12, y: 16, quality: 0.65 });
  const inputRef = useRef<HTMLInputElement>(null);
  const isPdf = files[0]?.name.toLowerCase().endsWith(".pdf");

  useEffect(() => {
    let alive = true;
    if (!files[0] || !isPdf) return;
    void (async () => {
      try {
        const n = await pageCount(files[0]);
        if (!alive) return;
        setCount(n);
        setOpts((old) => ({ ...old, range: `1-${n}`, page: 1 }));
        if (["edit-pdf", "sign-pdf", "organize-pdf", "rotate-pdf"].includes(tool.id)) {
          const canvas = await renderPdfPage(files[0], 1, 0.8);
          if (alive) setPreview(canvas.toDataURL("image/png"));
        }
      } catch (err) { if (alive) setError(err instanceof Error ? err.message : "Could not open PDF."); }
    })();
    return () => { alive = false; };
  }, [files, isPdf, tool.id]);

  function select(chosen: File[]) {
    const allowed = chosen.filter((file) => {
      const ext = file.name.split(".").pop()?.toLowerCase();
      const accepted = tool.accepts.toLowerCase();
      return (ext && accepted.includes(`.${ext}`)) || (file.type && accepted.includes(file.type.toLowerCase()));
    });
    if (!allowed.length) { setError("Choose a supported file type for this tool."); return; }
    setFiles(tool.multiple ? [...files, ...allowed].slice(0, 60) : [allowed[0]]);
    setCount(null); setPreview(null); setStatus(""); setError("");
  }

  async function run() {
    setBusy(true); setError(""); setStatus("");
    try {
      if (!files.length) throw new Error("Choose a file first.");
      if (imageIds.has(tool.id)) {
        if (tool.id === "compress-image") {
          const blob = await compressImage(files[0], opts.quality);
          const filename = `${files[0].name.replace(/\.[^.]+$/, "")}-optimized.jpg`;
          saveBlob(blob, filename);
          setStatus(`Image downloaded (${(blob.size / 1024).toFixed(0)} KB; original ${(files[0].size / 1024).toFixed(0)} KB).`);
        } else {
          const { createWorker } = await import("tesseract.js");
          const worker = await createWorker("eng");
          try {
            const result = await worker.recognize(files[0]);
            const txt = result.data.text;
            saveBlob(new Blob([txt], { type: "text/plain;charset=utf-8" }), `${files[0].name.replace(/\.[^.]+$/, "")}-ocr.txt`);
            setStatus(`Recognized ${txt.trim().length} characters. Text downloaded.`);
          } finally { await worker.terminate(); }
        }
      } else if (pdfIds.has(tool.id)) {
        const output = await processPdf(tool.id as PdfAction, files, opts);
        saveBlob(output.blob, output.filename);
        setStatus(output.message || `${output.filename} downloaded successfully.`);
      }
    } catch (err) { setError(err instanceof Error ? err.message : "Processing failed."); }
    finally { setBusy(false); }
  }

  if (tool.id === "edit-word") return <WordEditor />;
  if (tool.id === "edit-excel") return <SheetEditor />;

  const pageSettings = ["split-pdf", "organize-pdf"].includes(tool.id);
  const placementSettings = ["sign-pdf", "edit-pdf"].includes(tool.id);
  const qualitySettings = ["compress-image", "compress-pdf"].includes(tool.id);
  const hasSettings = pageSettings || placementSettings || qualitySettings || tool.id === "rotate-pdf";

  return (
    <section className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_310px]">
      <div className="space-y-5">
        <div className="workspace-panel p-5 sm:p-8">
          <div className="mb-5 flex items-center gap-3"><span className="icon-box"><FileUp size={21}/></span><div><h2 className="font-semibold">Upload your {tool.multiple ? "files" : "file"}</h2><p className="text-sm text-zinc-500">Processed locally in your browser. No account or upload to our servers.</p></div></div>
          <div
            className={`upload-zone ${dragging ? "upload-active" : ""}`}
            onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
            onDragLeave={(event) => { event.preventDefault(); setDragging(false); }}
            onDrop={(event) => { event.preventDefault(); setDragging(false); select(Array.from(event.dataTransfer.files)); }}
          >
            <FileUp className="mb-3 text-emerald-300" size={32}/>
            <p className="text-base font-medium">Drag and drop files here</p>
            <p className="mt-1 text-sm text-zinc-500">or choose them from your device</p>
            <button className="button-primary mt-5" type="button" onClick={() => inputRef.current?.click()}>Browse files <ArrowRight size={16}/></button>
            <input ref={inputRef} className="sr-only" type="file" accept={tool.accepts} multiple={tool.multiple} aria-label="Select documents" onChange={(event) => { select(Array.from(event.target.files || [])); event.target.value = ""; }}/>
          </div>
          {files.length > 0 && <div className="mt-5 space-y-2" aria-live="polite">{files.map((file, index) => <div key={`${file.name}-${index}`} className="flex items-center gap-3 rounded-lg border border-white/10 bg-white/[.03] p-3"><File className="shrink-0 text-zinc-400" size={19}/><span className="min-w-0 flex-1 truncate text-sm">{file.name}</span><span className="text-xs text-zinc-500">{(file.size / 1024 / 1024).toFixed(2)} MB</span><button aria-label={`Remove ${file.name}`} className="rounded p-1 text-zinc-500 hover:bg-white/10 hover:text-white" onClick={() => { setFiles((old) => old.filter((_, i) => i !== index)); setStatus(""); }}><X size={16}/></button></div>)}</div>}
          {count !== null && <p className="mt-4 text-sm text-zinc-400">PDF detected: {count} page{count === 1 ? "" : "s"}</p>}
        </div>
        {preview && <div className="workspace-panel p-5"><h3 className="mb-3 text-sm font-medium text-zinc-300">First-page preview</h3><img className="mx-auto max-h-[440px] rounded-lg border border-white/10 object-contain" src={preview} alt="Preview of the first PDF page"/><p className="mt-3 text-xs text-zinc-500">Preview is for reference. Output will retain the original document except for requested operations.</p></div>}
      </div>
      <div className="space-y-5">
        <div className="workspace-panel p-5"><h2 className="mb-4 font-semibold">{hasSettings ? "Tool settings" : "Ready to process"}</h2>
          {pageSettings && <label className="field-label">Page order / selection<input className="form-control mt-2" value={opts.range} onChange={(event) => setOpts((o) => ({ ...o, range: event.target.value }))} placeholder="1,3,5-7"/><span className="field-hint">Example: 3,1,2 or 1-4. Repeat pages to duplicate them.</span></label>}
          {tool.id === "rotate-pdf" && <label className="field-label">Rotation angle<select className="form-control mt-2" value={opts.angle} onChange={(event) => setOpts((o) => ({ ...o, angle: Number(event.target.value) }))}><option value={90}>90° clockwise</option><option value={180}>180°</option><option value={270}>270° clockwise</option></select></label>}
          {placementSettings && <div className="space-y-4"><label className="field-label">Page number<input className="form-control mt-2" type="number" min={1} max={count || undefined} value={opts.page} onChange={(event) => setOpts((o) => ({ ...o, page: Number(event.target.value) }))}/></label><div className="grid grid-cols-2 gap-3"><label className="field-label">X position (%)<input type="number" min={0} max={100} className="form-control mt-2" value={opts.x} onChange={(event) => setOpts((o) => ({ ...o, x: Number(event.target.value) }))}/></label><label className="field-label">Y position (%)<input type="number" min={0} max={100} className="form-control mt-2" value={opts.y} onChange={(event) => setOpts((o) => ({ ...o, y: Number(event.target.value) }))}/></label></div><p className="field-hint">Coordinates are measured from the PDF page&apos;s bottom-left corner.</p>{tool.id === "edit-pdf" ? <label className="field-label">Text to add<textarea rows={4} maxLength={500} className="form-control mt-2 resize-y" value={opts.text} onChange={(event) => setOpts((o) => ({ ...o, text: event.target.value }))} placeholder="Type annotation text" /></label> : <SignatureCanvas onChange={(data) => setOpts((o) => ({ ...o, signature: data }))}/>}</div>}
          {qualitySettings && <label className="field-label">Image quality: {Math.round(opts.quality * 100)}%<input className="mt-4 w-full accent-emerald-400" type="range" min={0.25} max={0.95} step={0.05} value={opts.quality} onChange={(event) => setOpts((o) => ({ ...o, quality: Number(event.target.value) }))}/><span className="field-hint">Lower values generally produce smaller files with more visible compression.</span></label>}
          {!hasSettings && <p className="mb-4 text-sm leading-6 text-zinc-400">{tool.description} Choose {tool.multiple ? "your files in the intended order" : "a supported document"}, then download the result.</p>}
          <button type="button" className="button-primary mt-6 w-full justify-center py-3" onClick={() => void run()} disabled={busy || files.length === 0}>{busy ? "Processing…" : "Process & download"}<Download size={17}/></button>
          {error && <p role="alert" className="mt-4 flex items-start gap-2 text-sm text-red-300"><AlertCircle size={17} className="mt-0.5 shrink-0"/>{error}</p>}
          {status && <p role="status" className="mt-4 flex items-start gap-2 text-sm text-emerald-300"><CheckCircle2 size={17} className="mt-0.5 shrink-0"/>{status}</p>}
        </div>
        <div className="workspace-panel p-5"><div className="mb-3 flex items-center gap-2 text-sm font-semibold text-emerald-300"><LockKeyhole size={17}/> Private by design</div><p className="text-sm leading-6 text-zinc-400">Your files stay on your device. No uploads, sign-ups, watermarks, or paywalls.</p>{tool.note && <p className="mt-4 border-t border-white/10 pt-4 text-xs leading-5 text-amber-200/90">Important: {tool.note}</p>}</div>
      </div>
    </section>
  );
}
