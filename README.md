<p align="center">
  <img src="public/docufree-logo.png" width="96" alt="DocuFree logo" />
</p>

<h1 align="center">DocuFree</h1>

<p align="center"><strong>Your documents. Your device. No paywalls.</strong></p>
<p align="center">
  A free, local-first document workspace for everyday PDFs, Word documents, spreadsheets, images and resumes.
</p>

<p align="center">
  <a href="https://github.com/iambilalahmedraza/DocuFree/actions/workflows/qa.yml"><img src="https://github.com/iambilalahmedraza/DocuFree/actions/workflows/qa.yml/badge.svg?branch=main" alt="QA workflow status" /></a>
</p>

## Why DocuFree?

Simple document tasks shouldn't require a subscription, a credit card, or an account. DocuFree uses browser-side processing to bring common document tools into one place, without uploading documents to an application backend.

- **24 tools**, one responsive workspace.
- **No signup, subscriptions or mandatory watermarks.**
- **Local-first processing** with optional, user-controlled draft recovery.
- Light, dark and system themes, keyboard navigation and searchable tools.
- Deployable as a static Next.js site: no database, application server or paid API required. Hosting free-tier limits still apply.

## Explore the tools

| PDF essentials (11) | Conversion (6) |
| --- | --- |
| Edit PDF — flowing text and original-page overlay modes | PDF to Word |
| Merge PDF | Word to PDF |
| Split/extract pages | PDF to PNG |
| Compress PDF | Images to PDF |
| Rotate PDF | Extract PDF text |
| Organize pages | Bulk file conversion |
| Sign PDF | |
| Protect PDF (AES-256) | |
| Unlock PDF (known authorized password) | |
| Watermark PDF | |
| Fill PDF forms | |

| Documents (2) | Images & OCR (4) | Career (1) |
| --- | --- | --- |
| Word editor | Compress image | ATS-friendly CV builder |
| Spreadsheet editor | Crop & resize | |
| | Image OCR | |
| | Scanned PDF OCR | |

### Document editing

- Edit text directly, apply rich formatting, work with tables and images, find and replace, and configure page size, orientation, margins and page breaks.
- Import and export common DOCX styles; generate DOCX and use browser printing for PDF.
- Edit multiple worksheets, basic formulas, cell formatting, numbers and percentages; export XLSX or CSV.
- Optional IndexedDB draft recovery, undo/redo and editing shortcuts.

### Resume builder

Create a resume with two single-column templates, live preview, a transparent ATS-readiness checklist and job-description keyword matching. Download native DOCX or use browser printing to save a selectable-text PDF.

## Architecture

```mermaid
flowchart LR
  User[Browser / local files] --> UI[Next.js + React workspace]
  UI --> PDF[PDF.js / pdf-lib / QPDF WASM]
  UI --> Office[TipTap / Mammoth / DOCX / XLSX utilities]
  UI --> Image[Canvas / local Tesseract OCR]
  UI --> Local[(Optional IndexedDB drafts)]
  PDF --> Export[Local file downloads]
  Office --> Export
  Image --> Export
```

| Layer | Technology |
| --- | --- |
| Frontend | Next.js App Router, React, TypeScript, Tailwind CSS |
| PDF | PDF.js, pdf-lib, QPDF WebAssembly |
| Document editing | TipTap, Mammoth, docx |
| Spreadsheet and archives | Local XLSX/CSV utilities, JSZip |
| OCR and images | Tesseract.js, Canvas APIs |
| Recovery | IndexedDB |
| Testing | Vitest, Playwright, GitHub Actions |

Heavy browser engines and language data are served from the same origin. The build copies their pinned runtime assets locally. There is no application-server upload endpoint.

## Getting started

Node.js 24 and npm are recommended. Clone the repository and start the development server:

```bash
git clone https://github.com/iambilalahmedraza/DocuFree.git
cd DocuFree
npm ci
npm run dev
```

Open http://localhost:3000.

## Deploy

Import this repository into Vercel (or another static host), select the `main` branch, and configure:

| Setting | Value |
| --- | --- |
| Install command | `npm ci` |
| Build command | `npm run build` |
| Static output | `out/` |
| Environment variable | `NEXT_PUBLIC_SITE_URL` = your actual HTTPS deployment origin |

Do not set the origin to the test domain. The production origin powers canonical metadata, sitemap and robots.txt. The application requires no database credentials or API keys. With static export, serve the generated directory and all same-origin assets, including WASM and OCR language files. A provider's limits and terms apply.

## Quality and testing

```bash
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

The test suite uses generated, non-sensitive fixtures and independently parses exported documents. CI runs lint, type checking, unit tests, dependency audit, static build and browser regression suites. Review the [QA report](QA_REPORT.md) for verified outcomes and untested environments. The example origin is used only in tests.

## Privacy and compatibility

- Files and PDF passwords are processed locally. Optional recovery saves **unencrypted** drafts in IndexedDB on your browser; clear them on shared devices. Reopen the original PDF to recover its edit draft. Passwords are not persisted.
- Text PDF editing reconstructs a flowing document, rather than preserving every PDF object. Fixed-page edits use overlays, not secure redaction. PDF compression is lossy; visual signatures are not cryptographic digital signatures.
- DOCX and XLSX support common formatting, not every Office feature. Complex layouts, macros, charts, pivot tables, advanced and cross-sheet formulas and embedded objects may not round-trip. Browser printing performs pagination.
- OCR supports English text; scanned PDFs are limited to 20 pages and produce editable text, not a searchable PDF layer.
- ATS checks are transparent heuristics, not a guarantee of an employer's score.
- Free hosting still depends on the provider's limits. Independent security/accessibility review and physical-device testing are not yet complete.

## Contributing and feedback

See [implementation notes](DOCUFREE_IMPLEMENTATION.md) for architectural details and supported limits. Report reproducible bugs or suggest tools using [GitHub Issues](https://github.com/iambilalahmedraza/DocuFree/issues). Please use synthetic files when reporting bugs; do not attach sensitive documents or passwords.

---

Built by [Bilal Ahmed Raza](https://github.com/iambilalahmedraza) to make everyday document editing accessible to everyone.
