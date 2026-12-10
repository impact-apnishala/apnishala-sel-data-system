"use client";

import { ChangeEvent, useRef, useState } from "react";
import { getSupabaseClient } from "@/lib/supabase";

type ImportRow = { school_partner: string; academic_year: string; group_name: string };
type ImportIssue = { row: number; school_partner: string; academic_year: string; group_name: string; errors: string[] };
type Preview = { valid: boolean; summary: { total_rows: number; valid_rows: number; error_rows: number }; errors: ImportIssue[] };

function parseCsv(text: string) {
  const matrix: string[][] = []; let row: string[] = []; let cell = ""; let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i]; const next = text[i + 1];
    if (char === '"' && quoted && next === '"') { cell += '"'; i += 1; }
    else if (char === '"') quoted = !quoted;
    else if (char === "," && !quoted) { row.push(cell.trim()); cell = ""; }
    else if ((char === "\n" || char === "\r") && !quoted) { if (char === "\r" && next === "\n") i += 1; row.push(cell.trim()); if (row.some(Boolean)) matrix.push(row); row = []; cell = ""; }
    else cell += char;
  }
  row.push(cell.trim()); if (row.some(Boolean)) matrix.push(row); return matrix;
}

function downloadTemplate() {
  const csv = ["school_partner,academic_year,group_name", 'Guru Nanak High School,2025-26,01-A0', 'Guru Nanak High School,2025-26,01-A1'].join("\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" })); const link = document.createElement("a");
  link.href = url; link.download = "apni-shala-grade-group-import-template.csv"; link.click(); URL.revokeObjectURL(url);
}

export function GroupCsvImport({ onImported }: { onImported: () => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false); const [rows, setRows] = useState<ImportRow[]>([]); const [fileName, setFileName] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null); const [notice, setNotice] = useState(""); const [busy, setBusy] = useState<"" | "validating" | "importing">("");

  async function selectFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]; if (!file) return;
    const matrix = parseCsv((await file.text()).replace(/^\uFEFF/, "")); const headers = (matrix.shift() ?? []).map((value) => value.trim().toLowerCase());
    const required = ["school_partner", "academic_year", "group_name"]; const missing = required.filter((header) => !headers.includes(header));
    if (missing.length) { setRows([]); setPreview(null); setNotice(`Missing columns: ${missing.join(", ")}. Keep the template headers unchanged.`); return; }
    const parsed = matrix.map((cells) => Object.fromEntries(headers.map((header, index) => [header, cells[index] ?? ""])) as ImportRow);
    if (!parsed.length) { setRows([]); setPreview(null); setNotice("This CSV contains no group rows."); return; }
    if (parsed.length > 1000) { setRows([]); setPreview(null); setNotice("Import no more than 1,000 groups at a time."); return; }
    setRows(parsed); setFileName(file.name); setPreview(null); setNotice(`${parsed.length} group row${parsed.length === 1 ? "" : "s"} ready to validate.`);
  }

  async function validate() {
    const supabase = getSupabaseClient(); if (!supabase) { setNotice("Database connection is not configured."); return; }
    setBusy("validating"); const { data, error } = await supabase.rpc("validate_group_csv_import", { p_rows: rows }); setBusy("");
    if (error) { setNotice(`Could not validate this CSV: ${error.message}`); return; }
    const result = data as Preview; setPreview(result);
    setNotice(result.valid ? `${result.summary.valid_rows} groups are valid and ready to add.` : `${result.summary.error_rows} row${result.summary.error_rows === 1 ? " has" : "s have"} errors. Fix them in the CSV and validate again.`);
  }

  async function importGroups() {
    const supabase = getSupabaseClient(); if (!supabase || !preview?.valid) return;
    if (!window.confirm(`Add ${preview.summary.valid_rows} groups to their selected schools and academic years?`)) return;
    setBusy("importing"); const { data, error } = await supabase.rpc("import_group_csv_import", { p_rows: rows }); setBusy("");
    if (error) { setNotice(`Could not import groups: ${error.message}`); return; }
    const imported = (data as { imported_rows?: number })?.imported_rows ?? rows.length;
    setNotice(`${imported} groups added successfully. You can assign facilitators and session details from the group table.`);
    setRows([]); setPreview(null); setFileName(""); if (inputRef.current) inputRef.current.value = ""; onImported();
  }

  return <>
    <button className="secondary-button" type="button" onClick={() => { setOpen(true); setNotice(""); }}>Bulk import groups</button>
    {open && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) setOpen(false); }}>
      <section className="modal group-import-modal" role="dialog" aria-modal="true" aria-labelledby="group-import-title">
        <div className="modal-heading"><div><h2 id="group-import-title">Bulk import grade-groups</h2><p>Import groups for multiple schools and academic years in one CSV.</p></div><button className="icon-button" type="button" aria-label="Close" disabled={!!busy} onClick={() => setOpen(false)}>×</button></div>
        <div className="import-rules"><strong>Required columns</strong><span><code>school_partner</code>, <code>academic_year</code>, <code>group_name</code>. Use the exact school name and academic-year label already set up in the system. Group names such as <code>01-A0</code> supply both grade and division. Schools must be active for that academic year.</span></div>
        <div className="import-actions"><button className="secondary-button" type="button" onClick={downloadTemplate}>Download CSV template</button><label className="file-picker">Choose CSV<input ref={inputRef} type="file" accept=".csv,text/csv" onChange={(event) => void selectFile(event)} /></label></div>
        {fileName && <p className="selected-file"><strong>Selected:</strong> {fileName} · {rows.length} rows</p>}
        {rows.length > 0 && <button className="primary-button" type="button" disabled={!!busy} onClick={() => void validate()}>{busy === "validating" ? "Checking rows…" : "Validate CSV"}</button>}
        {preview && <p className={`group-import-summary ${preview.valid ? "success" : "has-errors"}`}>{preview.summary.valid_rows} valid · {preview.summary.error_rows} with errors · {preview.summary.total_rows} total</p>}
        {notice && <div className="manager-notice" role="status">{notice}</div>}
        {preview && !preview.valid && <div className="import-errors"><h3>Rows to fix</h3><div className="import-error-head"><span>Row</span><span>School and group</span><span>Issues</span></div>{preview.errors.slice(0, 100).map((issue) => <div className="import-error-row" key={`${issue.row}-${issue.group_name}`}><span>{issue.row}</span><span>{issue.school_partner || "School missing"}<br />{issue.academic_year} · {issue.group_name}</span><span>{issue.errors.join(" ")}</span></div>)}{preview.errors.length > 100 && <p>Showing the first 100 errors.</p>}</div>}
        <div className="modal-footer"><button className="secondary-button" type="button" disabled={!!busy} onClick={() => setOpen(false)}>Close</button>{preview?.valid && <button className="primary-button" type="button" disabled={!!busy} onClick={() => void importGroups()}>{busy === "importing" ? "Adding groups…" : `Add ${preview.summary.valid_rows} groups`}</button>}</div>
      </section>
    </div>}
  </>;
}
