"use client";

import { useEffect, useMemo, useState } from "react";
import { getSupabaseClient } from "@/lib/supabase";
import { useProgrammeAccess } from "@/components/ProgrammeContext";

type Option = { id: string; name: string };
type Group = { id: string; group_name: string; school_grade_divisions: { school_partner_id: string; academic_year_id: string } | { school_partner_id: string; academic_year_id: string }[] | null };
type Row = { id: string; assessment_type: string; assessment_stage: string; assessment_date: string; item_responses: Record<string, string>; groupId: string; academicGrade: number; schoolId: string; school: string; group: string; studentName: string; studentUid: string; enrolmentId: string };
const labels: Record<string, string> = { obs_k_to_3: "OBS (K to 3)", obs_4_to_10: "OBS (4 to 10)", sjt: "SJT", sr: "SR" };
const first = <T,>(value: T | T[] | null | undefined) => Array.isArray(value) ? value[0] : value;

export function RecentAssessmentRecords({ academicYear, selectedGroupIds = [] }: { academicYear: string; selectedGroupIds?: string[] }) {
  const access = useProgrammeAccess();
  const [type, setType] = useState(""); const [schoolId, setSchoolId] = useState(""); const [groupId, setGroupId] = useState(""); const [date, setDate] = useState("");
  const [schools, setSchools] = useState<Option[]>([]); const [groups, setGroups] = useState<Group[]>([]); const [records, setRecords] = useState<Row[]>([]); const [notice, setNotice] = useState(""); const [loading, setLoading] = useState(true); const [filtersYear, setFiltersYear] = useState("");
  const facilitatorOnly = access.roleCode === "facilitator" && !access.isOrgWide;
  const facilitatorViewActive = selectedGroupIds.length > 0;

  useEffect(() => {
    const supabase = getSupabaseClient(); let live = true;
    setFiltersYear(""); setLoading(true); setRecords([]); setGroups([]);
    if (!supabase) return () => { live = false; };
    void (async () => {
      const { data: year, error: yearError } = await supabase.from("academic_years").select("id").eq("label", academicYear).maybeSingle();
      if (yearError || !year?.id) {
        if (live) { setNotice(`Could not load academic year filters: ${yearError?.message || `Academic year ${academicYear} was not found.`}`); setSchools([]); setGroups([]); setFiltersYear(academicYear); }
        return;
      }
      const [schoolResult, groupResult] = await Promise.all([
        supabase.from("schools_partners").select("id,name").eq("status", "active").order("name"),
        supabase.from("groups").select("id,group_name,school_grade_divisions!inner(school_partner_id,academic_year_id)").eq("status", "active").eq("school_grade_divisions.academic_year_id", year.id).eq("school_grade_divisions.status", "active").order("group_name"),
      ]);
      if (!live) return;
      if (schoolResult.error || groupResult.error) { setNotice(`Could not load filters: ${schoolResult.error?.message || groupResult.error?.message}`); return; }
      setSchools((schoolResult.data ?? []) as Option[]); setGroups((groupResult.data ?? []) as Group[]); setNotice(""); setFiltersYear(academicYear);
    })();
    return () => { live = false; };
  }, [academicYear]);
  const selectedSchoolIds = useMemo(() => new Set(groups.filter((item) => selectedGroupIds.includes(item.id)).map((item) => first(item.school_grade_divisions)?.school_partner_id).filter((id): id is string => Boolean(id))), [groups, selectedGroupIds.join(",")]);
  const visibleSchools = useMemo(() => schools.filter((item) => (!facilitatorOnly || access.schoolIds.includes(item.id)) && (!facilitatorViewActive || selectedSchoolIds.has(item.id))), [schools, access.schoolIds.join(","), facilitatorOnly, facilitatorViewActive, selectedSchoolIds]);
  const visibleGroups = useMemo(() => groups.filter((item) => (!facilitatorOnly || access.groupIds.includes(item.id)) && (!facilitatorViewActive || selectedGroupIds.includes(item.id)) && (!schoolId || first(item.school_grade_divisions)?.school_partner_id === schoolId)), [groups, schoolId, access.groupIds.join(","), selectedGroupIds.join(","), facilitatorOnly, facilitatorViewActive]);
  useEffect(() => { if (groupId && !visibleGroups.some((item) => item.id === groupId)) setGroupId(""); }, [groupId, visibleGroups]);

  async function load() {
    const supabase = getSupabaseClient(); if (!supabase) return; if (filtersYear !== academicYear) { setLoading(true); return; } setNotice(""); setLoading(true);
    try {
      const queryGroupIds = visibleGroups.filter((group) => !groupId || group.id === groupId).map((group) => group.id);
      if (!queryGroupIds.length) { setRecords([]); setLoading(false); return; }
      // Keep this query flat. The previous multi-level PostgREST join could fail at
      // runtime when relationship metadata changed, leaving the table empty.
      let assessmentQuery = supabase.from("assessment_records").select("id,assessment_type,assessment_stage,assessment_date,item_responses,group_id,student_enrolment_id").order("assessment_date", { ascending: false }).limit(300);
      assessmentQuery = assessmentQuery.in("group_id", queryGroupIds);
      const { data, error } = await assessmentQuery;
      if (error) throw error;
      const assessments = (data ?? []) as any[];
      const enrolmentIds = [...new Set(assessments.map((item) => item.student_enrolment_id).filter(Boolean))];
      const enrolments = new Map<string, any>();
      for (let from = 0; from < enrolmentIds.length; from += 500) {
        const { data: rows, error: enrolmentError } = await supabase.from("student_enrolments").select("id,student_id,group_id,programme_group_id").in("id", enrolmentIds.slice(from, from + 500));
        if (enrolmentError) throw enrolmentError;
        for (const row of rows ?? []) enrolments.set(row.id, row);
      }
      const studentIds = [...new Set([...enrolments.values()].map((item) => item.student_id).filter(Boolean))];
      const students = new Map<string, any>();
      for (let from = 0; from < studentIds.length; from += 500) {
        const { data: rows, error: studentError } = await supabase.from("students").select("id,name,student_uid").in("id", studentIds.slice(from, from + 500));
        if (studentError) throw studentError;
        for (const row of rows ?? []) students.set(row.id, row);
      }
      const groupDetails = new Map<string, any>();
      const { data: groupRows, error: groupError } = await supabase.from("groups").select("id,group_name,school_grade_divisions!inner(school_partner_id,academic_year_id,grade,schools_partners!inner(name))").eq("status", "active").eq("school_grade_divisions.academic_year_id", first(visibleGroups[0]?.school_grade_divisions)?.academic_year_id || "00000000-0000-0000-0000-000000000000").eq("school_grade_divisions.status", "active");
      if (groupError) throw groupError;
      for (const row of groupRows ?? []) groupDetails.set(row.id, row);
      const rows = assessments.flatMap((item) => {
        const enrolment = enrolments.get(item.student_enrolment_id); const student = students.get(enrolment?.student_id); const group = groupDetails.get(item.group_id || enrolment?.programme_group_id); const structure = first(group?.school_grade_divisions); const school = first(structure?.schools_partners);
        if (!student || !group || !structure || !school || (facilitatorOnly && !access.groupIds.includes(item.group_id)) || (facilitatorViewActive && !selectedGroupIds.includes(item.group_id)) || (type && item.assessment_type !== type) || (schoolId && structure.school_partner_id !== schoolId) || (groupId && item.group_id !== groupId) || (date && item.assessment_date !== date)) return [];
        return [{ id: item.id, assessment_type: item.assessment_type, assessment_stage: item.assessment_stage, assessment_date: item.assessment_date, item_responses: item.item_responses || {}, groupId: item.group_id, academicGrade: Number(structure.grade), schoolId: structure.school_partner_id, school: school.name, group: group.group_name, studentName: student.name, studentUid: student.student_uid, enrolmentId: item.student_enrolment_id }];
      }).slice(0, 50) as Row[];
      setRecords(rows);
    } catch (error) {
      setRecords([]); setNotice(`Could not load assessment records: ${error instanceof Error ? error.message : "Please try again."}`);
    } finally { setLoading(false); }
  }
  useEffect(() => { void load(); }, [academicYear, filtersYear, type, schoolId, groupId, date, access.groupIds.join(","), selectedGroupIds.join(","), facilitatorOnly, visibleGroups]);
  const edit = (record: Row) => window.dispatchEvent(new CustomEvent("apni-shala-edit-assessment", { detail: record }));
  async function remove(record: Row) { if (!window.confirm(`Delete ${labels[record.assessment_type] || record.assessment_type} for ${record.studentName}? This cannot be undone.`)) return; const supabase = getSupabaseClient(); if (!supabase) return; const { error } = await supabase.from("assessment_records").delete().eq("id", record.id); if (error) { setNotice(`Could not delete assessment: ${error.message}`); return; } setNotice("Assessment deleted successfully."); await load(); }

  return <article className="panel wide recent-assessment-records">
    <div className="panel-heading"><div><p className="eyebrow">Latest records</p><h2>Latest 50 assessments</h2><p>Latest assessment records by type and student. Academic year: <strong>{academicYear}</strong>.</p></div><button className="secondary-button" type="button" onClick={() => { setType(""); setSchoolId(""); setGroupId(""); setDate(""); }}>Reset filters</button></div>
    <div className="form-grid recent-record-filters">
      <label>Entry type<select value={type} onChange={(event) => setType(event.target.value)}><option value="">All assessment types</option>{Object.entries(labels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <label>School/Partner<select value={schoolId} onChange={(event) => { setSchoolId(event.target.value); setGroupId(""); }}><option value="">All Schools/Partners</option>{visibleSchools.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      <label>Programme Group<select value={groupId} disabled={!schoolId} onChange={(event) => setGroupId(event.target.value)}><option value="">{schoolId ? "All Groups" : "Select School/Partner first"}</option>{schoolId && visibleGroups.map((item) => <option key={item.id} value={item.id}>{item.group_name}</option>)}</select></label>
      <label>Date<input type="date" value={date} onChange={(event) => setDate(event.target.value)} /></label>
    </div>
    {notice && <p className="form-error">{notice}</p>}
    <div className="session-table recent-record-table assessment-recent-table">
      <div className="session-table-head"><span>Type</span><span>Date</span><span>School/Partner</span><span>Programme Group</span><span>Student Name-ID</span><span>Actions</span></div>
      {records.map((record) => <div className="session-table-row" key={record.id}><span>{labels[record.assessment_type] || record.assessment_type}<small>{record.assessment_stage === "pre" ? "Pre" : "Post"}</small></span><span>{record.assessment_date}</span><span>{record.school}</span><span>{record.group}</span><span className="student-name-id"><strong>{record.studentName}</strong><small>{record.studentUid}</small></span><span className="conversation-actions"><button className="secondary-button icon-action" type="button" title="Edit assessment" aria-label="Edit assessment" onClick={() => edit(record)}>✎</button><button className="danger-icon-button" type="button" title="Delete assessment" aria-label="Delete assessment" onClick={() => void remove(record)}>🗑</button></span></div>)}
      {loading && <p className="filter-state">Loading records…</p>}
      {!loading && !records.length && <p className="empty-attendance">No assessment records match these filters.</p>}
    </div>
  </article>;
}
