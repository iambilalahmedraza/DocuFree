# DocuFree

**Free, accountless, local-first document workspace.** Built with Next.js and TypeScript, DocuFree processes files in the browser and produces a static `out/` directory. No API server, cloud database, paid SDK, subscriptions, or automatic uploads are required. A hosting provider's free-tier limits still apply.

## Start locally

```sh
npm ci
npm run dev
```

Open http://localhost:3000. To deploy, configure `NEXT_PUBLIC_SITE_URL` to the actual HTTPS origin of your deployment (for canonical metadata, robots and sitemap), run `npm run build`, and publish `out/`. On PowerShell:

```powershell
$env:NEXT_PUBLIC_SITE_URL = "https://YOUR-ACTUAL-DOMAIN"
npm run build
```

## 24 tools

- **PDF essentials:** direct flowing text editor and original-page tools, merge, extract, organize, rotate, raster compress, sign, password protect/unlock (local QPDF WASM, 256-bit encryption), watermark and interactive AcroForm filling.
- **Conversions:** PDF to PNG ZIP, images to PDF, PDF to Word, Word to PDF, extract PDF text, and multi-file conversion with individually reported failures.
- **Documents:** rich-text Word editing, basic DOCX run styles and page setup, find/replace, manual page breaks, native DOCX and browser PDF printing. Spreadsheet editing with multiple worksheets, formulas, bold/italic, text/fill colors, alignment, number/currency/percentage formatting and XLSX/CSV export.
- **Images & OCR:** image compression, crop and resize, English image OCR and multi-page scanned PDF OCR.
- **Career:** two single-column ATS-friendly CV templates, live preview, transparent checklist, exact keyword matching against a pasted job description, editable DOCX and selectable-text print PDF.

### Privacy and recovery

OCR language files, the OCR engine and the PDF encryption engine are served from the application origin, copied during predev/prebuild. Files and passwords are not transmitted to an application server. Optional local autosave creates an **unencrypted** IndexedDB draft; disabled by default. Enable only on a trusted browser. Recover or delete that draft from the editor. To recover a PDF's edit draft, reopen the same source PDF and show the relevant editing mode. Clearing site data removes saved drafts. PDF passwords are not persisted.

### Keyboard shortcuts

In the document editor, Ctrl/Cmd+F or H opens find/replace, Ctrl/Cmd+S downloads DOCX, Ctrl/Cmd+Enter inserts a page break, and the usual rich-text formatting and undo shortcuts work. In the spreadsheet, Ctrl/Cmd+F or H opens value find/replace, Ctrl/Cmd+S downloads XLSX, and Enter/Tab navigate cells. Ctrl/Cmd+K opens global tool search.

### Compatibility

- PDF text mode is an editable reconstruction, not pixel-identical PDF stream editing. Original-page tools preserve fixed page layout, use non-redaction overlays, and have separate edits. Visual signatures are not cryptographic digital signatures.
- DOCX and XLSX round-trip common formatting, not macros, arbitrary layouts, charts, pivot tables, advanced or cross-sheet formulas, embedded objects, or all Office styles. Complex Word documents fall back to semantic import. Spreadsheet formatting is intentionally limited to supported styles; common numeric formatting maps to approximate categories. Print pagination happens in the browser; the editor canvas is flowing, not a full Word pagination engine.
- Office inputs have size/declared ZIP-expansion limits; PDF processing has per-tool page limits. Password unlocking is for authorized documents with known passwords. OCR is English-only, up to 20 scanned pages, produces editable text rather than a searchable PDF.
- ATS checks and keyword coverage are transparent heuristics, not a guarantee of any employer's score. PDF exports use the browser's print dialog (choose Save as PDF).
- A static host still serves the page and dependencies. Offline installation is not provided.

## Quality gates

```sh
npm ci
npx tsc --noEmit
npm run lint
npm test
npm audit
NEXT_PUBLIC_SITE_URL=https://docufree.example npm run build
npx playwright install --with-deps chromium firefox webkit
npm run test:e2e
TEST_BROWSER=firefox npm run test:e2e
TEST_BROWSER=webkit npm run test:e2e
```

The example origin is for testing, not deployment. The Playwright suite serves the static output, exercises real file processing and verifies independently parsed downloads. See [QA_REPORT.md](QA_REPORT.md) for actual outcomes, including any unexecuted checks.
