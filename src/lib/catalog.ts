export type ToolId =
  | "edit-pdf"
  | "merge-pdf"
  | "split-pdf"
  | "compress-pdf"
  | "rotate-pdf"
  | "organize-pdf"
  | "sign-pdf"
  | "pdf-to-image"
  | "image-to-pdf"
  | "pdf-to-word"
  | "word-to-pdf"
  | "extract-text"
  | "edit-word"
  | "edit-excel"
  | "compress-image"
  | "image-to-text"
  | "protect-pdf"
  | "unlock-pdf"
  | "watermark-pdf"
  | "fill-pdf"
  | "ocr-pdf"
  | "resize-image"
  | "bulk-convert"
  | "resume-builder";

export type ToolCategory =
  "PDF essentials" | "Convert" | "Documents" | "Images & OCR" | "Career";

export type Tool = {
  id: ToolId;
  title: string;
  description: string;
  category: ToolCategory;
  icon: string;
  accepts: string;
  multiple?: boolean;
  note?: string;
};

export const tools: Tool[] = [
  {
    id: "edit-pdf",
    title: "Edit PDF",
    description:
      "Edit PDF text directly in a flowing document, or use original-page tools.",
    category: "PDF essentials",
    icon: "file-pen",
    accepts: ".pdf,application/pdf",
    note: "Document mode rebuilds an editable copy; exact layout is not guaranteed. Original-page tools use overlays and are not secure redaction.",
  },
  {
    id: "merge-pdf",
    title: "Merge PDF",
    description: "Combine PDFs and reorder their pages visually.",
    category: "PDF essentials",
    icon: "files",
    accepts: ".pdf,application/pdf",
    multiple: true,
  },
  {
    id: "split-pdf",
    title: "Extract PDF pages",
    description: "Create a new PDF from selected pages.",
    category: "PDF essentials",
    icon: "scissors",
    accepts: ".pdf,application/pdf",
  },
  {
    id: "compress-pdf",
    title: "Compress PDF",
    description: "Rasterize pages at reduced image quality.",
    category: "PDF essentials",
    icon: "minimize-2",
    accepts: ".pdf,application/pdf",
    note: "Lossy compression: text becomes non-selectable and visual quality can decrease. Not recommended for archival PDFs.",
  },
  {
    id: "rotate-pdf",
    title: "Rotate PDF",
    description: "Rotate individual pages or the whole document visually.",
    category: "PDF essentials",
    icon: "rotate-cw",
    accepts: ".pdf,application/pdf",
  },
  {
    id: "organize-pdf",
    title: "Organize PDF",
    description: "Reorder, remove, and retain PDF pages.",
    category: "PDF essentials",
    icon: "list-ordered",
    accepts: ".pdf,application/pdf",
  },
  {
    id: "sign-pdf",
    title: "Sign PDF",
    description: "Draw a signature and place it on a page.",
    category: "PDF essentials",
    icon: "pen-line",
    accepts: ".pdf,application/pdf",
    note: "Creates a visual signature, not a cryptographic digital signature.",
  },
  {
    id: "pdf-to-image",
    title: "PDF to PNG",
    description: "Export PDF pages as PNG images in a ZIP.",
    category: "Convert",
    icon: "images",
    accepts: ".pdf,application/pdf",
  },
  {
    id: "image-to-pdf",
    title: "Images to PDF",
    description: "Combine JPEG, PNG, or WebP images into a PDF.",
    category: "Convert",
    icon: "image-plus",
    accepts: "image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp",
    multiple: true,
  },
  {
    id: "pdf-to-word",
    title: "PDF to Word",
    description:
      "Open selectable PDF text in a rich document editor and export DOCX.",
    category: "Convert",
    icon: "file-text",
    accepts: ".pdf,application/pdf",
    note: "Text-only conversion. Approximate text layout and page breaks are retained; complex tables and images are not preserved. Scanned PDFs require OCR.",
  },
  {
    id: "word-to-pdf",
    title: "Word to PDF",
    description:
      "Preview and format your DOCX, then save as PDF using your browser.",
    category: "Convert",
    icon: "file-type",
    accepts:
      ".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    note: "Browser print-to-PDF. Complex original formatting, images, and page breaks may differ.",
  },
  {
    id: "extract-text",
    title: "Extract PDF text",
    description:
      "Extract selectable text, correct it, and download a text file.",
    category: "Convert",
    icon: "text-search",
    accepts: ".pdf,application/pdf",
  },
  {
    id: "edit-word",
    title: "Word editor",
    description:
      "Write or edit rich text, tables, and images; export DOCX or PDF.",
    category: "Documents",
    icon: "file-pen-line",
    accepts:
      ".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    note: "Rebuilds a simple DOCX; complex original formatting may not be preserved.",
  },
  {
    id: "edit-excel",
    title: "Spreadsheet editor",
    description:
      "Edit cells, calculate basic formulas, and export CSV or XLSX.",
    category: "Documents",
    icon: "table-2",
    accepts:
      ".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    note: "Multiple worksheets and basic formulas are supported. Cross-sheet and advanced formulas are not supported; unsupported syntax exports as text. Common cell formatting is supported; charts, pivot tables and special objects are not retained.",
  },
  {
    id: "compress-image",
    title: "Compress image",
    description: "Resize and compress JPEG, PNG, or WebP files.",
    category: "Images & OCR",
    icon: "image-down",
    accepts: "image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp",
  },
  {
    id: "image-to-text",
    title: "Image OCR",
    description: "Recognize English text from an image.",
    category: "Images & OCR",
    icon: "scan-text",
    accepts: "image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp",
    note: "English OCR downloads the engine and language data from this site on first use. Your document image stays in the browser.",
  },
  {
    id: "protect-pdf",
    title: "Protect PDF",
    description: "Encrypt a PDF with a password locally.",
    category: "PDF essentials",
    icon: "lock",
    accepts: ".pdf",
  },
  {
    id: "unlock-pdf",
    title: "Unlock PDF",
    description:
      "Remove password protection from a PDF you are authorized to unlock.",
    category: "PDF essentials",
    icon: "unlock",
    accepts: ".pdf",
  },
  {
    id: "watermark-pdf",
    title: "Watermark PDF",
    description: "Place customizable text on every original page.",
    category: "PDF essentials",
    icon: "stamp",
    accepts: ".pdf",
  },
  {
    id: "fill-pdf",
    title: "Fill PDF forms",
    description:
      "Edit supported interactive form fields and export an original-layout PDF.",
    category: "PDF essentials",
    icon: "form",
    accepts: ".pdf",
  },
  {
    id: "ocr-pdf",
    title: "Scanned PDF OCR",
    description: "Recognize English text from up to 20 scanned pages.",
    category: "Images & OCR",
    icon: "scan-text",
    accepts: ".pdf",
  },
  {
    id: "resize-image",
    title: "Crop & resize image",
    description: "Crop pixels and adjust size, with PNG, JPEG and WebP output.",
    category: "Images & OCR",
    icon: "crop",
    accepts: ".png,.jpg,.webp",
  },
  {
    id: "bulk-convert",
    title: "Bulk file conversion",
    description: "Convert multiple files locally and download a ZIP.",
    category: "Convert",
    icon: "files",
    accepts: ".pdf,.docx,.png,.jpg,.webp",
    multiple: true,
  },
  {
    id: "resume-builder",
    title: "ATS-friendly CV builder",
    description:
      "Create a resume, compare job keywords and export PDF or DOCX.",
    category: "Career",
    icon: "file-user",
    accepts: "",
  },
];

export const toolGroups: ToolCategory[] = [
  "PDF essentials",
  "Convert",
  "Documents",
  "Images & OCR",
  "Career",
];
export const toolById = (id: string) => tools.find((tool) => tool.id === id);
