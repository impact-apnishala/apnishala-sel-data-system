"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { getSupabaseClient } from "@/lib/supabase";

type Option = { id: string; name: string };
const first = <T,>(value: T | T[] | null | undefined) => Array.isArray(value) ? value[0] : value;
const download = (rows: Record<string, unknown>[], filename: string) => { const headers = [...new Set(rows.flatMap((row) => Object.keys(row)))]; const escape = (value: unknown) => `"${String(value ?? "").replaceAll('"', '""')}"`; const csv = [headers.map(escape).join(","), ...rows.map((row) => headers.map((header) => escape(row[header])).join(","))].join("\n"); const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" })); const link = document.createElement("a"); link.href = url; link.download = filename; link.click(); URL.revokeObjectURL(url); };
const fetchAllPages = async <T,>(fetchPage: (from: number, to: number) => Promise<{ data: T[] | null; error: { message: string } | null }>) => {
  const records: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await fetchPage(from, from + 999);
    if (error) return { data: records, error };
    records.push(...(data ?? []));
    if ((data ?? []).length < 1000) return { data: records, error: null };
  }
};

export function ExportDataManager() {
  const [startDate, setStartDate] = useState(""); const [endDate, setEndDate] = useState(""); const [dataType, setDataType] = useState(""); const [assessmentType, setAssessmentType] = useState(""); const [school, setSchool] = useState(""); const [group, setGroup] = useState(""); const [enrollmentStatus, setEnrollmentStatus] = useState(""); const [schools, setSchools] = useState<Option[]>([]); const [groups, setGroups] = useState<Option[]>([]); const [deidentified, setDeidentified] = useState(false); const [notice, setNotice] = useState("");
  useEffect(() => { const supabase = getSupabaseClient(); if (!supabase) return; void supabase.from("schools_partners").select("id,name").eq("status", "active").order("name").then(({ data }) => setSchools((data ?? []) as Option[])); }, []);
  useEffect(() => { const supabase = getSupabaseClient(); if (!supabase || !school) { setGroups([]); setGroup(""); return; } void supabase.from("groups").select("id,group_name,school_grade_divisions!inner(school_partner_id)").eq("status", "active").order("group_name").then(({ data }) => setGroups(((data ?? []) as any[]).flatMap((row) => first(row.school_grade_divisions)?.school_partner_id === school ? [{ id: row.id, name: row.group_name }] : []))); }, [school]);
  const groupCompatible = !["educator_engagement", "caregiver_engagement"].includes(dataType);
  async function exportData() {
    if (!dataType) { setNotice("Choose a data type."); return; }
    if (dataType === "assessment" && !assessmentType) { setNotice("Choose one assessment type before exporting."); return; }
    if (dataType !== "enrolment" && (!startDate || !endDate)) { setNotice("Choose a start and end date for this data type. Leave dates blank only to export all enrolment data."); return; }
    if (startDate && endDate && startDate > endDate) { setNotice("Start date must be on or before end date."); return; }
    const supabase = getSupabaseClient(); if (!supabase) return; let rows: Record<string, unknown>[] = [];
    if (dataType === "enrolment") {
      const enrolments: any[] = [];
      for (let from = 0; ; from += 1000) {
        let query: any = supabase.from("student_enrolments").select("status,academic_years(label),students!inner(student_uid,name,gender,joining_date,leaving_date),academic_groups:groups!student_enrolments_group_id_fkey(id,group_name,school_grade_divisions!inner(school_partner_id,schools_partners!inner(name))),programme_groups:groups!student_enrolments_programme_group_id_fkey(id,group_name,school_grade_divisions!inner(school_partner_id,schools_partners!inner(name)))").range(from, from + 999);
        if (group) query = query.eq("programme_group_id", group);
        if (enrollmentStatus) query = query.eq("status", enrollmentStatus);
        const { data, error } = await query;
        if (error) { setNotice(`Could not export enrolment data: ${error.message}`); return; }
        enrolments.push(...(data ?? []));
        if ((data ?? []).length < 1000) break;
      }
      rows = enrolments.flatMap((row: any) => {
        const academicGroup = first(row.academic_groups); const programmeGroup = first(row.programme_groups); const structure = first(programmeGroup?.school_grade_divisions); const student = first(row.students);
        if (school && structure?.school_partner_id !== school) return [];
        if (startDate && (!student?.joining_date || student.joining_date < startDate)) return [];
        if (endDate && (!student?.joining_date || student.joining_date > endDate)) return [];
        return [{ data_type: "Enrollment", school_partner: first(structure?.schools_partners)?.name, academic_group: academicGroup?.group_name, programme_group: programmeGroup?.group_name, academic_year: first(row.academic_years)?.label, joining_date: student?.joining_date, leaving_date: student?.leaving_date, enrolment_status: row.status, student_uid: deidentified ? "" : student?.student_uid, student_name: deidentified ? "" : student?.name, gender: student?.gender }];
      });
    }
    if (dataType === "attendance") {
      const { data, error } = await fetchAllPages<any>((from, to) => {
        let query: any = supabase.from("session_attendance").select("id,attendance_uid,status,sessions!inner(session_uid,session_date,groups!inner(id,group_name,school_grade_divisions!inner(school_partner_id,schools_partners!inner(name)))),student_enrolments!inner(students!inner(student_uid,name))").gte("sessions.session_date", startDate).lte("sessions.session_date", endDate).order("id").range(from, to);
        if (group) query = query.eq("sessions.group_id", group);
        return query;
      });
      if (error) { setNotice(`Could not export attendance data: ${error.message}`); return; }
      rows = (data ?? []).flatMap((row: any) => { const session = first(row.sessions); const groupRow = first(session?.groups); const structure = first(groupRow?.school_grade_divisions); if ((group && groupRow?.id !== group) || (school && structure?.school_partner_id !== school)) return []; const student = first(first(row.student_enrolments)?.students); return [{ data_type: "Attendance", attendance_uid: row.attendance_uid, session_uid: session?.session_uid, session_date: session?.session_date, school_partner: first(structure?.schools_partners)?.name, programme_group: groupRow?.group_name, attendance_status: row.status, student_uid: deidentified ? "" : student?.student_uid, student_name: deidentified ? "" : student?.name }]; });
    }
    if (dataType === "assessment") {
      const { data, error } = await fetchAllPages<any>((from, to) => {
        let query: any = supabase.from("assessment_records").select("id,assessment_type,assessment_stage,assessment_date,item_responses,groups!inner(id,group_name,school_grade_divisions!inner(school_partner_id,schools_partners!inner(name))),student_enrolments!inner(students!inner(student_uid,name))").gte("assessment_date", startDate).lte("assessment_date", endDate).eq("assessment_type", assessmentType).order("id").range(from, to);
        if (group) query = query.eq("group_id", group);
        return query;
      });
      if (error) { setNotice(`Could not export assessment data: ${error.message}`); return; }
      rows = (data ?? []).flatMap((row: any) => { const groupRow = first(row.groups); const structure = first(groupRow?.school_grade_divisions); if (school && structure?.school_partner_id !== school) return []; const student = first(first(row.student_enrolments)?.students); const responses = row.item_responses || {}; return [{ data_type: "Assessment", assessment_type: row.assessment_type, assessment_stage: row.assessment_stage, assessment_date: row.assessment_date, school_partner: first(structure?.schools_partners)?.name, programme_group: groupRow?.group_name, student_uid: deidentified ? "" : student?.student_uid, student_name: deidentified ? "" : student?.name, ...responses }]; });
    }
    if (dataType === "educator_engagement" || dataType === "caregiver_engagement") {
      const table = dataType === "educator_engagement" ? "educator_engagements" : "caregiver_engagements";
      const { data, error } = await supabase.from(table).select("*,schools_partners!inner(id,name)").gte("engagement_date", startDate).lte("engagement_date", endDate);
      if (error) { setNotice(`Could not export ${dataType.replaceAll("_", " ")} data: ${error.message}`); return; }
      const source = (data ?? []) as any[];
      const staffIds = [...new Set(source.flatMap((row) => row.facilitator_ids ?? []))];
      const { data: staffRows, error: staffError } = staffIds.length ? await supabase.from("staff").select("id,name,work_email").in("id", staffIds) : { data: [], error: null };
      if (staffError) { setNotice(`Could not export facilitator details: ${staffError.message}`); return; }
      const staffById = new Map((staffRows ?? []).map((item: any) => [item.id, `${item.name}${item.work_email ? ` (${item.work_email})` : ""}`]));
      rows = source.flatMap((row) => {
        const schoolRow = first(row.schools_partners);
        if (school && schoolRow?.id !== school) return [];
        const shared = { data_type: dataType === "educator_engagement" ? "Educator Engagement" : "Caregiver Engagement", engagement_date: row.engagement_date, school_partner: schoolRow?.name, facilitator_names: (row.facilitator_ids ?? []).map((id: string) => staffById.get(id) ?? id).join("; "), total_participants: row.total_participants, engagement_type: row.engagement_type, details_of_engagement: (row.engagement_details ?? []).join("; "), mode_of_engagement: row.engagement_mode, plan_link: row.plan_link, media_link: row.media_link, photo_uploaded: row.photo_uploaded, successes: row.successes, challenges: row.challenges, resources_to_share: row.resources_to_share, school_action_items: row.school_action_items, suggestions_testimonials: row.suggestions_testimonials, other_notes: row.other_notes };
        return [dataType === "educator_engagement" ? { ...shared, school_vision_values: row.school_vision_values, school_culture: row.school_culture, professional_development: row.professional_development, pedagogical_approach: row.pedagogical_approach, child_protection: row.child_protection, systems_structures_evaluation: row.systems_structures_evaluation, infrastructure_usability: row.infrastructure_usability } : { ...shared, family_engagement: row.family_engagement, communication_dignity: row.communication_dignity, partnerships: row.partnerships, school_management_committee: row.school_management_committee }];
      });
    }
    if (dataType === "one_to_one_conversation") { let query: any = supabase.from("one_to_one_conversations").select("term,conversation_date,conversation_notes,evidence_link,student_enrolments!inner(id,programme_group_id,academic_years(label),students!inner(student_uid,name),programme_groups:groups!student_enrolments_programme_group_id_fkey(id,group_name,school_grade_divisions!inner(school_partner_id,schools_partners!inner(name))))").gte("conversation_date", startDate).lte("conversation_date", endDate); const { data, error } = await query; if (error) { setNotice(`Could not export 1:1 conversations: ${error.message}`); return; } rows = (data ?? []).flatMap((row: any) => { const enrolment = first(row.student_enrolments); const groupRow = first(enrolment?.programme_groups); const structure = first(groupRow?.school_grade_divisions); if ((group && enrolment?.programme_group_id !== group) || (school && structure?.school_partner_id !== school)) return []; const student = first(enrolment?.students); return [{ data_type: "1:1 Conversation", conversation_date: row.conversation_date, term: row.term, school_partner: first(structure?.schools_partners)?.name, programme_group: groupRow?.group_name, academic_year: first(enrolment?.academic_years)?.label, conversation_notes: row.conversation_notes, evidence_link: row.evidence_link, student_uid: deidentified ? "" : student?.student_uid, student_name: deidentified ? "" : student?.name }]; }); }
    if (dataType === "classroom_conversation") { let query: any = supabase.from("classroom_conversations").select("conversation_date,conversation_month,conversation_notes,evidence_link,groups!inner(id,group_name,school_grade_divisions!inner(school_partner_id,schools_partners!inner(name)))").gte("conversation_date", startDate).lte("conversation_date", endDate); if (group) query = query.eq("group_id", group); const { data, error } = await query; if (error) { setNotice(`Could not export classroom conversations: ${error.message}`); return; } rows = (data ?? []).flatMap((row: any) => { const groupRow = first(row.groups); const structure = first(groupRow?.school_grade_divisions); if (school && structure?.school_partner_id !== school) return []; return [{ data_type: "Classroom Conversation", conversation_date: row.conversation_date, conversation_month: row.conversation_month, school_partner: first(structure?.schools_partners)?.name, programme_group: groupRow?.group_name, conversation_notes: row.conversation_notes, evidence_link: row.evidence_link }]; }); }
    if (dataType === "cofacilitation") { let query: any = supabase.from("cofacilitation_records").select("cofacilitation_date,plan_link,topic_covered,cofacilitation_notes,classroom_conversation,schools_partners!inner(id,name),groups!inner(id,group_name),educators!inner(name,email),staff!inner(name,work_email),sessions(session_uid,session_date,topic)").gte("cofacilitation_date", startDate).lte("cofacilitation_date", endDate); if (group) query = query.eq("group_id", group); const { data, error } = await query; if (error) { setNotice(`Could not export co-facilitation records: ${error.message}`); return; } rows = (data ?? []).flatMap((row: any) => { const schoolRow = first(row.schools_partners); const groupRow = first(row.groups); if (school && schoolRow?.id !== school) return []; const educator = first(row.educators); const facilitator = first(row.staff); const session = first(row.sessions); return [{ data_type: "Co-facilitation", cofacilitation_date: row.cofacilitation_date, school_partner: schoolRow?.name, programme_group: groupRow?.group_name, educator_name: educator?.name, educator_email: educator?.email, facilitator_name: facilitator?.name, facilitator_email: facilitator?.work_email, session_uid: session?.session_uid, session_date: session?.session_date, session_topic: session?.topic, plan_link: row.plan_link, topic_covered: row.topic_covered, notes_of_cofacilitation: row.cofacilitation_notes, classroom_conversation: row.classroom_conversation }]; }); }
    if (!rows.length) { setNotice("No records match the selected filters."); return; }
    download(rows, `apni-shala-export-${startDate || "all"}-to-${endDate || "all"}-${dataType}.csv`);
    const { error } = await supabase.rpc("log_export", { p_filters: { start_date: startDate, end_date: endDate, data_type: dataType, assessment_type: assessmentType || null, school_partner_id: school || null, group_id: group || null, enrollment_status: enrollmentStatus || null, deidentified }, p_row_count: rows.length });
    setNotice(error ? `Export completed, but audit logging failed: ${error.message}` : `${rows.length} record${rows.length === 1 ? "" : "s"} exported successfully.`);
  }
  return <section className="panel manager-panel"><Link className="text-button" href="/admin">← Back to Admin</Link><h2>Export Data</h2><p>Export records by date, School/Partner, Group, and data type. Leave both dates blank to export all enrolment data. Exports are logged securely.</p><div className="form-grid export-grid"><label>Start date (optional for Enrollment)<input type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} /></label><label>End date (optional for Enrollment)<input type="date" value={endDate} onChange={(event) => setEndDate(event.target.value)} /></label><label>School/Partner<select value={school} onChange={(event) => setSchool(event.target.value)}><option value="">All Schools/Partners</option>{schools.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}</select></label><label>Group<select disabled={!school || !groupCompatible} value={group} onChange={(event) => setGroup(event.target.value)}><option value="">{groupCompatible ? "All Groups" : "Not recorded for this data type"}</option>{groups.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}</select></label>
{dataType === "enrolment" && <label>Enrollment status<select value={enrollmentStatus} onChange={(event) => setEnrollmentStatus(event.target.value)}><option value="">All statuses</option><option value="active">Active</option><option value="dropout">Dropout</option><option value="pass_out">Passed out</option></select></label>}<label>Data type<select value={dataType} onChange={(event) => { setDataType(event.target.value); setAssessmentType(""); if (["educator_engagement", "caregiver_engagement"].includes(event.target.value)) setGroup(""); }}><option value="">Select…</option><option value="enrolment">Enrollment</option><option value="attendance">Attendance</option><option value="assessment">Assessments</option><option value="caregiver_engagement">Caregiver Engagement</option><option value="educator_engagement">Educator Engagement</option><option value="one_to_one_conversation">1:1 Conversations</option><option value="classroom_conversation">Classroom Conversations</option><option value="cofacilitation">Co-facilitation</option></select></label>{dataType === "assessment" && <label>Assessment type<select value={assessmentType} onChange={(event) => setAssessmentType(event.target.value)}><option value="">Select one…</option><option value="obs_k_to_3">OBS (K to 3)</option><option value="obs_4_to_10">OBS (4 to 10)</option><option value="sjt">SJT</option><option value="sr">SR</option></select></label>}</div><label className="checkbox-label"><input type="checkbox" checked={deidentified} onChange={(event) => setDeidentified(event.target.checked)} />Export de-identified student data</label><button className="primary-button" type="button" onClick={() => void exportData()}>Export data</button>{notice && <div className="manager-notice" role="status">{notice}</div>}</section>;
}
