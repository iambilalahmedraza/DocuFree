// Bound decompression of untrusted Office files before passing them to ZIP readers.
// Reject ZIP64, multi-disk and archives with unusually large declared expansion.
export function validateOfficeArchive(buffer: ArrayBuffer) {
  const view = new DataView(buffer);
  if (view.byteLength < 22) throw Error("Invalid Office archive.");
  let end = -1;
  for (
    let i = view.byteLength - 22;
    i >= Math.max(0, view.byteLength - 65557);
    i--
  ) {
    if (
      view.getUint32(i, true) === 0x06054b50 &&
      i + 22 + view.getUint16(i + 20, true) === view.byteLength
    ) {
      end = i;
      break;
    }
  }
  if (end < 0) throw Error("Invalid Office archive directory.");
  const count = view.getUint16(end + 10, true),
    size = view.getUint32(end + 12, true),
    offset = view.getUint32(end + 16, true);
  if (
    view.getUint16(end + 4, true) !== 0 ||
    view.getUint16(end + 6, true) !== 0 ||
    count === 65535 ||
    count !== view.getUint16(end + 8, true) ||
    count > 5000 ||
    offset + size > end
  )
    throw Error("Unsupported or oversized Office archive.");
  let pos = offset,
    total = 0;
  for (let i = 0; i < count; i++) {
    if (pos + 46 > end || view.getUint32(pos, true) !== 0x02014b50)
      throw Error("Invalid Office archive entry.");
    const expanded = view.getUint32(pos + 24, true),
      compressed = view.getUint32(pos + 20, true);
    if (
      expanded > 100 * 1024 * 1024 ||
      compressed > view.byteLength ||
      (total += expanded) > 250 * 1024 * 1024
    )
      throw Error("Office archive expands beyond the supported 250 MB limit.");
    pos +=
      46 +
      view.getUint16(pos + 28, true) +
      view.getUint16(pos + 30, true) +
      view.getUint16(pos + 32, true);
  }
  if (pos !== offset + size) throw Error("Invalid Office directory size.");
}
