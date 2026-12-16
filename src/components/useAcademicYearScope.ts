"use client";

import { createElement, useEffect, useState } from "react";
import { getSupabaseClient } from "@/lib/supabase";
import { useProgrammeAccess } from "@/components/ProgrammeContext";

export type AcademicYearSchool = { id: string; name: string };
export type AcademicYearGroup = { id: string; name: string; groupName: string; schoolId: string; schoolName: string; grade: number; status: string };
type Related<T> = T | T[] | null;
const first = <T,>(value: Related<T>) => Array.isArray(value) ? value[0] : value;

/** Shared page-year scope for record-entry forms and their edit lists. */
export function useAcademicYearScope(open: boolean, academicYear: string) {
  const access = useProgrammeAccess();
  const [yearId, setYearId] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [historical, setHistorical] = useState(false);
  const [schools, setSchools] = useState<AcademicYearSchool[]>([]);
  const [groups, setGroups] = useState<AcademicYearGroup[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const supabase = getSupabaseClient();
    setYearId(""); setSchools([]); setGroups([]); setError("");
    if (!supabase || !academicYear) return;
    setLoading(true);
    void (async () => {
      const { data: year, error: yearError } = await supabase.from("academic_years").select("id,status,start_date,end_date").eq("label", academicYear).maybeSingle();
      if (cancelled) return;
      if (yearError || !year) { setError(yearError?.message || `Academic year ${academicYear} was not found.`); setLoading(false); return; }
      const { data: latestActive } = await supabase.from("academic_years").select("start_date").eq("status", "active").order("start_date", { ascending: false }).limit(1).maybeSingle();
      if (cancelled) return;
      const isHistorical = year.status === "inactive" || Boolean(latestActive?.start_date && year.start_date < latestActive.start_date);
      setYearId(year.id); setStartDate(year.start_date || ""); setEndDate(year.end_date || ""); setHistorical(isHistorical);
      // Match Record Attendance: derive the year-specific school list from the
      // groups attached to this year's grade/division structures.
      let groupsQuery = supabase.from("groups").select("id,group_name,status,school_grade_divisions!inner(grade,school_partner_id)").eq("school_grade_divisions.academic_year_id", year.id);
      if (!isHistorical) groupsQuery = groupsQuery.eq("status", "active");
      const { data: groupsData, error: groupsError } = await groupsQuery.order("group_name");
      if (cancelled) return;
      if (groupsError) { setError(groupsError.message); setLoading(false); return; }
      type GroupRow = { id: string; group_name: string; status: string; school_grade_divisions: Related<{ grade: number; school_partner_id: string }> };
      const mapped = ((groupsData ?? []) as unknown as GroupRow[]).flatMap((row) => {
        const structure = first(row.school_grade_divisions);
        if (!structure || (!access.isOrgWide && (!access.schoolIds.includes(structure.school_partner_id) || (access.groupIds.length > 0 && !access.groupIds.includes(row.id))))) return [];
        return [{ id: row.id, name: `${row.group_name} · ${academicYear.replace("-", "–")}`, groupName: row.group_name, schoolId: structure.school_partner_id, grade: structure.grade, status: row.status }];
      });
      const schoolIds = [...new Set(mapped.map((group) => group.schoolId))];
      const { data: schoolsResult, error: schoolsError } = schoolIds.length
        ? await supabase.from("schools_partners").select("id,name,status").in("id", schoolIds).order("name")
        : { data: [], error: null };
      if (cancelled) return;
      if (schoolsError) { setError(schoolsError.message); setLoading(false); return; }
      const allowedSchools = ((schoolsResult ?? []) as { id: string; name: string; status: string }[]).filter((school) => (isHistorical || school.status === "active") && (access.isOrgWide || access.schoolIds.includes(school.id)));
      const allowedSchoolIds = new Set(allowedSchools.map((school) => school.id));
      setGroups(mapped.filter((group) => allowedSchoolIds.has(group.schoolId)).map((group) => ({ ...group, schoolName: allowedSchools.find((school) => school.id === group.schoolId)?.name || "" })));
      setSchools(allowedSchools.map(({ id, name }) => ({ id, name })));
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, [open, academicYear, access.isOrgWide, access.schoolIds, access.groupIds]);

  const dateIsInYear = (date: string) => Boolean(date) && (!startDate || date >= startDate) && (!endDate || date <= endDate);
  return { yearId, startDate, endDate, historical, schools, groups, loading, error, dateIsInYear };
}

export function AcademicYearBanner({ academicYear, historical = false }: { academicYear: string; historical?: boolean }) {
  return createElement(
    "div",
    { className: `attendance-year-banner${historical ? " historical" : ""}` },
    createElement("strong", null, `Academic year: ${academicYear ? academicYear.replace("-", "–") : "Loading…"}`),
    historical ? createElement("span", null, "Historical year selected. New records will be saved for this year.") : null,
  );
}
