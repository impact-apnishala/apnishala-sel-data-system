"use client";

import { useEffect, useMemo, useState } from "react";
import { programmeSchools2026 } from "@/lib/programme-2026";
import { getSupabaseClient } from "@/lib/supabase";
import { useProgrammeAccess } from "@/components/ProgrammeContext";

export type DashboardFiltersValue = { academicYear: string; month: string; school: string; group: string; facilitator: string };
const facilitatorViewKey = "apni-shala-facilitator-view-groups";
// A new key intentionally clears the former default (current-month) selection.
const dashboardFiltersKey = "apni-shala-dashboard-filters-v2";
const months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const defaultFilters = (): DashboardFiltersValue => ({ academicYear: "2026-27", month: "", school: "", group: "", facilitator: "" });

function normaliseFilters(candidate: Partial<DashboardFiltersValue> | null | undefined): DashboardFiltersValue {
  const defaults = defaultFilters();
  return {
    ...defaults,
    ...candidate,
    month: candidate?.month && months.includes(candidate.month) ? candidate.month : "",
  };
}

const groupOptions = (schoolName: string) => {
  const school = programmeSchools2026.find((item) => item.name === schoolName);
  return Object.entries(school?.grades ?? {}).flatMap(([grade, divisions]) => divisions.map((division) => `${grade.padStart(2, "0")}-${division}`));
};

function selectedFacilitatorGroups() {
  try {
    const selected = JSON.parse(window.sessionStorage.getItem(facilitatorViewKey) || "[]");
    return Array.isArray(selected) ? selected.filter((value): value is string => typeof value === "string").slice(0, 15) : [];
  } catch { return []; }
}

export function useDashboardFilters() {
  const [filters, setFiltersState] = useState<DashboardFiltersValue>(() => defaultFilters());
  const [facilitatorGroupIds, setFacilitatorGroupIds] = useState<string[]>([]);
  const [facilitators, setFacilitators] = useState<{ id: string; name: string }[]>([]);
  const [facilitatorFilterGroupIds, setFacilitatorFilterGroupIds] = useState<string[]>([]);
  useEffect(() => {
    const stored = window.sessionStorage.getItem(dashboardFiltersKey);
    if (stored) {
      try { setFiltersState(normaliseFilters(JSON.parse(stored))); }
      catch { window.sessionStorage.removeItem(dashboardFiltersKey); }
    }
    const sync = () => setFacilitatorGroupIds(selectedFacilitatorGroups());
    sync();
    window.addEventListener("apni-shala-facilitator-view-change", sync);
    return () => window.removeEventListener("apni-shala-facilitator-view-change", sync);
  }, []);
  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    void supabase.from("staff").select("id,name").eq("status", "active").order("name").then((staffResult) => {
      setFacilitators((staffResult.data ?? []) as { id: string; name: string }[]);
    });
  }, []);
  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase || !filters.facilitator) { setFacilitatorFilterGroupIds([]); return; }
    // Fetch only the selected facilitator's scope. This avoids putting the
    // entire staff-to-Group assignment directory in every browser session.
    void supabase.rpc("dashboard_facilitator_group_ids", { p_staff_id: filters.facilitator }).then(({ data, error }) => {
      if (error) { console.error("Could not load facilitator group scope", error); setFacilitatorFilterGroupIds([]); return; }
      setFacilitatorFilterGroupIds(((data ?? []) as { group_id: string }[]).map((row) => row.group_id));
    });
  }, [filters.facilitator]);
  const setFilters = (next: DashboardFiltersValue) => { setFiltersState(next); window.sessionStorage.setItem(dashboardFiltersKey, JSON.stringify(next)); };
  const groups = useMemo(() => filters.school ? groupOptions(filters.school) : [], [filters.school]);
  return { filters, setFilters, groups, facilitatorGroupIds, facilitators, facilitatorFilterGroupIds };
}

export function DashboardFilters({ value, onChange, groups, facilitatorGroupIds = [], facilitators = [] }: { value: DashboardFiltersValue; onChange: (value: DashboardFiltersValue) => void; groups: string[]; facilitatorGroupIds?: string[]; facilitators?: { id: string; name: string }[] }) {
  const access = useProgrammeAccess();
  const facilitatorMode = facilitatorGroupIds.length > 0;
  function set(key: keyof DashboardFiltersValue, next: string) { onChange({ ...value, [key]: next, ...(key === "school" ? { group: "" } : {}) }); }
  const active = [value.academicYear, value.month || "Current quarter", value.facilitator ? `Facilitator: ${facilitators.find((item) => item.id === value.facilitator)?.name ?? "Selected"}` : "All Facilitators", facilitatorMode ? `Facilitator View: ${facilitatorGroupIds.length} Groups` : value.school || "All Schools/Partners", facilitatorMode ? "Group selection above" : value.group || "All Groups"];
  return <>
    <div className="filters" aria-label="Dashboard filters">
      <label>Academic year<select value={value.academicYear} onChange={(event) => set("academicYear", event.target.value)}><option>2026-27</option></select></label>
      <label>Month<select value={value.month} onChange={(event) => set("month", event.target.value)}><option value="">All Months</option>{months.map((month) => <option key={month}>{month}</option>)}</select></label>
      <label>Facilitator<select disabled={facilitatorMode || !access.isOrgWide} value={value.facilitator} onChange={(event) => set("facilitator", event.target.value)} title={!access.isOrgWide ? "Use Facilitator View to focus on your assigned Groups." : undefined}><option value="">All Facilitators</option>{facilitators.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      <label>School/Partner<select disabled={facilitatorMode} value={value.school} onChange={(event) => set("school", event.target.value)}><option value="">All Schools/Partners</option>{programmeSchools2026.map((school) => <option key={school.name} value={school.name}>{school.name}</option>)}</select></label>
      <label>Group<select disabled={!value.school || facilitatorMode} value={value.group} onChange={(event) => set("group", event.target.value)}><option value="">{facilitatorMode ? "Selected in Facilitator View" : value.school ? "All Groups" : "Select a School/Partner first"}</option>{groups.map((group) => <option key={group}>{group}</option>)}</select></label>
      <button className="secondary-button filter-reset" type="button" onClick={() => onChange(defaultFilters())}>Reset filters</button>
    </div>
    <p className="filter-state" role="status"><strong>Viewing:</strong> {active.join(" · ")}</p>
  </>;
}

export function ChartContext({ rowCount, subject = "School/Partner" }: { rowCount: number; subject?: string }) {
  const refreshed = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date());
  return <p className="chart-context"><span><strong>Last refreshed:</strong> {refreshed}</span><span><strong>Data coverage:</strong> {rowCount} {subject}{rowCount === 1 ? "" : "s"} shown</span></p>;
}
