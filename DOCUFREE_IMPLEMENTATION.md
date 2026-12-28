# DocuFree implementation

## Architecture

Next.js App Router static export, browser-only React editing components, TypeScript libraries, no application server. The tool catalog generates the routes. Heavy tools and file engines are loaded when required; npm predev/prebuild copies the pinned local OCR runtime and language model plus QPDF's local WebAssembly runtime. The static export requires hosting these assets under their same-origin paths. Themes and explicit local recovery use local browser storage.

## Implemented release scope

| Phase | Implementation |
|---|---|
| Professional editing | Flowing PDF text reconstruction with source page breaks, approximate alignment and indents; fixed original-page editing and annotation; DOCX common run and paragraph formatting with semantic fallback; native XLSX cell styles; find/replace; A4/Letter/Legal/orientation/margins and explicit breaks; opt-in IndexedDB recovery; keyboard shortcuts. |
| Additional tools | QPDF AES-256 encryption/decryption for known authorized passwords; watermark original PDF pages; supported AcroForm fields; English scanned PDF OCR; exact-pixel image crop and resize; sequential batch conversion ZIP with partial-failure reports. |
| CV builder | Classic and modern single-column templates; live form-backed preview; readiness rules; keyword match and misses; native DOCX and browser PDF output. No paid API. |
| Production readiness | Static metadata and configurable sitemap/robots; error fallback and privacy-safe external feedback link; keyboard focus/skip navigation; bounded file sizes and ZIP expansion metadata; isolated password worker; dependency checks; browser regression suite and CI definition. |

## Fidelity and safety boundaries

- Text-based PDF reconstruction is approximate; images, complex columns, font substitutions, some layout and document-level properties may change. The original-page mode is distinct, keeps original content, and uses visual overlays — it is not secure redaction.
- DOCX basic paragraphs/runs/tables preserve supported text styles and page settings. Lists/images use the Mammoth fallback; unsupported Office features, section breaks, headers/footers, and complex embedded objects are not reproduced precisely. The on-screen canvas flows continuously; print uses browser pagination and manual page breaks. 
- XLSX supports 20 worksheets, 500 rows and 50 columns each. Common style information is imported/exported, but themes, dates/custom currency formats, advanced formula types, charts and pivot tables cannot be faithfully round-tripped. Unsafe external/unsupported formulas are exported as text. CSV has no styling; risky formula-like text is escaped.
- AcroForm text, checkboxes and supported single selection fields can be filled; read-only, multi-select, signatures and XFA are not editable. OCR produces text files, not a searchable PDF layer. Watermarking is text-based; unsupported glyphs may fail rather than silently change text.
- Local recovery is opt-in and unencrypted, best-effort during browser crash/closure. It periodically checkpoints during editing. Users should export a copy and clear drafts on shared devices. Source PDFs must be reopened to resume their text/layout mode; the signature editor keeps the source and overlays in its opt-in draft. No password recovery.
- Automated regression and dependency checks are not independent security certification or a promise of compatibility with every file or device. Review outcomes in QA_REPORT.md.
