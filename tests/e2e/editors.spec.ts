import { expect, test } from "@playwright/test";
import { PDFDocument, StandardFonts, degrees } from "pdf-lib";
import { Document, Packer, Paragraph } from "docx";
import JSZip from "jszip";
import { readFile } from "node:fs/promises";

async function samplePdf() {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 1; i <= 2; i++) {
    const p = doc.addPage([400, 550]);
    p.drawText(`Sample page ${i}`, { x: 40, y: 480, size: 18, font });
    if (i === 2) p.setRotation(degrees(90));
  }
  return {
    name: "sample.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from(await doc.save()),
  };
}
test("PDF editor can enter text on-page and export an edited PDF", async ({
  page,
}) => {
  await page.goto("/edit-pdf/");
  await page
    .getByLabel("Open PDF", { exact: true })
    .setInputFiles(await samplePdf());
  await page
    .getByRole("button", { name: "Original page tools", exact: true })
    .click();
  const paper = page.locator(".pdf-paper");
  await expect(paper).toBeVisible();
  await paper.click({ position: { x: 100, y: 130 } });
  await page
    .getByRole("textbox", { name: "Inline PDF text" })
    .fill("My inline note");
  await page.getByRole("textbox", { name: "Inline PDF text" }).press("Enter");
  await expect(paper).toContainText("My inline note");
  await page.getByRole("button", { name: "Next page", exact: true }).click();
  await expect(paper).toBeVisible();
  await page
    .getByRole("button", { name: "Previous page", exact: true })
    .click();
  await expect(paper).toBeVisible();
  await page
    .getByRole("button", { name: "Replace visually", exact: true })
    .click();
  await expect(page.locator(".pdf-text-region")).toHaveCount(1);
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download PDF" }).click(),
  ]);
  const bytes = await readFile((await download.path())!);
  expect((await PDFDocument.load(bytes)).getPageCount()).toBe(2);
});
test("page organizer extracts the selected page", async ({ page }) => {
  await page.goto("/split-pdf/");
  await page.locator("input[type=file]").setInputFiles(await samplePdf());
  await expect(
    page.getByRole("button", { name: "Select page 2", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Select page 2", exact: true })
    .click();
  await page.getByRole("button", { name: "Rotate page 2" }).click();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Extract 1 pages" }).click(),
  ]);
  const doc = await PDFDocument.load(await readFile((await download.path())!));
  expect(doc.getPageCount()).toBe(1);
  expect(doc.getPage(0).getRotation().angle).toBe(180);
});
test("Word editor opens, formats and exports DOCX", async ({ page }) => {
  await page.goto("/edit-word/");
  await page.getByLabel("Open DOCX").setInputFiles({
    name: "sample.docx",
    mimeType:
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    buffer: await Packer.toBuffer(
      new Document({
        sections: [{ children: [new Paragraph("Sample Word document")] }],
      }),
    ),
  });
  const paper = page.locator(".word-paper");
  await expect(paper).toContainText("Sample Word document");
  await paper.click();
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "Bold", exact: true }).click();
  await page.keyboard.type("Formatted text");
  await expect(paper.locator("strong")).toContainText("Formatted text");
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Export DOCX" }).click(),
  ]);
  const zip = await JSZip.loadAsync(await readFile((await download.path())!));
  expect(await zip.file("word/document.xml")!.async("text")).toContain(
    "Formatted text",
  );
});
test("spreadsheet calculates and exports formulas", async ({ page }) => {
  await page.goto("/edit-excel/");
  const a = page.getByRole("textbox", { name: "Cell A1", exact: true }),
    b = page.getByRole("textbox", { name: "Cell B1", exact: true }),
    c = page.getByRole("textbox", { name: "Cell C1", exact: true });
  await a.fill("2");
  await b.fill("3");
  await c.fill("=A1+B1");
  await page.getByRole("textbox", { name: "Cell D1", exact: true }).click();
  await expect(c).toHaveValue("5");
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Export XLSX" }).click(),
  ]);
  const zip = await JSZip.loadAsync(await readFile((await download.path())!));
  expect(await zip.file("xl/worksheets/sheet1.xml")!.async("text")).toContain(
    "<f>A1+B1</f>",
  );
});
test("text extraction can be corrected before download", async ({ page }) => {
  await page.goto("/extract-text/");
  await page.getByRole("button", { name: "Browse files" }).waitFor();
  await page.locator("input[type=file]").setInputFiles(await samplePdf());
  await page.getByRole("button", { name: "Extract text", exact: true }).click();
  const text = page.getByRole("textbox", { name: "Extracted text" });
  await expect(text).toHaveValue(/Sample page 1/);
  await text.fill("Corrected text");
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download TXT" }).click(),
  ]);
  expect(await readFile((await download.path())!, "utf8")).toBe(
    "Corrected text",
  );
});

