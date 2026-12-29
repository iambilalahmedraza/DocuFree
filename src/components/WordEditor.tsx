"use client";

import { useState, useMemo, type CSSProperties } from "react";
import {
  useEditor,
  EditorContent,
  Extension,
  type JSONContent,
} from "@tiptap/react";
import { usePathname } from "next/navigation";
import { useRecovery } from "@/hooks/useRecovery";
import RecoveryControls from "./RecoveryControls";
import {
  textMatches,
  selectMatch,
  replaceMatches,
} from "@/lib/document-editing";
import { importDocxFormatting } from "@/lib/docx-import";
import type { DocumentFormat } from "@/lib/pdf-document";
import StarterKit from "@tiptap/starter-kit";
import TextAlign from "@tiptap/extension-text-align";
import { TextStyleKit } from "@tiptap/extension-text-style";
import { TableKit } from "@tiptap/extension-table";
import ImageExtension from "@tiptap/extension-image";
import { imageCanvas } from "@/lib/image";
import {
  Download,
  FileUp,
  Bold,
  Italic,
  Underline as UnderlineIcon,
  List,
  ListOrdered,
  Heading1,
  Heading2,
  Undo2,
  Redo2,
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlignJustify,
  Printer,
  FileText,
  Strikethrough,
  Table2,
  ImagePlus,
  Minus,
  Plus,
  FileType,
} from "lucide-react";
import { saveBlob, safeName } from "@/lib/download";

type RichNode = {
  type?: string;
  text?: string;
  attrs?: {
    level?: number;
    textAlign?: string;
    spaceBefore?: number;
    spaceAfter?: number;
    indentLeft?: number;
    pageBreakBefore?: boolean;
    src?: string;
    width?: number;
    height?: number;
    colspan?: number;
    rowspan?: number;
  };
  marks?: {
    type: string;
    attrs?: {
      fontFamily?: string;
      fontSize?: string;
      color?: string;
      backgroundColor?: string;
    };
  }[];
  content?: RichNode[];
};

function safeDocumentHtml(html: string) {
  const template = document.createElement("template");
  template.innerHTML = html;
  const doc = template.content;
  // Mammoth output is not sanitized. Do not load remote images or hyperlinks.
  const allowed = new Set([
    "TABLE",
    "TBODY",
    "THEAD",
    "TR",
    "TD",
    "TH",
    "IMG",
    "P",
    "H1",
    "H2",
    "H3",
    "H4",
    "H5",
    "H6",
    "STRONG",
    "B",
    "EM",
    "I",
    "U",
    "S",
    "STRIKE",
    "DEL",
    "UL",
    "OL",
    "LI",
    "BLOCKQUOTE",
    "PRE",
    "CODE",
    "BR",
    "HR",
    "DIV",
    "SPAN",
  ]);
  for (const element of Array.from(doc.querySelectorAll("*"))) {
    if (
      [
        "SCRIPT",
        "STYLE",
        "IFRAME",
        "OBJECT",
        "EMBED",
        "VIDEO",
        "AUDIO",
        "SVG",
      ].includes(element.tagName)
    ) {
      element.remove();
      continue;
    }
    if (!allowed.has(element.tagName)) {
      element.replaceWith(...Array.from(element.childNodes));
      continue;
    }
    const imgSrc =
      element.tagName === "IMG" ? element.getAttribute("src") : null;
    const colspan = element.getAttribute("colspan"),
      rowspan = element.getAttribute("rowspan");
    const alt = element.getAttribute("alt");
    for (const attribute of Array.from(element.attributes))
      element.removeAttribute(attribute.name);
    if (element.tagName === "IMG") {
      if (
        imgSrc &&
        /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(imgSrc)
      ) {
        element.setAttribute("src", imgSrc);
        if (alt) element.setAttribute("alt", alt);
      } else element.remove();
    }
    if (["TD", "TH"].includes(element.tagName)) {
      if (colspan && /^\d{1,2}$/.test(colspan))
        element.setAttribute("colspan", colspan);
      if (rowspan && /^\d{1,2}$/.test(rowspan))
        element.setAttribute("rowspan", rowspan);
    }
  }
  return template.innerHTML;
}

