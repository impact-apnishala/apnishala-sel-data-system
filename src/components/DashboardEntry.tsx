"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import { getSupabaseClient } from "@/lib/supabase";
import { schoolNames2026 } from "@/lib/programme-2026";

type EntryKind = "conversation" | "educator" | "caregiver" | "cofacilitation" | "assessment";
type Option = { id: string; name: string };
type Related<T> = T | T[] | null;
type Learner = { enrolmentId: string; name: string; uid: string };
type Draft = { id?: string; date: string; notes: string; evidence: string };
type GroupRow = { id: string; group_name: string; school_grade_divisions: Related<{ school_partner_id: string }> };
type EnrolmentRow = { id: string; students: Related<{ name: string; student_uid: string; status: string }> };
type ClassroomRow = { id: string; conversation_date: string; conversation_month: string; conversation_notes: string; evidence_link: string | null; group_id: string; groups: Related<{ group_name: string; school_grade_divisions: Related<{ school_partner_id: string; schools_partners: Related<{ name: string }> }> }> };

const first = <T,>(value: Related<T>) => Array.isArray(value) ? value[0] : value;
const today = () => new Date().toISOString().slice(0, 10);
const yesterday = () => { const date = new Date(); date.setDate(date.getDate() - 1); return date.toISOString().slice(0, 10); };

