# DocuFree — phases 2–5 release-candidate QA

Date: 2026-12-28. Tests use the Next.js production static export and generated, non-sensitive fixtures. No private user files are used. The current release includes 24 tools.

## Release gates

| Check | Result |
| --- | --- |
| Clean lockfile installation (`npm ci --ignore-scripts`, isolated Linux directory) | Pass: 719 packages |
| TypeScript (`npx tsc --noEmit`) | Pass |
| ESLint (`npm run lint`) | Pass, zero reported errors/warnings |
| Vitest | 25 passed |
| Production static build with a configured example origin | Pass: 24 tool routes, sitemap and robots |
| npm audit --audit-level=high | 0 reported vulnerabilities at test time |
| Chromium browser suite | 37 passed in the full final-build suite |
| Firefox browser suite | 36 passed in the full final-build suite; 1 expected skip for Chromium-only PDF printing |
| WebKit browser suite | Environment blocked: browser installed, but host lacks libgtk-4-1 and libgraphene-1.0-0 |
| Physical devices / VoiceOver / NVDA | Not tested; mobile viewport automated coverage is not a physical-device certification |

## Functional coverage

- Direct insertion in PDF text, original-page overlays, signatures, page order/rotation/extraction, raster compression, PDF PNG conversion, image-to-PDF and PDF-to-text.
- PDF AES-256 encryption: verify the encryption dictionary and AESV3 marker, ensure plaintext sample is not visible, reject a wrong password, require authorization confirmation, then decrypt and parse the resulting PDF.
- Watermark: preserve original selectable text and page dimensions. AcroForm filling: export, independently parse filled text and checkbox values.
- Scanned PDF OCR and image OCR: recognized generated real text and blocked third-party network requests.
- Crop and resize: reject invalid bounds, verify exact exported PNG dimensions. Bulk conversion: inspect ZIP results and explicit failure report for corrupt inputs.
- DOCX: common explicit run styles, page setup and landscape, find/replace and explicit page breaks; reopen generated files/XML and exercise browser print pagination.
- XLSX: formulas, multiple sheets, formatting and native style export/import, numeric values and undo; CSV injection protection, preservation of identifiers, malformed CSV recovery. 
- Local recovery: opt-in, reload, recover saved document, erase the draft, verify deleted draft is no longer recoverable.
- CV builder: live preview, transparent keyword matching, native DOCX and selectable-text PDF.
- Mobile 390px viewport and theme persistence, all 24 tool routes, navigation keyboard skip link, sitemap, robots, document HTML paste sanitization.

## Defects fixed during QA

- Duplicate level-one headings on the resume route caused ambiguous navigation and test failures; the resume preview now has a lower-level heading.
- Clarified form control labels and scoped error tests to actual application alerts.
- Adjusted clipboard simulation to exercise the same editor paste pipeline in Firefox and Chromium.
- Mobile editor navigation was hidden by an editor-specific CSS rule. Fixed both the drawer visibility and trigger, and verified the targeted mobile-navigation test in both Chromium and Firefox after rebuilding.
- Office imports now check ZIP directory metadata and reject unsupported/oversized declared expansion before processing.

## Constraints and outstanding pre-release validation

- The text PDF editor reconstructs a flowing document. Perfect original layout, complex columns, images and typography cannot be guaranteed. Original-page overlays do not securely redact underlying content.
- Complex DOCX/XLSX formatting, macros, chart/pivot objects and all nonstandard Office features are not guaranteed. Office compatibility is tested by parsing outputs and browser reimports, not every version of installed desktop Office.
- OCR supports English and exports editable text; not a searchable-PDF text layer. 
- Browser recovery is opt-in and unencrypted; best-effort on abrupt shutdown. Local storage and files may be lost by clearing site data. Passwords are not stored. No cloud sync or collaboration.
- Browser printing is automated only on Chromium because Playwright's PDF API is Chromium-only. WebKit and physical-device validation, independent accessibility/security review, large adversarial-file stress tests and production hosting validation remain outstanding.
- Zero reported dependency advisories and browser tests are not a security certification.

## Reproduce

```sh
npm ci
npx tsc --noEmit
npm run lint
npm test
npm audit
NEXT_PUBLIC_SITE_URL=https://docufree.example npm run build
npx playwright install --with-deps chromium firefox webkit
TEST_BROWSER=chromium npm run test:e2e
TEST_BROWSER=firefox npm run test:e2e
TEST_BROWSER=webkit npm run test:e2e
```

The static site is served from `out/`. The example origin is only for tests; set the actual deployment's HTTPS origin using `NEXT_PUBLIC_SITE_URL`. GitHub Actions defines a checks job and a three-browser test matrix. Runtime OCR and QPDF assets are generated by prebuild/predev from pinned dependencies.

## Release follow-up — 2026-12-29

GitHub Actions run [52288278589](https://github.com/iambilalahmedraza/DocuFree/actions/runs/52288278589) passed the checks job and Firefox. Chromium passed 36 of 37 cases; WebKit passed 32, failed four, and skipped the Chromium-only print API test. The failures exposed a page-break focus race and probable first-interaction hydration races. The follow-up gates the interactive tool UI until client rendering is ready, restores editor focus synchronously when inserting a page break, and checks first-input persistence in the regression suite. TypeScript, ESLint and all 25 unit tests passed locally after those changes. The new GitHub Actions run is the source of truth for cross-browser verification of this follow-up.
