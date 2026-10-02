"use client";

import { FormEvent, useEffect, useState } from "react";
import { getSupabaseClient } from "@/lib/supabase";

type Option = { id: string; name: string };
type Related<T> = T | T[] | null;
type GroupRow = { id: string; group_name: string; school_grade_divisions: Related<{ school_partner_id: string; grade: number }> };
type GroupOption = Option & { grade: number };
type Learner = { enrolmentId: string; name: string; uid: string };
type EnrolmentRow = { id: string; students: Related<{ name: string; student_uid: string; status: string }> };
const first = <T,>(value: Related<T>) => Array.isArray(value) ? value[0] : value;

const obsK3 = [
  "Self awareness — Emotions", "Self awareness — Goals & hopes", "Self awareness — Strengths & areas of improvement",
  "Self management — Work towards goals for self", "Self management — Direct thoughts & feelings", "Self management — Prioritise actions",
  "Social awareness — Impact on others", "Social awareness — Understand others' feelings", "Social awareness — Interdependence",
  "Relationship skills — Conflict resolution", "Relationship skills — Compassionate & fair", "Relationship skills — Provide help",
  "Responsible decision making — Consider all", "Responsible decision making — Information gathering", "Responsible decision making — Alternate thinking & consequences"
];
const obs4to10 = [
  "Self awareness — Emotions", "Self awareness — Values & context of experiences", "Self awareness — Goals & hopes", "Self awareness — Strengths & areas of improvement", "Self awareness — Impact on behaviour", "Self awareness — Identities",
  "Self management — Focus on present", "Self management — Work towards goals", "Self management — Direct thoughts & feelings", "Self management — Prioritise actions", "Self management — Self compassion", "Self management — Seek help",
  "Social awareness — Impact on others", "Social awareness — Understand others' feelings", "Social awareness — Different perspectives", "Social awareness — Gratitude", "Social awareness — Diverse and unjust norms", "Social awareness — Adapt actions", "Social awareness — Structural understanding", "Social awareness — Interdependence",
  "Relationship — Communicate needs", "Relationship — Listen", "Relationship — Group work", "Relationship — Conflict resolution", "Relationship — Trusting relationships", "Relationship — Compassionate & fair", "Relationship — Provide help",
  "Responsible decision making — Wellbeing of community", "Responsible decision making — Consider all", "Responsible decision making — Information gathering", "Responsible decision making — Alternate thinking & consequences", "Responsible decision making — Accept consequences"
];
const sr = [
  "SA1 — I can describe my mood and how I am feeling in different situations and different times.",
  "SA2 — I can recognize what values are important to me and why.",
  "SA3 — I can identify what my needs are in my life and how to work towards them.",
  "SA1 — When I am feeling anxious about something I can figure out why.",
  "SA4 — I spend time in doing the activities that I am good at/like.",
  "SA6 — I can describe how my experiences have shaped who I am.",
  "SA5 — I can understand why we behave differently when we are in different moods.",
  "SM1 — When I get distracted during an activity I am able to focus back on it.",
  "SM6 — I know how to get help when I'm having trouble with a classmate.",
  "SM2 — When I have a major exam, project or important task, I make a plan and work towards it.",
  "SM3 — When I make a mistake, I admit it and reflect on the reasons.",
  "SM6 — When I need help I ask for it.",
  "SM3 — When I do badly on a test, I try not to dwell on it and focus on what I can do now.",
  "SO4 — I communicate my gratitude to my friends, family, caregivers, teachers etc.",
  "SO6 — I’m careful when I use things that are not mine.",
  "SO2 — I know how I feel when others are angry or disappointed with me.",
  "SO1 — I recognize when something I do makes someone happy, upset, or angry.",
  "SO3 — I learn from people with different opinions than me.",
  "RS3 — I contribute while working in groups.",
  "RS5 — Others confide their problems in me.",
  "RS6 — I take actions in support of others when they are not treated well.",
  "RS4 — I find different ways to end a disagreement respectfully.",
  "RS1 — When I am not treated well I communicate it to the person.",
  "RS6 — If I do something that upsets someone, I apologize and take action required in that situation.",
  "RS7 — When I see someone is in trouble I find ways to help them.",
  "RD4 — I think about what might happen before making a decision.",
  "RD1 — I contribute to work that improves my area or the place I live in.",
  "RD2 — I ensure that there are more positive outcomes when making a choice.",
  "RD4 — I consider the pros and cons of the strategy before deciding to use it.",
  "RD5 — When I realise that I have made a poor decision, I try to learn from it and take responsibility for consequences."
];
const typeLabel: Record<string, string> = { obs_k_to_3: "OBS (K to 3)", obs_4_to_10: "OBS (4 to 10)", sjt: "SJT", sr: "SR" };

