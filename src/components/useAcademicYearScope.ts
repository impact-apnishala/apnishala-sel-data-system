"use client";

import { useEffect, useState } from "react";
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
      const [groupsResult, linksResult] = await Promise.all([
        supabase.from("groups").select("id,group_name,status,school_grade_divisions!inner(grade,academic_year_id,school_partner_id,schools_partners!inner(id,name,status))").eq("school_grade_divisions.academic_year_id", year.id).order("group_name"),
        supabase.from("school_partner_academic_years").select("school_partner_id").eq("academic_year_id", year.id).eq("status", "active"),
      ]);
      if (cancelled) return;
      if (groupsResult.error || linksResult.error) { setError(groupsResult.error?.message || linksResult.error?.message || "Could not load academic-year options."); setLoading(false); return; }
      type GroupRow = { id: string; group_name: string; status: string; school_grade_divisions: Related<{ grade: number; school_partner_id: string; schools_partners: Related<{ id: string; name: string; status: string }> }> };
      const raw = (groupsResult.data ?? []) as unknown as GroupRow[];
      const permitted = raw.filter((row) => {
        const schoolId = first(row.school_grade_divisions)?.school_partner_id;
        return (isHistorical || row.status === "active") && (access.isOrgWide || (schoolId && access.schoolIds.includes(schoolId))) && (access.isOrgWide || !access.groupIds.length || access.groupIds.includes(row.id));
      });
      const mapped = permitted.flatMap((row) => {
        const structure = first(row.school_grade_divisions);
        const school = first(structure?.schools_partners);
        if (!structure || !school || (!isHistorical && school.status !== "active")) return [];
        return [{ id: row.id, name: `${row.group_name} · ${academicYear.replace("-", "–")}`, groupName: row.group_name, schoolId: structure.school_partner_id, schoolName: school.name, grade: structure.grade, status: row.status }];
      });
      const schoolIds = new Set([...(linksResult.data ?? []).map((row) => row.school_partner_id), ...mapped.map((group) => group.schoolId)]);
      const { data: schoolsResult, error: schoolsError } = schoolIds.size
        ? await supabase.from("schools_partners").select("id,name,status").in("id", [...schoolIds]).order("name")
        : { data: [], error: null };
      if (cancelled) return;
      if (schoolsError) { setError(schoolsError.message); setLoading(false); return; }
      const allowedSchools = ((schoolsResult ?? []) as { id: string; name: string; status: string }[]).filter((school) => (isHistorical || school.status === "active") && (access.isOrgWide || access.schoolIds.includes(school.id)));
      setGroups(mapped.filter((group) => allowedSchools.some((school) => school.id === group.schoolId)));
      setSchools(allowedSchools.map(({ id, name }) => ({ id, name })));
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, [open, academicYear, access.isOrgWide, access.schoolIds, access.groupIds]);

  const dateIsInYear = (date: string) => Boolean(date) && (!startDate || date >= startDate) && (!endDate || date <= endDate);
  return { yearId, startDate, endDate, historical, schools, groups, loading, error, dateIsInYear };
}

export function AcademicYearBanner({ academicYear, historical = false }: { academicYear: string; historical?: boolean }) {
  return <div className={`attendance-year-banner${historical ? " historical" : ""}`}><strong>Academic year: {academicYear ? academicYear.replace("-", "–") : "Loading…"}</strong>{historical && <span>Historical year selected. New records will be saved for this year.</span>}</div>;
}
