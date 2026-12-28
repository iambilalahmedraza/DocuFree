# DocuFree — release-candidate QA

Date: 2026-12-28. Tested the generated Next.js static export with Chromium, Node.js and synthetic fixtures. No private user documents were uploaded to a server or used as test fixtures.

## Release checks

| Check | Result |
| --- | --- |
| Clean lockfile installation (`npm ci --ignore-scripts`, isolated Linux directory) | Pass |
| TypeScript (`npx tsc --noEmit`) | Pass |
| ESLint (`npm run lint`) | Pass, zero warnings/errors |
| Vitest | 20 passed |
| Playwright against static export | 25 passed |
| Production static build | Pass |
| npm audit (all dependencies, at time of test) | 0 reported vulnerabilities |
| Desktop/mobile route smoke checks, including homepage, About and Privacy | Pass |
| 390px mobile viewport horizontal-overflow check | Pass |
| Light theme persistence and new brand/favicon delivery | Pass |

## Functional tool coverage

| Tool | Verification |
| --- | --- |
| Edit PDF | Direct insertion between existing words; undo/redo; independent original-page mode; reopen printed PDF and confirm changed selectable text |
| Merge PDF | Merge two sources, reorder, check exported page widths/order |
| Split PDF | Select and extract one page; verify page count and rotation |
| Compress PDF | Raster output reopens with correct page count and displayed dimensions |
| Rotate PDF | Preserve pre-existing rotation and add the requested rotation |
| Organize PDF | Remove all, recover with undo, duplicate and export |
| Sign PDF | Draw signature, place on original page, export readable PDF |
| PDF to PNG | ZIP filenames, PNG signatures and dimensions |
| Images to PDF | Reorder inputs, verify aspect ratio and order |
| PDF to Word | Edit reconstructed selectable text, inspect DOCX XML |
| Word to PDF | Import a 110-paragraph DOCX, print multiple pages, reimport and check first/last text |
| Extract PDF text | Extract, correct and verify downloaded TXT |
| Word editor | Import, type, format, edit tables, inspect exported DOCX XML |
| Spreadsheet editor | Formulas, multiple worksheets, XLSX round trip, long identifiers, CSV export, malformed-input recovery |
| Compress image | JPEG signature, output decoding, dimensions and preview |
| Image OCR | Recognize real text, block external requests, correct and export TXT |

## Defects addressed

- **Data integrity:** Undo remained inaccessible after deleting every PDF page; it is now available in the empty state. Long spreadsheet identifiers are exported as text instead of rounded numbers. CSV quoting and BOM handling improved. Unsupported or external formula syntax exports as inert text; CSV formula-like values are escaped. Invalid worksheet names, illegal XML characters and unsupported shared/array formulas fail explicitly.
- **Performance:** Bounded formula recalculation work, memoized dependencies, PDF raster dimensions and selected input size/page limits. OCR scales source images and releases initialized workers on success/failure.
- **Privacy/security:** OCR previously fetched worker/runtime/model from an external CDN. Pinned assets are now prepared locally during dev/build and served from the same origin; no document upload. A bounded OCR timeout avoids an infinite processing state. Untrusted pasted/imported HTML is parsed in an inert template and sanitized. Regression test verifies remote images and executable elements are removed.
- **Usability:** Fixed hidden file controls escaping mobile horizontal scroll regions. Added keyboard Tab exit from the spreadsheet grid, prevented conflicting sheet edits during I/O, improved file validation and disabled invalid PDF export. Explicitly label original-page overlay clipping and reconstruction limitations.
- **Brand:** Original mint document/check mark is consistent in navigation and the browser favicon.

## Remaining release risks (not passed by assumption)

- The PDF text editor reconstructs an editable copy. Complex PDF columns, images, colors, exact line breaks, rotations and page layout are not guaranteed. Fixed-layout annotations are not true redaction.
- Advanced Word/XLSX round-trip fidelity remains out of scope: Office formatting/styles, macros, complex formula types and document-level PDF features can change. The test suite validates generated file structure and browser reimports, not all versions of desktop Office.
- Image OCR is English-only, and recognition quality varies. Opening the site still needs the static host; this is not a fully offline installable app.
- No autosave/recovery or collaboration. Unsaved changes can be lost on tab closure or navigation. Save a copy before leaving.
- Safari/Firefox, real Windows/macOS/iOS/Android hardware, accessibility with screen readers, very large or adversarial files, concurrent memory pressure and an independent penetration test have not been fully exercised. A known-vulnerability npm audit is not a security certification.

## Reproduce

```sh
npm ci
npx tsc --noEmit
npm run lint
npm test
npm run build
npx playwright install chromium
npm run test:e2e
npm audit
```

The prebuild/predev script copies the OCR assets into ignored `public/ocr/`; only source files, manifests, brand assets and tests are committed. Static hosting still requires serving these generated assets with the site.
