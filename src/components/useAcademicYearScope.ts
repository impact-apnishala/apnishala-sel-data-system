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
      const [structuresResult, linksResult] = await Promise.all([
        supabase.from("school_grade_divisions").select("id,grade,school_partner_id,status,schools_partners!inner(id,name,status)").eq("academic_year_id", year.id),
        supabase.from("school_partner_academic_years").select("school_partner_id").eq("academic_year_id", year.id).eq("status", "active"),
      ]);
      if (cancelled) return;
      if (structuresResult.error || linksResult.error) { setError(structuresResult.error?.message || linksResult.error?.message || "Could not load academic-year options."); setLoading(false); return; }
      type StructureRow = { id: string; grade: number; school_partner_id: string; status: string; schools_partners: Related<{ id: string; name: string; status: string }> };
      const structures = ((structuresResult.data ?? []) as unknown as StructureRow[]).filter((structure) => isHistorical || structure.status === "active");
      const structureIds = structures.map((structure) => structure.id);
      const groupsResult = structureIds.length
        ? await supabase.from("groups").select("id,group_name,status,school_grade_division_id").in("school_grade_division_id", structureIds).order("group_name")
        : { data: [], error: null };
      if (cancelled) return;
      if (groupsResult.error) { setError(groupsResult.error.message); setLoading(false); return; }
      const structureById = new Map(structures.map((structure) => [structure.id, structure]));
      const mapped = ((groupsResult.data ?? []) as { id: string; group_name: string; status: string; school_grade_division_id: string }[]).flatMap((row) => {
        const structure = structureById.get(row.school_grade_division_id);
        const school = first(structure?.schools_partners);
        if (!structure || !school || (!isHistorical && (row.status !== "active" || school.status !== "active"))) return [];
        if (!access.isOrgWide && (!access.schoolIds.includes(structure.school_partner_id) || (access.groupIds.length > 0 && !access.groupIds.includes(row.id)))) return [];
        return [{ id: row.id, name: `${row.group_name} · ${academicYear.replace("-", "–")}`, groupName: row.group_name, schoolId: structure.school_partner_id, schoolName: school.name, grade: structure.grade, status: row.status }];
      });
      const schoolIds = new Set([...(linksResult.data ?? []).map((row) => row.school_partner_id), ...structures.map((structure) => structure.school_partner_id)]);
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