export function AssessmentEntry() {
  const [open, setOpen] = useState(false); const [notice, setNotice] = useState(""); const [type, setType] = useState(""); const [stage, setStage] = useState(""); const [school, setSchool] = useState(""); const [group, setGroup] = useState("");
  const [schools, setSchools] = useState<Option[]>([]); const [groups, setGroups] = useState<GroupOption[]>([]); const [learners, setLearners] = useState<Learner[]>([]); const [selected, setSelected] = useState<Learner | null>(null); const [date, setDate] = useState(""); const [responses, setResponses] = useState<Record<string, string>>({});
  const questions = type === "obs_k_to_3" ? obsK3 : type === "obs_4_to_10" ? obs4to10 : type === "sr" ? sr : [];
  const selectedGroup = groups.find((item) => item.id === group);
  const eligibilityError = selectedGroup && type === "obs_k_to_3" && selectedGroup.grade > 3 ? "OBS (K to 3) is only valid for Grades 1, 2 and 3. Choose OBS (4 to 10) for this group." : selectedGroup && type === "obs_4_to_10" && selectedGroup.grade < 4 ? "OBS (4 to 10) is only valid for Grades 4 to 10. Choose OBS (K to 3) for this group." : "";
  useEffect(() => { if (!notice) return; const timer = window.setTimeout(() => setNotice(""), 5000); return () => window.clearTimeout(timer); }, [notice]);
  useEffect(() => { if (!open) return; const supabase = getSupabaseClient(); if (!supabase) return; supabase.from("schools_partners").select("id,name").eq("status", "active").order("name").then(({ data, error }) => { if (error) setNotice(`Could not load Schools/Partners: ${error.message}`); else setSchools((data ?? []) as Option[]); }); }, [open]);
  useEffect(() => { const supabase = getSupabaseClient(); if (!supabase || !school) { setGroups([]); setGroup(""); return; } supabase.from("groups").select("id,group_name,school_grade_divisions!inner(school_partner_id,grade)").eq("status", "active").order("group_name").then(({ data, error }) => { if (error) { setNotice(`Could not load Groups: ${error.message}`); return; } setGroups(((data ?? []) as GroupRow[]).flatMap((item) => (() => { const structure = first(item.school_grade_divisions); return structure?.school_partner_id === school ? [{ id: item.id, name: item.group_name, grade: structure.grade }] : []; })())); }); }, [school]);
  useEffect(() => { const supabase = getSupabaseClient(); if (!supabase || !group || eligibilityError) { setLearners([]); return; } supabase.from("student_enrolments").select("id,students!inner(name,student_uid,status)").eq("group_id", group).eq("status", "active").then(({ data, error }) => { if (error) { setNotice(`Could not load active students: ${error.message}`); return; } setLearners(((data ?? []) as EnrolmentRow[]).flatMap((row) => { const student = first(row.students); return student?.status === "active" ? [{ enrolmentId: row.id, name: student.name, uid: student.student_uid }] : []; }).sort((a, b) => a.name.localeCompare(b.name))); }); }, [group, eligibilityError]);
  function fill(student: Learner) { if (eligibilityError) { setNotice(eligibilityError); return; } if (!questions.length) { setNotice("SJT items will be added when provided."); return; } setSelected(student); setDate(""); setResponses({}); }
  async function save(event: FormEvent) { event.preventDefault(); if (eligibilityError) { setNotice(eligibilityError); return; } if (!selected || !date || Object.keys(responses).length !== questions.length) { setNotice("Enter a date and all 1–4 ratings before saving."); return; } const supabase = getSupabaseClient(); if (!supabase) return; const { error } = await supabase.from("assessment_records").upsert({ assessment_type: type, assessment_stage: stage, group_id: group, student_enrolment_id: selected.enrolmentId, assessment_date: date, item_responses: responses }, { onConflict: "assessment_type,assessment_stage,student_enrolment_id,assessment_date" }); if (error) { setNotice(`Could not save assessment: ${error.message}`); return; } setSelected(null); setNotice(`${selected.name}'s assessment has been saved.`); }
  return <><button className="primary-button" onClick={() => { setNotice(""); setOpen(true); }}>+ Add Assessment</button>{notice && !open && <span className="entry-saved" role="status">{notice}</span>}{open && <div className="modal-backdrop" role="dialog" aria-modal="true"><section className="modal educator-engagement-modal"><div className="modal-heading"><div><p className="eyebrow">Assessment data entry</p><h2>Add assessment</h2></div><button className="icon-button" type="button" onClick={() => setOpen(false)}>×</button></div><div className="form-grid"><label>Assessment Type<select required value={type} onChange={(event) => { setType(event.target.value); setSelected(null); }}><option value="">Select…</option><option value="obs_k_to_3">OBS (K to 3)</option><option value="obs_4_to_10">OBS (4 to 10)</option><option value="sjt">SJT — coming soon</option><option value="sr">SR</option></select></label><label>Assessment Stage<select required value={stage} onChange={(event) => setStage(event.target.value)}><option value="">Select…</option><option value="pre">Pre</option><option value="post">Post</option></select></label><label>School/Partner<select required value={school} onChange={(event) => setSchool(event.target.value)}><option value="">Select…</option>{schools.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><label>Group<select required disabled={!school} value={group} onChange={(event) => setGroup(event.target.value)}><option value="">{school ? "Select…" : "Choose a School/Partner first"}</option>{groups.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label></div>{eligibilityError && <p className="form-error">{eligibilityError}</p>}{type === "sjt" && <p className="form-error">SJT entry will be available after its questions are added.</p>}{type && stage && group && questions.length > 0 && !eligibilityError && <section className="classroom-history"><h3>Student List</h3><div className="session-table"><div className="session-table-head classroom-history-head"><span>Student Name</span><span>Student UID</span><span>Assessment Type</span><span>Stage</span><span>Action</span></div>{learners.map((student) => <div className="session-table-row classroom-history-row" key={student.enrolmentId}><span>{student.name}</span><span>{student.uid}</span><span>{typeLabel[type]}</span><span>{stage === "pre" ? "Pre" : "Post"}</span><span><button className="primary-button" type="button" onClick={() => fill(student)}>Fill Assessment</button></span></div>)}{!learners.length && <p className="empty-attendance">No active students are enrolled in this group.</p>}</div></section>}{notice && <p className="form-error">{notice}</p>}</section></div>}{selected && <div className="modal-backdrop" role="dialog" aria-modal="true"><form className="modal educator-engagement-modal" onSubmit={save}><div className="modal-heading"><div><p className="eyebrow">{typeLabel[type]} · {stage === "pre" ? "Pre" : "Post"}</p><h2>{selected.name}</h2></div><button className="icon-button" type="button" onClick={() => setSelected(null)}>×</button></div><div className="form-grid"><label>Date<input required type="date" value={date} onChange={(event) => setDate(event.target.value)} /></label></div><div className="assessment-question-list">{questions.map((question, index) => <label key={question}><strong>{index + 1}. {question}</strong><select required value={responses[String(index)] || ""} onChange={(event) => setResponses((current) => ({ ...current, [String(index)]: event.target.value }))}><option value="">Rate 1–4</option><option value="1">1</option><option value="2">2</option><option value="3">3</option><option value="4">4</option></select></label>)}</div><div className="modal-footer"><button className="secondary-button" type="button" onClick={() => setSelected(null)}>Cancel</button><button className="primary-button" type="submit">Save assessment</button></div></form></div>}</>;
}
