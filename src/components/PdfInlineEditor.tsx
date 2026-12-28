"use client";

import { useRecovery } from "@/hooks/useRecovery";
import RecoveryControls from "./RecoveryControls";
import { useEffect, useRef, useState, useMemo, type PointerEvent } from "react";
import {
  Download,
  FileUp,
  ChevronLeft,
  ChevronRight,
  Undo2,
  Redo2,
  Trash2,
} from "lucide-react";
import { openPdf } from "@/lib/pdf-tools";
import {
  exportOverlays,
  type Overlay,
  type PageView,
  type TextRegion,
} from "@/lib/pdf-overlays";
import { saveBlob, safeName } from "@/lib/download";
import SignatureCanvas from "./SignatureCanvas";

type Mode = "select" | Overlay["kind"];
const clamp = (v: number, min: number, max: number) =>
  Math.max(min, Math.min(max, v));
const tools: { value: Mode; label: string }[] = [
  { value: "select", label: "Select / move" },
  { value: "text", label: "Add text" },
  { value: "replace", label: "Replace visually" },
  { value: "highlight", label: "Highlight" },
  { value: "cover", label: "Whiteout" },
  { value: "signature", label: "Signature" },
];

export default function PdfInlineEditor({
  signing = false,
  initialFile,
  hideOpen = false,
}: {
  signing?: boolean;
  initialFile?: File;
  hideOpen?: boolean;
}) {
  const [file, setFile] = useState<File | undefined>(initialFile);
  const [page, setPage] = useState(1);
  const [count, setCount] = useState(0);
  const [view, setView] = useState<PageView>();
  const [mode, setMode] = useState<Mode>(signing ? "signature" : "text");
  const [marks, setMarks] = useState<Overlay[]>([]);
  const [past, setPast] = useState<Overlay[][]>([]);
  const [future, setFuture] = useState<Overlay[][]>([]);
  const [selected, setSelected] = useState("");
  const [editing, setEditing] = useState("");
  const [draft, setDraft] = useState("");
  const [signature, setSignature] = useState("");
  const [zoom, setZoom] = useState(100);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(Boolean(initialFile));
  const [gesture, setGesture] = useState<{
    id?: string;
    x: number;
    y: number;
    w: number;
    h: number;
  }>();
  const start = useRef<{
    id?: string;
    x: number;
    y: number;
    original?: Overlay;
  } | null>(null);
  const surface = useRef<HTMLDivElement>(null);
  const task = useRef<Awaited<ReturnType<typeof openPdf>> | null>(null);
  const active = marks.find((m) => m.id === selected);
  const [revision, setRevision] = useState(0);
  const snapshot = useMemo(
    () => (file ? { file, marks } : undefined),
    [file, marks],
  );
  const recovery = useRecovery(
    hideOpen
      ? "pdf-layout:" +
          initialFile?.name +
          ":" +
          initialFile?.size +
          ":" +
          initialFile?.lastModified
      : "pdf-sign",
    snapshot,
    (restored) => {
      setFile(restored.file);
      setMarks(restored.marks);
      setPage(1);
      setCount(0);
      setView(undefined);
      setPast([]);
      setFuture([]);
      setSelected("");
      setEditing("");
      setLoading(true);
      setRevision(0);
    },
  );

  useEffect(() => {
    if (!file) return;
    let cancelled = false;
    let local: Awaited<ReturnType<typeof openPdf>> | undefined;
    void (async () => {
      try {
        local = await openPdf(file);
        if (cancelled) {
          await local.destroy();
          return;
        }
        task.current = local;
        const doc = await local.promise;
        if (doc.numPages > 300)
          throw new Error("Original page editing supports up to 300 pages.");
        if (!cancelled) {
          setCount(doc.numPages);
          setRevision((r) => r + 1);
        }
      } catch (err) {
        if (!cancelled) {
          setStatus(err instanceof Error ? err.message : "Unable to open PDF.");
          setLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
      if (task.current === local) task.current = null;
      if (local) void local.destroy().catch(() => {});
    };
  }, [file]);

  useEffect(() => {
    if (!revision || !task.current) return;
    let cancelled = false;
    const local = task.current;
    let render: { cancel: () => void } | undefined;
    void (async () => {
      try {
        const doc = await local.promise;
        const p = await doc.getPage(page);
        if (cancelled) return;
        const base = p.getViewport({ scale: 1 });
        const viewport = p.getViewport({
          scale: Math.min(2, 1800 / Math.max(base.width, base.height)),
        });
        const canvas = document.createElement("canvas");
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        const context = canvas.getContext("2d");
        if (!context) throw new Error("Canvas unavailable.");
        const rendering = p.render({
          canvas,
          canvasContext: context,
          viewport,
        });
        render = rendering;
        await rendering.promise;
        const content = await p.getTextContent();
        const regions: TextRegion[] = [];
        for (const item of content.items) {
          if (!("str" in item) || !item.str.trim() || item.dir !== "ltr")
            continue;
          const [a, b, c, d, e, f] = viewport.transform;
          const [ta, tb, tc, td, tx, ty] = item.transform;
          const horizontal = a * ta + c * tb,
            vertical = b * ta + d * tb;
          if (
            horizontal <= 0 ||
            Math.abs(vertical) > Math.abs(horizontal) * 0.12
          )
            continue;
          const font = Math.hypot(a * tc + c * td, b * tc + d * td);
          const x = (a * tx + c * ty + e) / viewport.width;
          const style = content.styles[item.fontName];
          const ascent = style?.ascent ?? 0.8;
          const y = (b * tx + d * ty + f - font * ascent) / viewport.height;
          const w = Math.min(
            1 - x,
            (item.width * viewport.scale + 2) / viewport.width,
          );
          const h = Math.min(1 - y, (font * 1.2) / viewport.height);
          if (x >= 0 && y >= 0 && w > 0 && h > 0)
            regions.push({
              text: item.str,
              x,
              y,
              w,
              h,
              fontSize: font / viewport.width,
            });
        }
        if (!cancelled) {
          setView({
            width: base.width,
            height: base.height,
            image: canvas.toDataURL("image/png"),
            regions,
          });
          setLoading(false);
        }
      } catch (err) {
        if (!cancelled) {
          setStatus(
            err instanceof Error ? err.message : "Unable to render page.",
          );
          setLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
      render?.cancel();
    };
  }, [page, revision, file]);

  function open(chosen?: File) {
    if (!chosen) return;
    if (!chosen.name.toLowerCase().endsWith(".pdf")) {
      setStatus("Choose a PDF file.");
      return;
    }
    if (
      marks.length &&
      !window.confirm("Discard the current document and its unsaved edits?")
    )
      return;
    setFile(chosen);
    setPage(1);
    setCount(0);
    setView(undefined);
    setMarks([]);
    setPast([]);
    setFuture([]);
    setSelected("");
    setEditing("");
    setStatus("");
    setLoading(true);
    setRevision(0);
  }
  function change(next: Overlay[]) {
    setPast((p) => [...p.slice(-49), marks]);
    setFuture([]);
    setMarks(next);
  }
  function undo() {
    if (!past.length) return;
    setFuture((f) => [marks, ...f]);
    setMarks(past[past.length - 1]);
    setPast((p) => p.slice(0, -1));
    setSelected("");
    setEditing("");
  }
  function redo() {
    if (!future.length) return;
    setPast((p) => [...p, marks]);
    setMarks(future[0]);
    setFuture((f) => f.slice(1));
    setSelected("");
    setEditing("");
  }
  function add(
    kind: Overlay["kind"],
    x: number,
    y: number,
    w: number,
    h: number,
    region?: TextRegion,
  ) {
    const mark: Overlay = {
      id: crypto.randomUUID(),
      page,
      kind,
      x,
      y,
      w: Math.min(w, 1 - x),
      h: Math.min(h, 1 - y),
      text: region?.text || "",
      color: kind === "highlight" ? "#facc15" : "#111827",
      fontSize: region?.fontSize || 0.022,
      image: kind === "signature" ? signature : undefined,
    };
    change([...marks, mark]);
    setSelected(mark.id);
    setMode("select");
    if (kind === "text" || kind === "replace") {
      setDraft(mark.text);
      setEditing(mark.id);
    }
  }
  function point(event: PointerEvent) {
    const r = surface.current!.getBoundingClientRect();
    return {
      x: clamp((event.clientX - r.left) / r.width, 0, 1),
      y: clamp((event.clientY - r.top) / r.height, 0, 1),
    };
  }
  function down(event: PointerEvent<HTMLDivElement>) {
    if (!view || event.button !== 0 || editing) return;
    const p = point(event);
    if (mode === "text") {
      event.preventDefault();
      add("text", Math.min(p.x, 0.85), Math.min(p.y, 0.95), 0.35, 0.05);
      return;
    }
    if (mode === "signature") {
      if (!signature) {
        setStatus("Draw a signature first.");
        return;
      }
      event.preventDefault();
      add(
        "signature",
        Math.min(p.x, 0.75),
        Math.min(p.y, 0.9),
        0.25,
        ((0.25 * view.width) / view.height) * 0.3,
      );
      return;
    }
    if (mode === "highlight" || mode === "cover") {
      start.current = p;
      setGesture({ ...p, w: 0, h: 0 });
      event.currentTarget.setPointerCapture(event.pointerId);
    } else setSelected("");
  }
  function move(event: PointerEvent<HTMLDivElement>) {
    const s = start.current;
    if (!s) return;
    const p = point(event);
    if (s.original) {
      const o = s.original;
      setGesture({
        id: o.id,
        x: clamp(o.x + p.x - s.x, 0, 1 - o.w),
        y: clamp(o.y + p.y - s.y, 0, 1 - o.h),
        w: o.w,
        h: o.h,
      });
    } else
      setGesture({
        x: Math.min(s.x, p.x),
        y: Math.min(s.y, p.y),
        w: Math.abs(p.x - s.x),
        h: Math.abs(p.y - s.y),
      });
  }
  function end() {
    if (start.current && gesture) {
      if (gesture.id)
        change(
          marks.map((m) =>
            m.id === gesture.id ? { ...m, x: gesture.x, y: gesture.y } : m,
          ),
        );
      else if (
        gesture.w > 0.005 &&
        gesture.h > 0.005 &&
        (mode === "highlight" || mode === "cover")
      )
        add(mode, gesture.x, gesture.y, gesture.w, gesture.h);
    }
    start.current = null;
    setGesture(undefined);
  }
  function finishText() {
    if (!editing) return;
    if (marks.find((m) => m.id === editing)?.text !== draft)
      change(marks.map((m) => (m.id === editing ? { ...m, text: draft } : m)));
    setEditing("");
  }
  function go(n: number) {
    if (n === page || n < 1 || n > count) return;
    finishText();
    setPage(n);
    setView(undefined);
    setLoading(true);
    setSelected("");
  }
  async function download() {
    if (!file) return;
    setBusy(true);
    setStatus("");
    try {
      const next = editing
        ? marks.map((m) => (m.id === editing ? { ...m, text: draft } : m))
        : marks;
      saveBlob(
        await exportOverlays(file, next),
        `${safeName(file.name)}-edited.pdf`,
      );
      setStatus("PDF downloaded.");
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "Export failed.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="workspace-panel overflow-hidden">
      <div className="editor-bar">
        {!hideOpen && (
          <label className="button-secondary cursor-pointer">
            <FileUp size={16} /> Open PDF
            <input
              type="file"
              accept=".pdf,application/pdf"
              className="sr-only"
              disabled={busy}
              aria-label="Open PDF"
              onChange={(e) => {
                open(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </label>
        )}
        <span className="min-w-0 flex-1 truncate text-sm">
          {file?.name || "No document open"}
        </span>
        <button
          className="button-primary"
          disabled={!file || !view || busy || loading}
          onClick={() => void download()}
        >
          <Download size={16} />
          {busy ? "Exporting…" : "Download PDF"}
        </button>
      </div>
      <div className="editor-bar">
        <RecoveryControls control={recovery} />
      </div>
      {!file ? (
        <div
          className="upload-zone m-5"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            open(e.dataTransfer.files[0]);
          }}
        >
          <FileUp size={40} />
          <h2 className="mt-4 font-semibold">Drop a PDF to start editing</h2>
          <p className="mt-2 text-sm">
            Add text, highlights and signatures right on the page.
          </p>
        </div>
      ) : (
        <>
          <div className="editor-bar" role="toolbar" aria-label="PDF tools">
            {tools.map((t) => (
              <button
                key={t.value}
                className="editor-tool"
                aria-pressed={mode === t.value}
                onClick={() => {
                  finishText();
                  setMode(t.value);
                  setSelected("");
                }}
              >
                {t.label}
              </button>
            ))}
            <button
              className="editor-tool"
              title="Undo"
              aria-label="Undo"
              disabled={!past.length}
              onClick={undo}
            >
              <Undo2 size={17} />
            </button>
            <button
              className="editor-tool"
              title="Redo"
              aria-label="Redo"
              disabled={!future.length}
              onClick={redo}
            >
              <Redo2 size={17} />
            </button>
            <button
              className="editor-tool"
              disabled={!active}
              title="Delete selected object"
              aria-label="Delete selected object"
              onClick={() => {
                change(marks.filter((m) => m.id !== selected));
                setSelected("");
                setEditing("");
              }}
            >
              <Trash2 size={17} />
            </button>
            <div className="ml-auto flex items-center gap-2">
              <button
                className="editor-tool"
                aria-label="Previous page"
                disabled={page <= 1}
                onClick={() => go(page - 1)}
              >
                <ChevronLeft size={17} />
              </button>
              <span className="text-xs">
                {page} / {count || "–"}
              </span>
              <button
                className="editor-tool"
                aria-label="Next page"
                disabled={page >= count}
                onClick={() => go(page + 1)}
              >
                <ChevronRight size={17} />
              </button>
              <select
                aria-label="Zoom"
                className="form-control"
                value={zoom}
                onChange={(e) => setZoom(Number(e.target.value))}
              >
                {[60, 80, 100, 125, 150, 200].map((z) => (
                  <option key={z} value={z}>
                    {z}%
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="pdf-editor-grid">
            <aside className="pdf-editor-sidebar">
              <h3 className="text-sm font-semibold">Pages</h3>
              <div className="pdf-page-list">
                {Array.from({ length: count }, (_, i) => (
                  <button
                    key={i}
                    className="editor-tool"
                    aria-pressed={page === i + 1}
                    onClick={() => go(i + 1)}
                  >
                    {i + 1}
                    {marks.some((m) => m.page === i + 1) ? " •" : ""}
                  </button>
                ))}
              </div>
              <h3 className="mt-5 text-sm font-semibold">
                {mode === "signature" ? "Signature" : "Editing"}
              </h3>
              {mode === "signature" && (
                <SignatureCanvas onChange={setSignature} />
              )}
              <p className="mt-2 text-xs leading-5 text-zinc-400">
                {mode === "replace"
                  ? "Click an existing horizontal text block to replace its appearance. Original text is not removed."
                  : mode === "text"
                    ? "Click the page, then type directly on it."
                    : mode === "highlight" || mode === "cover"
                      ? "Drag across the page to draw a rectangle."
                      : mode === "signature"
                        ? "Draw a signature, then click on the page."
                        : "Drag an object to move it. Double-click text to edit it."}
              </p>
              {active && (
                <div className="mt-4 space-y-3">
                  {(active.kind === "text" || active.kind === "replace") && (
                    <button
                      className="button-secondary w-full"
                      onClick={() => {
                        setDraft(active.text);
                        setEditing(active.id);
                      }}
                    >
                      Edit selected text
                    </button>
                  )}
                  <label className="field-label">
                    Color
                    <input
                      className="ml-2"
                      type="color"
                      value={active.color}
                      onChange={(e) =>
                        change(
                          marks.map((m) =>
                            m.id === active.id
                              ? { ...m, color: e.target.value }
                              : m,
                          ),
                        )
                      }
                    />
                  </label>
                  {(active.kind === "text" || active.kind === "replace") && (
                    <label className="field-label">
                      Text size
                      <input
                        className="w-full"
                        type="range"
                        min={0.008}
                        max={0.06}
                        step={0.002}
                        value={active.fontSize}
                        onChange={(e) =>
                          change(
                            marks.map((m) =>
                              m.id === active.id
                                ? { ...m, fontSize: Number(e.target.value) }
                                : m,
                            ),
                          )
                        }
                      />
                    </label>
                  )}
                  <label className="field-label">
                    Object width
                    <input
                      className="w-full"
                      type="range"
                      min={0.01}
                      max={1 - active.x}
                      step={0.005}
                      value={active.w}
                      onChange={(e) =>
                        change(
                          marks.map((m) =>
                            m.id === active.id
                              ? { ...m, w: Number(e.target.value) }
                              : m,
                          ),
                        )
                      }
                    />
                  </label>
                  <label className="field-label">
                    Object height
                    <input
                      className="w-full"
                      type="range"
                      min={0.01}
                      max={1 - active.y}
                      step={0.005}
                      value={active.h}
                      onChange={(e) =>
                        change(
                          marks.map((m) =>
                            m.id === active.id
                              ? { ...m, h: Number(e.target.value) }
                              : m,
                          ),
                        )
                      }
                    />
                  </label>
                </div>
              )}
            </aside>
            <div className="pdf-editor-surface">
              {loading ? (
                <p className="p-8 text-center text-sm">Rendering page…</p>
              ) : view ? (
                <div
                  ref={surface}
                  className="pdf-paper"
                  style={{
                    width: `${Math.round((Math.min(760, view.width * 1.15) * zoom) / 100)}px`,
                    aspectRatio: `${view.width}/${view.height}`,
                    backgroundImage: `url(${view.image})`,
                    cursor: mode === "select" ? "default" : "crosshair",
                  }}
                  onPointerDown={down}
                  onPointerMove={move}
                  onPointerUp={end}
                  onPointerCancel={() => {
                    start.current = null;
                    setGesture(undefined);
                  }}
                >
                  {mode === "replace" &&
                    view.regions.map((r, i) => (
                      <button
                        key={i}
                        className="pdf-text-region"
                        title={`Replace ${r.text}`}
                        aria-label={`Replace ${r.text}`}
                        style={{
                          left: `${r.x * 100}%`,
                          top: `${r.y * 100}%`,
                          width: `${r.w * 100}%`,
                          height: `${r.h * 100}%`,
                        }}
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={() => add("replace", r.x, r.y, r.w, r.h, r)}
                      />
                    ))}
                  {marks
                    .filter((m) => m.page === page)
                    .map((m) => {
                      const box = gesture?.id === m.id ? gesture : m;
                      return (
                        <div
                          key={m.id}
                          className={`pdf-object ${selected === m.id ? "pdf-selected" : ""}`}
                          style={{
                            left: `${box.x * 100}%`,
                            top: `${box.y * 100}%`,
                            width: `${m.w * 100}%`,
                            height: `${m.h * 100}%`,
                            color: m.color,
                            background:
                              m.kind === "cover" || m.kind === "replace"
                                ? "white"
                                : m.kind === "highlight"
                                  ? `${m.color}59`
                                  : undefined,
                            fontSize: `${m.fontSize * 100}cqw`,
                            backgroundImage: m.image
                              ? `url(${m.image})`
                              : undefined,
                          }}
                          onPointerDown={(e) => {
                            if (mode !== "select" || editing === m.id) return;
                            e.stopPropagation();
                            setSelected(m.id);
                            const p = point(e);
                            start.current = { id: m.id, ...p, original: m };
                            e.currentTarget.setPointerCapture(e.pointerId);
                          }}
                          onDoubleClick={() => {
                            if (m.kind === "text" || m.kind === "replace") {
                              setSelected(m.id);
                              setDraft(m.text);
                              setEditing(m.id);
                            }
                          }}
                        >
                          {editing === m.id ? (
                            <input
                              autoFocus
                              aria-label="Inline PDF text"
                              className="pdf-inline-input"
                              value={draft}
                              onPointerDown={(e) => e.stopPropagation()}
                              onChange={(e) => setDraft(e.target.value)}
                              onBlur={finishText}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") e.currentTarget.blur();
                                if (e.key === "Escape") setEditing("");
                              }}
                            />
                          ) : m.kind === "text" || m.kind === "replace" ? (
                            m.text
                          ) : null}
                        </div>
                      );
                    })}
                  {gesture && !gesture.id && (
                    <div
                      className="pdf-gesture"
                      style={{
                        left: `${gesture.x * 100}%`,
                        top: `${gesture.y * 100}%`,
                        width: `${gesture.w * 100}%`,
                        height: `${gesture.h * 100}%`,
                      }}
                    />
                  )}
                </div>
              ) : (
                <p className="p-6">Open a readable PDF to continue.</p>
              )}
            </div>
          </div>
          <p className="px-4 py-3 text-xs text-zinc-400">
            Edits are visual overlays, not secure redactions or original text
            rewrites. Added content is rasterized; the original PDF remains
            underneath. Long text may be clipped by its object boundary; resize
            the object or use Edit document for flowing text. Signatures are
            visual only.
          </p>
        </>
      )}
      {status && (
        <p role="status" className="px-4 pb-4 text-sm">
          {status}
        </p>
      )}
    </section>
  );
}
