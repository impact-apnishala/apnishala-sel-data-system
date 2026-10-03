"use client";

import { useEffect, useMemo, useState } from "react";
import { programmeSchools2026 } from "@/lib/programme-2026";

export type DashboardFiltersValue = { academicYear: string; month: string; school: string; group: string };
export type ChartRow = Record<string, string | number>;
const defaultFilters: DashboardFiltersValue = { academicYear: "2026-27", month: "All months", school: "", group: "" };
const months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

const groupOptions = (schoolName: string) => {
  const school = programmeSchools2026.find((item) => item.name === schoolName);
  return Object.entries(school?.grades ?? {}).flatMap(([grade, divisions]) =>
    divisions.map((division) => `${grade.padStart(2, "0")}-${division}`),
  );
};

export function useDashboardFilters() {
  const [filters, setFiltersState] = useState<DashboardFiltersValue>(defaultFilters);
  useEffect(() => { const stored = window.sessionStorage.getItem("apni-shala-dashboard-filters"); if (!stored) return; try { setFiltersState({ ...defaultFilters, ...JSON.parse(stored) }); } catch { window.sessionStorage.removeItem("apni-shala-dashboard-filters"); } }, []);
  const setFilters = (next: DashboardFiltersValue) => { setFiltersState(next); window.sessionStorage.setItem("apni-shala-dashboard-filters", JSON.stringify(next)); };
  const groups = useMemo(() => filters.school ? groupOptions(filters.school) : [], [filters.school]);
  return { filters, setFilters, groups };
}

export function DashboardFilters({ value, onChange, groups }: { value: DashboardFiltersValue; onChange: (value: DashboardFiltersValue) => void; groups: string[] }) {
  function set(key: keyof DashboardFiltersValue, next: string) {
    onChange({ ...value, [key]: next, ...(key === "school" ? { group: "" } : {}) });
  }
  const active = [value.academicYear, value.month, value.school || "All Schools/Partners", value.group || "All Groups"];
  return <>
    <div className="filters" aria-label="Dashboard filters">
      <label>Academic year<select value={value.academicYear} onChange={(event) => set("academicYear", event.target.value)}><option>2026-27</option></select></label>
      <label>Month<select value={value.month} onChange={(event) => set("month", event.target.value)}><option>All months</option>{months.map((month) => <option key={month}>{month}</option>)}</select></label>
      <label>School/Partner<select value={value.school} onChange={(event) => set("school", event.target.value)}><option value="">All Schools/Partners</option>{programmeSchools2026.map((school) => <option key={school.name} value={school.name}>{school.name}</option>)}</select></label>
      <label>Group<select disabled={!value.school} value={value.group} onChange={(event) => set("group", event.target.value)}><option value="">{value.school ? "All Groups" : "Select a School/Partner first"}</option>{groups.map((group) => <option key={group}>{group}</option>)}</select></label>
      <button className="secondary-button filter-reset" type="button" onClick={() => onChange(defaultFilters)}>Reset filters</button>
    </div>
    <p className="filter-state" role="status"><strong>Viewing:</strong> {active.join(" · ")}</p>
  </>;
}

export function ChartContext({ rowCount }: { rowCount: number }) {
  const refreshed = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date());
  return <p className="chart-context"><span><strong>Last refreshed:</strong> {refreshed}</span><span><strong>Data coverage:</strong> {rowCount} School{rowCount === 1 ? "/Partner" : "s/Partners"} shown</span></p>;
}

function escapeCsv(value: string | number) { const text = String(value); return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text; }

export function ChartTools({ title, rows }: { title: string; rows: ChartRow[] }) {
  const [showTable, setShowTable] = useState(false);
  const headers = rows.length ? Object.keys(rows[0]) : [];
  function download() {
    const csv = [headers.join(","), ...rows.map((row) => headers.map((header) => escapeCsv(row[header] ?? "")).join(","))].join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `${title.toLowerCase().replaceAll(/[^a-z0-9]+/g, "-").replaceAll(/(^-|-$)/g, "")}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }
  return <div className="chart-tools"><div><button type="button" className="chart-tool-button" onClick={() => setShowTable((current) => !current)} aria-expanded={showTable}>{showTable ? "Hide data table" : "View data table"}</button><button type="button" className="chart-tool-button" onClick={download}>Download CSV</button></div>{showTable && <div className="chart-data-table" tabIndex={0}><table><thead><tr>{headers.map((header) => <th key={header}>{header}</th>)}</tr></thead><tbody>{rows.map((row, index) => <tr key={index}>{headers.map((header) => <td key={header}>{row[header]}</td>)}</tr>)}</tbody></table></div>}</div>;
}
