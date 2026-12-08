"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { getSupabaseClient } from "@/lib/supabase";

type Option = { id: string; name: string };
type GroupOption = { id: string; name: string; grade: number };
type Related<T> = T | T[] | null;
type GroupRow = { id: string; group_name: string; school_grade_divisions: Related<{ school_partner_id: string; grade: number }> };

const first = <T,>(value: Related<T>) => Array.isArray(value) ? value[0] : value;
const checkboxFields = [
  ["recall_definition", "Able to Recall Definition or session"],
  ["explain_relate", "Able to Explain / Relate Concept"],
  ["personal_examples", "Able to Share Personal Examples"],
  ["imagines_application", "Imagines Application in Own Context"],
] as const;

export function FormativeAssessmentEntry() {
  const [open, setOpen] = useState(false);
  const [notice, setNotice] = useState("");
  const [schools, setSchools] = useState<Option[]>([]);
  const [groups, setGroups] = useState<GroupOption[]>([]);
  const [school, setSchool] = useState("");
  const [grade, setGrade] = useState("");
  const [group, setGroup] = useState("");
  const [moduleNumber, setModuleNumber] = useState("");
  const [sessionStatus, setSessionStatus] = useState("");
  const [shift, setShift] = useState("");
  const [goal, setGoal] = useState("");
  const [classroomResponses, setClassroomResponses] = useState("");
  const [toolsUsed, setToolsUsed] = useState("");
  const [observations, setObservations] = useState("");
  const [checks, setChecks] = useState<Record<string, boolean>>({});
  const [nextSteps, setNextSteps] = useState("");

  const moduleSuccess = useMemo(() => checkboxFields.reduce((count, [key]) => count + (checks[key] ? 1 : 0), 0) / checkboxFields.length * 100, [checks]);
  const clear = () => { setSchool(""); setGrade(""); setGroup(""); setModuleNumber(""); setSessionStatus(""); setShift(""); setGoal(""); setClassroomResponses(""); setToolsUsed(""); setObservations(""); setChecks({}); setNextSteps(""); };

  useEffect(() => { if (!notice) return; const timer = window.setTimeout(() => setNotice(""), 5000); return () => window.clearTimeout(timer); }, [notice]);
  useEffect(() => {
    if (!open) return;
    const supabase = getSupabaseClient(); if (!supabase) return;
    supabase.from("schools_partners").select("id,name").eq("status", "active").order("name").then(({ data, error }) => { if (error) setNotice(`Could not load Schools/Partners: ${error.message}`); else setSchools((data ?? []) as Option[]); });
  }, [open]);
  useEffect(() => {
    const supabase = getSupabaseClient(); if (!supabase || !school) { setGroups([]); setGroup(""); return; }
    supabase.from("groups").select("id,group_name,school_grade_divisions!inner(school_partner_id,grade)").eq("status", "active").order("group_name").then(({ data, error }) => {
      if (error) { setNotice(`Could not load Groups: ${error.message}`); return; }
      const options = ((data ?? []) as GroupRow[]).flatMap((row) => { const structure = first(row.school_grade_divisions); return structure?.school_partner_id === school ? [{ id: row.id, name: row.group_name, grade: Number(structure.grade) }] : []; });
      setGroups(options); setGroup("");
    });
  }, [school]);
  useEffect(() => { if (group) { const selected = groups.find((item) => item.id === group); if (selected) setGrade(String(selected.grade)); } }, [group, groups]);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!school || !grade || !group || !moduleNumber || !sessionStatus || !shift || !goal.trim() || !classroomResponses.trim() || !toolsUsed.trim() || !observations.trim() || !nextSteps.trim()) { setNotice("Complete every Formative Assessment field before saving."); return; }
    const supabase = getSupabaseClient(); if (!supabase) return;
    const { data: year } = await supabase.from("academic_years").select("id").eq("status", "active").order("start_date", { ascending: false }).limit(1).maybeSingle();
    if (!year?.id) { setNotice("Could not determine the active academic year."); return; }
    const payload = { academic_year_id: year.id, school_partner_id: school, group_id: group, grade: Number(grade), module_number: Number(moduleNumber), session_status: sessionStatus, shift: shift.trim(), goal: goal.trim(), classroom_responses: classroomResponses.trim(), assessment_tools_used: toolsUsed.trim(), facilitator_observations: observations.trim(), recall_definition: Boolean(checks.recall_definition), explain_relate: Boolean(checks.explain_relate), personal_examples: Boolean(checks.personal_examples), imagines_application: Boolean(checks.imagines_application), module_success: moduleSuccess, next_steps: nextSteps.trim() };
    const { error } = await supabase.from("formative_assessments").insert(payload);
    if (error) { setNotice(`Could not save Formative Assessment: ${error.message}`); return; }
    clear(); setNotice("Formative Assessment saved successfully."); setOpen(false);
  }

  return <>
    <button className="secondary-button" type="button" onClick={() => { setNotice(""); setOpen(true); }}>+ Formative Assessment</button>
    {notice && !open && <span className="entry-saved" role="status">{notice}</span>}
    {open && <div className="modal-backdrop" role="dialog" aria-modal="true"><section className="modal educator-engagement-modal formative-assessment-modal">
      <div className="modal-heading"><div><p className="eyebrow">Assessment data entry</p><h2>Formative Assessment</h2><p>Record the module, classroom evidence and learner responses.</p></div><button className="icon-button" type="button" onClick={() => setOpen(false)}>×</button></div>
      <form onSubmit={save}>
        <div className="form-grid">
          <label>School/Partner<select required value={school} onChange={(event) => { setSchool(event.target.value); setGrade(""); setGroup(""); }}><option value="">Select…</option>{schools.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
          <label>Grade<select required value={grade} onChange={(event) => { setGrade(event.target.value); setGroup(""); }}><option value="">Select…</option>{Array.from({ length: 10 }, (_, index) => <option key={index + 1} value={index + 1}>Grade {index + 1}</option>)}</select></label>
          <label>Group<select required disabled={!school || !grade} value={group} onChange={(event) => setGroup(event.target.value)}><option value="">{school && grade ? "Select…" : "Choose School and Grade first"}</option>{groups.filter((item) => String(item.grade) === grade).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
          <label>Type Module Number<select required value={moduleNumber} onChange={(event) => setModuleNumber(event.target.value)}><option value="">Select…</option>{Array.from({ length: 7 }, (_, index) => <option key={index + 1} value={index + 1}>{index + 1}</option>)}</select></label>
          <label>Session Status / Action<select required value={sessionStatus} onChange={(event) => setSessionStatus(event.target.value)}><option value="">Select…</option><option value="No Action Needed (Grasped)">No Action Needed (Grasped)</option><option value="Alternative Support Needed">Alternative Support Needed</option></select></label>
          <label>Shift<select required value={shift} onChange={(event) => setShift(event.target.value)}><option value="">Select…</option><option value="Morning">Morning</option><option value="Afternoon">Afternoon</option></select></label>
        </div>
        <div className="form-grid formative-text-fields">
          <label>Goal<textarea required value={goal} onChange={(event) => setGoal(event.target.value)} placeholder="What is the goal for this module?" /></label>
          <label>Classroom Responses &amp; Evidence links<textarea required value={classroomResponses} onChange={(event) => setClassroomResponses(event.target.value)} /></label>
          <label>Assessment Tools Used<textarea required value={toolsUsed} onChange={(event) => setToolsUsed(event.target.value)} /></label>
          <label>Facilitator Observations<textarea required value={observations} onChange={(event) => setObservations(event.target.value)} /></label>
        </div>
        <fieldset className="formative-checks"><legend>Learning responses</legend>{checkboxFields.map(([key, label]) => <label key={key}><input type="checkbox" checked={Boolean(checks[key])} onChange={(event) => setChecks((current) => ({ ...current, [key]: event.target.checked }))} />{label}</label>)}</fieldset>
        <label className="formative-success">Module Success <output>{moduleSuccess.toFixed(0)}%</output><small>Calculated from the four learning-response indicators.</small></label>
        <label className="formative-next-steps">Next Steps (What needs to be done differently)<textarea required value={nextSteps} onChange={(event) => setNextSteps(event.target.value)} /></label>
        <div className="modal-footer"><button className="secondary-button" type="button" onClick={() => { clear(); setOpen(false); }}>Cancel</button><button className="primary-button" type="submit">Save Formative Assessment</button></div>
      </form>
    </section></div>}
  </>;
}
