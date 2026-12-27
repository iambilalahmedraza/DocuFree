# DocuFree browser workspace implementation

This overlay adds a responsive dark document workspace with 16 browser-oriented tools. The editor UX takes the agreed professional-workspace direction (sidebar, tool search, command palette, dark graphite with mint accents). Exact portfolio theme tokens were not available for inspection, so this is an approximation of that direction, not an exact theme extraction.

## Installation

1. Extract this ZIP into the existing Next.js DocuFree repository, replacing the files in `src/app` that the archive contains. Do not remove your existing project or `node_modules`.
2. Confirm your local `package.json` has the dependencies previously installed: `next`, `react`, `pdf-lib`, `pdfjs-dist`, `jszip`, `mammoth`, `docx`, `jspdf`, `tesseract.js`, `@tiptap/react`, `@tiptap/starter-kit`, `@tiptap/extension-underline`, `@tiptap/extension-text-align`, `lucide-react`, `vitest`.
3. Run `npm install`, `npx tsc --noEmit`, `npm run lint`, `npx vitest run`, and `npm run build`.
4. Run `npm run dev`, then visit `http://localhost:3000` (or the port Next.js prints).
5. Review and commit from your terminal so that `git config user.name` and `git config user.email` attribute the commit to your own Git account.

## Tools and limits

- Merge, split and organize PDF pages (range syntax like `3,1,2-4`).
- Rotate PDF pages.
- Add visible annotation text to PDF (not edit original text).
- Draw and place a visual signature (not a cryptographic certificate).
- Rasterize and compress a PDF; potentially larger output, selectable text is lost.
- PDF to PNG ZIP, images to PDF.
- Extract selectable PDF text to TXT or simple DOCX (not full-fidelity conversion).
- Convert DOCX to text-first PDF (not a pixel-perfect rendering).
- Word editor with simple DOCX import/export and basic rich text; complex formatting not preserved.
- Basic CSV/XLSX first-sheet values editor and XLSX export; formulas, styling and multi-sheets not preserved.
- Image to English OCR TXT (language model may download from public CDN), image JPEG compression.

## Security and privacy notes

- No custom backend endpoints, accounts or application document uploads are introduced.
- Browser-only operations still need security review before public production: third-party dependencies, large/malicious files, memory pressure, CSP and external font/OCR requests.
- File and page count limits are deliberately imposed on heavier operations.
- Run `npm audit` and test with representative PDFs, Word documents, spreadsheets and images before advertising the app.
- Static export works only if the dynamic tool pages generated with `generateStaticParams` compile correctly under the installed Next.js version.

## Known follow-up engineering needs

- Add end-to-end Playwright tests for file uploads, downloads, preview rendering, PDF rotation and signing.
- Run a11y checks on keyboard navigation, dialog focus trapping and canvas signature alternatives.
- Add a local PDF.js worker asset if the bundler cannot resolve the worker URL in production static export.
- Improve full-fidelity DOCX/XLSX editing and PDF text manipulation with purpose-built engines, without promising 100% preservation.
- Confirm Cloudflare static deploy output directory is `out`.
