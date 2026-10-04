"use client";

import { useEffect, useState } from "react";
import { getSupabaseClient } from "@/lib/supabase";
import { useProgrammeAccess } from "@/components/ProgrammeContext";

export type SchoolMetric = { id: string; name: string; groups: number; students: number; sessionCompletion: number; attendanceRate: number; classroomCompletion: number; oneToOneCompletion: number; educatorCompletion: number; educatorParticipation: number; caregiverCompletion: number; caregiverParticipation: number; cofacilitated: number; assessment: Record<string, number> };
const first = <T,>(value: T | T[] | null | undefined) => Array.isArray(value) ? value[0] : value;
const monthKey = (date = new Date()) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
const percent = (numerator: number, denominator: number) => denominator ? Math.round((numerator / denominator) * 100) : 0;
const months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export function useLiveProgrammeMetrics(monthFilter = "Current month", groupFilter = "") {
  const access = useProgrammeAccess(); const [data, setData] = useState<SchoolMetric[]>([]); const [loading, setLoading] = useState(true); const [updatedAt, setUpdatedAt] = useState("");
  useEffect(() => { const supabase = getSupabaseClient(); if (!supabase) return; void (async () => { setLoading(true); const today = new Date(); const monthIndex = months.indexOf(monthFilter); if (monthIndex >= 0) today.setMonth(monthIndex); const currentMonth = monthIndex >= 0 ? monthKey(today) : ""; const [{ data: schools }, { data: groups }, { data: enrolments }, { data: students }, { data: sessions }, { data: attendance }, { data: classrooms }, { data: oneToOne }, { data: educatorEngagements }, { data: caregiverEngagements }, { data: caregiverAttendance }, { data: cofacilitations }, { data: assessments }, { data: educators }] = await Promise.all([
    supabase.from("schools_partners").select("id,name").eq("status", "active").order("name"),
    supabase.from("groups").select("id,group_name,school_grade_divisions!inner(school_partner_id)").eq("status", "active"),
    supabase.from("student_enrolments").select("id,group_id,student_id,status").eq("status", "active"),
    supabase.from("students").select("id,status").eq("status", "active"),
    supabase.from("sessions").select("id,group_id,session_date,delivery_status"),
    supabase.from("session_attendance").select("status,sessions!inner(group_id,session_date)"),
    supabase.from("classroom_conversations").select("group_id,conversation_date"),
    supabase.from("one_to_one_conversations").select("student_enrolment_id,student_enrolments!inner(group_id)"),
    supabase.from("educator_engagements").select("school_partner_id,engagement_date,total_participants"),
    supabase.from("caregiver_engagements").select("school_partner_id,engagement_date,total_participants"),
    supabase.from("caregiver_attendance_sessions").select("school_partner_id,group_id,attendance_date,caregiver_attendance_records(status)"),
    supabase.from("cofacilitation_records").select("group_id,cofacilitation_date"),
    supabase.from("assessment_records").select("group_id,student_enrolment_id,assessment_type,assessment_date"),
    supabase.from("educators").select("school_partner_id,status").eq("status", "active"),
  ]);
  const permittedSchools = access.roleCode && !access.isOrgWide ? new Set(access.schoolIds) : null; const rawGroups = (groups ?? []) as any[]; const rawEnrolments = (enrolments ?? []) as any[]; const activeStudentIds = new Set(((students ?? []) as any[]).map((student) => student.id));
  const groupSchool = new Map(rawGroups.map((row) => [row.id, first(row.school_grade_divisions)?.school_partner_id])); const validSchools = ((schools ?? []) as any[]).filter((school) => !permittedSchools || permittedSchools.has(school.id));
  // The group picker uses the programme-facing group name (for example, 03-A0).
  // Apply it before every calculation, not only to the chart's visible label.
  const groupsForSchool = (schoolId: string) => rawGroups.filter((group) =>
    groupSchool.get(group.id) === schoolId
      && (!groupFilter || group.group_name === groupFilter)
      && (!access.roleCode || access.isOrgWide || !access.groupIds.length || access.groupIds.includes(group.id)),
  );
  // Always publish the independently verified reach counts first. Optional data
  // streams (assessments, engagements and attendance) must not blank enrolment data.
  setData(validSchools.map((school) => { const schoolGroups = groupsForSchool(school.id); const groupIds = new Set(schoolGroups.map((group) => group.id)); const studentCount = rawEnrolments.filter((row) => groupIds.has(row.group_id) && activeStudentIds.has(row.student_id)).length; return { id: school.id, name: school.name, groups: schoolGroups.length, students: studentCount, sessionCompletion: 0, attendanceRate: 0, classroomCompletion: 0, oneToOneCompletion: 0, educatorCompletion: 0, educatorParticipation: 0, caregiverCompletion: 0, caregiverParticipation: 0, cofacilitated: 0, assessment: { obs_k_to_3: 0, obs_4_to_10: 0, sjt: 0, sr: 0 } }; }));
  setData(validSchools.map((school) => { const schoolGroups = groupsForSchool(school.id); const groupIds = new Set(schoolGroups.map((group) => group.id)); const schoolEnrolments = rawEnrolments.filter((row) => groupIds.has(row.group_id) && activeStudentIds.has(row.student_id)); const enrolmentIds = new Set(schoolEnrolments.map((row) => row.id)); const schoolSessions = ((sessions ?? []) as any[]).filter((row) => groupIds.has(row.group_id) && String(row.session_date).startsWith(currentMonth)); const completeSessions = schoolSessions.filter((row) => row.delivery_status === "completed"); const monthAttendance = ((attendance ?? []) as any[]).filter((row) => groupIds.has(first(row.sessions)?.group_id) && String(first(row.sessions)?.session_date).startsWith(currentMonth)); const p = monthAttendance.filter((row) => row.status === "P").length; const a = monthAttendance.filter((row) => row.status === "A").length; const classroom = ((classrooms ?? []) as any[]).filter((row) => groupIds.has(row.group_id) && String(row.conversation_date).startsWith(currentMonth)).length; const one = ((oneToOne ?? []) as any[]).filter((row) => enrolmentIds.has(row.student_enrolment_id)).length; const edu = ((educatorEngagements ?? []) as any[]).filter((row) => row.school_partner_id === school.id && String(row.engagement_date).startsWith(currentMonth)); const care = ((caregiverEngagements ?? []) as any[]).filter((row) => row.school_partner_id === school.id && String(row.engagement_date).startsWith(currentMonth)); const caregiverRows = ((caregiverAttendance ?? []) as any[]).filter((row) => row.school_partner_id === school.id && (!groupFilter || row.group_id === [...groupIds][0]) && String(row.attendance_date).startsWith(currentMonth)); const caregiverPresent = caregiverRows.flatMap((row) => row.caregiver_attendance_records ?? []).filter((row: any) => row.status === "P").length; const cofac = ((cofacilitations ?? []) as any[]).filter((row) => groupIds.has(row.group_id) && String(row.cofacilitation_date).startsWith(currentMonth)).length; const activeEducators = ((educators ?? []) as any[]).filter((row) => row.school_partner_id === school.id).length; const assessment: Record<string, number> = {}; for (const type of ["obs_k_to_3", "obs_4_to_10", "sjt", "sr"]) assessment[type] = percent(((assessments ?? []) as any[]).filter((row) => groupIds.has(row.group_id) && row.assessment_type === type).length, schoolEnrolments.length); return { id: school.id, name: school.name, groups: schoolGroups.length, students: schoolEnrolments.length, sessionCompletion: percent(completeSessions.length, schoolGroups.length * 4), attendanceRate: percent(p, p + a), classroomCompletion: percent(classroom, schoolGroups.length), oneToOneCompletion: percent(one, schoolEnrolments.length * 2), educatorCompletion: percent(edu.length, 1), educatorParticipation: percent(edu.reduce((sum, row) => sum + (row.total_participants || 0), 0), activeEducators), caregiverCompletion: percent(care.length, schoolGroups.length), caregiverParticipation: percent(caregiverPresent, schoolEnrolments.length), cofacilitated: cofac, assessment }; })); setUpdatedAt(new Date().toLocaleString("en-GB")); setLoading(false); })(); }, [access.roleCode, access.isOrgWide, access.schoolIds.join(","), access.groupIds.join(","), monthFilter, groupFilter]);
  return { data, loading, updatedAt };
}
