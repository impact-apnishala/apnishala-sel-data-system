"use client";

import { ChangeEvent, useRef, useState } from "react";
import Link from "next/link";
import { getSupabaseClient } from "@/lib/supabase";

const requiredColumns = ["student_uid", "student_name", "gender", "school_partner_code", "grade", "division", "group_name", "programme_group_name", "academic_year", "joining_date", "leaving_date", "enrolment_status"];
type ImportRow = Record<string, string>;
type ImportError = { row: number; student_uid: string; student_name: string; errors: string[] };
type Preview = { valid: boolean; summary: { total_rows: number; valid_rows: number; error_rows: number }; errors: ImportError[] };

function parseCsv(text: string) {
  const matrix: string[][] = []; let row: string[] = []; let cell = ""; let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index]; const next = text[index + 1];
    if (character === '"' && quoted && next === '"') { cell += '"'; index += 1; }
    else if (character === '"') quoted = !quoted;
    else if (character === "," && !quoted) { row.push(cell.trim()); cell = ""; }
    else if ((character === "\n" || character === "\r") && !quoted) { if (character === "\r" && next === "\n") index += 1; row.push(cell.trim()); if (row.some(Boolean)) matrix.push(row); row = []; cell = ""; }
    else cell += character;
  }
  row.push(cell.trim()); if (row.some(Boolean)) matrix.push(row); return matrix;
}

// A group is structurally defined by Grade + Division. Canonicalise its display
// value before validation so spreadsheet variations such as "9 - b1" resolve
// to the configured "09-B1" group.
function normalisePlacement(row: ImportRow): ImportRow {
  const grade = Number(row.grade?.trim());
  const division = (row.division ?? "").trim().toUpperCase().replace(/\s+/g, "");
  if (!Number.isInteger(grade) || grade < 1 || grade > 10 || !division) return row;
  return { ...row, grade: String(grade), division, group_name: `${String(grade).padStart(2, "0")}-${division}` };
}

function downloadTemplate() {
  const text = [requiredColumns.join(","), "GMM-03-2026-001,Shlok Masurkar,Male,GMM,03,A0,03-A0,03-A0,2026-27,2026-06-01,,Active"].join("\n");
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" })); const link = document.createElement("a");
  link.href = url; link.download = "apni-shala-student-import-template.csv"; link.click(); URL.revokeObjectURL(url);
}

function downloadStudentErrorLog(fileName: string, rows: ImportRow[], errors: ImportError[]) {
  const sourceColumns = [...new Set(rows.flatMap((row) => Object.keys(row)))];
  const quote = (value: unknown) => `"${String(value ?? "").replaceAll('"', '""')}"`;
  const output: Record<string, unknown>[] = errors.map((error) => ({
    error_row: error.row,
    error_details: error.errors.join(" | "),
    ...(rows[error.row - 2] ?? {}),
  }));
  const csv = [["error_row", "error_details", ...sourceColumns].map(quote).join(","), ...output.map((row) => [row.error_row, row.error_details, ...sourceColumns.map((column) => row[column] ?? "")].map(quote).join(","))].join("\n");
  const safeName = fileName.replace(/\.csv$/i, "").replaceAll(/[^a-z0-9]+/gi, "-").replaceAll(/^-|-$/g, "").toLowerCase() || "students";
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" })); const link = document.createElement("a");
  link.href = url; link.download = `apni-shala-${safeName}-error-log.csv`; link.click(); URL.revokeObjectURL(url);
}

