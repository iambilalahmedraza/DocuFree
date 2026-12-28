import { expect, test, type Page } from "@playwright/test";
import { PDFDocument, StandardFonts, degrees } from "pdf-lib";
import { Packer, Document, Paragraph } from "docx";
import JSZip from "jszip";
import { readFile } from "node:fs/promises";

async function makePdf(
  name = "qa.pdf",
  sizes = [
    [360, 500],
    [420, 600],
  ],
  text = true,
) {
  const pdf = await PDFDocument.create(),
    font = await pdf.embedFont(StandardFonts.Helvetica);
  sizes.forEach(([width, height], i) => {
    const p = pdf.addPage([width, height]);
    if (text)
      p.drawText("Quality assurance page " + (i + 1), {
        x: 30,
        y: height - 50,
        font,
        size: 12,
      });
    if (i === 1) p.setRotation(degrees(90));
  });
  return {
    name,
    mimeType: "application/pdf",
    buffer: Buffer.from(await pdf.save()),
  };
}
async function imageFixture(
  page: Page,
  name = "qa.png",
  label = "DOCUMENT QUALITY 123",
  width = 900,
  height = 220,
) {
  const d = await page.evaluate(
    ({ label, width, height }) => {
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, width, height);
      ctx.font = "bold 48px Arial";
      ctx.fillStyle = "black";
      ctx.fillText(label, 20, 100);
      ctx.font = "24px Arial";
      ctx.fillText("Free private document tools", 20, 160);
      return canvas.toDataURL("image/png").split(",")[1];
    },
    { label, width, height },
  );
  return { name, mimeType: "image/png", buffer: Buffer.from(d, "base64") };
}
async function download(page: Page, name: string) {
  const [result] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name, exact: true }).click(),
  ]);
  return {
    filename: result.suggestedFilename(),
    bytes: await readFile((await result.path())!),
  };
}

