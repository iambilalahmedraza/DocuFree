import type { Metadata } from "next";
export const metadata: Metadata = { title: "Privacy policy" };
export default function Privacy() {
  return (
    <main className="prose-panel">
      <p className="eyebrow">PRIVACY</p>
      <h1 className="mt-3 text-3xl font-semibold">
        Your files stay on your device
      </h1>
      <p>
        DocuFree is a browser-based collection of document tools. The tools in
        this repository do not upload your documents to a DocuFree server. Files
        are opened, processed and downloaded in your browser.
      </p>
      <h2>What is processed?</h2>
      <p>
        Selected PDF, DOCX, spreadsheet and image files are handled inside the
        active browser tab. Your changes are not automatically saved to a user
        account or cloud storage. Download the result before closing your tab.
        Optional local autosave stores a draft in this browser’s IndexedDB,
        without cloud storage or encryption. Enable it only on a trusted device.
        Use Clear draft to erase the saved copy or clear site data in browser
        settings. PDF passwords are not saved in recovery.
      </p>
      <h2>External resources</h2>
      <p>
        Fonts, OCR engine and English language data are served as static site
        assets. The OCR worker processes images locally; the image is not sent
        to a DocuFree server. Hosting providers may log ordinary page requests.
      </p>
      <h2>Important limitations</h2>
      <p>
        Some conversion tools only preserve text or basic cell values and common
        formats; please check resulting files. Avoid using browser-based tools
        for regulated or highly sensitive data without verifying the complete
        deployment and dependencies.
      </p>
    </main>
  );
}
