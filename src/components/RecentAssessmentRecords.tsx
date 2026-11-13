"use client";

import { useEffect, useMemo, useState } from "react";
import { getSupabaseClient } from "@/lib/supabase";
import { useProgrammeAccess } from "@/components/ProgrammeContext";

type Option = { id: string; name: string };
type Group = { id: string; group_name: string; school_grade_divisions: { school_partner_id: string } | { school_partner_id: string }[] | null };
type Row = { id: string; assessment_type: string; assessment_stage: string; assessment_date: string; item_responses: Record<string, string>; groupId: string; academicGrade: number; schoolId: string; school: string; group: string; studentName: string; studentUid: string; enrolmentId: string };
const labels: Record<string, string> = { obs_k_to_3: "OBS (K to 3)", obs_4_to_10: "OBS (4 to 10)", sjt: "SJT", sr: "SR" };
const first = <T,>(value: T | T[] | null | undefined) => Array.isArray(value) ? value[0] : value;

export function RecentAssessmentRecords() {
  const access = useProgrammeAccess();
  const [type, setType] = useState(""); const [schoolId, setSchoolId] = useState(""); const [groupId, setGroupId] = useState(""); const [date, setDate] = useState("");
  const [schools, setSchools] = useState<Option[]>([]); const [groups, setGroups] = useState<Group[]>([]); const [records, setRecords] = useState<Row[]>([]); const [notice, setNotice] = useState("");
  const facilitatorOnly = access.roleCode === "facilitator" && !access.isOrgWide;

  useEffect(() => {
    const supabase = getSupabaseClient(); if (!supabase) return;
    void Promise.all([
      supabase.from("schools_partners").select("id,name").eq("status", "active").order("name"),
      supabase.from("groups").select("id,group_name,school_grade_divisions!inner(school_partner_id)").eq("status", "active").order("group_name"),
    ]).then(([schoolResult, groupResult]) => {
      if (schoolResult.error || groupResult.error) { setNotice(`Could not load filters: ${schoolResult.error?.message || groupResult.error?.message}`); return; }
      setSchools((schoolResult.data ?? []) as Option[]); setGroups((groupResult.data ?? []) as Group[]);
    });
  }, []);
  const visibleSchools = useMemo(() => schools.filter((item) => !facilitatorOnly || access.schoolIds.includes(item.id)), [schools, access.schoolIds.join(","), facilitatorOnly]);
  const visibleGroups = useMemo(() => groups.filter((item) => (!facilitatorOnly || access.groupIds.includes(item.id)) && (!schoolId || first(item.school_grade_divisions)?.school_partner_id === schoolId)), [groups, schoolId, access.groupIds.join(","), facilitatorOnly]);
  useEffect(() => { if (groupId && !visibleGroups.some((item) => item.id === groupId)) setGroupId(""); }, [groupId, visibleGroups]);

  async function load() {
    const supabase = getSupabaseClient(); if (!supabase) return; setNotice("");
    const { data, error } = await supabase.from("assessment_records").select("id,assessment_type,assessment_stage,assessment_date,item_responses,group_id,student_enrolment_id,student_enrolments!inner(students!inner(name,student_uid),programme_group:groups!student_enrolments_programme_group_id_fkey(group_name,school_grade_divisions!inner(school_partner_id,schools_partners!inner(name))),academic_group:groups!student_enrolments_group_id_fkey(school_grade_divisions!inner(grade)))").order("assessment_date", { ascending: false }).limit(200);
    if (error) { setNotice(`Could not load assessment records: ${error.message}`); return; }
    const rows = ((data ?? []) as any[]).flatMap((item) => {
      const enrolment = first(item.student_enrolments); const student = first(enrolment?.students); const group = first(enrolment?.programme_group); const structure = first(group?.school_grade_divisions); const academic = first(enrolment?.academic_group); const school = first(structure?.schools_partners);
      if (!student || !group || !structure || !school || (facilitatorOnly && !access.groupIds.includes(item.group_id)) || (type && item.assessment_type !== type) || (schoolId && structure.school_partner_id !== schoolId) || (groupId && item.group_id !== groupId) || (date && item.assessment_date !== date)) return [];
      return [{ id: item.id, assessment_type: item.assessment_type, assessment_stage: item.assessment_stage, assessment_date: item.assessment_date, item_responses: item.item_responses || {}, groupId: item.group_id, academicGrade: Number(first(academic?.school_grade_divisions)?.grade), schoolId: structure.school_partner_id, school: school.name, group: group.group_name, studentName: student.name, studentUid: student.student_uid, enrolmentId: item.student_enrolment_id }];
    }).slice(0, 50) as Row[];
    setRecords(rows);
  }
  useEffect(() => { void load(); }, [type, schoolId, groupId, date, access.groupIds.join(","), facilitatorOnly]);
  const edit = (record: Row) => window.dispatchEvent(new CustomEvent("apni-shala-edit-assessment", { detail: record }));
  async function remove(record: Row) { if (!window.confirm(`Delete ${labels[record.assessment_type] || record.assessment_type} for ${record.studentName}? This cannot be undone.`)) return; const supabase = getSupabaseClient(); if (!supabase) return; const { error } = await supabase.from("assessment_records").delete().eq("id", record.id); if (error) { setNotice(`Could not delete assessment: ${error.message}`); return; } setNotice("Assessment deleted successfully."); await load(); }

  return <article className="panel wide recent-assessment-records">
    <div className="panel-heading"><div><p className="eyebrow">Latest records</p><h2>Latest 50 assessments</h2><p>Latest assessment records by type and student.</p></div><button className="secondary-button" type="button" onClick={() => { setType(""); setSchoolId(""); setGroupId(""); setDate(""); }}>Reset filters</button></div>
    <div className="form-grid recent-record-filters">
      <label>Entry type<select value={type} onChange={(event) => setType(event.target.value)}><option value="">All assessment types</option>{Object.entries(labels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <label>School/Partner<select value={schoolId} onChange={(event) => setSchoolId(event.target.value)}><option value="">All Schools/Partners</option>{visibleSchools.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      <label>Programme Group<select value={groupId} onChange={(event) => setGroupId(event.target.value)}><option value="">All Groups</option>{visibleGroups.map((item) => <option key={item.id} value={item.id}>{item.group_name}</option>)}</select></label>
      <label>Date<input type="date" value={date} onChange={(event) => setDate(event.target.value)} /></label>
    </div>
    {notice && <p className="form-error">{notice}</p>}
    <div className="session-table recent-record-table assessment-recent-table">
      <div className="session-table-head"><span>Type</span><span>Date</span><span>School/Partner</span><span>Programme Group</span><span>Student Name-ID</span><span>Actions</span></div>
      {records.map((record) => <div className="session-table-row" key={record.id}><span>{labels[record.assessment_type] || record.assessment_type}<small>{record.assessment_stage === "pre" ? "Pre" : "Post"}</small></span><span>{record.assessment_date}</span><span>{record.school}</span><span>{record.group}</span><span className="student-name-id"><strong>{record.studentName}</strong><small>{record.studentUid}</small></span><span className="conversation-actions"><button className="secondary-button icon-action" type="button" title="Edit assessment" aria-label="Edit assessment" onClick={() => edit(record)}>✎</button><button className="danger-icon-button" type="button" title="Delete assessment" aria-label="Delete assessment" onClick={() => void remove(record)}>🗑</button></span></div>)}
      {!records.length && <p className="empty-attendance">No assessment records match these filters.</p>}
    </div>
  </article>;
}
