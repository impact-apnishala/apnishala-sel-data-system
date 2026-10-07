"use client";

import { ChangeEvent, useRef, useState } from "react";
import Link from "next/link";
import { getSupabaseClient } from "@/lib/supabase";

const sessionColumns = ["session_uid", "school_partner_code", "academic_year", "group_name", "session_date", "facilitator_email", "topic", "delivery_status"];
const attendanceColumns = ["attendance_uid", "session_uid", "student_uid", "attendance_status"];
type ImportRow = Record<string, string>;
type ImportError = { row: number | null; record: string; errors: string[] };
type Preview = {
  valid: boolean;
  summary: { sessions_total: number; attendance_total: number; session_error_rows: number; attendance_error_rows: number };
  session_errors: ImportError[];
  attendance_errors: ImportError[];
};

function parseCsv(text: string) {
  const matrix: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    const next = text[index + 1];
    if (character === '"' && quoted && next === '"') { cell += '"'; index += 1; }
    else if (character === '"') quoted = !quoted;
    else if (character === "," && !quoted) { row.push(cell.trim()); cell = ""; }
    else if ((character === "\n" || character === "\r") && !quoted) {
      if (character === "\r" && next === "\n") index += 1;
      row.push(cell.trim());
      if (row.some(Boolean)) matrix.push(row);
      row = []; cell = "";
    } else cell += character;
  }
  row.push(cell.trim());
  if (row.some(Boolean)) matrix.push(row);
  return matrix;
}

