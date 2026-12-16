"use client";

import { useEffect, useRef, useState } from "react";
import { getSupabaseClient } from "@/lib/supabase";
import { academicQuarters } from "@/lib/academic-quarters";
import { useProgrammeAccess } from "@/components/ProgrammeContext";
import { facilitatorViewChangeEvent, facilitatorViewStorageKey } from "@/components/FacilitatorViewButton";

export type FilterOption = { value: string; label: string; schoolName?: string; groupId?: string };
export type DashboardFiltersValue = { academicYear: string; months: string[]; schools: string[]; groups: string[]; facilitator: string };
const dashboardFiltersKey = "apni-shala-dashboard-filters-v3";
export const months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export function selectedQuarter(monthSelection: string[]) { const selected = [...new Set(monthSelection)].sort().join("|"); const quarter = academicQuarters.findIndex((definition) => [...definition.months].sort().join("|") === selected); return quarter < 0 ? null : quarter + 1; }
const defaultFilters = (): DashboardFiltersValue => ({ academicYear: "", months: [], schools: [], groups: [], facilitator: "" });

function stringList(value: unknown) { return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : typeof value === "string" && value ? [value] : []; }
function normaliseFilters(candidate: Record<string, unknown> | null | undefined): DashboardFiltersValue { return { academicYear: typeof candidate?.academicYear === "string" ? candidate.academicYear : "", months: stringList(candidate?.months ?? candidate?.month).filter((month) => months.includes(month)), schools: stringList(candidate?.schools ?? candidate?.school), groups: stringList(candidate?.groups ?? candidate?.group), facilitator: typeof candidate?.facilitator === "string" ? candidate.facilitator : "" }; }
// Dashboard pages are organisation-wide. Facilitator assignments are enforced
// only by the data-entry policies and forms, never by dashboard visibility.
function selectedFacilitatorGroups() {
  if (typeof window === "undefined") return [];
  try {
    const stored = JSON.parse(window.sessionStorage.getItem(facilitatorViewStorageKey) || "[]");
    return Array.isArray(stored) ? stored.filter((id): id is string => typeof id === "string") : [];
  } catch { return []; }
}
function toggle(list: string[], value: string) { return list.includes(value) ? list.filter((item) => item !== value) : [...list, value]; }
function selectionLabel(values: string[], options: FilterOption[], all: string) { return values.length === 1 ? options.find((option) => option.value === values[0])?.label || values[0] : values.length ? `${values.length} selected` : all; }
type Related<T> = T | T[] | null | undefined;
function first<T>(value: Related<T>) { return Array.isArray(value) ? value[0] : value; }

/** Resolve the universal school/group selections to the exact group IDs used by record tables. */
export function dashboardRecordGroupScope(groups: FilterOption[], filters: DashboardFiltersValue, contextGroupIds: string[]) {
  if (!filters.schools.length && !filters.groups.length) return contextGroupIds;
  const matching = groups.filter((group) => (!filters.schools.length || filters.schools.includes(group.schoolName || "")) && (!filters.groups.length || filters.groups.includes(group.value))).map((group) => group.groupId).filter((id): id is string => Boolean(id));
  const scoped = contextGroupIds.length ? matching.filter((id) => contextGroupIds.includes(id)) : matching;
  return scoped.length ? scoped : ["__no_matching_dashboard_group__"];
}