type Block = {
  node: RichNode;
  list?: "bullet" | "number";
  depth: number;
  quote: boolean;
  restart?: boolean;
};
function blocksFrom(
  nodes: RichNode[],
  list?: Block["list"],
  depth = 0,
  quote = false,
): Block[] {
  const result: Block[] = [];
  for (const node of nodes) {
    if (node.type === "orderedList" || node.type === "bulletList") {
      const nested = blocksFrom(
        node.content || [],
        node.type === "orderedList" ? "number" : "bullet",
        list ? Math.min(8, depth + 1) : 0,
        quote,
      );
      if (node.type === "orderedList" && nested.length)
        nested[0].restart = true;
      result.push(...nested);
    } else if (node.type === "listItem" || node.type === "blockquote")
      result.push(
        ...blocksFrom(
          node.content || [],
          list,
          depth,
          quote || node.type === "blockquote",
        ),
      );
    else if (
      ["paragraph", "heading", "codeBlock", "horizontalRule", "image"].includes(
        node.type || "",
      )
    )
      result.push({ node, list, depth, quote });
  }
  return result;
}

// Imported PDFs retain approximate section spacing while the body can reflow naturally.
const ParagraphSpacing = Extension.create({
  name: "paragraphSpacing",
  addGlobalAttributes() {
    return [
      {
        types: ["paragraph", "heading"],
        attributes: {
          pageBreakBefore: {
            default: false,
            parseHTML: (element) => element.hasAttribute("data-page-break"),
            renderHTML: (a) =>
              a.pageBreakBefore ? { "data-page-break": "true" } : {},
          },
          spaceAfter: {
            default: 0,
            renderHTML: (a) =>
              Number(a.spaceAfter) > 0
                ? {
                    style: `margin-bottom:${Math.min(72, Number(a.spaceAfter))}pt`,
                  }
                : {},
          },
          indentLeft: {
            default: 0,
            renderHTML: (a) =>
              Number(a.indentLeft) > 0
                ? {
                    style: `margin-left:${Math.min(144, Number(a.indentLeft))}pt`,
                  }
                : {},
          },
          spaceBefore: {
            default: 0,
            renderHTML: (attributes) => {
              const value = Number(attributes.spaceBefore);
              return Number.isFinite(value) && value > 0
                ? { style: `margin-top:${Math.min(36, value)}pt` }
                : {};
            },
          },
        },
      },
    ];
  },
});

