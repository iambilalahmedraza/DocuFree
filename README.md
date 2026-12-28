# DocuFree

Free, accountless browser-based document tools, built with Next.js and TypeScript. The application processes documents locally and produces a static `out/` directory. No API server, database, paid SDK or subscription is required. Hosting and bandwidth policies still depend on the hosting provider.

## Start locally

```sh
npm ci
npm run dev
```

Visit `http://localhost:3000`. Run `npm run build` to produce the static export. Deploy `out/` to a static web host.

## Features

- **PDF text editing:** open a text-based PDF as a flowing editable document, place the cursor in existing text, format and print/save as PDF. Reconstructed layout, font substitutions and page breaks may differ; images, colors and complex columns are not preserved. **Original page tools/signing:** add or visually replace text, highlight, whiteout, sign, move/resize, zoom and undo/redo on the original pages. These overlays retain old text underneath; never use whiteout for secure redaction. The two modes have separate edits.
- **PDF pages:** visual reorder, extraction, rotation, duplication, deletion and merging with page thumbnails. Copying pages may lose bookmarks, interactive forms or document-level metadata.
- **Word:** rich text, font/color/size, alignment, lists, tables, local images, browser print-to-PDF and DOCX export. Complex original DOCX layouts and embedded objects may change.
- **Spreadsheets:** multiple worksheets, formula bar, cell editing, basic formulas, bulk paste, undo/redo and XLSX/CSV export. Cross-sheet calculations, advanced formulas, styles, charts and macros are not faithfully reproduced. Unsupported formula syntax is exported as text; CSV formula-like text is escaped. XLSX limits: 20 sheets, 500 rows and 50 columns per sheet.
- **Conversion:** PDF-to-PNG ZIP, images-to-PDF, editable PDF text extraction and rich-text PDF-to-DOCX reconstruction, image OCR and compression. Raster PDF compression removes selectable text and may increase file size.

OCR engine and English language data are served from this static site. npm predev/prebuild copies pinned OCR assets into public/ocr. Document contents are processed in the browser. There is no cloud synchronization or automatic save. Save your work before closing a tab.

## Quality checks

```sh
npm run lint
npx tsc --noEmit
npx vitest run
npm run build
npx playwright install chromium
npx playwright test
```

Browser tests serve the generated `out/` folder and verify actual upload and download flows. See `DOCUFREE_IMPLEMENTATION.md` for engineering limitations.
