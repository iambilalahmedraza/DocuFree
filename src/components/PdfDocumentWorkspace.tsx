"use client";

import { useRef, useState } from "react";
import {
  FileUp,
  FileText,
  FilePen,
  Loader2,
  AlertCircle,
  ShieldCheck,
} from "lucide-react";
import { importEditablePdf, type EditablePdf } from "@/lib/pdf-document";
import { safeName } from "@/lib/download";
import WordEditor from "./WordEditor";
import PdfInlineEditor from "./PdfInlineEditor";

export default function PdfDocumentWorkspace({
  docxOutput = false,
}: {
  docxOutput?: boolean;
}) {
  const [file, setFile] = useState<File>();
  const [document, setDocument] = useState<EditablePdf>();
  const [mode, setMode] = useState<"text" | "layout">("text");
  const [layoutVisited, setLayoutVisited] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [version, setVersion] = useState(0);
  const picker = useRef<HTMLInputElement>(null);
  const request = useRef(0);

  async function open(chosen?: File) {
    if (!chosen) return;
    if (!chosen.name.toLowerCase().endsWith(".pdf")) {
      setError("Choose a PDF document.");
      return;
    }
    if (!chosen.size || chosen.size > 100 * 1024 * 1024) {
      setError("Choose a non-empty PDF up to 100 MB.");
      return;
    }
    if (
      file &&
      !window.confirm(
        "Open a different document? Unsaved changes in both editing modes will be lost.",
      )
    )
      return;
    const current = ++request.current;
    setVersion((v) => v + 1);
    setFile(chosen);
    setDocument(undefined);
    setLayoutVisited(mode === "layout");
    setError("");
    setLoading(true);
    try {
      const result = await importEditablePdf(chosen);
      if (current === request.current) setDocument(result);
    } catch (err) {
      if (current === request.current)
        setError(
          err instanceof Error
            ? err.message
            : "Could not convert this PDF into editable text.",
        );
    } finally {
      if (current === request.current) setLoading(false);
    }
  }
  function selectMode(next: "text" | "layout") {
    setMode(next);
    if (next === "layout") setLayoutVisited(true);
  }
  return (
    <div className="pdf-document-workspace">
      <header className="pdf-mode-bar">
        <button
          type="button"
          className="document-open"
          onClick={() => picker.current?.click()}
        >
          <FileUp size={17} /> <span>Open PDF</span>
        </button>
        <input
          ref={picker}
          aria-label="Open PDF"
          type="file"
          accept=".pdf,application/pdf"
          className="sr-only"
          onChange={(e) => {
            void open(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        <span className="document-filename" title={file?.name}>
          {file?.name || "New PDF document"}
        </span>
        <div
          className="pdf-mode-switch"
          role="group"
          aria-label="PDF editing mode"
        >
          <button
            className="editor-tool"
            aria-pressed={mode === "text"}
            onClick={() => selectMode("text")}
          >
            <FileText size={16} /> Edit document
          </button>
          <button
            className="editor-tool"
            aria-pressed={mode === "layout"}
            onClick={() => selectMode("layout")}
          >
            <FilePen size={16} /> Original page tools
          </button>
        </div>
      </header>
      {file && error && document && (
        <p className="document-notice" role="alert">
          {error}
        </p>
      )}
      {!file ? (
        <div
          className="document-empty"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            void open(e.dataTransfer.files[0]);
          }}
        >
          <div className="document-empty-card">
            <span className="icon-box">
              <FileText size={29} />
            </span>
            <h2>
              {mode === "text"
                ? "Edit a PDF like a document"
                : "Work on the original PDF pages"}
            </h2>
            <p>
              {mode === "text"
                ? "Open a PDF, click inside its text, and edit normally. Text flows as you type."
                : "Add text, highlights and signatures without rebuilding the page layout."}
            </p>
            <button
              className="button-primary"
              onClick={() => picker.current?.click()}
            >
              <FileUp size={17} /> Choose a PDF
            </button>
            <span className="document-private">
              <ShieldCheck size={14} /> Private · No file uploads
            </span>
            {error && <p role="alert">{error}</p>}
          </div>
        </div>
      ) : (
        <>
          {mode === "text" && (
            <div className="document-notice">
              <span>
                {document
                  ? `Editable copy of ${document.pageCount} PDF page${document.pageCount === 1 ? "" : "s"}. Layout is reconstructed; images, colors, columns and page breaks may differ.${document.omittedPages ? ` ${document.omittedPages} page(s) without text omitted.` : ""}`
                  : "The text editor rebuilds a flowing copy, not the PDF's fixed page layout."}
              </span>
              {layoutVisited && <span>Page-tool edits are separate.</span>}
            </div>
          )}
          {mode === "layout" && (
            <div className="document-notice">
              Original page tools use visual overlays; they do not remove the
              original text. Document-mode edits are kept separately.
            </div>
          )}
          {document && (
            <div
              key={`text-${version}`}
              className="document-mode-body"
              hidden={mode !== "text"}
            >
              <WordEditor
                initialDocument={{
                  name: safeName(file.name),
                  recoveryKey: `${file.name}:${file.size}:${file.lastModified}`,
                  content: document.content,
                  format: document.format,
                }}
                hideOpen
                printOnly={!docxOutput}
              />
            </div>
          )}
          {mode === "text" && !document && (
            <div className="document-empty">
              <div className="document-empty-card">
                {loading ? (
                  <>
                    <Loader2
                      size={34}
                      className="animate-spin text-emerald-400"
                    />
                    <h2>Opening your document…</h2>
                    <p>Recovering text and formatting on your device.</p>
                  </>
                ) : (
                  <>
                    <AlertCircle size={34} />
                    <h2>Text editing unavailable</h2>
                    <p role="alert">{error}</p>
                    <button
                      className="button-primary"
                      onClick={() => selectMode("layout")}
                    >
                      Open original page tools
                    </button>
                  </>
                )}
              </div>
            </div>
          )}
          {layoutVisited && (
            <div
              key={`layout-${version}`}
              hidden={mode !== "layout"}
              className="document-mode-body"
            >
              <PdfInlineEditor initialFile={file} hideOpen />
            </div>
          )}
        </>
      )}
    </div>
  );
}