test("visual PDF replacement and signature placement remain on the page", async ({
  page,
}) => {
  await page.goto("/edit-pdf/");
  await page
    .getByLabel("Open PDF", { exact: true })
    .setInputFiles(await samplePdf());
  await page
    .getByRole("button", { name: "Original page tools", exact: true })
    .click();
  await expect(page.locator(".pdf-paper")).toBeVisible();
  await page
    .getByRole("button", { name: "Replace visually", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Replace Sample page 1", exact: true })
    .click();
  await page
    .getByRole("textbox", { name: "Inline PDF text" })
    .fill("New title");
  await page.getByRole("textbox", { name: "Inline PDF text" }).press("Enter");
  await expect(page.locator(".pdf-object")).toContainText("New title");
  await page.getByRole("button", { name: "Signature", exact: true }).click();
  const pad = page.locator('canvas[aria-label="Signature drawing area"]');
  const rect = await pad.boundingBox();
  if (!rect) throw Error("Signature pad unavailable");
  await page.mouse.move(rect.x + 20, rect.y + 20);
  await page.mouse.down();
  await page.mouse.move(rect.x + 75, rect.y + 34, { steps: 5 });
  await page.mouse.move(rect.x + 95, rect.y + 15, { steps: 5 });
  await page.mouse.up();
  await page.locator(".pdf-paper").click({ position: { x: 90, y: 220 } });
  await expect(page.locator(".pdf-object")).toHaveCount(2);
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download PDF" }).click(),
  ]);
  expect(
    (
      await PDFDocument.load(await readFile((await download.path())!))
    ).getPageCount(),
  ).toBe(2);
});
test("Word editor exports editable tables", async ({ page }) => {
  await page.goto("/edit-word/");
  await page.locator(".word-paper").click();
  await page.keyboard.type("Table demo");
  await page.getByRole("button", { name: "Table", exact: true }).click();
  await expect(page.locator(".word-paper table")).toBeVisible();
  await page.locator(".word-paper th").first().click();
  await page.keyboard.type("Heading");
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Export DOCX" }).click(),
  ]);
  const zip = await JSZip.loadAsync(await readFile((await download.path())!));
  const xml = await zip.file("word/document.xml")!.async("text");
  expect(xml).toContain("<w:tbl>");
  expect(xml).toContain("Heading");
});
test("spreadsheet exports and reimports multiple sheets", async ({ page }) => {
  await page.goto("/edit-excel/");
  await page
    .getByRole("textbox", { name: "Cell A1", exact: true })
    .fill("First sheet data");
  await page.getByRole("button", { name: "Add worksheet" }).click();
  await page
    .getByRole("textbox", { name: "Cell A1", exact: true })
    .fill("Second sheet data");
  await page.getByRole("textbox", { name: "Cell B1", exact: true }).click();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Export XLSX" }).click(),
  ]);
  const bytes = await readFile((await download.path())!);
  const zip = await JSZip.loadAsync(bytes);
  expect(await zip.file("xl/worksheets/sheet1.xml")!.async("text")).toContain(
    "First sheet data",
  );
  expect(await zip.file("xl/worksheets/sheet2.xml")!.async("text")).toContain(
    "Second sheet data",
  );
  await page.reload();
  await page.locator("input[type=file]").setInputFiles({
    name: "roundtrip.xlsx",
    mimeType:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer: bytes,
  });
  await expect(
    page.getByRole("textbox", { name: "Cell A1", exact: true }),
  ).toHaveValue("First sheet data");
  await page.getByRole("tab", { name: "Sheet 2", exact: true }).click();
  await expect(
    page.getByRole("textbox", { name: "Cell A1", exact: true }),
  ).toHaveValue("Second sheet data");
});