export function useDashboardFilters() {
  const [filters, setFiltersState] = useState<DashboardFiltersValue>(() => defaultFilters());
  const [facilitatorGroupIds, setFacilitatorGroupIds] = useState<string[]>([]);
  const [facilitators, setFacilitators] = useState<{ id: string; name: string }[]>([]);
  const [academicYears, setAcademicYears] = useState<FilterOption[]>([]);
  const [facilitatorFilterGroupIds, setFacilitatorFilterGroupIds] = useState<string[]>([]);
  const [schoolOptions, setSchoolOptions] = useState<FilterOption[]>([]);
  const [allGroups, setAllGroups] = useState<FilterOption[]>([]);
  const [filterOptionsLoaded, setFilterOptionsLoaded] = useState(false);
  const [facilitatorsLoaded, setFacilitatorsLoaded] = useState(false);
  useEffect(() => { const stored = window.sessionStorage.getItem(dashboardFiltersKey); if (stored) { try { setFiltersState(normaliseFilters(JSON.parse(stored))); } catch { window.sessionStorage.removeItem(dashboardFiltersKey); } } const sync = () => setFacilitatorGroupIds(selectedFacilitatorGroups()); sync(); window.addEventListener(facilitatorViewChangeEvent, sync); return () => window.removeEventListener(facilitatorViewChangeEvent, sync); }, []);
  useEffect(() => { const supabase = getSupabaseClient(); if (!supabase) return; let live = true; void supabase.from("academic_years").select("label,status").order("start_date", { ascending: false }).then(({ data, error }) => { if (!live) return; if (error) { console.error("Could not load academic-year filter options", error); return; } const rows = data ?? []; const options = rows.map((year) => ({ value: year.label, label: `${year.label}${year.status === "inactive" ? " · Inactive" : ""}` })); setAcademicYears(options); let saved: DashboardFiltersValue = defaultFilters(); try { saved = normaliseFilters(JSON.parse(window.sessionStorage.getItem(dashboardFiltersKey) || "{}")); } catch { window.sessionStorage.removeItem(dashboardFiltersKey); } const available = new Set(options.map((option) => option.value)); const fallbackYear = rows.find((year) => year.status === "active")?.label ?? rows[0]?.label ?? ""; const academicYear = available.has(saved.academicYear) ? saved.academicYear : fallbackYear; const restored = { ...saved, academicYear }; setFiltersState(restored); window.sessionStorage.setItem(dashboardFiltersKey, JSON.stringify(restored)); }); return () => { live = false; }; }, []);
  useEffect(() => { const supabase = getSupabaseClient(); if (!supabase) return; let live = true; void (async () => { const [schoolsResult, groupsResult] = await Promise.all([supabase.from("schools_partners").select("id,name,assigned_code").eq("status", "active").order("name"), supabase.from("groups").select("id,group_name,school_grade_divisions!inner(academic_years!inner(label),schools_partners!inner(name,assigned_code))").eq("status", "active").order("group_name")]); if (!live) return; if (schoolsResult.error || groupsResult.error) { console.error("Could not load active dashboard filter options", schoolsResult.error || groupsResult.error); return; } const schools = ((schoolsResult.data ?? []) as { name: string }[]).map((school) => ({ value: school.name, label: school.name })); const activeSchoolNames = new Set(schools.map((school) => school.value)); type GroupRow = { id: string; group_name: string; school_grade_divisions: Related<{ academic_years: Related<{ label: string }>; schools_partners: Related<{ name: string; assigned_code: string }> }> }; const groups = ((groupsResult.data ?? []) as unknown as GroupRow[]).flatMap((group) => { const structure = first(group.school_grade_divisions); const year = first(structure?.academic_years); const school = first(structure?.schools_partners); return year?.label === filters.academicYear && school && activeSchoolNames.has(school.name) ? [{ value: `${school.name}::${group.group_name}`, label: `${school.assigned_code} · ${group.group_name}`, schoolName: school.name, groupId: group.id }] : []; }); setSchoolOptions(schools); setAllGroups(groups); setFilterOptionsLoaded(true); })(); return () => { live = false; }; }, [filters.academicYear]);
  useEffect(() => { const supabase = getSupabaseClient(); if (!supabase) return; void supabase.from("staff").select("id,name").eq("status", "active").order("name").then((result) => { setFacilitators((result.data ?? []) as { id: string; name: string }[]); setFacilitatorsLoaded(true); }); }, []);
  useEffect(() => { const supabase = getSupabaseClient(); if (!supabase || !filters.facilitator) { setFacilitatorFilterGroupIds([]); return; } void supabase.rpc("dashboard_facilitator_group_ids", { p_staff_id: filters.facilitator }).then(({ data, error }) => { if (error) { console.error("Could not load facilitator group scope", error); setFacilitatorFilterGroupIds([]); return; } setFacilitatorFilterGroupIds(((data ?? []) as { group_id: string }[]).map((row) => row.group_id)); }); }, [filters.facilitator]);
  const cleanFilters = (candidate: DashboardFiltersValue) => { let next = candidate; if (filterOptionsLoaded) { const activeSchools = new Set(schoolOptions.map((school) => school.value)); const schools = candidate.schools.filter((school) => activeSchools.has(school)); const activeGroups = new Set(allGroups.filter((group) => schools.includes(group.schoolName || "")).map((group) => group.value)); next = { ...next, schools, groups: candidate.groups.filter((group) => activeGroups.has(group)) }; } if (facilitatorsLoaded && next.facilitator && !facilitators.some((facilitator) => facilitator.id === next.facilitator)) next = { ...next, facilitator: "" }; return next; };
  useEffect(() => { if (!filterOptionsLoaded && !facilitatorsLoaded) return; setFiltersState((current) => { const next = cleanFilters(current); if (JSON.stringify(current) === JSON.stringify(next)) return current; window.sessionStorage.setItem(dashboardFiltersKey, JSON.stringify(next)); return next; }); }, [filterOptionsLoaded, facilitatorsLoaded, schoolOptions, allGroups, facilitators]);
  const setFilters = (next: DashboardFiltersValue) => { const cleaned = cleanFilters(next); setFiltersState(cleaned); window.sessionStorage.setItem(dashboardFiltersKey, JSON.stringify(cleaned)); };
  return { filters, setFilters, groups: allGroups, schools: schoolOptions, academicYears, facilitatorGroupIds, facilitators, facilitatorFilterGroupIds };
}

