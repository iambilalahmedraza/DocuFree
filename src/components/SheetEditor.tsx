"use client";

import { useMemo, useRef, useState } from "react";
import { Download, FileUp, Plus, Undo2, Redo2 } from "lucide-react";
import {
  readWorkbook,
  safeCsvValue,
  safeSpreadsheetFormula,
  writeWorkbook,
  type Matrix,
  type WorkbookSheet,
} from "@/lib/spreadsheet";
import { calculateSheet, columnLabel } from "@/lib/sheet-formulas";
import { saveBlob, safeName } from "@/lib/download";

const blank = (rows = 20, cols = 10): Matrix =>
  Array.from({ length: rows }, () => Array.from({ length: cols }, () => ""));
export default function SheetEditor() {
  const [sheets, setSheets] = useState<WorkbookSheet[]>(() => [
    { name: "Sheet 1", rows: blank() },
  ]);
  const [activeSheet, setActiveSheet] = useState(0);
  const rows = sheets[activeSheet].rows;
  const setRows = (next: Matrix) =>
    setSheets((old) =>
      old.map((sheet, i) =>
        i === activeSheet ? { ...sheet, rows: next } : sheet,
      ),
    );
  const [past, setPast] = useState<Matrix[]>([]);
  const [future, setFuture] = useState<Matrix[]>([]);
  const [name, setName] = useState("spreadsheet");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [selected, setSelected] = useState({ r: 0, c: 0 });
  const [edit, setEdit] = useState<{
    r: number;
    c: number;
    value: string;
  } | null>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const columns = Math.max(10, ...rows.map((row) => row.length));
  const display = useMemo(() => calculateSheet(rows), [rows]);
  const current = rows[selected.r]?.[selected.c] || "";
  function commit(next: Matrix) {
    setPast((p) => [...p.slice(-39), rows]);
    setFuture([]);
    setRows(next);
  }
  function write(r: number, c: number, value: string) {
    if ((rows[r]?.[c] || "") === value) return;
    const next = rows.map((row) => [...row]);
    while (next.length <= r) next.push([]);
    next[r][c] = value;
    commit(next);
  }
  function finish() {
    setEdit(null);
  }
  function focus(r: number, c: number) {
    const next = {
      r: Math.max(0, Math.min(rows.length - 1, r)),
      c: Math.max(0, Math.min(columns - 1, c)),
    };
    setSelected(next);
    gridRef.current
      ?.querySelector<HTMLInputElement>(`[data-cell="${next.r}:${next.c}"]`)
      ?.focus();
  }
  async function open(file?: File) {
    if (!file || busy) return;
    if (
      sheets.some((sheet) => sheet.rows.some((row) => row.some(Boolean))) &&
      !window.confirm("Replace the current spreadsheet?")
    )
      return;
    setBusy(true);
    setStatus("");
    try {
      const data = await readWorkbook(file);
      const next = data.map((sheet) => {
        const rows = [...sheet.rows];
        while (rows.length < 20) rows.push([]);
        return { ...sheet, rows };
      });
      setSheets(next);
      setActiveSheet(0);
      setPast([]);
      setFuture([]);
      setSelected({ r: 0, c: 0 });
      setEdit(null);
      setName(safeName(file.name));
      setStatus(
        "Workbook imported. Values and ordinary formulas are editable; formatting and special objects are not retained.",
      );
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "Import failed.");
    } finally {
      setBusy(false);
    }
  }
  async function exportFile(csv = false) {
    setBusy(true);
    setStatus("");
    try {
      const data = edit
        ? rows.map((row, r) =>
            r === edit.r
              ? Object.assign([...row], { [edit.c]: edit.value })
              : row,
          )
        : rows;
      if (csv) {
        const calculated = calculateSheet(data);
        const content = data
          .map((row, r) =>
            row
              .map(
                (value, c) =>
                  `"${safeCsvValue(value?.startsWith("=") && safeSpreadsheetFormula(value) ? calculated[r]?.[c] || "" : value || "").replace(/"/g, '""')}"`,
              )
              .join(","),
          )
          .join("\r\n");
        saveBlob(
          new Blob([content], { type: "text/csv;charset=utf-8" }),
          `${safeName(name)}.csv`,
        );
      } else
        saveBlob(
          await writeWorkbook(
            sheets.map((sheet, i) =>
              i === activeSheet ? { ...sheet, rows: data } : sheet,
            ),
          ),
          `${safeName(name)}.xlsx`,
        );
      const unsupported =
        !csv &&
        sheets.some((sheet) =>
          sheet.rows.some((row) =>
            row.some(
              (value) =>
                value?.startsWith("=") && !safeSpreadsheetFormula(value),
            ),
          ),
        );
      setStatus(
        csv
          ? "CSV downloaded. Formula results exported; potentially active text escaped."
          : unsupported
            ? "XLSX downloaded. Unsupported formulas were exported as text for safety."
            : "XLSX downloaded.",
      );
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "Export failed.");
    } finally {
      setBusy(false);
    }
  }
  function switchSheet(index: number) {
    setActiveSheet(index);
    setSelected({ r: 0, c: 0 });
    setEdit(null);
    setPast([]);
    setFuture([]);
  }
  function addSheet() {
    if (busy || sheets.length >= 20) return;
    let n = sheets.length + 1;
    while (sheets.some((s) => s.name === `Sheet ${n}`)) n++;
    setSheets((old) => [...old, { name: `Sheet ${n}`, rows: blank() }]);
    switchSheet(sheets.length);
  }
  function paste(text: string, r: number, c: number) {
    const data = text
      .replace(/\r\n/g, "\n")
      .split("\n")
      .map((line) => line.split("\t"));
    if (r + data.length > 500 || data.some((row) => c + row.length > 50)) {
      setStatus("Paste exceeds the 500-row / 50-column limit.");
      return;
    }
    const next = rows.map((row) => [...row]);
    while (next.length < r + data.length) next.push([]);
    data.forEach((row, i) =>
      row.forEach((v, j) => {
        next[r + i][c + j] = v;
      }),
    );
    commit(next);
    setEdit(null);
  }
  return (
    <section className="workspace-panel overflow-hidden">
      <div className="editor-bar">
        <label className="button-secondary cursor-pointer">
          <FileUp size={16} /> Open CSV/XLSX
          <input
            className="sr-only"
            type="file"
            accept=".csv,.xlsx"
            aria-label="Open CSV/XLSX"
            disabled={busy}
            onChange={(e) => {
              void open(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </label>
        <input
          className="form-control w-40"
          aria-label="Spreadsheet filename"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <div className="ml-auto flex flex-wrap gap-2">
          <button
            className="button-secondary"
            disabled={busy}
            onClick={() => void exportFile(true)}
          >
            Export CSV
          </button>
          <button
            className="button-primary"
            disabled={busy}
            onClick={() => void exportFile()}
          >
            <Download size={16} /> Export XLSX
          </button>
        </div>
      </div>
      <div className="editor-bar">
        <button
          className="editor-tool"
          aria-label="Undo"
          disabled={busy || !past.length}
          onClick={() => {
            setFuture((f) => [rows, ...f]);
            setRows(past[past.length - 1]);
            setPast((p) => p.slice(0, -1));
            setEdit(null);
          }}
        >
          <Undo2 size={17} />
        </button>
        <button
          className="editor-tool"
          aria-label="Redo"
          disabled={busy || !future.length}
          onClick={() => {
            setPast((p) => [...p, rows]);
            setRows(future[0]);
            setFuture((f) => f.slice(1));
            setEdit(null);
          }}
        >
          <Redo2 size={17} />
        </button>
        <button
          className="editor-tool"
          disabled={busy || rows.length >= 500}
          onClick={() => commit([...rows, Array(columns).fill("")])}
        >
          <Plus size={15} /> Row
        </button>
        <button
          className="editor-tool"
          disabled={busy || columns >= 50}
          onClick={() =>
            commit(
              rows.map((row) => {
                const next = Array.from(
                  { length: columns + 1 },
                  (_, c) => row[c] || "",
                );
                return next;
              }),
            )
          }
        >
          <Plus size={15} /> Column
        </button>
        <button
          className="editor-tool"
          disabled={busy}
          onClick={() => write(selected.r, selected.c, "")}
        >
          Clear cell
        </button>
      </div>
      <div className="editor-bar">
        <span className="min-w-12 rounded border border-white/10 px-3 py-2 text-center text-xs font-semibold">
          {columnLabel(selected.c)}
          {selected.r + 1}
        </span>
        <span className="font-serif text-xl italic text-zinc-400">ƒx</span>
        <input
          aria-label="Formula bar"
          disabled={busy}
          className="form-control min-w-0 flex-1"
          key={`${selected.r}:${selected.c}:${current}`}
          defaultValue={current}
          onBlur={(e) => write(selected.r, selected.c, e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
          }}
          placeholder="Enter a value or formula, e.g. =SUM(A1:A5)"
        />
      </div>
      <div
        ref={gridRef}
        className="sheet-grid max-h-[65vh] min-h-[420px] overflow-auto"
      >
        <table className="w-max min-w-full border-collapse text-xs">
          <thead className="sticky top-0 z-10">
            <tr>
              <th className="sheet-head sticky left-0 z-20">#</th>
              {Array.from({ length: columns }, (_, c) => (
                <th className="sheet-head" key={c}>
                  {columnLabel(c)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, r) => (
              <tr key={r}>
                <th className="sheet-head sticky left-0">{r + 1}</th>
                {Array.from({ length: columns }, (_, c) => {
                  const editing = edit?.r === r && edit.c === c;
                  return (
                    <td className="sheet-cell" key={c}>
                      <input
                        data-cell={`${r}:${c}`}
                        disabled={busy}
                        aria-label={`Cell ${columnLabel(c)}${r + 1}`}
                        value={
                          editing ? edit.value : display[r]?.[c] || row[c] || ""
                        }
                        onFocus={() => {
                          setSelected({ r, c });
                          setEdit({ r, c, value: row[c] || "" });
                        }}
                        onChange={(e) => {
                          // Commit immediately: switching sheets or exporting must not depend on blur.
                          const value = e.target.value;
                          write(r, c, value);
                          setEdit({ r, c, value });
                        }}
                        onBlur={finish}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === "Tab") {
                            // Allow the normal Tab exit at the grid boundary.
                            if (
                              e.key === "Tab" &&
                              ((r === 0 && c === 0 && e.shiftKey) ||
                                (r === rows.length - 1 &&
                                  c === columns - 1 &&
                                  !e.shiftKey))
                            )
                              return;
                            e.preventDefault();
                            finish();
                            if (
                              e.key === "Tab" &&
                              ((c === 0 && e.shiftKey) ||
                                (c === columns - 1 && !e.shiftKey))
                            ) {
                              focus(
                                r + (e.shiftKey ? -1 : 1),
                                e.shiftKey ? columns - 1 : 0,
                              );
                              return;
                            }
                            focus(
                              r +
                                (e.key === "Enter" ? (e.shiftKey ? -1 : 1) : 0),
                              c + (e.key === "Tab" ? (e.shiftKey ? -1 : 1) : 0),
                            );
                          }
                          if (e.key === "Escape") {
                            setEdit(null);
                          }
                        }}
                        onPaste={(e) => {
                          const text = e.clipboardData.getData("text/plain");
                          if (/[\t\n]/.test(text)) {
                            e.preventDefault();
                            paste(text, r, c);
                          }
                        }}
                      />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="editor-bar" role="tablist" aria-label="Worksheets">
        {sheets.map((sheet, i) => (
          <button
            role="tab"
            className="editor-tool"
            aria-selected={i === activeSheet}
            key={i}
            disabled={busy}
            onClick={() => switchSheet(i)}
          >
            {sheet.name}
          </button>
        ))}
        <button
          className="editor-tool"
          aria-label="Add worksheet"
          disabled={busy || sheets.length >= 20}
          onClick={addSheet}
        >
          <Plus size={16} />
        </button>
        <span className="ml-auto text-xs text-zinc-400">
          {rows.length} rows · {columns} columns
        </span>
      </div>
      {status && (
        <p role="status" className="px-4 py-3 text-sm">
          {status}
        </p>
      )}
      <p className="px-4 py-3 text-xs text-zinc-400">
        Supports basic arithmetic, cell references and SUM, AVERAGE, MIN, MAX,
        COUNT. Unsupported formula syntax is exported as text for safety. CSV
        exports calculated values and escapes formula-like text. Up to 20
        sheets; CSV exports the active sheet. Cross-sheet calculation, styles,
        charts and macros are not supported.
      </p>
    </section>
  );
}