test("merge preserves source order and page sizes after reordering", async ({
  page,
}) => {
  await page.goto("/merge-pdf/");
  await page
    .locator("input[type=file]")
    .setInputFiles([
      await makePdf("first.pdf", [[300, 400]]),
      await makePdf("second.pdf", [[500, 700]]),
    ]);
  await expect(page.locator(".pdf-page-card")).toHaveCount(2);
  await page.getByRole("button", { name: "Move page 2 earlier" }).click();
  const { bytes } = await download(page, "Download PDF");
  const pages = (await PDFDocument.load(bytes)).getPages();
  expect(pages.map((p) => p.getWidth())).toEqual([500, 300]);
});
test("organizer removes all pages and recovers them with undo; duplicate is exported", async ({
  page,
}) => {
  await page.goto("/organize-pdf/");
  await page.locator("input[type=file]").setInputFiles(await makePdf());
  await expect(page.locator(".pdf-page-card")).toHaveCount(2);
  await page.getByRole("button", { name: "Select all", exact: true }).click();
  await page
    .getByRole("button", { name: "Remove selected", exact: true })
    .click();
  await expect(page.locator(".pdf-page-card")).toHaveCount(0);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.locator(".pdf-page-card")).toHaveCount(2);
  await page.getByRole("button", { name: "Duplicate page 1" }).click();
  const { bytes } = await download(page, "Download PDF");
  expect((await PDFDocument.load(bytes)).getPageCount()).toBe(3);
});
test("rotation export respects existing rotation", async ({ page }) => {
  await page.goto("/rotate-pdf/");
  await page.locator("input[type=file]").setInputFiles(await makePdf());
  await expect(page.locator(".pdf-page-card")).toHaveCount(2);
  await page.getByRole("button", { name: "Rotate all" }).click();
  const { bytes } = await download(page, "Download PDF");
  expect(
    (await PDFDocument.load(bytes))
      .getPages()
      .map((p) => p.getRotation().angle),
  ).toEqual([90, 180]);
});
test("PDF raster compression produces valid pages with expected displayed dimensions", async ({
  page,
}) => {
  await page.goto("/compress-pdf/");
  await page.locator("input[type=file]").setInputFiles(await makePdf());
  await page
    .getByRole("button", { name: "Generate preview", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText("Raster PDF size");
  const { bytes } = await download(page, "Download file");
  const pages = (await PDFDocument.load(bytes)).getPages();
  expect(pages.map((p) => p.getSize())).toEqual([
    { width: 360, height: 500 },
    { width: 600, height: 420 },
  ]);
});
test("PDF to PNG creates usable images in correctly named ZIP entries", async ({
  page,
}) => {
  await page.goto("/pdf-to-image/");
  await page.locator("input[type=file]").setInputFiles(await makePdf());
  await page
    .getByRole("button", { name: "Generate preview", exact: true })
    .click();
  const { bytes } = await download(page, "Download file");
  const zip = await JSZip.loadAsync(bytes);
  expect(Object.keys(zip.files)).toEqual(["page-001.png", "page-002.png"]);
  for (const name of Object.keys(zip.files)) {
    const png = await zip.file(name)!.async("nodebuffer");
    expect(png.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
    expect(png.readUInt32BE(16)).toBeGreaterThan(300);
    expect(png.readUInt32BE(20)).toBeGreaterThan(300);
  }
});
test("image to PDF retains image order and aspect ratios", async ({ page }) => {
  await page.goto("/image-to-pdf/");
  await page
    .locator("input[type=file]")
    .setInputFiles([
      await imageFixture(page, "wide.png", "First", 900, 220),
      await imageFixture(page, "tall.png", "Second", 400, 700),
    ]);
  await page.getByRole("button", { name: "Move tall.png earlier" }).click();
  await page
    .getByRole("button", { name: "Generate preview", exact: true })
    .click();
  const { bytes } = await download(page, "Download file");
  expect(
    (await PDFDocument.load(bytes)).getPages().map((p) => p.getSize()),
  ).toEqual([
    { width: 400, height: 700 },
    { width: 900, height: 220 },
  ]);
});
test("image compression produces decodable JPEG and reports size change", async ({
  page,
}) => {
  await page.goto("/compress-image/");
  await page
    .locator("input[type=file]")
    .setInputFiles(await imageFixture(page));
  await page
    .getByRole("button", { name: "Generate preview", exact: true })
    .click();
  await expect(page.getByAltText("Optimized image")).toBeVisible();
  const { bytes, filename } = await download(page, "Download file");
  expect(filename).toMatch(/\.jpg$/);
  expect(bytes.subarray(0, 2).toString("hex")).toBe("ffd8");
  expect(bytes.subarray(-2).toString("hex")).toBe("ffd9");
  const dimensions = await page
    .getByAltText("Optimized image")
    .evaluate((img: HTMLImageElement) => [img.naturalWidth, img.naturalHeight]);
  expect(dimensions).toEqual([900, 220]);
});
test("original-page signature tool creates independently readable output", async ({
  page,
}) => {
  await page.goto("/sign-pdf/");
  await page
    .getByLabel("Open PDF", { exact: true })
    .setInputFiles(await makePdf());
  await expect(page.locator(".pdf-paper")).toBeVisible();
  const canvas = page.locator('canvas[aria-label="Signature drawing area"]');
  const box = (await canvas.boundingBox())!;
  await page.mouse.move(box.x + 12, box.y + 15);
  await page.mouse.down();
  await page.mouse.move(box.x + 65, box.y + 28, { steps: 7 });
  await page.mouse.move(box.x + 100, box.y + 12, { steps: 7 });
  await page.mouse.up();
  await page.locator(".pdf-paper").click({ position: { x: 120, y: 180 } });
  await expect(page.locator(".pdf-object")).toHaveCount(1);
  const { bytes } = await download(page, "Download PDF");
  const result = await PDFDocument.load(bytes);
  expect(result.getPageCount()).toBe(2);
  expect(bytes.length).toBeGreaterThan(1500);
});
test("Word to PDF prints multi-page text without losing the final paragraph", async ({
  page,
}) => {
  await page.goto("/word-to-pdf/");
  const paragraphs = Array.from(
    { length: 110 },
    (_, i) =>
      new Paragraph(
        "Quality check line " + (i + 1) + " — document conversion.",
      ),
  );
  await page.getByLabel("Open DOCX").setInputFiles({
    name: "multi.docx",
    mimeType:
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    buffer: await Packer.toBuffer(
      new Document({ sections: [{ children: paragraphs }] }),
    ),
  });
  await expect(page.locator(".word-paper")).toContainText(
    "Quality check line 110",
  );
  test.skip(
    test.info().project.use.browserName !== "chromium",
    "Playwright PDF printing is Chromium-only",
  );
  const printed = await page.pdf({ preferCSSPageSize: true });
  expect((await PDFDocument.load(printed)).getPageCount()).toBeGreaterThan(1);
  await page.goto("/edit-pdf/");
  await page.getByLabel("Open PDF", { exact: true }).setInputFiles({
    name: "printed.pdf",
    mimeType: "application/pdf",
    buffer: printed,
  });
  const editor = page.getByRole("textbox", { name: "Document body" });
  await expect(editor).toContainText("Quality check line 1");
  await expect(editor).toContainText("Quality check line 110");
});
test("corrupt and scanned PDFs have recovery paths; invalid input cannot export", async ({
  page,
}) => {
  await page.goto("/edit-pdf/");
  await page.getByLabel("Open PDF", { exact: true }).setInputFiles({
    name: "bad.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("not really a PDF"),
  });
  await expect(page.locator("main [role=alert]")).toBeVisible();
  await page
    .getByRole("button", { name: "Original page tools", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Download PDF", exact: true }),
  ).toBeDisabled();
  await page.reload();
  await page
    .getByLabel("Open PDF", { exact: true })
    .setInputFiles(await makePdf("scan.pdf", [[400, 500]], false));
  await expect(page.locator("main [role=alert]")).toContainText(
    "no selectable text",
  );
  await page
    .getByRole("button", { name: "Open original page tools", exact: true })
    .click();
  await expect(page.locator(".pdf-paper")).toBeVisible();
});
test("OCR recognizes real text while rejecting all third-party requests", async ({
  page,
}) => {
  test.setTimeout(90000);
  const external: string[] = [];
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.protocol.startsWith("http") && url.hostname !== "127.0.0.1") {
      external.push(url.href);
      return route.abort();
    }
    return route.continue();
  });
  await page.goto("/image-to-text/");
  await page
    .locator("input[type=file]")
    .setInputFiles(await imageFixture(page));
  await page.getByRole("button", { name: "Extract text", exact: true }).click();
  const result = page.getByRole("textbox", { name: "Extracted text" });
  await expect(result).toHaveValue(/DOCUMENT QUALITY 123/i, { timeout: 65000 });
  expect(external).toEqual([]);
  await result.fill("Verified OCR result");
  const { bytes } = await download(page, "Download TXT");
  expect(bytes.toString("utf8")).toBe("Verified OCR result");
});
test("CSV workbook preserves large IDs and neutralizes formula-like CSV output", async ({
  page,
}) => {
  await page.goto("/edit-excel/");
  await page.getByLabel("Open CSV/XLSX").setInputFiles({
    name: "qa.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("\uFEFF123456789012345678,@external,-2.5,=2+3\r\n"),
  });
  await expect(
    page.getByRole("textbox", { name: "Cell A1", exact: true }),
  ).toHaveValue("123456789012345678");
  await expect(
    page.getByRole("textbox", { name: "Cell D1", exact: true }),
  ).toHaveValue("5");
  const xlsx = await download(page, "Export XLSX");
  const sheet = await JSZip.loadAsync(xlsx.bytes);
  const xml = await sheet.file("xl/worksheets/sheet1.xml")!.async("text");
  expect(xml).toContain('<c r="A1" t="inlineStr">');
  const csv = await download(page, "Export CSV");
  expect(csv.bytes.toString()).toContain(
    `"123456789012345678","'@external","-2.5","5"`,
  );
});
test("theme persists, new brand assets load, mobile routes stay inside viewport", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: "Change color theme" }).click();
  await page.getByRole("menuitem", { name: "Light", exact: true }).click();
  await expect(page.locator("html")).toHaveClass(/light/);
  await page.reload();
  await expect(page.locator("html")).toHaveClass(/light/);
  const routes = [
    "",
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
    "about",
    "privacy",
  ];
  for (const route of routes) {
    await page.goto("/" + (route ? route + "/" : ""));
    await expect(page.locator("main h1")).toBeVisible();
    const width = await page.evaluate(() => ({
      scroll: document.documentElement.scrollWidth,
      viewport: window.innerWidth,
    }));
    expect(width.scroll, route + " horizontal overflow").toBeLessThanOrEqual(
      width.viewport + 1,
    );
  }
  await page.goto("/edit-pdf/");
  await expect(page.locator(".doc-brand img")).toBeVisible();
  expect(
    await page
      .locator(".doc-brand img")
      .evaluate((img: HTMLImageElement) => img.naturalWidth),
  ).toBeGreaterThan(0);
  expect((await page.request.get("/favicon.ico")).status()).toBe(200);
  expect(errors).toEqual([]);
});