function MultiSelect({ label, options, value, onChange, disabled = false, allLabel }: { label: string; options: FilterOption[]; value: string[]; onChange: (value: string[]) => void; disabled?: boolean; allLabel: string }) {
  const detailsRef = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    function closeWhenOutside(event: PointerEvent) {
      const details = detailsRef.current;
      if (details?.open && event.target instanceof Node && !details.contains(event.target)) details.open = false;
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape" && detailsRef.current?.open) {
        event.preventDefault();
        event.stopPropagation();
        detailsRef.current.open = false;
      }
    }
    document.addEventListener("pointerdown", closeWhenOutside);
    document.addEventListener("keydown", closeOnEscape, true);
    return () => {
      document.removeEventListener("pointerdown", closeWhenOutside);
      document.removeEventListener("keydown", closeOnEscape, true);
    };
  }, []);

  return <div className="multi-filter"><span>{label}</span><details ref={detailsRef}><summary aria-disabled={disabled}>{selectionLabel(value, options, allLabel)}</summary><div className="multi-filter-menu">{options.map((option) => <label key={option.value}><input type="checkbox" checked={value.includes(option.value)} disabled={disabled} onChange={() => onChange(toggle(value, option.value))} />{option.label}</label>)}{!options.length && <p>No options available.</p>}</div></details></div>;
}

export function DashboardFilters({ value, onChange, groups, schools, academicYears, facilitatorGroupIds = [], facilitators = [] }: { value: DashboardFiltersValue; onChange: (value: DashboardFiltersValue) => void; groups: FilterOption[]; schools: FilterOption[]; academicYears: FilterOption[]; facilitatorGroupIds?: string[]; facilitators?: { id: string; name: string }[] }) {
  const access = useProgrammeAccess(); const facilitatorMode = facilitatorGroupIds.length > 0;
  const visibleGroups = groups.filter((group) => value.schools.includes(group.schoolName || ""));
  const updateSchools = (selectedSchools: string[]) => { const permitted = new Set(groups.filter((group) => selectedSchools.includes(group.schoolName || "")).map((group) => group.value)); onChange({ ...value, schools: selectedSchools, groups: value.groups.filter((group) => permitted.has(group)) }); };
  const active = [value.academicYear, value.months.length ? `Months: ${value.months.join(", ")}` : "All Months", value.facilitator ? `Facilitator: ${facilitators.find((item) => item.id === value.facilitator)?.name ?? "Selected"}` : "All Facilitators", facilitatorMode ? `Facilitator View: ${facilitatorGroupIds.length} Groups` : value.schools.length ? `Schools/Partners: ${value.schools.length}` : "All Schools/Partners", facilitatorMode ? "Group selection above" : value.groups.length ? `Groups: ${value.groups.length}` : "All Groups"];
  const resetFilters = () => { window.sessionStorage.removeItem(facilitatorViewStorageKey); onChange({ ...defaultFilters(), academicYear: academicYears.find((year) => !year.label.includes("Inactive"))?.value ?? academicYears[0]?.value ?? "" }); window.dispatchEvent(new Event(facilitatorViewChangeEvent)); };
  return <><div className="filters" aria-label="Dashboard filters"><label>Academic year<select aria-label="Filter by academic year" value={value.academicYear} onChange={(event) => onChange({ ...value, academicYear: event.target.value, schools: [], groups: [] })}>{academicYears.map((year) => <option key={year.value} value={year.value}>{year.label}</option>)}</select></label><MultiSelect label="Month" options={months.map((month) => ({ value: month, label: month }))} value={value.months} onChange={(selected) => onChange({ ...value, months: selected })} allLabel="All Months" /><label>Facilitator<select disabled={facilitatorMode || !access.isOrgWide} value={value.facilitator} onChange={(event) => onChange({ ...value, facilitator: event.target.value })} title={!access.isOrgWide ? "Use Facilitator View to focus on your assigned Groups." : undefined}><option value="">All Facilitators</option>{facilitators.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><MultiSelect label="School/Partner" options={schools} value={value.schools} onChange={updateSchools} disabled={facilitatorMode} allLabel="All Schools/Partners" /><MultiSelect label="Group" options={visibleGroups} value={value.groups} onChange={(selected) => onChange({ ...value, groups: selected })} disabled={!value.schools.length || facilitatorMode} allLabel={value.schools.length ? "All Groups" : "Select School/Partner first"} /><button className="secondary-button filter-reset" type="button" onClick={resetFilters}>Reset filters</button></div><p className="filter-state" role="status"><strong>Viewing:</strong> {active.join(" · ")}</p></>;
}

export function ChartContext({ rowCount, subject = "School/Partner" }: { rowCount: number; subject?: string }) { const refreshed = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date()); return <p className="chart-context"><span><strong>Last refreshed:</strong> {refreshed}</span><span><strong>Data coverage:</strong> {rowCount} {subject}{rowCount === 1 ? "" : "s"} shown</span></p>; }