function ConversationEntry() {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"one-to-one" | "classroom">("one-to-one");
  const [notice, setNotice] = useState("");
  const [schools, setSchools] = useState<Option[]>([]);
  const [groups, setGroups] = useState<Option[]>([]);
  const [schoolId, setSchoolId] = useState("");
  const [groupId, setGroupId] = useState("");
  const [term, setTerm] = useState("term_1");
  const [learners, setLearners] = useState<Learner[]>([]);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [classDate, setClassDate] = useState("");
  const [classNotes, setClassNotes] = useState("");
  const [classEvidence, setClassEvidence] = useState("");
  const [classFilterDate, setClassFilterDate] = useState("");
  const [classrooms, setClassrooms] = useState<ClassroomRow[]>([]);
  const pendingGroupId = useRef("");

  useEffect(() => { if (!notice) return; const timeout = window.setTimeout(() => setNotice(""), 5000); return () => window.clearTimeout(timeout); }, [notice]);
  useEffect(() => {
    if (!open) return;
    const supabase = getSupabaseClient(); if (!supabase) return;
    supabase.from("schools_partners").select("id, name").eq("status", "active").order("name").then(({ data, error }) => {
      if (error) setNotice(`Could not load Schools/Partners: ${error.message}`);
      else setSchools((data ?? []) as Option[]);
    });
  }, [open]);
  useEffect(() => {
    const supabase = getSupabaseClient(); if (!supabase) return;
    const query = schoolId ? supabase.from("groups").select("id, group_name, school_grade_divisions!inner(school_partner_id)").eq("status", "active").order("group_name") : Promise.resolve({ data: [], error: null });
    query.then(({ data, error }) => {
      if (error) { setNotice(`Could not load Groups: ${error.message}`); return; }
      setGroups(((data ?? []) as GroupRow[]).flatMap((group) => first(group.school_grade_divisions)?.school_partner_id === schoolId ? [{ id: group.id, name: group.group_name }] : []));
      setGroupId(pendingGroupId.current); pendingGroupId.current = ""; setLearners([]); setDrafts({});
    });
  }, [schoolId]);
  useEffect(() => {
    if (mode !== "one-to-one") return;
    const supabase = getSupabaseClient(); if (!supabase) return;
    const query = groupId ? supabase.from("student_enrolments").select("id, students!inner(name, student_uid, status)").eq("group_id", groupId).eq("status", "active") : Promise.resolve({ data: [], error: null });
    query.then(({ data, error }) => {
      if (error) { setNotice(`Could not load active students: ${error.message}`); return; }
      const active = ((data ?? []) as EnrolmentRow[]).flatMap((row) => { const student = first(row.students); return student?.status === "active" ? [{ enrolmentId: row.id, name: student.name, uid: student.student_uid }] : []; }).sort((a, b) => a.name.localeCompare(b.name));
      setLearners(active); setDrafts(Object.fromEntries(active.map((student) => [student.enrolmentId, { date: "", notes: "", evidence: "" }])));
    });
  }, [groupId, mode]);
  useEffect(() => {
    if (mode !== "one-to-one" || !groupId || !learners.length) return;
    const supabase = getSupabaseClient(); if (!supabase) return;
    supabase.from("one_to_one_conversations").select("id, student_enrolment_id, conversation_date, conversation_notes, evidence_link").eq("term", term).in("student_enrolment_id", learners.map((student) => student.enrolmentId)).then(({ data, error }) => {
      if (error) { setNotice(`Could not load saved conversations: ${error.message}`); return; }
      setDrafts((current) => ({ ...current, ...(Object.fromEntries((data ?? []).map((row) => [row.student_enrolment_id, { id: row.id, date: row.conversation_date, notes: row.conversation_notes, evidence: row.evidence_link || "" }])) as Record<string, Draft>) }));
    });
  }, [groupId, learners, mode, term]);
  useEffect(() => {
    if (!open || mode !== "classroom") return;
    const supabase = getSupabaseClient(); if (!supabase) return;
    supabase.from("classroom_conversations").select("id, group_id, conversation_date, conversation_month, conversation_notes, evidence_link, groups!inner(group_name, school_grade_divisions!inner(school_partner_id, schools_partners!inner(name)))").order("conversation_date", { ascending: false }).limit(100).then(({ data, error }) => {
      if (error) { setNotice(`Could not load classroom conversations: ${error.message}`); return; }
      setClassrooms(((data ?? []) as unknown as ClassroomRow[]).filter((record) => {
        const structure = first(first(record.groups)?.school_grade_divisions);
        return (!schoolId || structure?.school_partner_id === schoolId) && (!groupId || record.group_id === groupId) && (!classFilterDate || record.conversation_date === classFilterDate);
      }).slice(0, 10));
    });
  }, [open, mode, schoolId, groupId, classFilterDate]);

  const updateDraft = (id: string, patch: Partial<Draft>) => setDrafts((current) => ({ ...current, [id]: { ...current[id], ...patch } }));
  async function saveOneToOne(student: Learner) {
    const draft = drafts[student.enrolmentId]; if (!draft?.notes.trim()) { setNotice(`Add conversation notes before saving ${student.name}.`); return; }
    const supabase = getSupabaseClient(); if (!supabase) return;
    const { error } = await supabase.from("one_to_one_conversations").upsert({ student_enrolment_id: student.enrolmentId, term, conversation_date: draft.date || today(), conversation_notes: draft.notes.trim(), evidence_link: draft.evidence.trim() || null }, { onConflict: "student_enrolment_id,term" });
    if (error) { setNotice(`Could not save ${student.name}'s conversation: ${error.message}`); return; }
    setDrafts((current) => ({ ...current, [student.enrolmentId]: { ...current[student.enrolmentId], id: "saved" } })); setNotice(`${student.name}'s conversation has been saved.`);
  }
  async function deleteOneToOne(student: Learner) {
    if (!window.confirm("Confirm Delete ?")) return;
    const supabase = getSupabaseClient(); if (!supabase) return;
    const { error } = await supabase.from("one_to_one_conversations").delete().eq("student_enrolment_id", student.enrolmentId).eq("term", term);
    if (error) { setNotice(`Could not delete ${student.name}'s conversation: ${error.message}`); return; }
    setDrafts((current) => ({ ...current, [student.enrolmentId]: { date: "", notes: "", evidence: "" } })); setNotice(`${student.name}'s conversation was deleted.`);
  }
  async function saveClassroom(event: FormEvent) {
    event.preventDefault(); if (!groupId || !classDate || !classNotes.trim()) { setNotice("Select a School/Partner, Group, date, and enter conversation notes."); return; }
    const supabase = getSupabaseClient(); if (!supabase) return;
    const { error } = await supabase.from("classroom_conversations").upsert({ group_id: groupId, conversation_date: classDate, conversation_month: `${classDate.slice(0, 7)}-01`, conversation_notes: classNotes.trim(), evidence_link: classEvidence.trim() || null }, { onConflict: "group_id,conversation_date" });
    if (error) { setNotice(`Could not save classroom conversation: ${error.message}`); return; }
    setNotice("Classroom conversation has been saved."); setClassNotes(""); setClassEvidence("");
  }
  function editClassroom(record: ClassroomRow) { const schoolIdForRecord = first(first(record.groups)?.school_grade_divisions)?.school_partner_id || ""; pendingGroupId.current = record.group_id; setSchoolId(schoolIdForRecord); setGroupId(record.group_id); setClassDate(record.conversation_date); setClassNotes(record.conversation_notes); setClassEvidence(record.evidence_link || ""); setNotice("Classroom conversation loaded for editing."); }
  async function deleteClassroom(record: ClassroomRow) { if (!window.confirm("Confirm Delete ?")) return; const supabase = getSupabaseClient(); if (!supabase) return; const { error } = await supabase.from("classroom_conversations").delete().eq("id", record.id); if (error) { setNotice(`Could not delete classroom conversation: ${error.message}`); return; } setClassrooms((current) => current.filter((item) => item.id !== record.id)); setNotice("Classroom conversation was deleted."); }
  const schoolSelect = <label>School/Partner<select required value={schoolId} onChange={(event) => setSchoolId(event.target.value)}><option value="">Select…</option>{schools.map((school) => <option key={school.id} value={school.id}>{school.name}</option>)}</select></label>;
  const groupSelect = <label>Group<select required disabled={!schoolId} value={groupId} onChange={(event) => setGroupId(event.target.value)}><option value="">{schoolId ? "Select…" : "Choose a School/Partner first"}</option>{groups.map((group) => <option key={group.id} value={group.id}>{group.name}</option>)}</select></label>;

  return <>
    <button className="primary-button" onClick={() => { setNotice(""); setOpen(true); }}>+ Record Conversation</button>
    {notice && !open && <span className="entry-saved" role="status">{notice}</span>}
    {open && <div className="modal-backdrop" role="dialog" aria-modal="true"><section className="modal conversation-modal">
      <div className="modal-heading"><div><p className="eyebrow">Conversations</p><h2>{mode === "one-to-one" ? "1 on 1 conversations" : "Classroom conversations"}</h2></div><button className="icon-button" type="button" onClick={() => setOpen(false)}>×</button></div>
      <div className="attendance-tabs"><button type="button" className={mode === "one-to-one" ? "active" : ""} onClick={() => setMode("one-to-one")}>1 on 1 conversations</button><button type="button" className={mode === "classroom" ? "active" : ""} onClick={() => setMode("classroom")}>Classroom conversations</button></div>
      <div className="form-grid">{schoolSelect}{groupSelect}{mode === "one-to-one" ? <label>Term<select value={term} onChange={(event) => setTerm(event.target.value)}><option value="term_1">Term 1</option><option value="term_2">Term 2</option></select></label> : <label>Date<div className="date-with-shortcuts"><input type="date" required value={classDate} onChange={(event) => setClassDate(event.target.value)} /><button type="button" onClick={() => setClassDate(today())}>Today</button><button type="button" onClick={() => setClassDate(yesterday())}>Yesterday</button></div></label>}</div>
      {mode === "one-to-one" ? <div className="conversation-list">{learners.map((student) => { const draft = drafts[student.enrolmentId] || { date: "", notes: "", evidence: "" }; const saved = Boolean(draft.id); return <article className={`conversation-row${saved ? " saved" : ""}`} key={student.enrolmentId}><div className="conversation-student"><strong>{student.name}</strong><span>{student.uid}</span>{saved && <b>Saved</b>}</div><label>Date<div className="date-with-shortcuts"><input type="date" value={draft.date} onChange={(event) => updateDraft(student.enrolmentId, { date: event.target.value })} /><button type="button" onClick={() => updateDraft(student.enrolmentId, { date: today() })}>Today</button><button type="button" onClick={() => updateDraft(student.enrolmentId, { date: yesterday() })}>Yesterday</button></div></label><label>Conversation notes<textarea value={draft.notes} onChange={(event) => updateDraft(student.enrolmentId, { notes: event.target.value })} placeholder="Record what was discussed" /></label><label>Link to evidence<input type="url" value={draft.evidence} onChange={(event) => updateDraft(student.enrolmentId, { evidence: event.target.value })} placeholder="https://" /></label><div className="conversation-actions"><button type="button" title={saved ? "Edit / Update 1 on 1" : "Record 1 on 1"} aria-label={saved ? "Edit / Update 1 on 1" : "Record 1 on 1"} className={saved ? "secondary-button icon-action" : "save-conversation-button"} onClick={() => saveOneToOne(student)}>{saved ? "✎" : "Record 1 on 1"}</button>{saved && <button type="button" title="Delete conversation" aria-label="Delete conversation" className="danger-icon-button" onClick={() => deleteOneToOne(student)}>🗑</button>}</div></article>; })}{groupId && !learners.length && <p className="empty-attendance">No active students are enrolled in this group.</p>}</div> : <form onSubmit={saveClassroom}><div className="form-grid classroom-details"><label>Conversations<textarea required value={classNotes} onChange={(event) => setClassNotes(event.target.value)} placeholder="Record what conversations took place" /></label><label>Link to evidence<input type="url" value={classEvidence} onChange={(event) => setClassEvidence(event.target.value)} placeholder="https://" /></label></div><div className="modal-footer"><button className="secondary-button" type="button" onClick={() => setOpen(false)}>Cancel</button><button className="primary-button" type="submit">Save classroom conversation</button></div></form>}
      {mode === "classroom" && <section className="classroom-history"><h3>Edit Classroom conversations</h3><div className="form-grid classroom-filter"><label>School/Partner<select value={schoolId} onChange={(event) => setSchoolId(event.target.value)}><option value="">All Schools/Partners</option>{schools.map((school) => <option key={school.id} value={school.id}>{school.name}</option>)}</select></label><label>Group<select value={groupId} disabled={!schoolId} onChange={(event) => setGroupId(event.target.value)}><option value="">All Groups</option>{groups.map((group) => <option key={group.id} value={group.id}>{group.name}</option>)}</select></label><label>Date<input type="date" value={classFilterDate} onChange={(event) => setClassFilterDate(event.target.value)} /></label></div><div className="session-table"><div className="session-table-head classroom-history-head"><span>Date</span><span>School/Partner</span><span>Group</span><span>Month</span><span>Conversation</span><span>Actions</span></div>{classrooms.map((record) => { const group = first(record.groups); const school = first(first(group?.school_grade_divisions)?.schools_partners); return <div className="session-table-row classroom-history-row" key={record.id}><span>{record.conversation_date}</span><span>{school?.name || "—"}</span><span>{group?.group_name || "—"}</span><span>{record.conversation_month}</span><span>{record.conversation_notes}</span><div className="conversation-actions"><button type="button" className="secondary-button icon-action" title="Edit classroom conversation" aria-label="Edit classroom conversation" onClick={() => editClassroom(record)}>✎</button><button type="button" className="danger-icon-button" title="Delete classroom conversation" aria-label="Delete classroom conversation" onClick={() => deleteClassroom(record)}>🗑</button></div></div>; })}{!classrooms.length && <p className="empty-attendance">No classroom conversations match these filters.</p>}</div></section>}
      {notice && <p className="form-error">{notice}</p>}
    </section></div>}
  </>;
}

