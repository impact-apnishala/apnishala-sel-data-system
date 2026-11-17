"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useProgrammeAccess } from "@/components/ProgrammeContext";
import { getSupabaseClient } from "@/lib/supabase";
import { AcademicYearRolloverHistory } from "@/components/AcademicYearRolloverHistory";

type Related<T> = T | T[] | null | undefined;
type Group = { id: string; name: string; grade: number; division: string };
type Learner = {
  enrolmentId: string;
  studentId: string;
  name: string;
  uid: string;
  academicGroup: Group;
  programmeGroup: Group;
  proposedAcademicGroupId: string;
  proposedProgrammeGroupId: string;
  alreadyMoved: boolean;
};
type SummaryRow = { key: string; academic: string; programme: string; proposedAcademic: string; proposedProgramme: string; moved: number; total: number };

const first = <T,>(value: Related<T>) => Array.isArray(value) ? value[0] : value;
const groupLabel = (group?: Group) => group?.name || "No group selected";

export function AcademicYearRollover() {
  const access = useProgrammeAccess();
  const [years, setYears] = useState<{ id: string; label: string }[]>([]);
  const [schools, setSchools] = useState<{ id: string; name: string }[]>([]);
  const [fromYear, setFromYear] = useState("");
  const [toYear, setToYear] = useState("");
  const [schoolId, setSchoolId] = useState("");
  const [programmeGroupId, setProgrammeGroupId] = useState("");
  const [learners, setLearners] = useState<Learner[]>([]);
  const [sourceGroups, setSourceGroups] = useState<Group[]>([]);
  const [targetGroups, setTargetGroups] = useState<Group[]>([]);
  const [bulkAcademicGroupId, setBulkAcademicGroupId] = useState("");
  const [bulkProgrammeGroupId, setBulkProgrammeGroupId] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [saving, setSaving] = useState(false);

  const isAdmin = access.roleCode === "admin";
  const selected = useMemo(() => learners.filter((learner) => learner.proposedAcademicGroupId && learner.proposedProgrammeGroupId), [learners]);
  const summary = useMemo<SummaryRow[]>(() => {
    const rows = new Map<string, SummaryRow>();
    learners.forEach((learner) => {
      const key = `${learner.academicGroup.id}:${learner.programmeGroup.id}:${learner.proposedAcademicGroupId}:${learner.proposedProgrammeGroupId}`;
      const existing = rows.get(key) ?? { key, academic: groupLabel(learner.academicGroup), programme: groupLabel(learner.programmeGroup), proposedAcademic: groupLabel(targetGroups.find((group) => group.id === learner.proposedAcademicGroupId)), proposedProgramme: groupLabel(targetGroups.find((group) => group.id === learner.proposedProgrammeGroupId)), moved: 0, total: 0 };
      existing.total += 1;
      if (learner.alreadyMoved) existing.moved += 1;
      rows.set(key, existing);
    });
    return [...rows.values()].sort((a, b) => a.academic.localeCompare(b.academic) || a.programme.localeCompare(b.programme));
  }, [learners, targetGroups]);

  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase || !isAdmin) return;
    void Promise.all([
      supabase.from("academic_years").select("id,label").eq("status", "active").order("start_date"),
      supabase.from("schools_partners").select("id,name").eq("status", "active").order("name"),
    ]).then(([yearResult, schoolResult]) => {
      if (yearResult.error || schoolResult.error) { setNotice(`Could not load rollover settings: ${yearResult.error?.message || schoolResult.error?.message}`); return; }
      const availableYears = yearResult.data ?? [];
      setYears(availableYears);
      setSchools(schoolResult.data ?? []);
      if (availableYears.length >= 2) {
        setFromYear((current) => current || availableYears[availableYears.length - 2].id);
        setToYear((current) => current || availableYears[availableYears.length - 1].id);
      }
    });
  }, [isAdmin]);

  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase || !fromYear || !schoolId) { setSourceGroups([]); return; }
    void supabase.from("groups").select("id,group_name,school_grade_divisions!inner(grade,division,school_partner_id,academic_year_id)").eq("status", "active").eq("school_grade_divisions.school_partner_id", schoolId).eq("school_grade_divisions.academic_year_id", fromYear).order("group_name").then(({ data, error }) => {
      if (error) { setNotice(`Could not load Programme Groups: ${error.message}`); return; }
      const groups = ((data ?? []) as { id: string; group_name: string; school_grade_divisions: Related<{ grade: number; division: string }> }[]).flatMap((row) => {
        const structure = first(row.school_grade_divisions);
        return structure ? [{ id: row.id, name: row.group_name, grade: structure.grade, division: structure.division }] : [];
      });
      setSourceGroups(groups);
    });
  }, [fromYear, schoolId]);

  async function loadStudents() {
    if (!fromYear || !toYear || !schoolId || !programmeGroupId) { setNotice("Choose the current academic year, next academic year, School/Partner, and Programme Group first."); return; }
    if (fromYear === toYear) { setNotice("Choose two different academic years."); return; }
    const supabase = getSupabaseClient();
    if (!supabase) return;
    setLoading(true); setNotice(""); setLearners([]); setBulkAcademicGroupId(""); setBulkProgrammeGroupId("");
    const targetResult = await supabase.from("groups").select("id,group_name,school_grade_divisions!inner(grade,division,school_partner_id,academic_year_id)").eq("status", "active").eq("school_grade_divisions.school_partner_id", schoolId).eq("school_grade_divisions.academic_year_id", toYear).order("group_name");
    if (targetResult.error) { setLoading(false); setNotice(`Could not load next-year groups: ${targetResult.error.message}`); return; }
    const targets = ((targetResult.data ?? []) as { id: string; group_name: string; school_grade_divisions: Related<{ grade: number; division: string }> }[]).flatMap((row) => {
      const structure = first(row.school_grade_divisions);
      return structure ? [{ id: row.id, name: row.group_name, grade: structure.grade, division: structure.division }] : [];
    });
    setTargetGroups(targets);
    const sourceResult = await supabase.from("student_enrolments").select("id,student_id,group_id,programme_group_id,students!inner(name,student_uid,status),academic_group:groups!student_enrolments_group_id_fkey(id,group_name,school_grade_divisions!inner(grade,division,school_partner_id)),programme_group:groups!student_enrolments_programme_group_id_fkey(id,group_name,school_grade_divisions!inner(grade,division,school_partner_id))").eq("academic_year_id", fromYear).eq("programme_group_id", programmeGroupId).eq("status", "active");
    if (sourceResult.error) { setLoading(false); setNotice(`Could not load active students: ${sourceResult.error.message}`); return; }
    const sourceRows = ((sourceResult.data ?? []) as unknown as { id: string; student_id: string; students: Related<{ name: string; student_uid: string; status: string }>; academic_group: Related<{ id: string; group_name: string; school_grade_divisions: Related<{ grade: number; division: string; school_partner_id: string }> }>; programme_group: Related<{ id: string; group_name: string; school_grade_divisions: Related<{ grade: number; division: string; school_partner_id: string }> }> }[]).flatMap((row) => {
      const student = first(row.students); const academic = first(row.academic_group); const programme = first(row.programme_group); const academicStructure = first(academic?.school_grade_divisions); const programmeStructure = first(programme?.school_grade_divisions);
      if (!student || student.status !== "active" || !academic || !programme || academicStructure?.school_partner_id !== schoolId || programmeStructure?.school_partner_id !== schoolId) return [];
      return [{ enrolmentId: row.id, studentId: row.student_id, name: student.name, uid: student.student_uid, academicGroup: { id: academic.id, name: academic.group_name, grade: academicStructure.grade, division: academicStructure.division }, programmeGroup: { id: programme.id, name: programme.group_name, grade: programmeStructure?.grade ?? 0, division: programmeStructure?.division ?? "" } }];
    });
    const targetEnrolments = sourceRows.length ? await supabase.from("student_enrolments").select("student_id,group_id,programme_group_id").eq("academic_year_id", toYear).in("student_id", sourceRows.map((row) => row.studentId)) : { data: [], error: null };
    if (targetEnrolments.error) { setLoading(false); setNotice(`Could not check existing rollover records: ${targetEnrolments.error.message}`); return; }
    const existingByStudent = new Map((targetEnrolments.data ?? []).map((row) => [row.student_id, row]));
    const nextLearners = sourceRows.map((row) => {
      const existing = existingByStudent.get(row.studentId);
      return { ...row, proposedAcademicGroupId: existing?.group_id || "", proposedProgrammeGroupId: existing?.programme_group_id || "", alreadyMoved: Boolean(existing) };
    }).sort((a, b) => a.name.localeCompare(b.name));
    setLearners(nextLearners); setLoading(false);
    setNotice(nextLearners.length ? `${nextLearners.length} active student${nextLearners.length === 1 ? "" : "s"} loaded. ${nextLearners.filter((row) => row.alreadyMoved).length} already have an enrolment in the next academic year.` : "No active students were found for this School/Partner and academic year.");
  }

  function updateProposal(enrolmentId: string, field: "proposedAcademicGroupId" | "proposedProgrammeGroupId", value: string) {
    setLearners((current) => current.map((learner) => learner.enrolmentId === enrolmentId ? { ...learner, [field]: value } : learner));
  }

  function applyProposalToAll(field: "proposedAcademicGroupId" | "proposedProgrammeGroupId", value: string) {
    const groupId = value === "__clear__" ? "" : value;
    setLearners((current) => current.map((learner) => ({ ...learner, [field]: groupId })));
    if (field === "proposedAcademicGroupId") setBulkAcademicGroupId(value === "__clear__" ? "" : value);
    else setBulkProgrammeGroupId(value === "__clear__" ? "" : value);
  }

  async function confirmRollover() {
    if (!selected.length) { setReviewing(false); setNotice("Select at least one student to move forward."); return; }
    const incomplete = selected.find((learner) => !learner.proposedAcademicGroupId || !learner.proposedProgrammeGroupId);
    if (incomplete) { setReviewing(false); setNotice(`Choose both proposed groups for ${incomplete.name} before saving.`); return; }
    const supabase = getSupabaseClient();
    if (!supabase) return;
    setSaving(true);
    const payload = selected.map((learner) => ({ student_id: learner.studentId, group_id: learner.proposedAcademicGroupId, programme_group_id: learner.proposedProgrammeGroupId }));
    const { error } = await supabase.rpc("run_academic_year_rollover", { p_source_academic_year_id: fromYear, p_source_programme_group_id: programmeGroupId, p_target_academic_year_id: toYear, p_rows: payload });
    setSaving(false);
    if (error) { setNotice(`Could not save the rollover: ${error.message}`); return; }
    setReviewing(false); setNotice(`Academic year rollover saved. ${selected.length} student${selected.length === 1 ? "" : "s"} now have enrolment records in the next academic year.`);
    await loadStudents();
  }

  if (!isAdmin) return <section className="panel manager-panel"><Link className="text-button" href="/admin">← Back to Admin</Link><h2>Academic Year Rollover</h2><p className="form-error">This function is available only to Admin users.</p></section>;

  return <section className="panel manager-panel rollover-panel"><Link className="text-button" href="/admin">← Back to Admin</Link><div className="manager-header"><div><h2>Academic Year Rollover</h2><p>Create next-year enrolments for selected students without changing their historical records.</p></div></div><div className="form-grid rollover-settings"><label>Current academic year<select value={fromYear} onChange={(event) => { setFromYear(event.target.value); setProgrammeGroupId(""); setLearners([]); }}><option value="">Select…</option>{years.map((year) => <option key={year.id} value={year.id}>{year.label}</option>)}</select></label><label>Next academic year<select value={toYear} onChange={(event) => { setToYear(event.target.value); setLearners([]); }}><option value="">Select…</option>{years.map((year) => <option key={year.id} value={year.id}>{year.label}</option>)}</select></label><label>School/Partner<select value={schoolId} onChange={(event) => { setSchoolId(event.target.value); setProgrammeGroupId(""); setLearners([]); }}><option value="">Select…</option>{schools.map((school) => <option key={school.id} value={school.id}>{school.name}</option>)}</select></label><label>Programme Group<select disabled={!schoolId || !fromYear} value={programmeGroupId} onChange={(event) => { setProgrammeGroupId(event.target.value); setLearners([]); }}><option value="">{schoolId && fromYear ? "Select Programme Group…" : "Select School/Partner first"}</option>{sourceGroups.map((group) => <option key={group.id} value={group.id}>{group.name}</option>)}</select></label></div><button className="primary-button" type="button" disabled={loading} onClick={() => void loadStudents()}>{loading ? "Loading students…" : "Load students"}</button>{notice && <div className="manager-notice" role="status">{notice}</div>}{learners.length > 0 && <><div className="rollover-bulk-controls"><strong>Apply a proposed group to all loaded students</strong><label>Proposed next academic group<select value={bulkAcademicGroupId} onChange={(event) => applyProposalToAll("proposedAcademicGroupId", event.target.value)}><option value="">Choose a group…</option><option value="__clear__">Clear proposed academic groups</option>{targetGroups.map((group) => <option key={group.id} value={group.id}>{group.name}</option>)}</select></label><label>Proposed next programme group<select value={bulkProgrammeGroupId} onChange={(event) => applyProposalToAll("proposedProgrammeGroupId", event.target.value)}><option value="">Choose a group…</option><option value="__clear__">Clear proposed programme groups</option>{targetGroups.map((group) => <option key={group.id} value={group.id}>{group.name}</option>)}</select></label></div><div className="rollover-toolbar"><strong>{selected.length} of {learners.length} students ready to move forward</strong></div><div className="rollover-table-wrap"><table><thead><tr><th>Student</th><th>Current academic group</th><th>Current programme group</th><th>Proposed next academic group</th><th>Proposed next programme group</th><th>Status</th></tr></thead><tbody>{learners.map((learner) => <tr key={learner.enrolmentId}><th scope="row"><strong>{learner.name}</strong><small>{learner.uid}</small></th><td>{groupLabel(learner.academicGroup)}</td><td>{groupLabel(learner.programmeGroup)}</td><td><select value={learner.proposedAcademicGroupId} onChange={(event) => updateProposal(learner.enrolmentId, "proposedAcademicGroupId", event.target.value)}><option value="">Do not move forward</option>{targetGroups.map((group) => <option key={group.id} value={group.id}>{group.name}</option>)}</select></td><td><select value={learner.proposedProgrammeGroupId} onChange={(event) => updateProposal(learner.enrolmentId, "proposedProgrammeGroupId", event.target.value)}><option value="">Do not move forward</option>{targetGroups.map((group) => <option key={group.id} value={group.id}>{group.name}</option>)}</select></td><td>{learner.alreadyMoved ? "Already moved" : learner.proposedAcademicGroupId && learner.proposedProgrammeGroupId ? "Ready to move" : "Not moving forward"}</td></tr>)}</tbody></table></div><div className="rollover-toolbar rollover-review-action"><strong>{selected.length} student{selected.length === 1 ? "" : "s"} will be included in this rollover</strong><button className="primary-button" type="button" disabled={!selected.length} onClick={() => setReviewing(true)}>Review students to move forward</button></div><section className="rollover-summary"><h3>Rollover summary</h3><p>Shows students already moved into the selected next academic year, out of the active students in the current year.</p><div className="summary-table-wrap"><table><thead><tr><th>Current academic group</th><th>Current programme group</th><th>Next academic group</th><th>Next programme group</th><th>Moved / total students</th></tr></thead><tbody>{summary.map((row) => <tr key={row.key}><td>{row.academic}</td><td>{row.programme}</td><td>{row.proposedAcademic}</td><td>{row.proposedProgramme}</td><td>{row.moved} / {row.total}</td></tr>)}</tbody></table></div></section></>}<AcademicYearRolloverHistory onUndone={() => void loadStudents()} />{reviewing && <div className="modal-backdrop" role="dialog" aria-modal="true"><div className="modal rollover-review"><div className="modal-heading"><div><p className="eyebrow">Academic Year Rollover</p><h2>Review before saving</h2></div><button className="icon-button" type="button" onClick={() => setReviewing(false)}>×</button></div><p>You are about to create or update next-year enrolments for <strong>{selected.length}</strong> student{selected.length === 1 ? "" : "s"} with both proposed groups selected. Their current-year enrolments will remain unchanged.</p><p>Any existing enrolment in the selected next academic year will be updated to the proposed academic and programme groups.</p><div className="modal-footer"><button className="secondary-button" type="button" disabled={saving} onClick={() => setReviewing(false)}>Cancel</button><button className="primary-button" type="button" disabled={saving} onClick={() => void confirmRollover()}>{saving ? "Saving…" : "Confirm rollover"}</button></div></div></div>}</section>;
}

export function AcademicYearRolloverCard() {
  const access = useProgrammeAccess();
  if (access.roleCode !== "admin") return null;
  return <article className="admin-card"><div className="admin-icon">R</div><h2>Academic Year Rollover</h2><p>Move selected students into next-year academic and programme groups while preserving their history.</p><Link className="text-button" href="/admin/academic-year-rollover">Manage Academic Year Rollover</Link></article>;
}
