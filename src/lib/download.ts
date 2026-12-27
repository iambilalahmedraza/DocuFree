export function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export function safeName(name: string) {
  return name.replace(/\.[^.]+$/, "").replace(/[^\w.()-]+/g, "-").slice(0, 72) || "document";
}

export function asBlob(bytes: Uint8Array, mime: string): Blob {
  // Copy into a new Uint8Array to ensure the Blob owns an ArrayBuffer-backed view.
  return new Blob([new Uint8Array(bytes)], { type: mime });
}

export function parsePages(input: string, count: number): number[] {
  if (!Number.isSafeInteger(count) || count < 1) throw new Error("Invalid page count.");
  const indexes: number[] = [];
  for (const part of input.split(",")) {
    const text = part.trim();
    if (!text) continue;
    const match = /^(\d+)(?:\s*-\s*(\d+))?$/.exec(text);
    if (!match) throw new Error(`Invalid page selection: ${text}`);
    const start = Number(match[1]);
    const end = match[2] ? Number(match[2]) : start;
    if (start < 1 || end > count || end < start || end - start > count) {
      throw new Error(`Pages must be between 1 and ${count}.`);
    }
    for (let n = start; n <= end; n++) indexes.push(n - 1);
  }
  if (!indexes.length) throw new Error("Choose at least one page.");
  if (indexes.length > count * 2) throw new Error("Too many repeated pages.");
  return indexes;
}