export default function WordEditor({
  printOnly = false,
  hideOpen = false,
  initialDocument,
}: {
  printOnly?: boolean;
  hideOpen?: boolean;
  initialDocument?: {
    name: string;
    content: JSONContent;
    format?: DocumentFormat;
    recoveryKey?: string;
  };
}) {
  const [name, setName] = useState(initialDocument?.name || "document");
  const [zoom, setZoom] = useState(100);
  const [format, setFormat] = useState<DocumentFormat>(
    initialDocument?.format || {
      width: 595.28,
      height: 841.89,
      marginX: 54,
      marginY: 54,
    },
  );
  const pageStyle = {
    "--doc-page-width": `${format.width}pt`,
    "--doc-page-height": `${format.height}pt`,
    "--doc-margin-x": `${format.marginX}pt`,
    "--doc-margin-y": `${format.marginY}pt`,
    "--doc-zoom": zoom / 100,
  } as CSSProperties;
  const [working, setWorking] = useState(false);
  const [feedback, setFeedback] = useState("");
  const editor = useEditor({
    immediatelyRender: false,
    shouldRerenderOnTransaction: true,
    extensions: [
      StarterKit.configure({ link: false }),
      TextAlign.configure({ types: ["heading", "paragraph"] }),
      TextStyleKit,
      ParagraphSpacing,
      TableKit.configure({ table: { resizable: true } }),
      ImageExtension.configure({
        allowBase64: true,
        resize: {
          enabled: true,
          minWidth: 60,
          minHeight: 40,
          alwaysPreserveAspectRatio: true,
        },
      }),
    ],
    enableInputRules: false,
    content: initialDocument?.content || "<p></p>",
    editorProps: {
      transformPastedHTML: safeDocumentHtml,
      attributes: {
        class: "word-paper",
        "aria-label": "Document body",
        role: "textbox",
        "aria-multiline": "true",
        spellcheck: "true",
      },
    },
  });

  const pathname = usePathname();
  const [findOpen, setFindOpen] = useState(false);
  const [setupOpen, setSetupOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [replacement, setReplacement] = useState("");
  const [matchCase, setMatchCase] = useState(false);
  const [matchIndex, setMatchIndex] = useState(-1);
  const doc = editor?.state.doc;
  const matches = useMemo(
    () => (doc ? textMatches(doc, query, matchCase) : []),
    [doc, query, matchCase],
  );
  const snapshot = useMemo(
    () =>
      doc ? { name, format, content: doc.toJSON() as JSONContent } : undefined,
    [doc, name, format],
  );
  const recovery = useRecovery(
    "document:" +
      pathname +
      (initialDocument
        ? ":" + (initialDocument.recoveryKey || initialDocument.name)
        : ""),
    snapshot,
    (restored) => {
      editor?.commands.setContent(restored.content);
      setName(restored.name);
      setFormat(restored.format);
    },
  );
  function pageBreak() {
    if (!editor) return;
    const inserted = editor
      .chain()
      .splitBlock()
      .setParagraph()
      .updateAttributes("paragraph", { pageBreakBefore: true })
      .run();
    if (inserted) {
      // TipTap's focus command defers focus to an animation frame. Restore
      // focus synchronously so the very next keystroke reaches the new page.
      editor.view.focus();
      editor.commands.scrollIntoView();
    }
  }
  function findNext() {
    if (!editor || !matches.length) return;
    const i = (matchIndex + 1) % matches.length;
    setMatchIndex(i);
    selectMatch(editor, matches[i]);
  }
  function replace(all: boolean) {
    if (!editor || !matches.length) return;
    const targets = all
      ? matches
      : [matches[Math.max(0, Math.min(matchIndex, matches.length - 1))]];
    replaceMatches(editor, targets, replacement);
    setMatchIndex(-1);
    setFeedback(
      `Replaced ${targets.length} occurrence${targets.length === 1 ? "" : "s"}.`,
    );
  }

  async function load(file?: File) {
    if (!file || !editor || working) return;
    if (
      !file.name.toLowerCase().endsWith(".docx") ||
      !file.size ||
      file.size > 50 * 1024 * 1024
    ) {
      setFeedback("Choose a non-empty DOCX up to 50 MB.");
      return;
    }
    if (!editor.isEmpty && !window.confirm("Replace the current document?"))
      return;
    setWorking(true);
    editor.setEditable(false);
    setFeedback("");
    try {
      const buffer = await file.arrayBuffer();
      const imported = await importDocxFormatting(buffer);
      if (imported.format) setFormat(imported.format);
      if (imported.content) editor.commands.setContent(imported.content);
      else {
        const mammoth = await import("mammoth");
        const converted = await mammoth.convertToHtml({ arrayBuffer: buffer });
        editor.commands.setContent(safeDocumentHtml(converted.value));
      }
      setName(safeName(file.name));
      setFeedback(
        "DOCX imported. Check formatting before exporting; complex layout may change.",
      );
    } catch (error) {
      setFeedback(
        error instanceof Error ? error.message : "Could not import DOCX.",
      );
    } finally {
      editor.setEditable(true);
      setWorking(false);
    }
  }

  async function addImage(file?: File) {
    if (!file || !editor) return;
    try {
      const canvas = await imageCanvas(file, 1200);
      const width = Math.min(500, canvas.width);
      editor
        .chain()
        .focus()
        .setImage({
          src: canvas.toDataURL("image/png"),
          alt: file.name,
          width,
          height: Math.round((width * canvas.height) / canvas.width),
        })
        .run();
    } catch (error) {
      setFeedback(
        error instanceof Error ? error.message : "Could not insert image.",
      );
    }
  }
  async function download() {
    if (!editor) return;
    setWorking(true);
    setFeedback("");
    try {
      const {
        Document,
        Packer,
        Paragraph,
        TextRun,
        HeadingLevel,
        AlignmentType,
        LevelFormat,
        Table,
        TableRow,
        TableCell,
        ImageRun,
        WidthType,
      } = await import("docx");
      const nodes = (editor.getJSON().content || []) as RichNode[];
      const imageSizes = new Map<string, { width: number; height: number }>();
      async function inspectImages(node: RichNode) {
        if (
          node.type === "image" &&
          node.attrs?.src &&
          /^data:image\/(png|jpeg);base64,/.test(node.attrs.src)
        ) {
          const img = new Image();
          img.src = node.attrs.src;
          await img.decode();
          const width = Math.min(520, node.attrs.width || img.naturalWidth);
          imageSizes.set(node.attrs.src, {
            width,
            height: Math.round((width * img.naturalHeight) / img.naturalWidth),
          });
        }
        for (const child of node.content || []) await inspectImages(child);
      }
      for (const node of nodes) await inspectImages(node);
      const alignment = {
        left: AlignmentType.LEFT,
        center: AlignmentType.CENTER,
        right: AlignmentType.RIGHT,
        justify: AlignmentType.JUSTIFIED,
      };
      function paragraph({ node: block, list, depth, quote, restart }: Block) {
        if (
          block.type === "image" &&
          block.attrs?.src &&
          imageSizes.has(block.attrs.src)
        ) {
          const src = block.attrs.src;
          return new Paragraph({
            children: [
              new ImageRun({
                type: src.startsWith("data:image/png") ? "png" : "jpg",
                data: Uint8Array.from(atob(src.split(",")[1]), (c) =>
                  c.charCodeAt(0),
                ),
                transformation: imageSizes.get(src)!,
              }),
            ],
          });
        }
        const runs = (block.content || []).map((part) => {
          const style = part.marks?.find((m) => m.type === "textStyle")?.attrs;
          const size = style?.fontSize ? parseFloat(style.fontSize) : 0;
          return new TextRun({
            text: part.text || "",
            break: part.type === "hardBreak" ? 1 : undefined,
            bold: part.marks?.some((m) => m.type === "bold"),
            italics: part.marks?.some((m) => m.type === "italic"),
            underline: part.marks?.some((m) => m.type === "underline")
              ? {}
              : undefined,
            strike: part.marks?.some((m) => m.type === "strike"),
            font:
              part.marks?.some((m) => m.type === "code") ||
              block.type === "codeBlock"
                ? "Courier New"
                : style?.fontFamily || undefined,
            color:
              style?.color && /^#[0-9a-f]{6}$/i.test(style.color)
                ? style.color.slice(1)
                : undefined,
            size:
              Number.isFinite(size) && size > 0
                ? Math.round(size * (style?.fontSize?.endsWith("pt") ? 2 : 1.5))
                : undefined,
            shading:
              style?.backgroundColor &&
              /^#[0-9a-f]{6}$/i.test(style.backgroundColor)
                ? { fill: style.backgroundColor.slice(1) }
                : undefined,
          });
        });
        const heading =
          block.type === "heading"
            ? [
                HeadingLevel.HEADING_1,
                HeadingLevel.HEADING_2,
                HeadingLevel.HEADING_3,
                HeadingLevel.HEADING_4,
                HeadingLevel.HEADING_5,
                HeadingLevel.HEADING_6,
              ][(block.attrs?.level || 1) - 1]
            : undefined;
        return new Paragraph({
          children: runs.length ? runs : [new TextRun("")],
          heading,
          pageBreakBefore: block.attrs?.pageBreakBefore || undefined,
          spacing: {
            before: Math.round((block.attrs?.spaceBefore || 0) * 20),
            after: Math.round((block.attrs?.spaceAfter || 0) * 20),
          },
          alignment:
            alignment[block.attrs?.textAlign as keyof typeof alignment],
          bullet: list === "bullet" ? { level: depth } : undefined,
          numbering:
            list === "number"
              ? { reference: "docufree-numbered", level: depth, restart }
              : undefined,
          indent:
            quote || block.attrs?.indentLeft
              ? {
                  left: quote
                    ? 480
                    : Math.round((block.attrs?.indentLeft || 0) * 20),
                }
              : undefined,
          border:
            block.type === "horizontalRule"
              ? { bottom: { style: "single", size: 6, color: "94A3B8" } }
              : undefined,
        });
      }
      function exportNodes(
        nodes: RichNode[],
      ): (InstanceType<typeof Paragraph> | InstanceType<typeof Table>)[] {
        return nodes.flatMap<
          InstanceType<typeof Paragraph> | InstanceType<typeof Table>
        >((node) => {
          if (node.type !== "table") return blocksFrom([node]).map(paragraph);
          return [
            new Table({
              width: { size: 100, type: WidthType.PERCENTAGE },
              rows: (node.content || []).map(
                (row) =>
                  new TableRow({
                    children: (row.content || []).map((cell) => {
                      const children = exportNodes(cell.content || []);
                      return new TableCell({
                        children: children.length
                          ? children
                          : [new Paragraph("")],
                        columnSpan: cell.attrs?.colspan || 1,
                        rowSpan: cell.attrs?.rowspan || 1,
                        shading:
                          cell.type === "tableHeader"
                            ? { fill: "E2E8F0" }
                            : undefined,
                      });
                    }),
                  }),
              ),
            }),
          ];
        });
      }
      const children = exportNodes(nodes);
      const doc = new Document({
        numbering: {
          config: [
            {
              reference: "docufree-numbered",
              levels: Array.from({ length: 9 }, (_, level) => ({
                level,
                format: LevelFormat.DECIMAL,
                text: `%${level + 1}.`,
                alignment: AlignmentType.LEFT,
                style: {
                  paragraph: {
                    indent: { left: 720 * (level + 1), hanging: 360 },
                  },
                },
              })),
            },
          ],
        },
        sections: [
          {
            properties: {
              page: {
                size: {
                  width: Math.round(format.width * 20),
                  height: Math.round(format.height * 20),
                },
                margin: {
                  top: Math.round(format.marginY * 20),
                  bottom: Math.round(format.marginY * 20),
                  left: Math.round(format.marginX * 20),
                  right: Math.round(format.marginX * 20),
                },
              },
            },
            children: children.length ? children : [new Paragraph("")],
          },
        ],
      });
      saveBlob(await Packer.toBlob(doc), `${safeName(name)}.docx`);
      setFeedback("DOCX downloaded. Check the exported file before sharing.");
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : "Export failed.");
    } finally {
      setWorking(false);
    }
  }

  const commands = [
    {
      label: "Bold",
      Icon: Bold,
      action: () => editor?.chain().focus().toggleBold().run(),
      active: editor?.isActive("bold"),
    },
    {
      label: "Italic",
      Icon: Italic,
      action: () => editor?.chain().focus().toggleItalic().run(),
      active: editor?.isActive("italic"),
    },
    {
      label: "Underline",
      Icon: UnderlineIcon,
      action: () => editor?.chain().focus().toggleUnderline().run(),
      active: editor?.isActive("underline"),
    },
    {
      label: "Heading 1",
      Icon: Heading1,
      action: () => editor?.chain().focus().toggleHeading({ level: 1 }).run(),
      active: editor?.isActive("heading", { level: 1 }),
    },
    {
      label: "Heading 2",
      Icon: Heading2,
      action: () => editor?.chain().focus().toggleHeading({ level: 2 }).run(),
      active: editor?.isActive("heading", { level: 2 }),
    },
    {
      label: "Bullet list",
      Icon: List,
      action: () => editor?.chain().focus().toggleBulletList().run(),
      active: editor?.isActive("bulletList"),
    },
    {
      label: "Numbered list",
      Icon: ListOrdered,
      action: () => editor?.chain().focus().toggleOrderedList().run(),
      active: editor?.isActive("orderedList"),
    },
    {
      label: "Strikethrough",
      Icon: Strikethrough,
      action: () => editor?.chain().focus().toggleStrike().run(),
      active: editor?.isActive("strike"),
    },
    {
      label: "Align left",
      Icon: AlignLeft,
      action: () => editor?.chain().focus().setTextAlign("left").run(),
      active: editor?.isActive({ textAlign: "left" }),
    },
    {
      label: "Align center",
      Icon: AlignCenter,
      action: () => editor?.chain().focus().setTextAlign("center").run(),
      active: editor?.isActive({ textAlign: "center" }),
    },
    {
      label: "Align right",
      Icon: AlignRight,
      action: () => editor?.chain().focus().setTextAlign("right").run(),
      active: editor?.isActive({ textAlign: "right" }),
    },
    {
      label: "Justify",
      Icon: AlignJustify,
      action: () => editor?.chain().focus().setTextAlign("justify").run(),
      active: editor?.isActive({ textAlign: "justify" }),
    },
    {
      label: "Undo",
      Icon: Undo2,
      action: () => editor?.chain().focus().undo().run(),
      active: false,
    },
    {
      label: "Redo",
      Icon: Redo2,
      action: () => editor?.chain().focus().redo().run(),
      active: false,
    },
  ];

  const text = editor?.getText() || "";
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  const selectedSize = editor?.getAttributes("textStyle").fontSize || "11pt";
  const selectedFont = editor?.getAttributes("textStyle").fontFamily || "Arial";
  const selectedHeading =
    [1, 2, 3, 4, 5, 6].find((level) =>
      editor?.isActive("heading", { level }),
    ) || 0;
  const renderCommand = ({
    label,
    Icon,
    action,
    active,
  }: (typeof commands)[number]) => (
    <button
      type="button"
      key={label}
      onClick={action}
      aria-label={label}
      aria-pressed={Boolean(active)}
      title={label}
      className="editor-tool doc-tool"
      onMouseDown={(event) => event.preventDefault()}
      disabled={!editor || working}
    >
      <Icon size={17} />
    </button>
  );
  function printDocument() {
    const previous = document.title;
    document.title = safeName(name);
    window.print();
    document.title = previous;
  }
  return (
    <section
      className="word-workspace document-editor"
      style={pageStyle}
      onKeyDownCapture={(e) => {
        if (!(e.ctrlKey || e.metaKey) || working) return;
        const key = e.key.toLowerCase();
        if (key === "f" || key === "h") {
          e.preventDefault();
          setFindOpen(true);
        } else if (key === "s") {
          e.preventDefault();
          void download();
        } else if (key === "enter") {
          e.preventDefault();
          pageBreak();
        }
      }}
    >
      <style>{`@media print { @page { size: ${format.width}pt ${format.height}pt; margin: ${format.marginY}pt ${format.marginX}pt; } }`}</style>
      <div className="document-titlebar">
        {!hideOpen && (
          <label className="document-open cursor-pointer">
            <FileUp size={17} /> <span>Open DOCX</span>
            <input
              className="sr-only"
              type="file"
              aria-label="Open DOCX"
              disabled={working}
              accept=".docx"
              onChange={(event) => {
                void load(event.target.files?.[0]);
                event.target.value = "";
              }}
            />
          </label>
        )}
        <div className="document-name">
          <FileType size={19} />
          <input
            aria-label="File name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Untitled document"
          />
          <span className="doc-local-status">
            {working ? "Working…" : "Local document"}
          </span>
        </div>
        <div className="document-export">
          <button
            className="editor-tool"
            disabled={!editor || working}
            title="Download plain text"
            onClick={() =>
              saveBlob(
                new Blob([text], { type: "text/plain;charset=utf-8" }),
                `${safeName(name)}.txt`,
              )
            }
          >
            <FileText size={15} /> TXT
          </button>
          <button
            className={printOnly ? "button-primary" : "button-secondary"}
            disabled={!editor || working}
            onClick={printDocument}
          >
            <Printer size={16} /> Save as PDF / print
          </button>
          <button
            className={printOnly ? "button-secondary" : "button-primary"}
            onClick={() => void download()}
            disabled={!editor || working}
          >
            <Download size={16} /> Export DOCX
          </button>
        </div>
      </div>
      <div
        className="document-toolbar"
        role="toolbar"
        aria-label="Text formatting"
      >
        <div className="doc-tool-group">
          {commands
            .filter((c) => ["Undo", "Redo"].includes(c.label))
            .map(renderCommand)}
        </div>
        <div className="doc-tool-group doc-zoom-group">
          <button
            className="editor-tool doc-tool"
            title="Zoom out"
            aria-label="Zoom out"
            disabled={zoom <= 50}
            onClick={() => setZoom((z) => Math.max(50, z - 10))}
          >
            <Minus size={15} />
          </button>
          <select
            className="form-control"
            aria-label="Document zoom"
            value={zoom}
            onChange={(e) => setZoom(Number(e.target.value))}
          >
            {Array.from(new Set([50, 75, 100, 125, 150, 200, zoom]))
              .sort((a, b) => a - b)
              .map((value) => (
                <option value={value} key={value}>
                  {value}%
                </option>
              ))}
          </select>
          <button
            className="editor-tool doc-tool"
            title="Zoom in"
            aria-label="Zoom in"
            disabled={zoom >= 200}
            onClick={() => setZoom((z) => Math.min(200, z + 10))}
          >
            <Plus size={15} />
          </button>
        </div>
        <div className="doc-tool-group">
          <select
            className="form-control doc-style"
            aria-label="Paragraph style"
            value={selectedHeading}
            onChange={(e) => {
              const level = Number(e.target.value);
              if (!level) editor?.chain().focus().setParagraph().run();
              else
                editor
                  ?.chain()
                  .focus()
                  .setHeading({ level: level as 1 | 2 | 3 | 4 | 5 | 6 })
                  .run();
            }}
          >
            <option value={0}>Paragraph</option>
            {[1, 2, 3, 4, 5, 6].map((level) => (
              <option key={level} value={level}>
                Heading {level}
              </option>
            ))}
          </select>
          <select
            className="form-control"
            aria-label="Font family"
            value={selectedFont}
            onChange={(e) =>
              editor?.chain().focus().setFontFamily(e.target.value).run()
            }
          >
            {Array.from(
              new Set([
                "Arial",
                "Georgia",
                "Times New Roman",
                "Courier New",
                "Verdana",
                selectedFont,
              ]),
            ).map((font) => (
              <option key={font}>{font}</option>
            ))}
          </select>
          <select
            className="form-control"
            aria-label="Font size"
            value={selectedSize}
            onChange={(e) =>
              editor?.chain().focus().setFontSize(e.target.value).run()
            }
          >
            {Array.from(
              new Set([
                ...[8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 32, 36, 48].map(
                  (n) => `${n}pt`,
                ),
                selectedSize,
              ]),
            )
              .sort((a, b) => parseFloat(a) - parseFloat(b))
              .map((size) => (
                <option key={size} value={size}>
                  {size.replace("pt", " pt")}
                </option>
              ))}
          </select>
        </div>
        <div className="doc-tool-group">
          {commands
            .filter((c) =>
              ["Bold", "Italic", "Underline", "Strikethrough"].includes(
                c.label,
              ),
            )
            .map(renderCommand)}
          <label className="editor-tool doc-color" title="Text color">
            <span>A</span>
            <input
              aria-label="Text color"
              type="color"
              value={editor?.getAttributes("textStyle").color || "#111827"}
              onChange={(e) =>
                editor?.chain().focus().setColor(e.target.value).run()
              }
            />
          </label>
          <label className="editor-tool doc-color" title="Text highlight color">
            <span>▰</span>
            <input
              aria-label="Text highlight color"
              type="color"
              value={
                editor?.getAttributes("textStyle").backgroundColor || "#fef08a"
              }
              onChange={(e) =>
                editor?.chain().focus().setBackgroundColor(e.target.value).run()
              }
            />
          </label>
        </div>
        <div className="doc-tool-group">
          {commands
            .filter((c) =>
              [
                "Align left",
                "Align center",
                "Align right",
                "Justify",
                "Bullet list",
                "Numbered list",
              ].includes(c.label),
            )
            .map(renderCommand)}
        </div>
        <div className="doc-tool-group">
          <button
            className="editor-tool"
            onClick={() =>
              editor
                ?.chain()
                .focus()
                .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
                .run()
            }
          >
            <Table2 size={17} /> Table
          </button>
          <label className="editor-tool cursor-pointer">
            <ImagePlus size={17} /> Image
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              aria-label="Insert image"
              className="sr-only"
              onChange={(e) => {
                void addImage(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </label>
        </div>
        {editor?.isActive("table") && (
          <>
            <button
              className="editor-tool"
              onClick={() => editor.chain().focus().addRowAfter().run()}
            >
              Add row
            </button>
            <button
              className="editor-tool"
              onClick={() => editor.chain().focus().addColumnAfter().run()}
            >
              Add column
            </button>
            <button
              className="editor-tool"
              onClick={() => editor.chain().focus().deleteRow().run()}
            >
              Delete row
            </button>
            <button
              className="editor-tool"
              onClick={() => editor.chain().focus().deleteColumn().run()}
            >
              Delete column
            </button>
            <button
              className="editor-tool"
              onClick={() => editor.chain().focus().deleteTable().run()}
            >
              Delete table
            </button>
          </>
        )}
      </div>
      <div className="editor-bar print-hide">
        <button
          className="editor-tool"
          aria-expanded={findOpen}
          onClick={() => setFindOpen((v) => !v)}
        >
          Find &amp; replace
        </button>
        <button
          className="editor-tool"
          aria-expanded={setupOpen}
          onClick={() => setSetupOpen((v) => !v)}
        >
          Page setup
        </button>
        <button
          className="editor-tool"
          onMouseDown={(event) => event.preventDefault()}
          onClick={pageBreak}
          disabled={!editor}
          title="Ctrl+Enter"
        >
          Page break
        </button>
        <RecoveryControls control={recovery} />
      </div>
      {findOpen && (
        <div
          className="editor-bar print-hide"
          aria-label="Find and replace controls"
        >
          <input
            className="form-control"
            aria-label="Find text"
            placeholder="Find text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setMatchIndex(-1);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") findNext();
            }}
          />
          <input
            className="form-control"
            aria-label="Replace with"
            placeholder="Replace with"
            value={replacement}
            onChange={(e) => setReplacement(e.target.value)}
          />
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={matchCase}
              onChange={(e) => {
                setMatchCase(e.target.checked);
                setMatchIndex(-1);
              }}
            />{" "}
            Match case
          </label>
          <span className="text-sm" aria-live="polite">
            {matches.length} matches
          </span>
          <button
            className="editor-tool"
            onClick={findNext}
            disabled={!matches.length}
          >
            Find next
          </button>
          <button
            className="editor-tool"
            onClick={() => replace(false)}
            disabled={!matches.length}
          >
            Replace
          </button>
          <button
            className="editor-tool"
            onClick={() => replace(true)}
            disabled={!matches.length}
          >
            Replace all
          </button>
        </div>
      )}
      {setupOpen && (
        <div className="editor-bar print-hide" aria-label="Page settings">
          <label className="text-sm">
            Paper size{" "}
            <select
              aria-label="Paper size"
              className="form-control"
              value={
                [595.28, 612].includes(Math.min(format.width, format.height))
                  ? Math.max(format.width, format.height) === 1008
                    ? "legal"
                    : Math.max(format.width, format.height) === 792
                      ? "letter"
                      : Math.max(format.width, format.height) === 841.89
                        ? "a4"
                        : "custom"
                  : "custom"
              }
              onChange={(e) => {
                const size = (
                  {
                    a4: [595.28, 841.89],
                    letter: [612, 792],
                    legal: [612, 1008],
                  } as Record<string, number[]>
                )[e.target.value];
                if (size)
                  setFormat((f) => ({
                    ...f,
                    width: f.width > f.height ? size[1] : size[0],
                    height: f.width > f.height ? size[0] : size[1],
                  }));
              }}
            >
              <option value="custom">Imported/custom</option>
              <option value="a4">A4</option>
              <option value="letter">Letter</option>
              <option value="legal">Legal</option>
            </select>
          </label>
          <label className="text-sm">
            Orientation{" "}
            <select
              aria-label="Orientation"
              className="form-control"
              value={format.width > format.height ? "landscape" : "portrait"}
              onChange={(e) =>
                setFormat((f) => ({
                  ...f,
                  width:
                    e.target.value === "landscape"
                      ? Math.max(f.width, f.height)
                      : Math.min(f.width, f.height),
                  height:
                    e.target.value === "landscape"
                      ? Math.min(f.width, f.height)
                      : Math.max(f.width, f.height),
                }))
              }
            >
              <option value="portrait">Portrait</option>
              <option value="landscape">Landscape</option>
            </select>
          </label>
          {(["marginX", "marginY"] as const).map((key) => (
            <label key={key} className="text-sm">
              {key === "marginX"
                ? "Side margins (pt)"
                : "Top/bottom margins (pt)"}{" "}
              <input
                aria-label={
                  key === "marginX" ? "Side margins" : "Top/bottom margins"
                }
                type="number"
                min={18}
                max={144}
                className="form-control w-24"
                value={format[key]}
                onChange={(e) =>
                  setFormat((f) => ({
                    ...f,
                    [key]: Math.max(
                      18,
                      Math.min(144, Number(e.target.value) || 18),
                    ),
                  }))
                }
              />
            </label>
          ))}
          <span className="text-xs">
            Page breaks and natural pagination are applied when printing or
            exporting.
          </span>
        </div>
      )}
      <div className="word-surface document-canvas">
        <div className="document-paper-stage">
          <EditorContent editor={editor} />
        </div>
      </div>
      <div className="document-statusbar">
        <span>{words} words</span>
        <span>{text.length} characters</span>
        <span className="doc-status-message" role="status">
          {feedback ||
            (initialDocument
              ? "Editable PDF copy · export to save"
              : "Changes remain in this tab · export to save")}
        </span>
        <span>{zoom}%</span>
      </div>
    </section>
  );
}