const settings: Record<Exclude<EntryKind, "conversation">, { button: string; title: string; eyebrow: string; fields: string[] }> = { educator: { button: "+ Add Educator Engagement", title: "Add educator engagement", eyebrow: "Educator engagement", fields: ["Engagement type", "Mode of engagement", "School/Partner", "Grade(s)", "Division", "Date", "Plan link", "Evidence link", "Successes and observations", "Challenges"] }, caregiver: { button: "+ Add Caregiver Engagement", title: "Add caregiver engagement", eyebrow: "Caregiver engagement", fields: ["Engagement type", "Mode of engagement", "School/Partner", "Grade(s)", "Division", "Date", "Plan link", "Evidence link", "Successes and observations", "Challenges"] }, cofacilitation: { button: "+ Add Co-facilitation", title: "Add co-facilitation", eyebrow: "Co-facilitation", fields: ["Previously delivered SEL session", "Educator name", "Facilitator name", "Plan link", "Topic covered", "Co-facilitation notes", "Classroom conversation"] }, assessment: { button: "+ Add Assessment", title: "Add assessment", eyebrow: "Assessment data entry", fields: ["Assessment type", "School/Partner", "Group", "Term", "Assessment date", "Student", "Item-level responses"] } };
const keyFor = (label: string) => label.toLowerCase().replaceAll(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
function GenericDashboardEntry({ kind }: { kind: Exclude<EntryKind, "conversation"> }) { const setting = settings[kind]; const [open, setOpen] = useState(false); const [notice, setNotice] = useState(""); const [values, setValues] = useState<Record<string, string>>({}); async function submit(event: FormEvent) { event.preventDefault(); const supabase = getSupabaseClient(); if (!supabase) return; const { error } = await supabase.from("programme_activity_records").insert({ activity_type: kind, payload: values }); if (error) setNotice(`Could not save this entry: ${error.message}`); else { setOpen(false); setNotice("Saved to database"); } } function inputFor(field: string) { const key = keyFor(field); const value = values[key] ?? ""; const update = (next: string) => setValues({ ...values, [key]: next }); if (field.includes("Date")) return <input type="date" required value={value} onChange={(event) => update(event.target.value)} />; if (field.includes("link")) return <input type="url" placeholder="https://" value={value} onChange={(event) => update(event.target.value)} />; if (field.includes("notes") || field.includes("responses") || field.includes("observations") || field.includes("Challenges") || field.includes("conversation")) return <input value={value} onChange={(event) => update(event.target.value)} />; if (field === "School/Partner") return <select required value={value} onChange={(event) => update(event.target.value)}><option value="">Select…</option>{schoolNames2026.map((school) => <option key={school}>{school}</option>)}</select>; return <select required value={value} onChange={(event) => update(event.target.value)}><option value="">Select…</option><option>Term 1</option><option>Term 2</option><option>In-person</option><option>Online</option><option>School-wise</option><option>Grade-wise</option><option>One to One</option></select>; } return <><button className="primary-button" onClick={() => { setNotice(""); setOpen(true); }}>{setting.button}</button>{notice && !open && <span className="entry-saved">{notice}</span>}{open && <div className="modal-backdrop"><form className="modal" onSubmit={submit}><div className="modal-heading"><div><p className="eyebrow">{setting.eyebrow}</p><h2>{setting.title}</h2></div><button className="icon-button" type="button" onClick={() => setOpen(false)}>×</button></div><div className="form-grid">{setting.fields.map((field) => <label key={field}>{field}{inputFor(field)}</label>)}</div>{notice && <p className="form-error">{notice}</p>}<div className="modal-footer"><button className="secondary-button" type="button" onClick={() => setOpen(false)}>Cancel</button><button className="primary-button" type="submit">Save entry</button></div></form></div>}</>; }
export function DashboardEntry({ kind }: { kind: EntryKind }) { return kind === "conversation" ? <ConversationEntry /> : <GenericDashboardEntry kind={kind} />; }
