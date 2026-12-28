export type CellStyle = {
  bold?: boolean;
  italic?: boolean;
  color?: string;
  fill?: string;
  align?: "left" | "center" | "right";
  numberFormat?: "general" | "number" | "percent" | "currency";
};
export const normalizedStyle = (s: CellStyle): CellStyle => ({
  ...(s.bold ? { bold: true } : {}),
  ...(s.italic ? { italic: true } : {}),
  ...(/^#[0-9a-f]{6}$/i.test(s.color || "")
    ? { color: s.color!.toUpperCase() }
    : {}),
  ...(/^#[0-9a-f]{6}$/i.test(s.fill || "")
    ? { fill: s.fill!.toUpperCase() }
    : {}),
  ...(["left", "center", "right"].includes(s.align || "")
    ? { align: s.align }
    : {}),
  ...(["number", "percent", "currency"].includes(s.numberFormat || "")
    ? { numberFormat: s.numberFormat }
    : {}),
});
const numIds = { general: 0, number: 2, percent: 10, currency: 164 };
export function styleRegistry() {
  const styles: CellStyle[] = [{}];
  const ids = new Map([["{}", 0]]);
  return {
    index(input?: CellStyle) {
      const s = normalizedStyle(input || {}),
        key = JSON.stringify(s);
      let i = ids.get(key);
      if (i === undefined) {
        i = styles.length;
        styles.push(s);
        ids.set(key, i);
      }
      return i;
    },
    xml() {
      const fonts = styles.map(
        (s) =>
          `<font>${s.bold ? "<b/>" : ""}${s.italic ? "<i/>" : ""}<sz val="11"/>${s.color ? `<color rgb="FF${s.color.slice(1)}"/>` : '<color theme="1"/>'}<name val="Calibri"/><family val="2"/></font>`,
      );
      const fills = [
        '<fill><patternFill patternType="none"/></fill>',
        '<fill><patternFill patternType="gray125"/></fill>',
        ...styles.map((s) =>
          s.fill
            ? `<fill><patternFill patternType="solid"><fgColor rgb="FF${s.fill.slice(1)}"/><bgColor indexed="64"/></patternFill></fill>`
            : '<fill><patternFill patternType="none"/></fill>',
        ),
      ];
      const xfs = styles.map(
        (s, i) =>
          `<xf numFmtId="${numIds[s.numberFormat || "general"]}" fontId="${i}" fillId="${s.fill ? i + 2 : 0}" borderId="0" xfId="0" applyFont="1" applyFill="1" applyNumberFormat="1"${s.align ? ' applyAlignment="1"' : ""}>${s.align ? `<alignment horizontal="${s.align}"/>` : ""}</xf>`,
      );
      return `<?xml version="1.0" encoding="UTF-8"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="&quot;$&quot;#,##0.00"/></numFmts><fonts count="${fonts.length}">${fonts.join("")}</fonts><fills count="${fills.length}">${fills.join("")}</fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${xfs.length}">${xfs.join("")}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
    },
  };
}
export function readCellStyles(xml: Document): CellStyle[] {
  const list = (name: string) =>
    Array.from(xml.getElementsByTagName(name)[0]?.children || []);
  const fonts = list("fonts"),
    fills = list("fills");
  const rgb = (node: Element | undefined) => {
    const v = node?.getAttribute("rgb") || "";
    return /^[0-9a-f]{6,8}$/i.test(v) ? "#" + v.slice(-6) : undefined;
  };
  const formats = new Map(
    list("numFmts").map((n) => [
      Number(n.getAttribute("numFmtId")),
      n.getAttribute("formatCode") || "",
    ]),
  );
  return list("cellXfs").map((x) => {
    const f = fonts[Number(x.getAttribute("fontId"))],
      fill = fills[Number(x.getAttribute("fillId"))];
    const get = (el: Element | undefined, name: string) =>
      el?.getElementsByTagName(name)[0];
    const active = (el: Element | undefined) =>
      !!el && !["0", "false"].includes(el.getAttribute("val") || "");
    const id = Number(x.getAttribute("numFmtId"));
    const custom = formats.get(id) || "";
    return normalizedStyle({
      bold: active(get(f, "b")),
      italic: active(get(f, "i")),
      color: rgb(get(f, "color")),
      fill: rgb(get(fill, "fgColor")),
      align: get(x, "alignment")?.getAttribute(
        "horizontal",
      ) as CellStyle["align"],
      numberFormat:
        id === 9 || id === 10 || custom.includes("%")
          ? "percent"
          : [5, 6, 7, 8, 44].includes(id) || custom.includes("$")
            ? "currency"
            : [1, 2, 3, 4].includes(id)
              ? "number"
              : "general",
    });
  });
}
export function formatCell(value: string, s?: CellStyle) {
  if (
    !value ||
    !/^[-+]?\d+(?:\.\d+)?$/.test(value) ||
    !Number.isFinite(Number(value))
  )
    return value;
  const n = Number(value);
  if (s?.numberFormat === "number")
    return n.toLocaleString("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  if (s?.numberFormat === "percent")
    return n.toLocaleString("en-US", {
      style: "percent",
      maximumFractionDigits: 2,
    });
  if (s?.numberFormat === "currency")
    return n.toLocaleString("en-US", { style: "currency", currency: "USD" });
  return value;
}
