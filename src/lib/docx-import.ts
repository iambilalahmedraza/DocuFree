import JSZip from "jszip";
import { validateOfficeArchive } from "./office-archive";
import type { JSONContent } from "@tiptap/react";
import type { DocumentFormat } from "./pdf-document";
const ns = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const child = (e: Element | undefined | null, name: string) =>
  e
    ? Array.from(e.children).find(
        (c) => c.namespaceURI === ns && c.localName === name,
      )
    : undefined;
const attr = (e: Element | undefined, name = "val") =>
  e?.getAttributeNS(ns, name) || "";
const num = (e: Element | undefined, name = "val") => Number(attr(e, name));
const yes = (e: Element | undefined) =>
  e !== undefined && !["0", "false", "off", "none"].includes(attr(e));
const bounded = (n: number, min: number, max: number, fallback = 0) =>
  Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
const color = (v: string) => (/^[0-9a-f]{6}$/i.test(v) ? "#" + v : undefined);
const safeFont = (v: string) =>
  /^[a-z0-9 ,'-]{1,80}$/i.test(v) ? v : undefined;
function xml(text: string) {
  const d = new DOMParser().parseFromString(text, "application/xml");
  if (d.querySelector("parsererror")) throw new Error("Invalid DOCX XML.");
  return d;
}
type Props = { p: Element[]; r: Element[] };
export async function importDocxFormatting(
  buffer: ArrayBuffer,
): Promise<{ format?: DocumentFormat; content?: JSONContent }> {
  validateOfficeArchive(buffer);
  const zip = await JSZip.loadAsync(buffer);
  const file = zip.file("word/document.xml");
  if (!file) throw new Error("Missing DOCX document.");
  const doc = xml(await file.async("text"));
  const sect = Array.from(doc.getElementsByTagNameNS(ns, "sectPr")).at(-1);
  const size = child(sect, "pgSz"),
    margin = child(sect, "pgMar");
  const format = size
    ? {
        width: bounded(num(size, "w") / 20, 300, 1200, 595.28),
        height: bounded(num(size, "h") / 20, 300, 1800, 841.89),
        marginX: margin ? bounded(num(margin, "left") / 20, 18, 144, 54) : 54,
        marginY: margin ? bounded(num(margin, "top") / 20, 18, 144, 54) : 54,
      }
    : undefined;
  // Preserve semantic list/image handling via Mammoth for structures not modeled here.
  if (
    [
      "numPr",
      "drawing",
      "pict",
      "vMerge",
      "object",
      "sdt",
      "fldChar",
      "ins",
      "del",
    ].some((n) => doc.getElementsByTagNameNS(ns, n).length)
  )
    return { format };
  const styleFile = zip.file("word/styles.xml");
  const stylesDoc = styleFile ? xml(await styleFile.async("text")) : undefined;
  const styles = new Map(
    Array.from(stylesDoc?.getElementsByTagNameNS(ns, "style") || [], (e) => [
      attr(e, "styleId"),
      e,
    ]),
  );
  const defaults = stylesDoc?.getElementsByTagNameNS(ns, "docDefaults")[0];
  const base: Props = {
    p: [child(child(defaults, "pPrDefault"), "pPr")].filter(
      (a): a is Element => !!a,
    ),
    r: [child(child(defaults, "rPrDefault"), "rPr")].filter(
      (a): a is Element => !!a,
    ),
  };
  function chain(id: string, seen = new Set<string>()): Props {
    const node = styles.get(id);
    if (!node || seen.has(id) || seen.size > 20) return { p: [], r: [] };
    seen.add(id);
    const parent = chain(attr(child(node, "basedOn")), seen);
    const p = child(node, "pPr"),
      r = child(node, "rPr");
    if (p) parent.p.push(p);
    if (r) parent.r.push(r);
    return parent;
  }
  function last(props: Element[], key: string) {
    return props
      .map((p) => child(p, key))
      .filter((v): v is Element => !!v)
      .at(-1);
  }
  function paragraph(p: Element): JSONContent {
    const pp = child(p, "pPr"),
      style = attr(child(pp, "pStyle")),
      inherited = chain(style || "Normal");
    const ps = [...base.p, ...inherited.p, ...(pp ? [pp] : [])];
    const attrs: Record<string, unknown> = {};
    const align = attr(last(ps, "jc"));
    if (["left", "center", "right", "both"].includes(align))
      attrs.textAlign = align === "both" ? "justify" : align;
    const spacing = last(ps, "spacing"),
      indent = last(ps, "ind");
    if (spacing) {
      attrs.spaceBefore = bounded(num(spacing, "before") / 20, 0, 36);
      attrs.spaceAfter = bounded(num(spacing, "after") / 20, 0, 72);
    }
    if (indent) attrs.indentLeft = bounded(num(indent, "left") / 20, 0, 144);
    attrs.pageBreakBefore = yes(last(ps, "pageBreakBefore"));
    const content: JSONContent[] = [];
    const runs = Array.from(p.children).flatMap((e) =>
      e.localName === "r"
        ? [e]
        : e.localName === "hyperlink"
          ? Array.from(e.children).filter((r) => r.localName === "r")
          : [],
    );
    for (const r of runs) {
      const rp = child(r, "rPr"),
        rs = chain(attr(child(rp, "rStyle"))),
        props = [...base.r, ...inherited.r, ...rs.r, ...(rp ? [rp] : [])];
      const marks: NonNullable<JSONContent["marks"]> = [];
      for (const [key, type] of [
        ["b", "bold"],
        ["i", "italic"],
        ["u", "underline"],
        ["strike", "strike"],
      ])
        if (yes(last(props, key))) marks.push({ type });
      const styles: Record<string, string> = {};
      const font = safeFont(attr(last(props, "rFonts"), "ascii"));
      if (font) styles.fontFamily = font;
      const sz = num(last(props, "sz"));
      if (sz >= 12 && sz <= 192) styles.fontSize = sz / 2 + "pt";
      const fg = color(attr(last(props, "color")));
      if (fg) styles.color = fg;
      const bg = color(attr(last(props, "shd"), "fill"));
      if (bg) styles.backgroundColor = bg;
      if (Object.keys(styles).length)
        marks.push({ type: "textStyle", attrs: styles });
      for (const e of Array.from(r.children)) {
        const text =
          e.localName === "t"
            ? e.textContent
            : e.localName === "tab"
              ? "    "
              : null;
        if (text) content.push({ type: "text", text, marks });
        if (e.localName === "br") {
          if (attr(e, "type") === "page" && !content.length)
            attrs.pageBreakBefore = true;
          else content.push({ type: "hardBreak" });
        }
      }
    }
    const h = /^heading\s*([1-6])$/i.exec(style);
    return {
      type: h ? "heading" : "paragraph",
      attrs: h ? { ...attrs, level: Number(h[1]) } : attrs,
      content,
    };
  }
  function blocks(container: Element): JSONContent[] {
    return Array.from(container.children).flatMap((e): JSONContent[] => {
      if (e.localName === "p") return [paragraph(e)];
      if (e.localName !== "tbl") return [];
      const rows = Array.from(e.children)
        .filter((r) => r.localName === "tr")
        .map((r) => ({
          type: "tableRow",
          content: Array.from(r.children)
            .filter((c) => c.localName === "tc")
            .map((c) => {
              const span = bounded(
                num(child(child(c, "tcPr"), "gridSpan")),
                1,
                50,
                1,
              );
              const inner = blocks(c);
              return {
                type: "tableCell",
                attrs: { colspan: span, rowspan: 1 },
                content: inner.length ? inner : [{ type: "paragraph" }],
              };
            }),
        }));
      return rows.length ? [{ type: "table", content: rows }] : [];
    });
  }
  const body = doc.getElementsByTagNameNS(ns, "body")[0];
  const content = body ? blocks(body) : [];
  return {
    format,
    content: {
      type: "doc",
      content: content.length ? content : [{ type: "paragraph" }],
    },
  };
}
