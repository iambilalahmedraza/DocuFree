"use client";

import { useState } from "react";
import { Download, FileUp, Plus } from "lucide-react";
import { readSpreadsheet, writeXlsx, type Matrix } from "@/lib/spreadsheet";
import { saveBlob } from "@/lib/download";

function column(index: number): string { return String.fromCharCode(65 + index); }

export default function SheetEditor() {
  const [rows, setRows] = useState<Matrix>(Array.from({ length: 15 }, () => Array.from({ length: 8 }, () => "")));
  const [name, setName] = useState("spreadsheet");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const columns = Math.max(8, Math.min(20, ...rows.map((row) => row.length)));

  function setCell(r: number, c: number, value: string) {
    setRows((old) => old.map((row, index) => {
      if (index !== r) return row;
      const next = [...row]; next[c] = value; return next;
    }));
  }
  async function open(file?: File) {
    if (!file) return;
    setBusy(true); setStatus("");
    try {
      const data = await readSpreadsheet(file);
      setRows(data.length ? data : [[""]]);
      setName(file.name.replace(/\.[^.]+$/, ""));
      setStatus("Imported first sheet as values. Other sheets, styling, and formulas will not be retained.");
    } catch (err) { setStatus(err instanceof Error ? err.message : "Import failed."); }
    finally { setBusy(false); }
  }
  async function exportFile() {
    setBusy(true); setStatus("");
    try { saveBlob(await writeXlsx(rows), `${name.replace(/[^\w-]/g, "-") || "spreadsheet"}.xlsx`); setStatus("Basic XLSX downloaded."); }
    catch (err) { setStatus(err instanceof Error ? err.message : "Export failed."); }
    finally { setBusy(false); }
  }
  return (
    <section className="workspace-panel overflow-hidden">
      <div className="flex flex-wrap justify-between gap-3 border-b border-white/10 p-4">
        <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-white/15 px-3 py-2 text-sm hover:bg-white/5"><FileUp size={16}/> Import CSV/XLSX<input className="sr-only" type="file" accept=".csv,.xlsx" onChange={(event) => { void open(event.target.files?.[0]); event.target.value = ""; }}/></label>
        <div className="flex items-center gap-2"><input className="form-control w-36" aria-label="Spreadsheet filename" value={name} onChange={(event) => setName(event.target.value)}/><button onClick={() => void exportFile()} disabled={busy} className="button-primary"><Download size={16}/> Export XLSX</button></div>
      </div>
      <div className="max-h-[560px] overflow-auto">
        <table className="w-full border-collapse text-xs"><thead className="sticky top-0 z-10 bg-[#242429]"><tr><th className="sheet-head w-12">#</th>{Array.from({ length: columns }, (_, c) => <th className="sheet-head" key={c}>{column(c)}</th>)}</tr></thead><tbody>{rows.map((row, r) => <tr key={r}><th className="sheet-head">{r + 1}</th>{Array.from({ length: columns }, (_, c) => <td key={c} className="border border-white/10 p-0"><input aria-label={`Cell ${column(c)}${r + 1}`} className="w-32 min-w-24 bg-transparent px-2 py-2 text-zinc-200 outline-none focus:bg-emerald-400/10" value={row[c] || ""} onChange={(event) => setCell(r, c, event.target.value)}/></td>)}</tr>)}</tbody></table>
      </div>
      <div className="flex items-center justify-between gap-3 border-t border-white/10 p-4"><button className="button-secondary" disabled={rows.length >= 500} onClick={() => setRows((old) => [...old, Array.from({ length: columns }, () => "")])}><Plus size={16}/> Add row</button><span className="text-xs text-zinc-500">Up to 500 rows and 50 columns imported; 20 columns visible for editing.</span></div>
      {status && <p role="status" className="px-4 pb-3 text-sm text-amber-300">{status}</p>}
      <p className="border-t border-white/10 px-4 py-3 text-xs text-zinc-500">This is a simple values-only editor. It does not calculate formulas or preserve existing Excel formatting, charts, macros, or multiple sheets.</p>
    </section>
  );
}
