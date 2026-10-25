"use client";

import { useEffect, useState } from "react";
import { getSupabaseClient } from "@/lib/supabase";
import { useProgrammeAccess } from "@/components/ProgrammeContext";

export type SchoolMetric = { id: string; schoolId: string; name: string; groups: number; students: number; sessionCompletion: number; completedSessions: number; sessionTarget: number; attendanceRate: number; classroomCompletion: number; oneToOneCompletion: number; educatorCompletion: number; educatorParticipation: number | null; caregiverCompletion: number; caregiverParticipation: number; cofacilitated: number; assessment: Record<string, number>; assessmentEligible: Record<string, number> };
type Scope = { id: string; schoolId: string; name: string; groups: number; groupIds: Set<string> };
const first = <T,>(value: T | T[] | null | undefined) => Array.isArray(value) ? value[0] : value;
const percent = (numerator: number, denominator: number) => denominator ? Math.round((numerator / denominator) * 100) : 0;
const months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const assessmentDefaults = () => ({ obs_k_to_3: 0, obs_4_to_10: 0, sjt: 0, sr: 0 });
type ReportingPeriod = { start: string; end: string; quarter: number; label: string; isMonth: boolean };
function reportingPeriod(academicYear: string, monthFilter: string): ReportingPeriod {
  const startYear = Number(academicYear.slice(0, 4)) || new Date().getFullYear();
  const selectedMonth = monthFilter ? months.indexOf(monthFilter) + 1 : new Date().getMonth() + 1;
  const calendarYear = selectedMonth >= 6 ? startYear : startYear + 1;
  if (monthFilter) { const lastDay = new Date(calendarYear, selectedMonth, 0).getDate(); return { start: `${calendarYear}-${String(selectedMonth).padStart(2, "0")}-01`, end: `${calendarYear}-${String(selectedMonth).padStart(2, "0")}-${lastDay}`, quarter: selectedMonth >= 6 && selectedMonth <= 8 ? 1 : selectedMonth <= 11 && selectedMonth >= 9 ? 2 : selectedMonth === 12 || selectedMonth <= 2 ? 3 : 4, label: monthFilter, isMonth: true }; }
  const quarter = selectedMonth >= 6 && selectedMonth <= 8 ? 1 : selectedMonth >= 9 && selectedMonth <= 11 ? 2 : selectedMonth === 12 || selectedMonth <= 2 ? 3 : 4;
  const dates = quarter === 1 ? [`${startYear}-06-01`, `${startYear}-08-31`] : quarter === 2 ? [`${startYear}-09-01`, `${startYear}-11-30`] : quarter === 3 ? [`${startYear}-12-01`, `${startYear + 1}-02-28`] : [`${startYear + 1}-03-01`, `${startYear + 1}-05-31`];
  return { start: dates[0], end: dates[1], quarter, label: `Quarter ${quarter}`, isMonth: false };
}
function academicYearPeriod(academicYear: string): ReportingPeriod {
  const startYear = Number(academicYear.slice(0, 4)) || new Date().getFullYear();
  return { start: `${startYear}-06-01`, end: `${startYear + 1}-05-31`, quarter: 0, label: "All Months", isMonth: false };
}

type DatabaseMetric = {
  id: string; school_id: string; name: string; groups: number; students: number;
  completed_sessions: number; attendance_present: number; attendance_absent: number;
  classroom_conversations: number; one_to_one_conversations: number;
  educator_engagements: number; educator_participants: number; active_educators: number; educator_attendance_present: number; educator_attendance_marked: number;
  caregiver_engagements: number; caregiver_present: number; cofacilitated_sessions: number;
  assessments: Record<string, number>;
};
type AssessmentCompletionMetric = { id: string; eligible: Record<string, number>; completed: Record<string, number> };
type DashboardDirectory = { academic_year_id: string; schools: { id: string; name: string; assigned_code: string }[]; groups: { id: string; group_name: string; school_id: string }[] };
function mergeMetricResults(results: { data: unknown[] | null }[]) {
  const merged = new Map<string, DatabaseMetric>();
  for (const result of results) for (const row of (result.data ?? []) as DatabaseMetric[]) { const previous = merged.get(row.id); if (!previous) { merged.set(row.id, { ...row, assessments: { ...row.assessments } }); continue; } for (const field of ["completed_sessions", "attendance_present", "attendance_absent", "classroom_conversations", "educator_engagements", "educator_participants", "educator_attendance_present", "educator_attendance_marked", "caregiver_engagements", "caregiver_present", "cofacilitated_sessions"] as const) previous[field] += row[field]; previous.active_educators = Math.max(previous.active_educators, row.active_educators); previous.one_to_one_conversations = Math.max(previous.one_to_one_conversations, row.one_to_one_conversations); for (const [type, value] of Object.entries(row.assessments ?? {})) previous.assessments[type] = Math.max(previous.assessments[type] ?? 0, value); }
  return merged;
}

