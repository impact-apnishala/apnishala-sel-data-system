"use client";

import type { CSSProperties } from "react";
import { AppShell } from "@/components/AppShell";
import { AttendanceEntry } from "@/components/AttendanceEntry"; import { StudentManagerEntry } from "@/components/StudentManagerEntry";
import { DashboardEntry } from "@/components/DashboardEntry";
import { ChartContext, DashboardFilters, selectedQuarter, useDashboardFilters } from "@/components/DashboardTools";
import { SchoolMetric, useLiveProgrammeMetrics } from "@/components/useLiveProgrammeMetrics";
import { SessionTargetsEntry } from "@/components/SessionTargetsEntry";
import { AttendanceRanking } from "@/components/AttendanceRanking";

function Bars({ data, field, suffix = "" }: { data: SchoolMetric[]; field: keyof SchoolMetric; suffix?: string }) { const max = Math.max(1, ...data.map((row) => Number(row[field]) || 0)); return <div className="ranked-bars dense">{data.map((row) => <div key={row.id}><span>{row.name}</span><b><i style={{ width: `${((Number(row[field]) || 0) / max) * 100}%` }} /></b><strong>{Number(row[field])}{suffix}</strong></div>)}</div>; }
function VerticalBars({ data, field, suffix = "%" }: { data: SchoolMetric[]; field: keyof SchoolMetric; suffix?: string }) { const max = suffix === "%" ? 100 : Math.max(1, ...data.map((row) => Number(row[field]) || 0)); return <div className="vertical-chart"><aside aria-hidden="true"><span>{max}{suffix}</span><span>{Math.round(max / 2)}{suffix}</span><span>0</span></aside><div className="vertical-bars fixed-ground" style={{ "--chart-columns": Math.max(1, data.length) } as CSSProperties}>{data.map((row) => { const value = Number(row[field]) || 0; return <div key={row.id} style={{ "--chart-value": `${Math.min(100, (value / max) * 100)}%` } as CSSProperties}><strong>{value}{suffix}</strong><i /><span>{row.name}</span></div>; })}</div></div>; }
function Card({ number, label }: { number: string; label: string }) { return <article className="metric"><strong>{number}</strong><span>{label}</span></article>; }
function Tools({ data, dimension }: { data: SchoolMetric[]; dimension: string }) { return <ChartContext rowCount={data.length} subject={dimension} />; }

export default function ReachPage() {
  const { filters, setFilters, groups, facilitatorGroupIds, facilitatorFilterGroupIds, facilitators } = useDashboardFilters();
  const selectedGroups = facilitatorGroupIds.length ? facilitatorGroupIds : facilitatorFilterGroupIds;
  const { data, loading, isFacilitatorView } = useLiveProgrammeMetrics(filters.academicYear, filters.months, filters.schools, filters.groups, selectedGroups);
  const shown = data;
  const dimension = isFacilitatorView || filters.groups.length ? "Group" : "School/Partner";
  const period = filters.months.length ? filters.months.join(", ") : "the current quarter";
  const quarter = selectedQuarter(filters.months);
  const sessionCompletionView = !filters.months.length || quarter !== null;
  const total = (field: keyof SchoolMetric) => shown.reduce((sum, row) => sum + (Number(row[field]) || 0), 0);
  const average = (field: keyof SchoolMetric) => shown.length ? Math.round(total(field) / shown.length) : 0;
  const schoolCount = new Set(shown.map((row) => row.schoolId)).size;
  return <AppShell title="Reach & Attendance" description="Live programme scale, delivery, attendance and conversation completion.">
    <DashboardFilters value={filters} onChange={setFilters} groups={groups} facilitatorGroupIds={facilitatorGroupIds} facilitators={facilitators} />
    {isFacilitatorView && <p className="facilitator-view-note">{filters.facilitator ? "Facilitator filter is active." : "Facilitator View is active."} Results below are displayed by the selected Group{shown.length === 1 ? "" : "s"}.</p>}
    {loading ? <p className="filter-state">Loading live programme data…</p> : <>
      <section className="metric-grid"><Card number={String(schoolCount)} label="Schools/Partners in view" /><Card number={String(total("groups"))} label="Active groups" /><Card number={String(total("students"))} label="Active students" /><Card number={`${average("attendanceRate")}%`} label="Average attendance" /></section>
      <section className="dashboard-grid"><article className="panel"><div className="panel-heading"><div><p className="eyebrow">1.1 · KQ 01</p><h2>Students by {dimension}</h2></div><StudentManagerEntry /></div><Bars data={shown} field="students" /><Tools data={shown} dimension={dimension} /></article><article className="panel"><p className="eyebrow">1.2 · KQ 01</p><h2>Groups by {dimension}</h2><Bars data={shown} field="groups" /><Tools data={shown} dimension={dimension} /></article><article className="panel wide"><div className="panel-heading"><div><p className="eyebrow">1.3 · KQ 02</p><h2>{sessionCompletionView ? `Session completion in ${quarter ? `Quarter ${quarter}` : period}` : `Sessions completed in ${period}`} by {dimension}</h2><p>{sessionCompletionView ? "Completed sessions ÷ School/Partner target submitted for the selected quarter." : "Number of completed SEL sessions across the selected month(s). Select all three months in a quarter to view completion percentage."}</p></div><SessionTargetsEntry academicYear={filters.academicYear} /></div><VerticalBars data={shown} field={sessionCompletionView ? "sessionCompletion" : "completedSessions"} suffix={sessionCompletionView ? "%" : ""} /><Tools data={shown} dimension={dimension} /></article></section>
      <section className="dashboard-grid"><article className="panel wide"><div className="panel-heading"><div><p className="eyebrow">1.4 · KQ 03</p><h2>Average session attendance by {dimension}</h2><p>Present ÷ present and absent attendance records for {period}.</p></div><AttendanceEntry /></div><VerticalBars data={shown} field="attendanceRate" /><Tools data={shown} dimension={dimension} /></article></section>
      <section className="dashboard-grid"><AttendanceRanking academicYear={filters.academicYear} months={filters.months} schoolNames={filters.schools} groupKeys={filters.groups} /></section>
      <section className="dashboard-grid"><article className="panel"><div className="panel-heading"><div><p className="eyebrow">1.6 · KQ 04</p><h2>1:1 conversations completed by {dimension}</h2></div><DashboardEntry kind="conversation" /></div><Bars data={shown} field="oneToOneCompletion" suffix="%" /><Tools data={shown} dimension={dimension} /></article><article className="panel"><p className="eyebrow">1.7 · KQ 04</p><h2>Classroom conversations completed in {period} by {dimension}</h2><Bars data={shown} field="classroomCompletion" suffix="%" /><Tools data={shown} dimension={dimension} /></article></section>
    </>}
  </AppShell>;
}