function downloadTemplate(kind: "sessions" | "attendance") {
  const columns = kind === "sessions" ? sessionColumns : attendanceColumns;
  const example = kind === "sessions"
    ? ["SES-261001-GMM-03A0-01", "GMM", "2026-27", "03-A0", "2026-10-01", "facilitator@apnishala.org", "Emotions", "Completed"]
    : ["ATT-SES-261001-GMM-03A0-01-001", "SES-261001-GMM-03A0-01", "GMM-03-2026-001", "P"];
  const url = URL.createObjectURL(new Blob([[columns.join(","), example.join(",")].join("\n")], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `apni-shala-${kind}-import-template.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

async function readCsv(file: File, requiredColumns: string[]) {
  const matrix = parseCsv((await file.text()).replace(/^\uFEFF/, ""));
  const headers = (matrix.shift() ?? []).map((header) => header.trim().toLowerCase());
  const missing = requiredColumns.filter((column) => !headers.includes(column));
  if (missing.length) throw new Error(`This CSV is missing: ${missing.join(", ")}. Download the template and keep its headers unchanged.`);
  const rows = matrix.map((cells) => Object.fromEntries(headers.map((header, index) => [header, cells[index] ?? ""])));
  if (!rows.length) throw new Error("This CSV contains no records.");
  return rows;
}

function downloadSessionsAttendanceErrorLog(fileName: string, sessions: ImportRow[], attendance: ImportRow[], errors: Array<ImportError & { type: string }>) {
  const sourceColumns = [...new Set([...sessions, ...attendance].flatMap((row) => Object.keys(row)))];
  const quote = (value: unknown) => `"${String(value ?? "").replaceAll('"', '""')}"`;
  const output: Record<string, unknown>[] = errors.map((error) => {
    const source = error.type === "Session" ? sessions : attendance;
    return { file_type: error.type, error_row: error.row ?? "", error_details: error.errors.join(" | "), ...(typeof error.row === "number" ? source[error.row - 2] ?? {} : {}) };
  });
  const csv = [["file_type", "error_row", "error_details", ...sourceColumns].map(quote).join(","), ...output.map((row) => [row.file_type, row.error_row, row.error_details, ...sourceColumns.map((column) => row[column] ?? "")].map(quote).join(","))].join("\n");
  const safeName = fileName.replace(/\.csv$/i, "").replaceAll(/[^a-z0-9]+/gi, "-").replaceAll(/^-|-$/g, "").toLowerCase() || "sessions-attendance";
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" })); const link = document.createElement("a");
  link.href = url; link.download = `apni-shala-${safeName}-error-log.csv`; link.click(); URL.revokeObjectURL(url);
}

export function SessionsAttendanceCsvImport() {
  const sessionsInputRef = useRef<HTMLInputElement>(null);
  const attendanceInputRef = useRef<HTMLInputElement>(null);
  const [sessions, setSessions] = useState<ImportRow[]>([]);
  const [attendance, setAttendance] = useState<ImportRow[]>([]);
  const [sessionsFileName, setSessionsFileName] = useState("");
  const [attendanceFileName, setAttendanceFileName] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState<"" | "validating" | "importing">("");

  async function selectFile(event: ChangeEvent<HTMLInputElement>, kind: "sessions" | "attendance") {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const rows = await readCsv(file, kind === "sessions" ? sessionColumns : attendanceColumns);
      if (kind === "sessions") { setSessions(rows); setSessionsFileName(file.name); }
      else { setAttendance(rows); setAttendanceFileName(file.name); }
      setPreview(null);
      setNotice(`${kind === "sessions" ? rows.length + " session" : rows.length + " attendance"} row${rows.length === 1 ? "" : "s"} ready. Choose both files, then validate.`);
    } catch (error) {
      setPreview(null);
      setNotice(error instanceof Error ? error.message : "Could not read this CSV.");
    }
  }

  async function validate() {
    const supabase = getSupabaseClient();
    if (!supabase) { setNotice("Database connection is not configured."); return; }
    if (!sessions.length || !attendance.length) { setNotice("Choose both the Sessions CSV and the Attendance CSV before validating."); return; }
    setBusy("validating");
    const { data, error } = await supabase.rpc("validate_sessions_attendance_csv_import", { p_sessions: sessions, p_attendance: attendance });
    setBusy("");
    if (error) { setNotice(`Could not validate these CSVs: ${error.message}`); return; }
    const next = data as Preview;
    setPreview(next);
    setNotice(next.valid
      ? `${next.summary.sessions_total} sessions and ${next.summary.attendance_total} attendance rows are valid and ready to import.`
      : `${next.summary.session_error_rows + next.summary.attendance_error_rows} issue${next.summary.session_error_rows + next.summary.attendance_error_rows === 1 ? "" : "s"} must be corrected before importing.`);
  }

  async function importRows() {
    const supabase = getSupabaseClient();
    if (!supabase || !preview?.valid) return;
    if (!window.confirm(`Import ${preview.summary.sessions_total} sessions and ${preview.summary.attendance_total} attendance rows? All rows will be imported together, or none will be imported.`)) return;
    setBusy("importing");
    const { data, error } = await supabase.rpc("import_sessions_attendance_csv_import", { p_sessions: sessions, p_attendance: attendance });
    setBusy("");
    if (error) { setNotice(`Could not import these CSVs: ${error.message}`); return; }
    const result = data as { sessions_imported?: number; attendance_rows_imported?: number };
    setNotice(`${result.sessions_imported ?? sessions.length} sessions and ${result.attendance_rows_imported ?? attendance.length} attendance rows were imported successfully.`);
    setSessions([]); setAttendance([]); setSessionsFileName(""); setAttendanceFileName(""); setPreview(null);
    if (sessionsInputRef.current) sessionsInputRef.current.value = "";
    if (attendanceInputRef.current) attendanceInputRef.current.value = "";
  }

  const errors = [
    ...(preview?.session_errors ?? []).map((error) => ({ ...error, type: "Session" })),
    ...(preview?.attendance_errors ?? []).map((error) => ({ ...error, type: "Attendance" })),
  ];

  return <section className="panel manager-panel import-panel">
    <Link className="text-button" href="/admin/imports">← Back to Bulk Import</Link>
    <h2>Import Sessions &amp; Attendance</h2>
    <p>Admin-only combined import. Every attendance row must point to a session in the Sessions CSV. Both files are validated first, then saved together in one transaction.</p>
    <div className="import-rules"><strong>Before importing:</strong><span>Schools/Partners, Groups, Academic Years, Staff, Students, and Student Enrolments must already exist. Use Session IDs in the format SES-YYMMDD-SCHOOL-GROUP-SEQUENCE and Attendance IDs in the format ATT-Session-ID-STUDENT-SEQUENCE.</span></div>
    <div className="import-actions">
      <button className="secondary-button" type="button" onClick={() => downloadTemplate("sessions")}>Download Sessions template</button>
      <label className="file-picker">Choose Sessions CSV<input ref={sessionsInputRef} type="file" accept=".csv,text/csv" onChange={(event) => void selectFile(event, "sessions")} /></label>
      <button className="secondary-button" type="button" onClick={() => downloadTemplate("attendance")}>Download Attendance template</button>
      <label className="file-picker">Choose Attendance CSV<input ref={attendanceInputRef} type="file" accept=".csv,text/csv" onChange={(event) => void selectFile(event, "attendance")} /></label>
    </div>
    {(sessionsFileName || attendanceFileName) && <div className="selected-file"><strong>Selected files:</strong><span>{sessionsFileName ? `${sessionsFileName} · ${sessions.length} sessions` : "Sessions CSV not selected"}</span><span>{attendanceFileName ? `${attendanceFileName} · ${attendance.length} attendance rows` : "Attendance CSV not selected"}</span></div>}
    <button className="primary-button" type="button" disabled={!!busy || !sessions.length || !attendance.length} onClick={() => void validate()}>{busy === "validating" ? "Validating…" : "Validate both CSVs"}</button>
    {preview?.valid && <button className="primary-button import-confirm" type="button" disabled={!!busy} onClick={() => void importRows()}>{busy === "importing" ? "Importing…" : `Import ${preview.summary.sessions_total} sessions & ${preview.summary.attendance_total} attendance rows`}</button>}
    {notice && <div className="manager-notice" role="status">{notice}</div>}
    {errors.length > 0 && <div className="import-errors"><h3>Rows to correct</h3><button className="secondary-button" type="button" onClick={() => downloadSessionsAttendanceErrorLog(`${sessionsFileName || "sessions"}-${attendanceFileName || "attendance"}`, sessions, attendance, errors)}>Download detailed error log</button><div className="import-error-head"><span>File / Row</span><span>Record</span><span>Issues</span></div>{errors.slice(0, 100).map((error, index) => <div className="import-error-row" key={`${error.type}-${error.row}-${error.record}-${index}`}><span>{error.type} {error.row ?? "check"}</span><span>{error.record || "Unknown record"}</span><span>{error.errors.join(" ")}</span></div>)}{errors.length > 100 && <p>Showing the first 100 rows with errors. The download contains every error.</p>}</div>}
  </section>;
}
