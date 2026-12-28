# DocuFree editor architecture

The browser workspace has 16 static tool routes sharing the existing dark/light/system theme. Editor components use client-side state and browser APIs; the App Router generates their static HTML at build time. No server endpoint, account, paid document engine or cloud storage has been added.

- `PdfDocumentWorkspace` defaults to an editable copy reconstructed by `pdf-document.ts` from PDF.js text runs. It estimates paragraphs, font sizes, basic styles and margins, and passes Tiptap JSON to `WordEditor`. Users can insert/delete text with normal cursors, formatting and undo, then print/save selectable PDF text or export DOCX. The result is not an in-place PDF content-stream edit: source images, complex layout and exact pagination are not retained. Scanned pages without text are omitted; image-only documents fall back to original-page tools. The two modes keep separate edits.
- `PdfInlineEditor`: one PDF.js loading task per open document, active-page render, text-region geometry, normalized object positions, text entry, highlights, whiteout, signatures and edit history. `pdf-overlays.ts` composites edited layers and maps them back to the crop box and quarter-turn rotation of each original PDF page. Original document bytes are loaded into pdf-lib for export. Visual replacement is not original glyph removal or redaction and is not suitable for concealment of sensitive information. Overlay text is rasterized, not selectable. Only horizontal left-to-right extracted text regions are offered for replacement.
- `PdfPageOrganizer`: PDF.js thumbnails and pdf-lib copied pages, visual reordering, selection, duplication, per-page rotation and removal. Maximum 300 open pages; annotations, bookmarks, forms and other document-level properties can differ after page copying.
- `WordEditor`: Tiptap editable page with formatting and tables, local images, DOCX/TXT export, print-to-PDF. Mammoth import intentionally sanitizes HTML and does not preserve all details of the original DOCX. New output is rebuilt via docx. Advanced page layout, comments, tracked changes and exact pagination are not supported.
- `SheetEditor`: XLSX/CSV parsing, multiple tabs with basic bounded formula evaluation (no JS eval), formula bar, clipboard paste, history, and native number/formula XLSX output. First-party Excel compatibility is limited; formatting, macros, charts, shared formulas, cross-sheet calculation, complex formulas and original style cannot be guaranteed. The 20-sheet/500-row/50-column caps prevent silent truncation of oversized imports. CSV exports the active sheet.
- `ConversionWorkbench`: editable extracted/OCR text, file sorting, original previews and generated result downloads. PDF compression is explicitly lossy; compressed file size may be greater. OCR worker downloads pinned same-origin engine/language assets as needed; no third-party runtime dependency.

## Production limitations

A Google Docs-equivalent engine requires much more work: complete Office round-trip layout, true PDF content-stream editing, advanced spreadsheet recalculation and formatting, local recovery/autosave and accessibility across all editor operations. The current release emphasizes useful local operations and transparent limitations rather than claiming parity. Neither a paid API nor a server is needed for these features. Static hosting is subject to provider policies and traffic limits.

Before public deployment, test complex and malformed documents, large files, mobile/touch, keyboard-only use, browser memory and third-party dependency behavior.

## Verification

See the README for commands. Unit tests cover editable PDF paragraph reconstruction, page ranges, CSV parsing, formula arithmetic/circular references, multi-sheet export and PDF overlay rotation; Playwright exercises the generated static site and verifies file output.
