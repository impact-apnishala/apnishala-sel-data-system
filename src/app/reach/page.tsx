"use client";

import type { CSSProperties } from "react";
import { AppShell } from "@/components/AppShell";
import { AttendanceEntry } from "@/components/AttendanceEntry"; import { StudentManagerEntry } from "@/components/StudentManagerEntry";
import { DashboardEntry } from "@/components/DashboardEntry";
import { ChartContext, DashboardFilters, useDashboardFilters } from "@/components/DashboardTools";
import { SchoolMetric, useLiveProgrammeMetrics } from "@/components/useLiveProgrammeMetrics";

function Bars({ data, field, suffix = "" }: { data: SchoolMetric[]; field: keyof SchoolMetric; suffix?: string }) { const max = Math.max(1, ...data.map((row) => Number(row[field]) || 0)); return <div className="ranked-bars dense">{data.map((row) => <div key={row.id}><span>{row.name}</span><b><i style={{ width: `${((Number(row[field]) || 0) / max) * 100}%` }} /></b><strong>{Number(row[field])}{suffix}</strong></div>)}</div>; }
function VerticalBars({ data, field, suffix = "%" }: { data: SchoolMetric[]; field: keyof SchoolMetric; suffix?: string }) { const max = suffix === "%" ? 100 : Math.max(1, ...data.map((row) => Number(row[field]) || 0)); return <div className="vertical-bars fixed-ground">{data.map((row) => { const value = Number(row[field]) || 0; return <div key={row.id} style={{ "--chart-value": `${Math.min(100, (value / max) * 100)}%` } as CSSProperties}><strong>{value}{suffix}</strong><i /><span>{row.name}</span></div>; })}</div>; }
function Card({ number, label }: { number: string; label: string }) { return <article className="metric"><strong>{number}</strong><span>{label}</span></article>; }
function Tools({ data, dimension }: { data: SchoolMetric[]; dimension: string }) { return <ChartContext rowCount={data.length} subject={dimension} />; }

export default function ReachPage() {
  const { filters, setFilters, groups, facilitatorGroupIds } = useDashboardFilters();
  const { data, loading, isFacilitatorView } = useLiveProgrammeMetrics(filters.academicYear, filters.month, filters.school, filters.group, facilitatorGroupIds);
  const shown = isFacilitatorView || filters.group ? data : filters.school ? data.filter((row) => row.name === filters.school) : data;
  const dimension = isFacilitatorView ? "Group" : "School/Partner";
  const period = filters.month || filters.academicYear;
  const total = (field: keyof SchoolMetric) => shown.reduce((sum, row) => sum + (Number(row[field]) || 0), 0);
  const average = (field: keyof SchoolMetric) => shown.length ? Math.round(total(field) / shown.length) : 0;
  const schoolCount = new Set(shown.map((row) => row.schoolId)).size;
  return <AppShell title="Reach & Attendance" description="Live programme scale, delivery, attendance and conversation completion.">
    <DashboardFilters value={filters} onChange={setFilters} groups={groups} facilitatorGroupIds={facilitatorGroupIds} />
    {isFacilitatorView && <p className="facilitator-view-note">Facilitator View is active. Results below are displayed by the selected Group{shown.length === 1 ? "" : "s"}.</p>}
    {loading ? <p className="filter-state">Loading live programme data…</p> : <>
      <section className="metric-grid"><Card number={String(schoolCount)} label="Schools/Partners in view" /><Card number={String(total("groups"))} label="Active groups" /><Card number={String(total("students"))} label="Active students" /><Card number={`${average("attendanceRate")}%`} label="Average attendance" /></section>
      <section className="dashboard-grid"><article className="panel"><div className="panel-heading"><div><p className="eyebrow">1.1 · KQ 01</p><h2>Students by {dimension}</h2></div><StudentManagerEntry /></div><Bars data={shown} field="students" /><Tools data={shown} dimension={dimension} /></article><article className="panel"><p className="eyebrow">1.2 · KQ 01</p><h2>Groups by {dimension}</h2><Bars data={shown} field="groups" /><Tools data={shown} dimension={dimension} /></article><article className="panel wide"><p className="eyebrow">1.3 · KQ 02</p><h2>Session completion in {period} by {dimension}</h2><p>Completed sessions ÷ four planned weekly sessions per active group.</p><VerticalBars data={shown} field="sessionCompletion" /><Tools data={shown} dimension={dimension} /></article></section>
      <section className="dashboard-grid"><article className="panel wide"><div className="panel-heading"><div><p className="eyebrow">1.4 · KQ 03</p><h2>Average session attendance by {dimension}</h2><p>Present ÷ present and absent attendance records for {period}.</p></div><AttendanceEntry /></div><VerticalBars data={shown} field="attendanceRate" /><Tools data={shown} dimension={dimension} /></article></section>
      <section className="dashboard-grid"><article className="panel"><div className="panel-heading"><div><p className="eyebrow">1.5 · KQ 04</p><h2>1:1 conversations completed by {dimension}</h2></div><DashboardEntry kind="conversation" /></div><Bars data={shown} field="oneToOneCompletion" suffix="%" /><Tools data={shown} dimension={dimension} /></article><article className="panel"><p className="eyebrow">1.6 · KQ 04</p><h2>Classroom conversations completed in {period} by {dimension}</h2><Bars data={shown} field="classroomCompletion" suffix="%" /><Tools data={shown} dimension={dimension} /></article></section>
    </>}
  </AppShell>;
}
