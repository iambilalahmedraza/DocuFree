import { test, expect, type Page } from "@playwright/test";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { Document, Packer, Paragraph, TextRun, AlignmentType } from "docx";
import JSZip from "jszip";
import { readFile } from "node:fs/promises";
async function fixture() {
  const pdf = await PDFDocument.create(),
    font = await pdf.embedFont(StandardFonts.Helvetica);
  pdf
    .addPage([500, 600])
    .drawText("Private document sample", { font, x: 40, y: 500, size: 18 });
  return {
    name: "sample.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from(await pdf.save()),
  };
}
async function dl(page: Page, label: string) {
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: label, exact: true }).click(),
  ]);
  return readFile((await file.path())!);
}
async function png(page: Page) {
  const base64 = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 900;
    canvas.height = 220;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, 900, 220);
    ctx.font = "bold 48px Arial";
    ctx.fillStyle = "black";
    ctx.fillText("DOCUMENT QUALITY 123", 25, 100);
    return canvas.toDataURL("image/png").split(",")[1];
  });
  return {
    name: "scan.png",
    mimeType: "image/png",
    buffer: Buffer.from(base64, "base64"),
  };
}
test("QPDF AES protection rejects wrong password and decrypts only after authorization", async ({
  page,
}) => {
  await page.goto("/protect-pdf/");
  await page.getByLabel("Select files").setInputFiles(await fixture());
  await page.getByLabel("PDF password").fill("correct-password");
  await page.getByRole("button", { name: "Process PDF" }).click();
  await expect(page.getByRole("button", { name: "Download file" })).toBeVisible(
    { timeout: 30000 },
  );
  const encrypted = await dl(page, "Download file");
  const trailer = encrypted.toString("latin1");
  expect(trailer).toMatch(/\/Encrypt\s+\d+\s+\d+\s+R/);
  expect(trailer).toContain("/AESV3");
  expect(trailer).not.toContain("Private document sample");
  await page.goto("/unlock-pdf/");
  await page.getByLabel("Select files").setInputFiles({
    name: "protected.pdf",
    mimeType: "application/pdf",
    buffer: encrypted,
  });
  await page.getByLabel("PDF password").fill("wrong-password");
  await expect(
    page.getByRole("button", { name: "Process PDF" }),
  ).toBeDisabled();
  await page.getByLabel("I own this document").check();
  await page.getByRole("button", { name: "Process PDF" }).click();
  await expect(page.locator("main [role=alert]")).toContainText(
    "password operation failed",
    { timeout: 30000 },
  );
  await page.getByLabel("PDF password").fill("correct-password");
  await page.getByRole("button", { name: "Process PDF" }).click();
  await expect(page.getByRole("button", { name: "Download file" })).toBeVisible(
    { timeout: 30000 },
  );
  const unlocked = await dl(page, "Download file");
  const result = await PDFDocument.load(unlocked);
  expect(result.isEncrypted).toBe(false);
  expect(result.getPageCount()).toBe(1);
});
test("watermark preserves original text and page dimensions", async ({
  page,
}) => {
  await page.goto("/watermark-pdf/");
  await page.getByLabel("Select files").setInputFiles(await fixture());
  await page.getByLabel("Watermark text").fill("CONFIDENTIAL QA");
  await page.getByRole("button", { name: "Generate file" }).click();
  await expect(
    page.getByRole("button", { name: "Download file" }),
  ).toBeVisible();
  const output = await dl(page, "Download file");
  expect((await PDFDocument.load(output)).getPage(0).getSize()).toEqual({
    width: 500,
    height: 600,
  });
  await page.goto("/edit-pdf/");
  await page.getByLabel("Open PDF", { exact: true }).setInputFiles({
    name: "watermark.pdf",
    mimeType: "application/pdf",
    buffer: output,
  });
  await expect(
    page.getByRole("textbox", { name: "Document body" }),
  ).toContainText("Private document sample");
  await expect(
    page.getByRole("textbox", { name: "Document body" }),
  ).toContainText("CONFIDENTIAL QA");
});
test("AcroForm text and checkbox values round-trip", async ({ page }) => {
  const pdf = await PDFDocument.create(),
    p = pdf.addPage([400, 600]),
    f = pdf.getForm();
  f.createTextField("Full name").addToPage(p, {
    x: 30,
    y: 500,
    width: 250,
    height: 30,
  });
  f.createCheckBox("Approved").addToPage(p, {
    x: 30,
    y: 450,
    width: 20,
    height: 20,
  });
  await page.goto("/fill-pdf/");
  await page.getByLabel("Select files").setInputFiles({
    name: "form.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from(await pdf.save()),
  });
  await page.getByLabel("Full name").fill("Bilal QA");
  await page.getByLabel("Approved").check();
  await page.getByRole("button", { name: "Generate file" }).click();
  await expect(
    page.getByRole("button", { name: "Download file" }),
  ).toBeVisible();
  const form = (
    await PDFDocument.load(await dl(page, "Download file"))
  ).getForm();
  expect(form.getTextField("Full name").getText()).toBe("Bilal QA");
  expect(form.getCheckBox("Approved").isChecked()).toBe(true);
});
test("scanned PDF OCR extracts text without external requests", async ({
  page,
}) => {
  test.setTimeout(90000);
  const external: string[] = [];
  await page.route("**/*", (route) => {
    const url = route.request().url();
    if (
      !url.startsWith("http://127.0.0.1:4173") &&
      !url.startsWith("blob:") &&
      !url.startsWith("data:")
    ) {
      external.push(url);
      return route.abort();
    }
    return route.continue();
  });
  await page.goto("/ocr-pdf/");
  const image = await png(page),
    pdf = await PDFDocument.create(),
    p = pdf.addPage([900, 220]);
  p.drawImage(await pdf.embedPng(image.buffer), {
    x: 0,
    y: 0,
    width: 900,
    height: 220,
  });
  await page.getByLabel("Select files").setInputFiles({
    name: "scanned.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from(await pdf.save()),
  });
  await page.getByRole("button", { name: "Recognize text" }).click();
  await expect(
    page.getByRole("textbox", { name: "Recognized PDF text" }),
  ).toHaveValue(/DOCUMENT QUALITY 123/i, { timeout: 75000 });
  expect(external).toEqual([]);
});
test("crop validates bounds, resizes and exports exact PNG dimensions", async ({
  page,
}) => {
  await page.goto("/resize-image/");
  await page.getByLabel("Select files").setInputFiles(await png(page));
  await expect(page.getByText("Original 900 × 220 px")).toBeVisible();
  await page.getByLabel("Crop X", { exact: true }).fill("100");
  await page.getByRole("button", { name: "Generate file" }).click();
  await expect(page.locator("main [role=alert]")).toContainText(
    "Crop must be inside",
  );
  await page.getByLabel("Crop width", { exact: true }).fill("700");
  await page.getByLabel("Output width", { exact: true }).fill("350");
  await page.getByLabel("Output height", { exact: true }).fill("110");
  await page.getByRole("button", { name: "Generate file" }).click();
  await expect(
    page.getByRole("button", { name: "Download file" }),
  ).toBeVisible();
  const output = await dl(page, "Download file");
  expect(output.readUInt32BE(16)).toBe(350);
  expect(output.readUInt32BE(20)).toBe(110);
});
test("bulk conversion returns a ZIP of outputs, with recoverable per-file errors", async ({
  page,
}) => {
  await page.goto("/bulk-convert/");
  await page.getByLabel("Select files").setInputFiles([
    await fixture(),
    {
      name: "broken.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from("bad"),
    },
  ]);
  await page.getByLabel("Conversion", { exact: true }).selectOption("pdf-text");
  await page.getByRole("button", { name: "Generate file" }).click();
  await expect(page.getByRole("status")).toContainText("1/2 converted");
  const zip = await JSZip.loadAsync(await dl(page, "Download file"));
  expect(await zip.file("01-sample.txt")?.async("text")).toContain(
    "Private document sample",
  );
  expect(await zip.file("conversion-errors.txt")?.async("text")).toContain(
    "broken.pdf",
  );
});
test("DOCX preserves explicit run styling and page settings, replaces matches and adds page break", async ({
  page,
  browserName,
}) => {
  await page.goto("/edit-word/");
  const buffer = await Packer.toBuffer(
    new Document({
      sections: [
        {
          properties: {
            page: {
              size: { width: 12240, height: 15840 },
              margin: { left: 1080, right: 1080, top: 1080, bottom: 1080 },
            },
          },
          children: [
            new Paragraph({
              alignment: AlignmentType.CENTER,
              children: [
                new TextRun({
                  text: "Alpha ",
                  bold: true,
                  color: "008844",
                  font: "Georgia",
                  size: 32,
                }),
                new TextRun({ text: "Alpha", italics: true }),
              ],
            }),
          ],
        },
      ],
    }),
  );
  await page.getByLabel("Open DOCX").setInputFiles({
    name: "style.docx",
    mimeType:
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    buffer,
  });
  const doc = page.getByRole("textbox", { name: "Document body" });
  await expect(doc.locator("strong")).toContainText("Alpha");
  await expect(doc.locator("span").first()).toHaveCSS(
    "color",
    "rgb(0, 136, 68)",
  );
  await page
    .getByRole("button", { name: "Find & replace", exact: true })
    .click();
  await page.getByLabel("Find text", { exact: true }).fill("Alpha");
  await expect(page.getByText("2 matches", { exact: true })).toBeVisible();
  await page.getByLabel("Replace with", { exact: true }).fill("Beta");
  await page.getByRole("button", { name: "Replace all", exact: true }).click();
  await expect(doc).toContainText("Beta Beta");
  await page.getByRole("button", { name: "Page setup", exact: true }).click();
  await expect(page.getByLabel("Paper size")).toHaveValue("letter");
  await page.getByLabel("Orientation").selectOption("landscape");
  await doc.click();
  await page.keyboard.press("End");
  await page.getByRole("button", { name: "Page break", exact: true }).click();
  await expect(doc).toBeFocused();
  await page.keyboard.type("Second page");
  await expect(doc).toContainText("Second page");
  const zip = await JSZip.loadAsync(await dl(page, "Export DOCX")),
    xml = await zip.file("word/document.xml")!.async("text");
  expect(xml).toContain("pageBreakBefore");
  expect(xml).toContain('w:w="15840"');
  expect(xml).toContain("Second page");
  expect(xml).toContain("Beta");
  if (browserName === "chromium")
    expect(
      (
        await PDFDocument.load(await page.pdf({ preferCSSPageSize: true }))
      ).getPageCount(),
    ).toBe(2);
});
test("Opt-in local draft can be recovered after reload and deleted", async ({
  page,
}) => {
  await page.goto("/edit-word/");
  const editor = page.getByRole("textbox", { name: "Document body" });
  await editor.click();
  await page.keyboard.type("Recover this private draft.");
  await page.getByLabel("Local autosave").check();
  await expect(page.getByText("Saved on this device")).toBeVisible();
  await page.reload();
  await expect(editor).not.toContainText("Recover this private draft.");
  await page
    .getByRole("button", { name: "Recover draft", exact: true })
    .click();
  await expect(editor).toContainText("Recover this private draft.");
  await page.getByRole("button", { name: "Clear draft", exact: true }).click();
  await expect(page.getByText("Local recovery cleared")).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Recover draft", exact: true }),
  ).toHaveCount(0);
});
test("spreadsheet styling round-trips in native XLSX with number formatting and undo", async ({
  page,
}) => {
  await page.goto("/edit-excel/");
  const a1 = page.getByLabel("Cell A1", { exact: true });
  await a1.fill("0.25");
  await expect(a1).toHaveValue("0.25");
  await page.getByRole("button", { name: "Bold cell" }).click();
  await page.getByLabel("Number format").selectOption("percent");
  await page.getByLabel("Cell alignment").selectOption("right");
  await expect(a1).toHaveValue("25%");
  await expect(a1).toHaveCSS("font-weight", "700");
  await expect(a1).toHaveCSS("text-align", "right");
  const bytes = await dl(page, "Export XLSX"),
    zip = await JSZip.loadAsync(bytes);
  expect(await zip.file("xl/styles.xml")!.async("text")).toContain(
    'numFmtId="10"',
  );
  expect(await zip.file("xl/worksheets/sheet1.xml")!.async("text")).toMatch(
    /<c r="A1" s="\d+"><v>0.25<\/v>/,
  );
  await page.reload();
  await page.getByLabel("Open CSV/XLSX").setInputFiles({
    name: "styled.xlsx",
    mimeType:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer: bytes,
  });
  await expect(a1).toHaveValue("25%");
  await expect(a1).toHaveCSS("font-weight", "700");
  await a1.click();
  await page.getByRole("button", { name: "Clear formatting" }).click();
  await expect(a1).toHaveValue("0.25");
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(a1).toHaveValue("25%");
});
test("resume live preview, ATS keyword comparison, DOCX and print PDF", async ({
  page,
  browserName,
}) => {
  await page.goto("/resume-builder/");
  await page.getByLabel("Full name", { exact: true }).fill("Bilal QA");
  await expect(page.getByLabel("Resume preview")).toContainText("Bilal QA");
  await page.getByLabel("Professional title", { exact: true }).fill("Engineer");
  await page.getByLabel("Email", { exact: true }).fill("bilal@example.com");
  await page
    .getByLabel("Skills (comma separated)")
    .fill("React, TypeScript, Node.js, Testing");
  await page
    .getByLabel("Job description", { exact: true })
    .fill("React TypeScript Python");
  await expect(page.getByText("67% keyword coverage")).toBeVisible();
  await expect(page.getByLabel("Resume preview")).toContainText("Bilal QA");
  await page.getByLabel("Resume template").selectOption("modern");
  const zip = await JSZip.loadAsync(await dl(page, "DOCX"));
  expect(await zip.file("word/document.xml")!.async("text")).toContain(
    "Bilal QA",
  );
  expect(await zip.file("word/document.xml")!.async("text")).toContain(
    "TypeScript",
  );
  if (browserName === "chromium") {
    const printed = await page.pdf({ preferCSSPageSize: true });
    expect((await PDFDocument.load(printed)).getPageCount()).toBe(1);
    await page.goto("/edit-pdf/");
    await page.getByLabel("Open PDF", { exact: true }).setInputFiles({
      name: "cv.pdf",
      mimeType: "application/pdf",
      buffer: printed,
    });
    await expect(
      page.getByRole("textbox", { name: "Document body" }),
    ).toContainText("Bilal QA");
  }
});
test("production metadata, sitemap and security-focused keyboard navigation", async ({
  page,
  request,
}) => {
  await page.goto("/");
  await page.keyboard.press("Tab");
  await expect(
    page.getByRole("link", { name: "Skip to content" }),
  ).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("#main-content")).toBeFocused();
  await page.goto("/resume-builder/");
  await expect(page).toHaveTitle(/ATS-friendly CV builder/);
  const sitemap = await request.get("/sitemap.xml");
  expect(sitemap.ok()).toBe(true);
  const xml = await sitemap.text();
  expect(xml).toContain("/resume-builder/");
  expect((xml.match(/<loc>/g) || []).length).toBe(27);
  const robots = await request.get("/robots.txt");
  expect(await robots.text()).toContain("sitemap.xml");
});

test("mobile editor navigation opens and closes without hidden focus targets", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/edit-word/");
  await expect(page.locator(".sidebar")).not.toBeVisible();
  await page.getByRole("button", { name: "Open navigation" }).click();
  await expect(page.locator(".sidebar")).toBeVisible();
  await page
    .locator(".sidebar")
    .getByRole("link", { name: "ATS-friendly CV builder" })
    .click();
  await expect(page).toHaveURL(/resume-builder/);
  await expect(page.locator(".sidebar")).not.toBeVisible();
});
