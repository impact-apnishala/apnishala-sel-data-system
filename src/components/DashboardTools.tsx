"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { programmeSchools2026 } from "@/lib/programme-2026";
import { getSupabaseClient } from "@/lib/supabase";
import { useProgrammeAccess } from "@/components/ProgrammeContext";

export type FilterOption = { value: string; label: string };
export type DashboardFiltersValue = { academicYear: string; months: string[]; schools: string[]; groups: string[]; facilitator: string };
const facilitatorViewKey = "apni-shala-facilitator-view-groups";
const dashboardFiltersKey = "apni-shala-dashboard-filters-v3";
export const months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const quarterMonthSets = [["June", "July", "August"], ["September", "October", "November"], ["December", "January", "February"], ["March", "April", "May"]] as const;
export function selectedQuarter(monthSelection: string[]) { const selected = [...new Set(monthSelection)].sort().join("|"); const quarter = quarterMonthSets.findIndex((monthsInQuarter) => [...monthsInQuarter].sort().join("|") === selected); return quarter < 0 ? null : quarter + 1; }
const defaultFilters = (): DashboardFiltersValue => ({ academicYear: "2026-27", months: [], schools: [], groups: [], facilitator: "" });

function stringList(value: unknown) { return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : typeof value === "string" && value ? [value] : []; }
function normaliseFilters(candidate: Record<string, unknown> | null | undefined): DashboardFiltersValue { return { academicYear: typeof candidate?.academicYear === "string" ? candidate.academicYear : "2026-27", months: stringList(candidate?.months ?? candidate?.month).filter((month) => months.includes(month)), schools: stringList(candidate?.schools ?? candidate?.school), groups: stringList(candidate?.groups ?? candidate?.group), facilitator: typeof candidate?.facilitator === "string" ? candidate.facilitator : "" }; }
function selectedFacilitatorGroups() { try { const selected = JSON.parse(window.sessionStorage.getItem(facilitatorViewKey) || "[]"); return Array.isArray(selected) ? selected.filter((value): value is string => typeof value === "string").slice(0, 15) : []; } catch { return []; } }
function toggle(list: string[], value: string) { return list.includes(value) ? list.filter((item) => item !== value) : [...list, value]; }
function selectionLabel(values: string[], options: FilterOption[], all: string) { return values.length === 1 ? options.find((option) => option.value === values[0])?.label || values[0] : values.length ? `${values.length} selected` : all; }
function encodedGroups(schoolName: string) { const school = programmeSchools2026.find((item) => item.name === schoolName); return Object.entries(school?.grades ?? {}).flatMap(([grade, divisions]) => divisions.map((division) => `${schoolName}::${grade.padStart(2, "0")}-${division}`)); }