export function StudentCsvImport() {
  const inputRef = useRef<HTMLInputElement>(null); const [rows, setRows] = useState<ImportRow[]>([]); const [fileName, setFileName] = useState(""); const [preview, setPreview] = useState<Preview | null>(null); const [notice, setNotice] = useState(""); const [busy, setBusy] = useState<"" | "validating" | "importing">("");
  async function selectFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]; if (!file) return;
    const matrix = parseCsv((await file.text()).replace(/^\uFEFF/, "")); const headers = (matrix.shift() ?? []).map((header) => header.trim().toLowerCase()); const missing = requiredColumns.filter((column) => !headers.includes(column));
    if (missing.length) { setRows([]); setPreview(null); setNotice(`This CSV is missing: ${missing.join(", ")}. Download the template and keep its headers unchanged.`); return; }
    const parsed = matrix.map((cells) => normalisePlacement(Object.fromEntries(headers.map((header, index) => [header, cells[index] ?? ""]))));
    if (!parsed.length) { setRows([]); setPreview(null); setNotice("This CSV contains no student rows."); return; }
    if (parsed.length > 1000) { setRows([]); setPreview(null); setNotice("Import no more than 1,000 students at a time."); return; }
    setRows(parsed); setFileName(file.name); setPreview(null); setNotice(`${parsed.length} student row${parsed.length === 1 ? "" : "s"} ready for validation.`);
  }
  async function validate() {
    const supabase = getSupabaseClient(); if (!supabase) { setNotice("Database connection is not configured."); return; }
    setBusy("validating"); const { data, error } = await supabase.rpc("validate_student_csv_import", { p_rows: rows }); setBusy("");
    if (error) { setNotice(`Could not validate this CSV: ${error.message}`); return; }
    const next = data as Preview; setPreview(next); setNotice(next.valid ? `${next.summary.valid_rows} rows are valid and ready to import.` : `${next.summary.error_rows} row${next.summary.error_rows === 1 ? " has" : "s have"} errors. Correct the CSV and validate it again.`);
  }
  async function importRows() {
    const supabase = getSupabaseClient(); if (!supabase || !preview?.valid) return;
    if (!window.confirm(`Import ${preview.summary.valid_rows} student records? This will create each Student, Academic Enrolment, and Programme Group link.`)) return;
    setBusy("importing"); const { data, error } = await supabase.rpc("import_students_csv", { p_rows: rows }); setBusy("");
    if (error) { setNotice(`Could not import this CSV: ${error.message}`); return; }
    const imported = (data as { imported_rows?: number })?.imported_rows ?? rows.length; setNotice(`${imported} students and their linked enrolments were imported successfully.`); setRows([]); setPreview(null); setFileName(""); if (inputRef.current) inputRef.current.value = "";
  }
  return <section className="panel manager-panel import-panel"><Link className="text-button" href="/admin">← Back to Admin</Link><h2>Import Students CSV</h2><p>Admin-only bulk import. Every valid row creates a Student, a linked Academic Enrolment, and the selected Programme Group link in one save.</p><div className="import-actions"><button className="secondary-button" type="button" onClick={downloadTemplate}>Download CSV template</button><label className="file-picker">Choose CSV<input ref={inputRef} type="file" accept=".csv,text/csv" onChange={(event) => void selectFile(event)} /></label></div>{fileName && <p className="selected-file"><strong>Selected file:</strong> {fileName} · {rows.length} rows</p>}<div className="import-rules"><strong>Before importing:</strong><span>Groups and Academic Years must already exist. <strong>group_name</strong> is the student's Academic Group and <strong>programme_group_name</strong> is the delivery group to use in attendance and programme activities. Student UIDs must be unique; the School/Partner code and joining year in each UID must agree with the row.</span></div>{rows.length > 0 && <button className="primary-button" type="button" disabled={!!busy} onClick={() => void validate()}>{busy === "validating" ? "Validating…" : "Validate CSV"}</button>}{preview?.valid && <button className="primary-button import-confirm" type="button" disabled={!!busy} onClick={() => void importRows()}>{busy === "importing" ? "Importing…" : `Import ${preview.summary.valid_rows} students`}</button>}{notice && <div className="manager-notice" role="status">{notice}</div>}{preview && !preview.valid && <div className="import-errors"><h3>Rows to correct</h3><button className="secondary-button" type="button" onClick={() => downloadStudentErrorLog(fileName, rows, preview.errors)}>Download detailed error log</button><div className="import-error-head"><span>Row</span><span>Student</span><span>Issues</span></div>{preview.errors.slice(0, 100).map((item) => <div className="import-error-row" key={`${item.row}-${item.student_uid}`}><span>{item.row}</span><span>{item.student_name || item.student_uid || "Unnamed student"}</span><span>{item.errors.join(" ")}</span></div>)}{preview.errors.length > 100 && <p>Showing the first 100 rows with errors. The download contains every error.</p>}</div>}</section>;
}