test("pasted HTML cannot fetch remote images or add executable elements", async ({
  page,
  context,
}) => {
  const external: string[] = [];
  await context.route("**/*", (route) => {
    if (route.request().url().includes("example.invalid")) {
      external.push(route.request().url());
      return route.abort();
    }
    return route.continue();
  });
  await page.goto("/edit-word/");
  const paper = page.getByRole("textbox", { name: "Document body" });
  await paper.click();
  await paper.evaluate((el) => {
    const data = new DataTransfer();
    data.setData(
      "text/html",
      '<p>Safe text <strong>bold</strong></p><img src="https://example.invalid/private.png" onerror="alert(1)"><iframe src="https://example.invalid/"></iframe><script>alert(2)</script>',
    );
    data.setData("text/plain", "Safe text bold");
    // Browser automation cannot write a trusted OS clipboard in all engines.
    // Supply a synthetic event exposing the same read-only ClipboardEvent data.
    const event = new Event("paste", { bubbles: true, cancelable: true });
    Object.defineProperty(event, "clipboardData", {
      value: {
        getData: (format: string) => data.getData(format),
        types: ["text/html", "text/plain"],
      },
    });
    el.dispatchEvent(event);
  });
  await expect(paper).toContainText("Safe text");
  await expect(paper.locator("img,iframe,script")).toHaveCount(0);
  await expect(paper.locator("strong")).toHaveText("bold");
  expect(external).toEqual([]);
});

test("malformed CSV fails without wiping the current worksheet", async ({
  page,
}) => {
  await page.goto("/edit-excel/");
  await page
    .getByRole("textbox", { name: "Cell A1", exact: true })
    .fill("Preserve this value");
  await page.getByRole("textbox", { name: "Cell B1", exact: true }).click();
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByLabel("Open CSV/XLSX").setInputFiles({
    name: "bad.csv",
    mimeType: "text/csv",
    buffer: Buffer.from('"unterminated'),
  });
  await expect(
    page.getByRole("status").filter({ hasText: "unclosed quoted" }),
  ).toBeVisible();
  await expect(
    page.getByRole("textbox", { name: "Cell A1", exact: true }),
  ).toHaveValue("Preserve this value");
});