test("all twenty-four tool routes load from the static export", async ({
  page,
}) => {
  const routes = [
    "edit-pdf",
    "merge-pdf",
    "split-pdf",
    "compress-pdf",
    "rotate-pdf",
    "organize-pdf",
    "sign-pdf",
    "pdf-to-image",
    "image-to-pdf",
    "pdf-to-word",
    "word-to-pdf",
    "extract-text",
    "edit-word",
    "edit-excel",
    "compress-image",
    "image-to-text",
    "protect-pdf",
    "unlock-pdf",
    "watermark-pdf",
    "fill-pdf",
    "ocr-pdf",
    "resize-image",
    "bulk-convert",
    "resume-builder",
  ];
  for (const route of routes) {
    const response = await page.goto(`/${route}/`);
    expect(response?.status()).toBe(200);
    await expect(page.locator("main h1")).toBeVisible();
  }
});

test("PDF default editor inserts into existing text and exports the changed document", async ({
  page,
}) => {
  const pdf = await PDFDocument.create();
  const normal = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const p = pdf.addPage([595, 842]);
  p.drawText("Project overview", { x: 54, y: 770, size: 22, font: bold });
  p.drawText("We build document tools for people who need to work", {
    x: 54,
    y: 730,
    size: 12,
    font: normal,
  });
  p.drawText("with files privately.", {
    x: 54,
    y: 716,
    size: 12,
    font: normal,
  });
  await page.goto("/edit-pdf/");
  await page.getByLabel("Open PDF", { exact: true }).setInputFiles({
    name: "project.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from(await pdf.save()),
  });
  const editor = page.getByRole("textbox", { name: "Document body" });
  await expect(editor).toContainText(
    "We build document tools for people who need to work with files privately.",
  );
  const paragraph = editor
    .locator("p")
    .filter({ hasText: "build document tools" });
  await paragraph.click({ position: { x: 10, y: 8 } });
  await page.keyboard.press("Home");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.type(" freely");
  await expect(paragraph).toContainText("We freely build document tools");
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(paragraph).toContainText("We build document tools");
  await page.getByRole("button", { name: "Redo", exact: true }).click();
  await expect(paragraph).toContainText("We freely build document tools");
  await page
    .getByRole("button", { name: "Original page tools", exact: true })
    .click();
  await expect(page.locator(".pdf-paper")).toBeVisible();
  await page
    .getByRole("button", { name: "Edit document", exact: true })
    .click();
  await expect(paragraph).toContainText("We freely build document tools");
  // The PDF download is via browser printing: verify printable output retains real text.
  if (test.info().project.use.browserName !== "chromium") return;
  const printed = await page.pdf({ preferCSSPageSize: true });
  const parsed = await PDFDocument.load(printed);
  expect(parsed.getPageCount()).toBe(1);
  expect(printed.length).toBeGreaterThan(1000);
  // Reopen the print output to confirm it includes the modified selectable text.
  await page.reload();
  await page.getByLabel("Open PDF", { exact: true }).setInputFiles({
    name: "printed.pdf",
    mimeType: "application/pdf",
    buffer: printed,
  });
  await expect(editor).toContainText("We freely build document tools");
  await page.goto("/pdf-to-word/");
  await page.getByLabel("Open PDF", { exact: true }).setInputFiles({
    name: "project.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from(await pdf.save()),
  });
  await expect(editor).toContainText("We build document tools");
  await editor
    .locator("p")
    .filter({ hasText: "We build document tools" })
    .click({ position: { x: 10, y: 8 } });
  await page.keyboard.press("Home");
  await page.keyboard.type("Updated: ");
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Export DOCX" }).click(),
  ]);
  const zip = await JSZip.loadAsync(await readFile((await download.path())!));
  expect(await zip.file("word/document.xml")!.async("text")).toContain(
    "Updated: ",
  );
});
