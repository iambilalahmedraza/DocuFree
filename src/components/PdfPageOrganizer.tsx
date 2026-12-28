"use client";

import { useState } from "react";
import { PDFDocument, degrees } from "pdf-lib";
import {
  FileUp,
  Download,
  RotateCw,
  Copy,
  Trash2,
  ChevronLeft,
  ChevronRight,
  Undo2,
} from "lucide-react";
import { openPdf } from "@/lib/pdf-tools";
import { asBlob, safeName, saveBlob } from "@/lib/download";

type Source = { id: string; file: File };
type Card = {
  id: string;
  source: string;
  page: number;
  image: string;
  rotation: number;
};
export default function PdfPageOrganizer({
  action,
}: {
  action: "merge-pdf" | "split-pdf" | "organize-pdf" | "rotate-pdf";
}) {
  const [sources, setSources] = useState<Source[]>([]);
  const [cards, setCards] = useState<Card[]>([]);
  const [past, setPast] = useState<Card[][]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [drag, setDrag] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [name, setName] = useState(
    action === "merge-pdf" ? "merged" : "document",
  );
  function change(next: Card[]) {
    setPast((p) => [...p.slice(-29), cards]);
    setCards(next);
  }
  async function open(files: File[]) {
    const pdfs = files.filter((f) => f.name.toLowerCase().endsWith(".pdf"));
    if (!pdfs.length) {
      setStatus("Select PDF files.");
      return;
    }
    if (
      pdfs.some((file) => !file.size || file.size > 100 * 1024 * 1024) ||
      [...sources.map((source) => source.file), ...pdfs].reduce(
        (size, file) => size + file.size,
        0,
      ) >
        200 * 1024 * 1024
    ) {
      setStatus("Use non-empty PDFs up to 100 MB each and 200 MB combined.");
      return;
    }
    setBusy(true);
    setStatus("Opening pages…");
    const newSources: Source[] = [],
      nextCards: Card[] = [];
    try {
      for (const file of pdfs) {
        const id = crypto.randomUUID();
        const task = await openPdf(file);
        try {
          const doc = await task.promise;
          if (cards.length + nextCards.length + doc.numPages > 300)
            throw new Error("Up to 300 pages can be open at once.");
          for (let i = 1; i <= doc.numPages; i++) {
            const p = await doc.getPage(i);
            const base = p.getViewport({ scale: 1 });
            const viewport = p.getViewport({
              scale: 180 / Math.max(base.width, base.height),
            });
            const canvas = document.createElement("canvas");
            canvas.width = Math.ceil(viewport.width);
            canvas.height = Math.ceil(viewport.height);
            const ctx = canvas.getContext("2d");
            if (!ctx) throw new Error("Canvas unavailable.");
            await p.render({ canvas, canvasContext: ctx, viewport }).promise;
            nextCards.push({
              id: crypto.randomUUID(),
              source: id,
              page: i,
              image: canvas.toDataURL("image/png"),
              rotation: 0,
            });
          }
          newSources.push({ id, file });
        } finally {
          await task.destroy();
        }
      }
      setSources((s) => [...s, ...newSources]);
      change([...cards, ...nextCards]);
      if (!cards.length && action !== "merge-pdf")
        setName(safeName(pdfs[0].name));
      setStatus(`${nextCards.length} pages added.`);
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "Could not open PDF.");
    } finally {
      setBusy(false);
    }
  }
  function reorder(id: string, target: string) {
    const i = cards.findIndex((c) => c.id === id),
      j = cards.findIndex((c) => c.id === target);
    if (i < 0 || j < 0 || i === j) return;
    const next = [...cards];
    const [card] = next.splice(i, 1);
    next.splice(j, 0, card);
    change(next);
  }
  function rotate(ids: string[]) {
    change(
      cards.map((c) =>
        ids.includes(c.id) ? { ...c, rotation: (c.rotation + 90) % 360 } : c,
      ),
    );
  }
  function remove(ids: string[]) {
    change(cards.filter((c) => !ids.includes(c.id)));
    setSelected((s) => s.filter((id) => !ids.includes(id)));
  }
  async function download() {
    const output =
      action === "split-pdf"
        ? cards.filter((c) => selected.includes(c.id))
        : cards;
    if (!output.length) {
      setStatus("Select at least one page to export.");
      return;
    }
    setBusy(true);
    setStatus("Building PDF…");
    try {
      const pdf = await PDFDocument.create();
      const loaded = new Map<string, PDFDocument>();
      for (const card of output) {
        let doc = loaded.get(card.source);
        if (!doc) {
          const source = sources.find((s) => s.id === card.source);
          if (!source) throw new Error("Source unavailable.");
          doc = await PDFDocument.load(await source.file.arrayBuffer());
          loaded.set(card.source, doc);
        }
        const [copy] = await pdf.copyPages(doc, [card.page - 1]);
        copy.setRotation(
          degrees((copy.getRotation().angle + card.rotation) % 360),
        );
        pdf.addPage(copy);
      }
      saveBlob(
        asBlob(await pdf.save(), "application/pdf"),
        `${safeName(name)}.pdf`,
      );
      setStatus(`${output.length} pages exported.`);
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "Export failed.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="workspace-panel overflow-hidden">
      <div className="editor-bar">
        <label className="button-secondary cursor-pointer">
          <FileUp size={16} /> {cards.length ? "Add PDFs" : "Open PDFs"}
          <input
            className="sr-only"
            type="file"
            accept=".pdf,application/pdf"
            multiple
            disabled={busy}
            onChange={(e) => {
              void open(Array.from(e.target.files || []));
              e.target.value = "";
            }}
          />
        </label>
        <input
          className="form-control w-40"
          aria-label="Output filename"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <button
          className="button-primary ml-auto"
          disabled={
            busy ||
            !cards.length ||
            (action === "split-pdf" && !selected.length)
          }
          onClick={() => void download()}
        >
          <Download size={16} />{" "}
          {action === "split-pdf"
            ? `Extract ${selected.length} pages`
            : "Download PDF"}
        </button>
      </div>
      {!cards.length ? (
        <div
          className="upload-zone m-5"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            if (!busy) void open(Array.from(e.dataTransfer.files));
          }}
        >
          <FileUp size={36} />
          <p className="mt-3">Drop PDFs here to see and organize their pages</p>
          {past.length > 0 && (
            <button
              className="button-secondary mt-4"
              disabled={busy}
              onClick={() => {
                setCards(past[past.length - 1]);
                setPast((p) => p.slice(0, -1));
                setSelected([]);
              }}
            >
              <Undo2 size={16} /> Undo
            </button>
          )}
        </div>
      ) : (
        <>
          <div className="editor-bar">
            <button
              className="editor-tool"
              disabled={busy}
              onClick={() => setSelected(cards.map((c) => c.id))}
            >
              Select all
            </button>
            <button className="editor-tool" onClick={() => setSelected([])}>
              Deselect
            </button>
            <button
              className="editor-tool"
              disabled={busy}
              onClick={() =>
                rotate(selected.length ? selected : cards.map((c) => c.id))
              }
            >
              <RotateCw size={16} /> Rotate{" "}
              {selected.length ? "selected" : "all"}
            </button>
            <button
              className="editor-tool"
              disabled={!selected.length || busy}
              onClick={() => remove(selected)}
            >
              <Trash2 size={16} /> Remove selected
            </button>
            <button
              className="editor-tool"
              disabled={!past.length || busy}
              onClick={() => {
                setCards(past[past.length - 1]);
                setPast((p) => p.slice(0, -1));
                setSelected([]);
              }}
            >
              <Undo2 size={16} /> Undo
            </button>
            <span className="ml-auto text-xs text-zinc-400">
              {cards.length} pages · {selected.length} selected
            </span>
          </div>
          <div className="pdf-card-grid">
            {cards.map((card, i) => (
              <div
                key={card.id}
                className={`pdf-page-card ${selected.includes(card.id) ? "pdf-page-card-selected" : ""}`}
                draggable={!busy}
                onDragStart={() => setDrag(card.id)}
                onDragOver={(e) => e.preventDefault()}
                onDragEnd={() => setDrag(undefined)}
                onDrop={(e) => {
                  e.preventDefault();
                  if (drag) reorder(drag, card.id);
                  setDrag(undefined);
                }}
              >
                <button
                  className="pdf-card-preview"
                  aria-label={`Select page ${i + 1}`}
                  aria-pressed={selected.includes(card.id)}
                  disabled={busy}
                  onClick={() =>
                    setSelected((s) =>
                      s.includes(card.id)
                        ? s.filter((x) => x !== card.id)
                        : [...s, card.id],
                    )
                  }
                >
                  <span
                    style={{
                      backgroundImage: `url(${card.image})`,
                      transform: `rotate(${card.rotation}deg)`,
                    }}
                  />
                </button>
                <p
                  className="truncate px-2 text-xs font-semibold"
                  title={sources.find((s) => s.id === card.source)?.file.name}
                >
                  {i + 1}.{" "}
                  {sources.find((s) => s.id === card.source)?.file.name} · p
                  {card.page}
                </p>
                <div className="flex justify-center gap-0.5 p-1">
                  <button
                    className="editor-tool"
                    title="Move earlier"
                    aria-label={`Move page ${i + 1} earlier`}
                    disabled={busy || i === 0}
                    onClick={() => reorder(card.id, cards[i - 1].id)}
                  >
                    <ChevronLeft size={15} />
                  </button>
                  <button
                    className="editor-tool"
                    title="Move later"
                    aria-label={`Move page ${i + 1} later`}
                    disabled={busy || i === cards.length - 1}
                    onClick={() => reorder(card.id, cards[i + 1].id)}
                  >
                    <ChevronRight size={15} />
                  </button>
                  <button
                    className="editor-tool"
                    title="Rotate"
                    aria-label={`Rotate page ${i + 1}`}
                    disabled={busy}
                    onClick={() => rotate([card.id])}
                  >
                    <RotateCw size={15} />
                  </button>
                  <button
                    className="editor-tool"
                    title="Duplicate"
                    aria-label={`Duplicate page ${i + 1}`}
                    disabled={busy || cards.length >= 300}
                    onClick={() =>
                      change([
                        ...cards.slice(0, i + 1),
                        { ...card, id: crypto.randomUUID() },
                        ...cards.slice(i + 1),
                      ])
                    }
                  >
                    <Copy size={15} />
                  </button>
                  <button
                    className="editor-tool"
                    title="Remove"
                    aria-label={`Remove page ${i + 1}`}
                    disabled={busy}
                    onClick={() => remove([card.id])}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
            ))}
          </div>
          <p className="px-4 py-3 text-xs text-zinc-400">
            Drag page cards or use the arrow buttons to reorder. Page content is
            copied into a new PDF; bookmarks, document-level metadata and
            interactive forms may not be preserved.
          </p>
        </>
      )}
      {status && (
        <p className="px-4 py-3 text-sm" role="status">
          {status}
        </p>
      )}
    </section>
  );
}
