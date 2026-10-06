"use client";

import { useEffect, useState } from "react";
import { getSupabaseClient } from "@/lib/supabase";
import { useProgrammeAccess } from "@/components/ProgrammeContext";

export type SchoolMetric = { id: string; schoolId: string; name: string; groups: number; students: number; sessionCompletion: number; attendanceRate: number; classroomCompletion: number; oneToOneCompletion: number; educatorCompletion: number; educatorParticipation: number; caregiverCompletion: number; caregiverParticipation: number; cofacilitated: number; assessment: Record<string, number> };
type Scope = { id: string; schoolId: string; name: string; groups: number; groupIds: Set<string> };
const first = <T,>(value: T | T[] | null | undefined) => Array.isArray(value) ? value[0] : value;
const monthKey = (date = new Date()) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
const percent = (numerator: number, denominator: number) => denominator ? Math.round((numerator / denominator) * 100) : 0;
const months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const assessmentDefaults = () => ({ obs_k_to_3: 0, obs_4_to_10: 0, sjt: 0, sr: 0 });

export function useLiveProgrammeMetrics(monthFilter = "Current month", groupFilter = "", facilitatorGroupIds: string[] = []) {
  const access = useProgrammeAccess();
  const [data, setData] = useState<SchoolMetric[]>([]);
  const [loading, setLoading] = useState(true);
  const [updatedAt, setUpdatedAt] = useState("");
  const selectedGroupIds = facilitatorGroupIds.slice(0, 15);

  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    let active = true;
    void (async () => {
      setLoading(true);
      const today = new Date(); const monthIndex = months.indexOf(monthFilter);
      if (monthIndex >= 0) today.setMonth(monthIndex);
      const currentMonth = monthIndex >= 0 ? monthKey(today) : "";
      const [{ data: schools }, { data: groups }, { data: enrolments }, { data: students }, { data: sessions }, { data: attendance }, { data: classrooms }, { data: oneToOne }, { data: educatorEngagements }, { data: caregiverEngagements }, { data: caregiverAttendance }, { data: cofacilitations }, { data: assessments }, { data: educators }] = await Promise.all([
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
      if (!active) return;
      const rawGroups = (groups ?? []) as any[]; const rawEnrolments = (enrolments ?? []) as any[]; const rawSchools = (schools ?? []) as any[];
      const permittedSchools = access.roleCode && !access.isOrgWide ? new Set(access.schoolIds) : null;
      const groupSchool = new Map(rawGroups.map((row) => [row.id, first(row.school_grade_divisions)?.school_partner_id]));
      const schoolNames = new Map(rawSchools.map((school) => [school.id, school.name]));
      const validSchools = rawSchools.filter((school) => !permittedSchools || permittedSchools.has(school.id));
      const allowedGroups = rawGroups.filter((group) => (!access.roleCode || access.isOrgWide || !access.groupIds.length || access.groupIds.includes(group.id)) && Boolean(groupSchool.get(group.id)));
      const scopes: Scope[] = selectedGroupIds.length
        ? allowedGroups.filter((group) => selectedGroupIds.includes(group.id)).map((group) => ({ id: group.id, schoolId: groupSchool.get(group.id) as string, name: `${schoolNames.get(groupSchool.get(group.id)) || "School/Partner"} · ${group.group_name}`, groups: 1, groupIds: new Set([group.id]) }))
        : validSchools.map((school) => { const schoolGroups = allowedGroups.filter((group) => groupSchool.get(group.id) === school.id && (!groupFilter || group.group_name === groupFilter)); return { id: school.id, schoolId: school.id, name: school.name, groups: schoolGroups.length, groupIds: new Set(schoolGroups.map((group) => group.id)) }; });
      const activeStudentIds = new Set(((students ?? []) as any[]).map((student) => student.id));
      const results = scopes.map((scope): SchoolMetric => {
        const scopeEnrolments = rawEnrolments.filter((row) => scope.groupIds.has(row.group_id) && activeStudentIds.has(row.student_id)); const enrolmentIds = new Set(scopeEnrolments.map((row) => row.id));
        const scopeSessions = ((sessions ?? []) as any[]).filter((row) => scope.groupIds.has(row.group_id) && String(row.session_date).startsWith(currentMonth)); const completeSessions = scopeSessions.filter((row) => row.delivery_status === "completed");
        const monthAttendance = ((attendance ?? []) as any[]).filter((row) => scope.groupIds.has(first(row.sessions)?.group_id) && String(first(row.sessions)?.session_date).startsWith(currentMonth)); const present = monthAttendance.filter((row) => row.status === "P").length; const absent = monthAttendance.filter((row) => row.status === "A").length;
        const classroom = ((classrooms ?? []) as any[]).filter((row) => scope.groupIds.has(row.group_id) && String(row.conversation_date).startsWith(currentMonth)).length;
        const one = ((oneToOne ?? []) as any[]).filter((row) => enrolmentIds.has(row.student_enrolment_id)).length;
        const educatorRows = ((educatorEngagements ?? []) as any[]).filter((row) => row.school_partner_id === scope.schoolId && String(row.engagement_date).startsWith(currentMonth));
        const caregiverRows = ((caregiverEngagements ?? []) as any[]).filter((row) => row.school_partner_id === scope.schoolId && String(row.engagement_date).startsWith(currentMonth));
        const caregiverAttendanceRows = ((caregiverAttendance ?? []) as any[]).filter((row) => scope.groupIds.has(row.group_id) && String(row.attendance_date).startsWith(currentMonth));
        const caregiverPresent = caregiverAttendanceRows.flatMap((row) => row.caregiver_attendance_records ?? []).filter((row: any) => row.status === "P").length;
        const cofacilitated = ((cofacilitations ?? []) as any[]).filter((row) => scope.groupIds.has(row.group_id) && String(row.cofacilitation_date).startsWith(currentMonth)).length;
        const activeEducators = ((educators ?? []) as any[]).filter((row) => row.school_partner_id === scope.schoolId).length;
        const assessment: Record<string, number> = assessmentDefaults(); for (const type of Object.keys(assessment)) assessment[type] = percent(((assessments ?? []) as any[]).filter((row) => scope.groupIds.has(row.group_id) && row.assessment_type === type).length, scopeEnrolments.length);
        return { id: scope.id, schoolId: scope.schoolId, name: scope.name, groups: scope.groups, students: scopeEnrolments.length, sessionCompletion: percent(completeSessions.length, scope.groups * 4), attendanceRate: percent(present, present + absent), classroomCompletion: percent(classroom, scope.groups), oneToOneCompletion: percent(one, scopeEnrolments.length * 2), educatorCompletion: educatorRows.length, educatorParticipation: percent(educatorRows.reduce((sum, row) => sum + (row.total_participants || 0), 0), activeEducators), caregiverCompletion: caregiverRows.length, caregiverParticipation: percent(caregiverPresent, scopeEnrolments.length), cofacilitated, assessment };
      });
      setData(results); setUpdatedAt(new Date().toLocaleString("en-GB")); setLoading(false);
    })();
    return () => { active = false; };
  }, [access.roleCode, access.isOrgWide, access.schoolIds.join(","), access.groupIds.join(","), monthFilter, groupFilter, selectedGroupIds.join(",")]);
  return { data, loading, updatedAt, isFacilitatorView: selectedGroupIds.length > 0 };
}