export function useLiveProgrammeMetrics(academicYear = "2026-27", monthFilters: string[] = [], schoolFilters: string[] = [], groupFilters: string[] = [], facilitatorGroupIds: string[] = []) {
  const access = useProgrammeAccess();
  const [data, setData] = useState<SchoolMetric[]>([]);
  const [loading, setLoading] = useState(true);
  const [updatedAt, setUpdatedAt] = useState("");
  // Facilitator View already enforces its 15-Group limit. The global
  // Facilitator filter must retain the selected staff member's full scope.
  const selectedGroupIds = facilitatorGroupIds;

  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    let active = true;
    void (async () => {
      setLoading(true);
      const periods = monthFilters.length ? monthFilters.map((month) => reportingPeriod(academicYear, month)) : [academicYearPeriod(academicYear)];
      const sessionPeriods = monthFilters.length ? periods : [reportingPeriod(academicYear, "")];
      const { data: directory, error: directoryError } = await supabase.rpc("dashboard_directory", { p_academic_year_label: academicYear });
      if (!active) return;
      if (directoryError || !directory?.academic_year_id) { console.error("Could not load dashboard directory", directoryError); setData([]); setLoading(false); return; }
      const resolvedDirectory = directory as DashboardDirectory;
      const rawGroups = resolvedDirectory.groups ?? []; const rawSchools = resolvedDirectory.schools ?? [];
      const groupSchool = new Map(rawGroups.map((row) => [row.id, row.school_id]));
      const schoolNames = new Map(rawSchools.map((school) => [school.id, school.name]));
      const schoolCodes = new Map(rawSchools.map((school) => [school.id, school.assigned_code]));
      const validSchools = rawSchools.filter((school) => !schoolFilters.length || schoolFilters.includes(school.name));
      const allowedGroups = rawGroups.filter((group) => Boolean(groupSchool.get(group.id)));
      const requestedGroupIdsUnscoped = selectedGroupIds.length
        ? selectedGroupIds
        : groupFilters.length
          ? allowedGroups.filter((group) => { const schoolName = schoolNames.get(groupSchool.get(group.id) || ""); return schoolName ? groupFilters.includes(`${schoolName}::${group.group_name}`) : false; }).map((group) => group.id)
          : [];
      const requestedGroupIds = requestedGroupIdsUnscoped.filter((id) => !schoolFilters.length || schoolFilters.includes(schoolNames.get(groupSchool.get(id) || "") || ""));
      const isGroupScoped = selectedGroupIds.length > 0 || requestedGroupIds.length > 0;
      const scopes: Scope[] = isGroupScoped
        ? allowedGroups.filter((group) => requestedGroupIds.includes(group.id)).map((group) => { const schoolId = groupSchool.get(group.id) as string; return { id: group.id, schoolId, name: `${schoolCodes.get(schoolId) || schoolNames.get(schoolId) || "School"} · ${group.group_name}`, groups: 1, groupIds: new Set([group.id]) }; })
          : validSchools.map((school) => { const schoolGroups = allowedGroups.filter((group) => groupSchool.get(group.id) === school.id); return { id: school.id, schoolId: school.id, name: school.name, groups: schoolGroups.length, groupIds: new Set(schoolGroups.map((group) => group.id)) }; });
      const [metricResults, sessionMetricResults, targetResult, assessmentResult] = await Promise.all([
        Promise.all(periods.map((period) => supabase.rpc("dashboard_metrics_range", { p_academic_year_id: resolvedDirectory.academic_year_id, p_start: period.start, p_end: period.end, p_school_id: schoolFilters.length === 1 ? rawSchools.find((school) => school.name === schoolFilters[0])?.id ?? null : null, p_group_ids: requestedGroupIds.length ? requestedGroupIds : null }))),
        monthFilters.length ? Promise.resolve(null) : Promise.all(sessionPeriods.map((period) => supabase.rpc("dashboard_metrics_range", { p_academic_year_id: resolvedDirectory.academic_year_id, p_start: period.start, p_end: period.end, p_school_id: schoolFilters.length === 1 ? rawSchools.find((school) => school.name === schoolFilters[0])?.id ?? null : null, p_group_ids: requestedGroupIds.length ? requestedGroupIds : null }))),
        supabase.from("session_targets").select("school_partner_id,target_sessions").eq("academic_year_id", resolvedDirectory.academic_year_id).eq("quarter", sessionPeriods[0].quarter),
        supabase.rpc("dashboard_assessment_completion", { p_academic_year_id: resolvedDirectory.academic_year_id, p_school_id: schoolFilters.length === 1 ? rawSchools.find((school) => school.name === schoolFilters[0])?.id ?? null : null, p_group_ids: requestedGroupIds.length ? requestedGroupIds : null }),
      ]);
      if (!active) return;
      const metricsError = metricResults.find((result) => result.error)?.error || sessionMetricResults?.find((result) => result.error)?.error; const targetsError = targetResult.error; const assessmentError = assessmentResult.error;
      if (metricsError || targetsError || assessmentError) { console.error("Could not load dashboard metrics", metricsError || targetsError || assessmentError); setData([]); setLoading(false); return; }
      const mergedMetrics = mergeMetricResults(metricResults);
      const sessionMetrics = sessionMetricResults ? mergeMetricResults(sessionMetricResults) : mergedMetrics;
      const metricRows = [...mergedMetrics.values()];
      const metricByScopeId = new Map(metricRows.map((metric) => [metric.id, metric]));
      const assessmentByScopeId = new Map(((assessmentResult.data ?? []) as AssessmentCompletionMetric[]).map((metric) => [metric.id, metric]));
      const targetsBySchool = new Map((targetResult.data ?? []).map((target) => [target.school_partner_id, target.target_sessions]));
      const groupCountsBySchool = new Map(rawGroups.reduce((result, row) => result.set(row.school_id, (result.get(row.school_id) || 0) + 1), new Map<string, number>()));
      const results = scopes.map((scope): SchoolMetric => {
        const metric = metricByScopeId.get(scope.id);
        const studentCount = metric?.students ?? 0;
        const sessionMetric = sessionMetrics.get(scope.id);
        const schoolTarget = targetsBySchool.get(scope.schoolId) ?? 0;
        // A submitted quarterly target is the planned sessions for one active group.
        // School/Partner views therefore use that target for every active group.
        const target = isGroupScoped ? schoolTarget : schoolTarget * Math.max(1, groupCountsBySchool.get(scope.schoolId) || 1);
        const assessmentMetric = assessmentByScopeId.get(scope.id); const assessment: Record<string, number> = assessmentDefaults(); const assessmentEligible: Record<string, number> = assessmentDefaults(); for (const type of Object.keys(assessment)) { assessmentEligible[type] = assessmentMetric?.eligible?.[type] ?? 0; assessment[type] = percent(assessmentMetric?.completed?.[type] ?? 0, assessmentEligible[type]); }
        const educatorAttendanceMarked = metric?.educator_attendance_marked ?? 0;
        return { id: scope.id, schoolId: scope.schoolId, name: scope.name, groups: metric?.groups ?? scope.groups, students: studentCount, completedSessions: sessionMetric?.completed_sessions ?? 0, sessionTarget: target, sessionCompletion: percent(sessionMetric?.completed_sessions ?? 0, target), attendanceRate: percent(metric?.attendance_present ?? 0, (metric?.attendance_present ?? 0) + (metric?.attendance_absent ?? 0)), classroomCompletion: percent(metric?.classroom_conversations ?? 0, metric?.groups ?? scope.groups), oneToOneCompletion: percent(metric?.one_to_one_conversations ?? 0, studentCount * 2), educatorCompletion: metric?.educator_engagements ?? 0, educatorParticipation: educatorAttendanceMarked ? percent(metric?.educator_attendance_present ?? 0, educatorAttendanceMarked) : null, caregiverCompletion: metric?.caregiver_engagements ?? 0, caregiverParticipation: percent(metric?.caregiver_present ?? 0, studentCount), cofacilitated: metric?.cofacilitated_sessions ?? 0, assessment, assessmentEligible };
      });
      setData(results); setUpdatedAt(`${periods.map((period) => period.label).join(", ")} · ${new Date().toLocaleString("en-GB")}`); setLoading(false);
    })();
    return () => { active = false; };
  }, [access.roleCode, access.isOrgWide, access.schoolIds.join(","), access.groupIds.join(","), academicYear, monthFilters.join(","), schoolFilters.join(","), groupFilters.join(","), selectedGroupIds.join(",")]);
  return { data, loading, updatedAt, isFacilitatorView: selectedGroupIds.length > 0 };
}
