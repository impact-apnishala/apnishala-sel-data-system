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

type DatabaseMetric = {
  id: string; school_id: string; name: string; groups: number; students: number;
  completed_sessions: number; attendance_present: number; attendance_absent: number;
  classroom_conversations: number; one_to_one_conversations: number;
  educator_engagements: number; educator_participants: number; active_educators: number;
  caregiver_engagements: number; caregiver_present: number; cofacilitated_sessions: number;
  assessments: Record<string, number>;
};

export function useLiveProgrammeMetrics(academicYear = "2026-27", monthFilter = "All months", schoolFilter = "", groupFilter = "", facilitatorGroupIds: string[] = []) {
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
      const metricMonth = monthIndex >= 0 ? monthKey(today) : null;
      const [{ data: schools }, { data: groups }, { data: years }] = await Promise.all([
        supabase.from("schools_partners").select("id,name").eq("status", "active").order("name"),
        supabase.from("groups").select("id,group_name,school_grade_divisions!inner(school_partner_id)").eq("status", "active"),
        supabase.from("academic_years").select("id,label").eq("label", academicYear).eq("status", "active").maybeSingle(),
      ]);
      if (!active) return;
      if (!years?.id) { setData([]); setLoading(false); return; }
      const rawGroups = (groups ?? []) as any[]; const rawSchools = (schools ?? []) as any[];
      const permittedSchools = access.roleCode && !access.isOrgWide ? new Set(access.schoolIds) : null;
      const groupSchool = new Map(rawGroups.map((row) => [row.id, first(row.school_grade_divisions)?.school_partner_id]));
      const schoolNames = new Map(rawSchools.map((school) => [school.id, school.name]));
      const validSchools = rawSchools.filter((school) => (!permittedSchools || permittedSchools.has(school.id)) && (!schoolFilter || school.name === schoolFilter));
      const allowedGroups = rawGroups.filter((group) => (!access.roleCode || access.isOrgWide || !access.groupIds.length || access.groupIds.includes(group.id)) && Boolean(groupSchool.get(group.id)));
      const requestedGroupIds = selectedGroupIds.length
        ? selectedGroupIds
        : groupFilter
          ? allowedGroups.filter((group) => group.group_name === groupFilter && (!schoolFilter || groupSchool.get(group.id) === rawSchools.find((school) => school.name === schoolFilter)?.id)).map((group) => group.id)
          : [];
      const isGroupScoped = selectedGroupIds.length > 0 || requestedGroupIds.length > 0;
      const scopes: Scope[] = isGroupScoped
        ? allowedGroups.filter((group) => requestedGroupIds.includes(group.id)).map((group) => ({ id: group.id, schoolId: groupSchool.get(group.id) as string, name: schoolNames.get(groupSchool.get(group.id)) || "School/Partner", groups: 1, groupIds: new Set([group.id]) }))
        : validSchools.map((school) => { const schoolGroups = allowedGroups.filter((group) => groupSchool.get(group.id) === school.id && (!groupFilter || group.group_name === groupFilter)); return { id: school.id, schoolId: school.id, name: school.name, groups: schoolGroups.length, groupIds: new Set(schoolGroups.map((group) => group.id)) }; });
      const { data: metrics, error: metricsError } = await supabase.rpc("dashboard_metrics", {
        p_academic_year_id: years.id,
        p_month: metricMonth ? `${metricMonth}-01` : null,
        p_school_id: rawSchools.find((school) => school.name === schoolFilter)?.id ?? null,
        p_group_ids: requestedGroupIds.length ? requestedGroupIds : null,
      });
      if (!active) return;
      if (metricsError) { console.error("Could not load dashboard metrics", metricsError); setData([]); setLoading(false); return; }
      const metricRows = (metrics ?? []) as DatabaseMetric[];
      const metricByScopeId = new Map(metricRows.map((metric) => [metric.id, metric]));
      const results = scopes.map((scope): SchoolMetric => {
        const metric = metricByScopeId.get(scope.id);
        const studentCount = metric?.students ?? 0;
        const assessment: Record<string, number> = assessmentDefaults(); for (const type of Object.keys(assessment)) assessment[type] = percent(metric?.assessments?.[type] ?? 0, studentCount);
        return { id: scope.id, schoolId: scope.schoolId, name: scope.name, groups: metric?.groups ?? scope.groups, students: studentCount, sessionCompletion: percent(metric?.completed_sessions ?? 0, (metric?.groups ?? scope.groups) * 4), attendanceRate: percent(metric?.attendance_present ?? 0, (metric?.attendance_present ?? 0) + (metric?.attendance_absent ?? 0)), classroomCompletion: percent(metric?.classroom_conversations ?? 0, metric?.groups ?? scope.groups), oneToOneCompletion: percent(metric?.one_to_one_conversations ?? 0, studentCount * 2), educatorCompletion: metric?.educator_engagements ?? 0, educatorParticipation: percent(metric?.educator_participants ?? 0, metric?.active_educators ?? 0), caregiverCompletion: metric?.caregiver_engagements ?? 0, caregiverParticipation: percent(metric?.caregiver_present ?? 0, studentCount), cofacilitated: metric?.cofacilitated_sessions ?? 0, assessment };
      });
      setData(results); setUpdatedAt(new Date().toLocaleString("en-GB")); setLoading(false);
    })();
    return () => { active = false; };
  }, [access.roleCode, access.isOrgWide, access.schoolIds.join(","), access.groupIds.join(","), academicYear, monthFilter, schoolFilter, groupFilter, selectedGroupIds.join(",")]);
  return { data, loading, updatedAt, isFacilitatorView: selectedGroupIds.length > 0 };
}
