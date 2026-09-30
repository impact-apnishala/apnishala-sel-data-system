"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { programmeLeads2026, programmeSchools2026, sessionDays2026, sessionTimes2026 } from "@/lib/programme-2026";
import { getSupabaseClient } from "@/lib/supabase";

type Field = { key: string; label: string; type?: "text" | "email" | "date" | "select"; options?: string[]; required?: boolean };
type RecordItem = { id: string; name: string; status?: string; detail: string; [key: string]: string | undefined };

const baseSchools = programmeSchools2026.map((school, index) => ({ id: `S-${String(index + 1).padStart(3, "0")}`, name: school.name, status: "Active", detail: `${school.code ?? "Code to be confirmed"} · 2026–27`, code: school.code ?? "" }));

const configs: Record<string, { title: string; description: string; add: string; fields: Field[]; rows?: RecordItem[] }> = {
  "schools-partners": { title: "Manage Schools/Partners", description: "Maintain the partner directory, configuration and primary contact details.", add: "Add School/Partner", fields: [
    { key: "name", label: "School/Partner name", required: true }, { key: "code", label: "Assigned code (e.g. ANM)", required: true }, { key: "programmeStart", label: "Programme start date", type: "date" }, { key: "phase", label: "SEL transformation phase", type: "select", options: ["Phase 1", "Phase 2", "Phase 3", "Phase 4"] }, { key: "contact", label: "Coordinator/contact name" }, { key: "email", label: "Coordinator email", type: "email" }, { key: "phone", label: "Coordinator phone" }, { key: "academicYear", label: "Academic year", type: "select", options: ["2025–26", "2026–27", "2027–28"] }, { key: "status", label: "Status", type: "select", options: ["Active", "Inactive"] },
  ], rows: baseSchools },
  groups: { title: "Manage Groups", description: "Groups use a grade–division name such as 7-B or 8-A1.", add: "Add Group", fields: [
    { key: "name", label: "Group name (Grade-Division)", required: true }, { key: "school", label: "School/Partner", type: "select", options: baseSchools.map((s) => s.name) }, { key: "grade", label: "Grade", type: "select", options: ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10"] }, { key: "division", label: "Division/section", type: "select", options: ["A0", "A1", "A2", "B0", "B1", "B2", "C0"] }, { key: "academicYear", label: "Academic year", type: "select", options: ["2025–26", "2026–27", "2027–28"] }, { key: "programmeLead", label: "FCS / APL / PL", type: "select", options: programmeLeads2026 }, { key: "sessionDay", label: "Final day of session", type: "select", options: sessionDays2026 }, { key: "sessionTime", label: "Session time", type: "select", options: sessionTimes2026 }, { key: "status", label: "Status", type: "select", options: ["Active", "Inactive"] },
  ], rows: [{ id: "G-001", name: "7-B", status: "Active", detail: "Anand Nagar MPS · Wednesday" }, { id: "G-002", name: "8-A1", status: "Active", detail: "Chembur Naka MPS · Thursday" }] },
  students: { title: "Manage Students", description: "Enrol students and preserve their academic-year history. Student UIDs are generated when the record is saved.", add: "Add Student", fields: [
    { key: "name", label: "Student name", required: true }, { key: "school", label: "School/Partner", type: "select", options: baseSchools.map((s) => s.name) }, { key: "group", label: "Group", type: "select", options: ["7-B", "8-A1"] }, { key: "grade", label: "Grade", type: "select", options: ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10"] }, { key: "joiningDate", label: "Joining date", type: "date" }, { key: "leavingDate", label: "Leaving date", type: "date" }, { key: "status", label: "Enrolment status", type: "select", options: ["Active", "Left school", "Passed out", "Dropout"] },
  ], rows: [{ id: "ANM-07-2026-001", name: "Student record example", status: "Active", detail: "Anand Nagar MPS · 7-B · UID generated" }] },
  educators: { title: "Manage Educators", description: "Manage educator contact details and allow one educator to be linked to multiple groups.", add: "Add Educator", fields: [
    { key: "name", label: "Educator name", required: true }, { key: "phone", label: "Phone" }, { key: "email", label: "Email", type: "email" }, { key: "designation", label: "Designation" }, { key: "school", label: "School/Partner", type: "select", options: baseSchools.map((s) => s.name) }, { key: "groups", label: "Groups (comma-separated)" }, { key: "status", label: "Status", type: "select", options: ["Active", "Inactive"] },
  ], rows: [{ id: "EDU-001", name: "Educator record example", status: "Active", detail: "Anand Nagar MPS · 7-B, 8-A1" }] },
  "staff-users": { title: "Manage Staff & Users", description: "Staff programme assignments are separate from application logins. Manage both here.", add: "Add Staff/User", fields: [
    { key: "name", label: "Name", required: true }, { key: "email", label: "Work email", type: "email", required: true }, { key: "role", label: "Role", type: "select", options: ["Facilitator", "Associate Programme Lead", "Programme Lead", "Admin", "Director", "Co-Director"] }, { key: "schools", label: "Assigned Schools/Partners (comma-separated)" }, { key: "groups", label: "Assigned Groups (comma-separated)" }, { key: "status", label: "User status", type: "select", options: ["Active", "Inactive"] },
  ], rows: [] },
  "academic-years": { title: "Manage Academic Years", description: "Configure fixed academic structure, two semesters, calendar and planned targets for present and future years.", add: "Add Academic Year", fields: [
    { key: "name", label: "Academic year", required: true }, { key: "term1", label: "Term 1 starts", type: "date" }, { key: "term2", label: "Term 2 starts", type: "date" }, { key: "sessionTarget", label: "Planned session target" }, { key: "educatorTarget", label: "Educator engagement target" }, { key: "caregiverTarget", label: "Caregiver engagement target" }, { key: "status", label: "Status", type: "select", options: ["Active", "Inactive"] },
  ], rows: [{ id: "AY-2026", name: "2026–27", status: "Active", detail: "Term 1: 1 June · Term 2: post-Diwali" }] },
};

function Status({ value }: { value?: string }) { return <span className={`status-pill ${value?.toLowerCase().replaceAll(" ", "-")}`}>{value ?? "Active"}</span>; }

export function AdminManager({ section }: { section: string }) {
  const config = configs[section];
  const [rows, setRows] = useState<RecordItem[]>(config?.rows ?? []);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<RecordItem | null>(null);
  const [notice, setNotice] = useState("");
  const defaults = useMemo(() => Object.fromEntries((config?.fields ?? []).map((field) => [field.key, field.key === "status" ? "Active" : ""])), [config]);
  const [values, setValues] = useState<Record<string, string>>(defaults);

  useEffect(() => {
    if (section === "staff-users") {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    let active = true;
    supabase.from("staff").select("id, staff_uid, name, role, work_email, status").order("name").then(({ data, error }) => {
      if (!active) return;
      if (error) { setNotice(`Could not load staff records: ${error.message}`); return; }
      setRows((data ?? []).map((record) => ({ id: record.id, name: record.name, status: record.status === "active" ? "Active" : "Inactive", detail: `${record.role.replaceAll("_", " ")} · ${record.work_email}`, email: record.work_email, role: record.role.replaceAll("_", " "), staffUid: record.staff_uid })));
    });
    return () => { active = false; };
    }
    const supabase = getSupabaseClient();
    if (!supabase) return;
    let active = true;
    supabase.from("admin_records").select("id, display_name, status, fields").eq("entity_type", section).order("created_at", { ascending: false }).then(({ data, error }) => {
      if (!active) return;
      if (error) { setNotice(`Could not load records: ${error.message}`); return; }
      const saved = (data ?? []).map((record) => ({ id: record.id, name: record.display_name, status: record.status === "active" ? "Active" : "Inactive", detail: Object.values(record.fields ?? {}).filter(Boolean).slice(0, 2).join(" · ") || "Saved record", ...(record.fields as Record<string, string>) }));
      setRows(section === "schools-partners" ? [...saved, ...baseSchools] : saved);
    });
    return () => { active = false; };
  }, [section]);

  if (!config) return null;
  function openForm(row?: RecordItem) { setEditing(row ?? null); setValues(row ? { ...defaults, ...Object.fromEntries(Object.entries(row).map(([key, value]) => [key, value ?? ""])) } : defaults); setOpen(true); }
  async function submit(event: FormEvent) {
    event.preventDefault();
    const item: RecordItem = { id: editing?.id ?? `${section.slice(0, 3).toUpperCase()}-${String(rows.length + 1).padStart(3, "0")}`, name: values.name || "New record", status: values.status || "Active", detail: Object.entries(values).filter(([key, value]) => !["name", "status", "id"].includes(key) && value).slice(0, 2).map(([, value]) => value).join(" · ") || "Newly added", ...values };
    if (section === "staff-users") {
      const supabase = getSupabaseClient();
      if (!supabase) { setNotice("Database connection is not configured in this deployment."); return; }
      const role = (values.role || "Facilitator").toLowerCase().replaceAll(" ", "_");
      const payload = { name: item.name, work_email: values.email, role, status: (values.status || "Active").toLowerCase(), staff_uid: editing?.staffUid || `STF-${String(rows.length + 1).padStart(4, "0")}` };
      const request = editing ? supabase.from("staff").update(payload).eq("id", editing.id) : supabase.from("staff").insert(payload);
      const { error } = await request;
      if (error) { setNotice(`Could not save this staff record: ${error.message}`); return; }
      item.detail = `${values.role || "Facilitator"} · ${values.email}`;
      item.staffUid = payload.staff_uid;
    } else {
      const supabase = getSupabaseClient();
      if (!supabase) { setNotice("Database connection is not configured in this deployment."); return; }
      const isStoredRecord = Boolean(editing && !editing.id.match(/^[A-Z-]+\d+$/));
      const payload = { entity_type: section, display_name: item.name, status: (item.status || "Active").toLowerCase(), fields: values };
      const request = isStoredRecord ? supabase.from("admin_records").update(payload).eq("id", editing!.id) : supabase.from("admin_records").insert(payload);
      const { error } = await request;
      if (error) { setNotice(`Could not save this record: ${error.message}`); return; }
    }
    setRows(editing ? rows.map((row) => row.id === editing.id ? item : row) : [item, ...rows]);
    setOpen(false); setNotice(`${item.name} has been ${editing ? "updated" : "added"}.`);
  }
  async function toggle(row: RecordItem) { const next = row.status === "Active" ? "Inactive" : "Active"; const supabase = getSupabaseClient(); if (section !== "staff-users" && supabase && !row.id.match(/^[A-Z-]+\d+$/)) { const { error } = await supabase.from("admin_records").update({ status: next.toLowerCase() }).eq("id", row.id); if (error) { setNotice(`Could not update this record: ${error.message}`); return; } } if (section === "staff-users" && supabase) { const { error } = await supabase.from("staff").update({ status: next.toLowerCase() }).eq("id", row.id); if (error) { setNotice(`Could not update this staff record: ${error.message}`); return; } } setRows(rows.map((item) => item.id === row.id ? { ...item, status: next } : item)); setNotice(`${row.name} is now ${next.toLowerCase()}.`); }

  return <section className="panel manager-panel"><div className="manager-header"><div><Link className="text-button" href="/admin">← Back to Admin</Link><h2>{config.title}</h2><p>{config.description}</p></div><button className="primary-button" onClick={() => openForm()}>{config.add}</button></div>{notice && <div className="manager-notice">{notice}</div>}<div className="manager-toolbar"><input aria-label={`Search ${config.title}`} placeholder="Search records" /><button className="secondary-button">Filters</button>{section === "staff-users" && <button className="secondary-button" onClick={() => setNotice("Password reset links and access removal will be sent from the connected authentication service.")}>Reset / remove access</button>}</div><div className="record-table"><div className="record-head"><span>Record</span><span>Details</span><span>Status</span><span>Actions</span></div>{rows.map((row) => <div className="record-row" key={row.id}><div><strong>{row.name}</strong><small>{row.id}</small></div><span>{row.detail}</span><Status value={row.status} /><div className="record-actions"><button onClick={() => openForm(row)}>Edit</button><button onClick={() => toggle(row)}>{row.status === "Active" ? "Archive" : "Activate"}</button></div></div>)}</div>{open && <div className="modal-backdrop"><form className="modal" onSubmit={submit}><div className="modal-heading"><h2>{editing ? `Edit ${config.title.slice(7)}` : config.add}</h2><button className="icon-button" type="button" onClick={() => setOpen(false)}>×</button></div><div className="form-grid">{config.fields.map((field) => <label key={field.key}>{field.label}{field.type === "select" ? <select required={field.required} value={values[field.key] ?? ""} onChange={(event) => setValues({ ...values, [field.key]: event.target.value })}><option value="">Select…</option>{field.options?.map((option) => <option key={option}>{option}</option>)}</select> : <input required={field.required} type={field.type ?? "text"} value={values[field.key] ?? ""} onChange={(event) => setValues({ ...values, [field.key]: event.target.value })} />}</label>)}</div><div className="modal-footer"><button className="secondary-button" type="button" onClick={() => setOpen(false)}>Cancel</button><button className="primary-button" type="submit">Save record</button></div></form></div>}</section>;
}

export function ExportManager() { const [ready, setReady] = useState(false); return <section className="panel manager-panel"><div className="manager-header"><div><Link className="text-button" href="/admin">← Back to Admin</Link><h2>Export Data</h2><p>Create a filtered Excel export. Use de-identified output for student-level analysis when appropriate.</p></div></div><div className="form-grid export-grid"><label>Start date<input type="date" /></label><label>End date<input type="date" /></label><label>School/Partner<select><option>All Schools/Partners</option>{baseSchools.map((school) => <option key={school.id}>{school.name}</option>)}</select></label><label>Group<select><option>All Groups</option><option>7-B</option><option>8-A1</option></select></label><label>Academic year<select><option>2026–27</option><option>2025–26</option></select></label><label>Assessment type<select><option>All data</option><option>SEL Observation</option><option>SJT</option><option>SR</option></select></label></div><label className="checkbox-label"><input type="checkbox" /> Export only de-identified student data</label><button className="primary-button" onClick={() => setReady(true)}>Prepare Excel export</button>{ready && <div className="manager-notice">Your filtered Excel export is ready to download. This export action will be recorded in the audit log.</div>}</section>; }

export function AuditManager() { const entries = [{ action: "Role updated", by: "System administrator", target: "Programme Lead access", when: "Just now" }, { action: "Record archived", by: "Programme Lead", target: "Group 7-B", when: "Today" }, { action: "Data exported", by: "Programme Lead", target: "De-identified student data", when: "Today" }]; return <section className="panel manager-panel"><div className="manager-header"><div><Link className="text-button" href="/admin">← Back to Admin</Link><h2>Audit Log</h2><p>Review creation, edits, exports and archival actions across programme records.</p></div></div><div className="record-table"><div className="record-head"><span>Action</span><span>Performed by</span><span>Record</span><span>When</span></div>{entries.map((entry) => <div className="record-row audit-row" key={entry.action}><strong>{entry.action}</strong><span>{entry.by}</span><span>{entry.target}</span><span>{entry.when}</span></div>)}</div></section>; }
