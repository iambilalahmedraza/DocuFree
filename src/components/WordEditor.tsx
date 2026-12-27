"use client";

import { useState } from "react";
import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import TextAlign from "@tiptap/extension-text-align";
import { Download, FileUp, Bold, Italic, Underline as UnderlineIcon, List, ListOrdered, Heading1, Heading2, Undo2, Redo2 } from "lucide-react";
import { saveBlob, safeName } from "@/lib/download";

type RichNode = { type?: string; text?: string; attrs?: { level?: number }; marks?: { type: string }[]; content?: RichNode[] };

function linesFrom(node: RichNode): RichNode[] {
  if (["paragraph", "heading", "bulletList", "orderedList", "listItem", "blockquote", "codeBlock"].includes(node.type || "")) {
    if (node.type === "paragraph" || node.type === "heading" || node.type === "codeBlock") return [node];
    return (node.content || []).flatMap(linesFrom);
  }
  return [];
}

export default function WordEditor() {
  const [name, setName] = useState("document");
  const [working, setWorking] = useState(false);
  const [feedback, setFeedback] = useState("");
  const editor = useEditor({
    immediatelyRender: false,
    shouldRerenderOnTransaction: true,
    extensions: [StarterKit, TextAlign.configure({ types: ["heading", "paragraph"] })],
    content: "<h1>Untitled document</h1><p>Start writing here, or open a DOCX to edit its text.</p>",
    editorProps: { attributes: { class: "word-paper min-h-[520px] outline-none" } },
  });

  async function load(file?: File) {
    if (!file || !editor) return;
    setWorking(true); setFeedback("");
    try {
      const mammoth = await import("mammoth");
      const converted = await mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() });
      editor.commands.setContent(converted.value);
      setName(safeName(file.name));
      setFeedback("DOCX imported. Check formatting before exporting; complex layout may change.");
    } catch (error) { setFeedback(error instanceof Error ? error.message : "Could not import DOCX."); }
    finally { setWorking(false); }
  }

  async function download() {
    if (!editor) return;
    setWorking(true); setFeedback("");
    try {
      const { Document, Packer, Paragraph, TextRun, HeadingLevel } = await import("docx");
      const blocks = ((editor.getJSON().content || []) as RichNode[]).flatMap(linesFrom);
      const children = blocks.map((block) => {
        const runs = (block.content || []).map((part) => new TextRun({
          text: part.text || "",
          bold: part.marks?.some((m) => m.type === "bold"),
          italics: part.marks?.some((m) => m.type === "italic"),
          underline: part.marks?.some((m) => m.type === "underline") ? {} : undefined,
          strike: part.marks?.some((m) => m.type === "strike"),
        }));
        const heading = block.type === "heading"
          ? block.attrs?.level === 1 ? HeadingLevel.HEADING_1 : block.attrs?.level === 2 ? HeadingLevel.HEADING_2 : HeadingLevel.HEADING_3
          : undefined;
        return new Paragraph({ children: runs.length ? runs : [new TextRun("")], heading });
      });
      const doc = new Document({ sections: [{ children: children.length ? children : [new Paragraph("")] }] });
      saveBlob(await Packer.toBlob(doc), `${safeName(name)}.docx`);
      setFeedback("DOCX downloaded. Check the exported file before sharing.");
    } catch (error) { setFeedback(error instanceof Error ? error.message : "Export failed."); }
    finally { setWorking(false); }
  }

  const commands = [
    { label: "Bold", Icon: Bold, action: () => editor?.chain().focus().toggleBold().run(), active: editor?.isActive("bold") },
    { label: "Italic", Icon: Italic, action: () => editor?.chain().focus().toggleItalic().run(), active: editor?.isActive("italic") },
    { label: "Underline", Icon: UnderlineIcon, action: () => editor?.chain().focus().toggleUnderline().run(), active: editor?.isActive("underline") },
    { label: "Heading 1", Icon: Heading1, action: () => editor?.chain().focus().toggleHeading({ level: 1 }).run(), active: editor?.isActive("heading", { level: 1 }) },
    { label: "Heading 2", Icon: Heading2, action: () => editor?.chain().focus().toggleHeading({ level: 2 }).run(), active: editor?.isActive("heading", { level: 2 }) },
    { label: "Bullet list", Icon: List, action: () => editor?.chain().focus().toggleBulletList().run(), active: editor?.isActive("bulletList") },
    { label: "Numbered list", Icon: ListOrdered, action: () => editor?.chain().focus().toggleOrderedList().run(), active: editor?.isActive("orderedList") },
    { label: "Undo", Icon: Undo2, action: () => editor?.chain().focus().undo().run(), active: false },
    { label: "Redo", Icon: Redo2, action: () => editor?.chain().focus().redo().run(), active: false },
  ];

  return (
    <section className="workspace-panel overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 p-4">
        <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-white/15 px-3 py-2 text-sm hover:bg-white/5">
          <FileUp size={16} /> Open DOCX
          <input className="sr-only" type="file" accept=".docx" onChange={(event) => { void load(event.target.files?.[0]); event.target.value = ""; }} />
        </label>
        <div className="flex items-center gap-2">
          <input aria-label="File name" className="form-control w-40" value={name} onChange={(event) => setName(event.target.value)} />
          <button className="button-primary" onClick={() => void download()} disabled={!editor || working}><Download size={16} /> Export DOCX</button>
        </div>
      </div>
      <div className="flex flex-wrap gap-1 border-b border-white/10 p-3" role="toolbar" aria-label="Text formatting">
        {commands.map(({ label, Icon, action, active }) => <button type="button" key={label} onClick={action} aria-label={label} aria-pressed={Boolean(active)} title={label} className={`rounded-lg p-2 ${active ? "bg-emerald-400/20 text-emerald-300" : "text-zinc-300 hover:bg-white/10"}`}><Icon size={17}/></button>)}
      </div>
      <div className="word-surface p-4 sm:p-8"><EditorContent editor={editor} /></div>
      {feedback && <p role="status" className="px-4 pb-4 text-sm text-amber-300">{feedback}</p>}
      <p className="border-t border-white/10 px-4 py-3 text-xs text-zinc-500">Changes are held in this tab only. Export your DOCX before closing it. Complex DOCX formatting and embedded objects may not survive round-trip conversion.</p>
    </section>
  );
}
