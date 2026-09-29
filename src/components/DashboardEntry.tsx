"use client";

import { FormEvent, useState } from "react";

type EntryKind = "conversation" | "educator" | "caregiver" | "cofacilitation" | "assessment";
const settings: Record<EntryKind, { button: string; title: string; eyebrow: string; fields: string[] }> = {
  conversation: { button: "+ Record Conversation", title: "Record conversation", eyebrow: "Classroom or one-to-one", fields: ["Conversation type", "School/Partner", "Group", "Term", "Date", "Conversation notes", "Evidence link"] },
  educator: { button: "+ Add Educator Engagement", title: "Add educator engagement", eyebrow: "Educator engagement", fields: ["Engagement type", "Mode of engagement", "School/Partner", "Grade(s)", "Division", "Date", "Plan link", "Evidence link", "Successes and observations", "Challenges"] },
  caregiver: { button: "+ Add Caregiver Engagement", title: "Add caregiver engagement", eyebrow: "Caregiver engagement", fields: ["Engagement type", "Mode of engagement", "School/Partner", "Grade(s)", "Division", "Date", "Plan link", "Evidence link", "Successes and observations", "Challenges"] },
  cofacilitation: { button: "+ Add Co-facilitation", title: "Add co-facilitation", eyebrow: "Co-facilitation", fields: ["Previously delivered SEL session", "Educator name", "Facilitator name", "Plan link", "Topic covered", "Co-facilitation notes", "Classroom conversation"] },
  assessment: { button: "+ Add Assessment", title: "Add assessment", eyebrow: "Assessment data entry", fields: ["Assessment type", "School/Partner", "Group", "Term", "Assessment date", "Student", "Item-level responses"] },
};

export function DashboardEntry({ kind }: { kind: EntryKind }) {
  const setting = settings[kind]; const [open, setOpen] = useState(false); const [saved, setSaved] = useState(false);
  function submit(event: FormEvent) { event.preventDefault(); setOpen(false); setSaved(true); }
  return <><button className="primary-button" onClick={() => { setSaved(false); setOpen(true); }}>{setting.button}</button>{saved && <span className="entry-saved">Saved</span>}{open && <div className="modal-backdrop" role="dialog" aria-modal="true"><form className="modal" onSubmit={submit}><div className="modal-heading"><div><p className="eyebrow">{setting.eyebrow}</p><h2>{setting.title}</h2></div><button className="icon-button" type="button" onClick={() => setOpen(false)}>×</button></div><div className="form-grid">{setting.fields.map((field) => <label key={field}>{field.includes("Date") ? <><span>{field}</span><input type="date" required /></> : field.includes("link") ? <><span>{field}</span><input type="url" placeholder="https://" /></> : field.includes("notes") || field.includes("responses") || field.includes("observations") || field.includes("Challenges") || field.includes("conversation") ? <><span>{field}</span><input placeholder={`Enter ${field.toLowerCase()}`} /></> : <><span>{field}</span><select required><option value="">Select…</option><option>Anand Nagar MPS</option><option>7-B</option><option>Term 1</option><option>In-person</option></select></>}</label>)}</div><div className="modal-footer"><button className="secondary-button" type="button" onClick={() => setOpen(false)}>Cancel</button><button className="primary-button" type="submit">Save entry</button></div></form></div>}</>;
}