export function useDashboardFilters() {
  const [filters, setFiltersState] = useState<DashboardFiltersValue>(() => defaultFilters());
  const [facilitatorGroupIds, setFacilitatorGroupIds] = useState<string[]>([]);
  const [facilitators, setFacilitators] = useState<{ id: string; name: string }[]>([]);
  const [facilitatorFilterGroupIds, setFacilitatorFilterGroupIds] = useState<string[]>([]);
  useEffect(() => { const stored = window.sessionStorage.getItem(dashboardFiltersKey); if (stored) { try { setFiltersState(normaliseFilters(JSON.parse(stored))); } catch { window.sessionStorage.removeItem(dashboardFiltersKey); } } const sync = () => setFacilitatorGroupIds(selectedFacilitatorGroups()); sync(); window.addEventListener("apni-shala-facilitator-view-change", sync); return () => window.removeEventListener("apni-shala-facilitator-view-change", sync); }, []);
  useEffect(() => { const supabase = getSupabaseClient(); if (!supabase) return; void supabase.from("staff").select("id,name").eq("status", "active").order("name").then((result) => setFacilitators((result.data ?? []) as { id: string; name: string }[])); }, []);
  useEffect(() => { const supabase = getSupabaseClient(); if (!supabase || !filters.facilitator) { setFacilitatorFilterGroupIds([]); return; } void supabase.rpc("dashboard_facilitator_group_ids", { p_staff_id: filters.facilitator }).then(({ data, error }) => { if (error) { console.error("Could not load facilitator group scope", error); setFacilitatorFilterGroupIds([]); return; } setFacilitatorFilterGroupIds(((data ?? []) as { group_id: string }[]).map((row) => row.group_id)); }); }, [filters.facilitator]);
  const groups = useMemo<FilterOption[]>(() => filters.schools.flatMap((schoolName) => { const school = programmeSchools2026.find((item) => item.name === schoolName); return encodedGroups(schoolName).map((value) => ({ value, label: `${school?.code || schoolName} · ${value.split("::")[1]}` })); }), [filters.schools]);
  const setFilters = (next: DashboardFiltersValue) => { setFiltersState(next); window.sessionStorage.setItem(dashboardFiltersKey, JSON.stringify(next)); };
  return { filters, setFilters, groups, facilitatorGroupIds, facilitators, facilitatorFilterGroupIds };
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

export function DashboardFilters({ value, onChange, groups, facilitatorGroupIds = [], facilitators = [] }: { value: DashboardFiltersValue; onChange: (value: DashboardFiltersValue) => void; groups: FilterOption[]; facilitatorGroupIds?: string[]; facilitators?: { id: string; name: string }[] }) {
  const access = useProgrammeAccess(); const facilitatorMode = facilitatorGroupIds.length > 0;
  const schoolOptions = programmeSchools2026.map((school) => ({ value: school.name, label: school.name }));
  const updateSchools = (schools: string[]) => { const permitted = new Set(schools.flatMap(encodedGroups)); onChange({ ...value, schools, groups: value.groups.filter((group) => permitted.has(group)) }); };
  const active = [value.academicYear, value.months.length ? `Months: ${value.months.join(", ")}` : "All Months", value.facilitator ? `Facilitator: ${facilitators.find((item) => item.id === value.facilitator)?.name ?? "Selected"}` : "All Facilitators", facilitatorMode ? `Facilitator View: ${facilitatorGroupIds.length} Groups` : value.schools.length ? `Schools/Partners: ${value.schools.length}` : "All Schools/Partners", facilitatorMode ? "Group selection above" : value.groups.length ? `Groups: ${value.groups.length}` : "All Groups"];
  return <><div className="filters" aria-label="Dashboard filters"><label>Academic year<select value={value.academicYear} onChange={(event) => onChange({ ...value, academicYear: event.target.value })}><option>2026-27</option></select></label><MultiSelect label="Month" options={months.map((month) => ({ value: month, label: month }))} value={value.months} onChange={(selected) => onChange({ ...value, months: selected })} allLabel="All Months" /><label>Facilitator<select disabled={facilitatorMode || !access.isOrgWide} value={value.facilitator} onChange={(event) => onChange({ ...value, facilitator: event.target.value })} title={!access.isOrgWide ? "Use Facilitator View to focus on your assigned Groups." : undefined}><option value="">All Facilitators</option>{facilitators.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><MultiSelect label="School/Partner" options={schoolOptions} value={value.schools} onChange={updateSchools} disabled={facilitatorMode} allLabel="All Schools/Partners" /><MultiSelect label="Group" options={groups} value={value.groups} onChange={(selected) => onChange({ ...value, groups: selected })} disabled={!value.schools.length || facilitatorMode} allLabel={value.schools.length ? "All Groups" : "Select School/Partner first"} /><button className="secondary-button filter-reset" type="button" onClick={() => onChange(defaultFilters())}>Reset filters</button></div><p className="filter-state" role="status"><strong>Viewing:</strong> {active.join(" · ")}</p></>;
}

export function ChartContext({ rowCount, subject = "School/Partner" }: { rowCount: number; subject?: string }) { const refreshed = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date()); return <p className="chart-context"><span><strong>Last refreshed:</strong> {refreshed}</span><span><strong>Data coverage:</strong> {rowCount} {subject}{rowCount === 1 ? "" : "s"} shown</span></p>; }
