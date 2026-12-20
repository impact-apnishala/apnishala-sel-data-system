"use client";

import { AppShell } from "@/components/AppShell";
import { AttendanceRanking } from "@/components/AttendanceRanking";
import { DashboardFilters, dashboardRecordGroupScope, selectedQuarter, useDashboardFilters } from "@/components/DashboardTools";
import { ReachAddRecordMenu } from "@/components/ReachAddRecordMenu";
import { RecentReachRecords } from "@/components/RecentReachRecords";
import { SchoolMetric, useLiveProgrammeMetrics } from "@/components/useLiveProgrammeMetrics";
import { KqBadge } from "@/components/KqBadge";
import { useEffect, useState } from "react";
import { getSupabaseClient } from "@/lib/supabase";
import { academicQuarterForMonth } from "@/lib/academic-quarters";

function Card({ number, label, index }: { number: string; label: string; index: string }) { return <article className="metric"><small className="metric-index">Scorecard {index}</small><strong>{number}</strong><span>{label}</span></article>; }

export default function ReachPage() {
  const { filters, setFilters, groups, schools, academicYears, facilitatorGroupIds, facilitatorFilterGroupIds, facilitators } = useDashboardFilters();
  const selectedGroups = facilitatorGroupIds.length ? facilitatorGroupIds : facilitatorFilterGroupIds;
  const recordsGroupScope = dashboardRecordGroupScope(groups, filters, selectedGroups);
  const { data, loading, isFacilitatorView } = useLiveProgrammeMetrics(filters.academicYear, filters.months, filters.schools, filters.groups, selectedGroups);
  const shown = data;
  const dimension = isFacilitatorView || filters.groups.length ? "School code · Programme Group" : "School/Partner";
  const quarter = selectedQuarter(filters.months);
  const sessionCompletionView = !filters.months.length || quarter !== null;
  const currentMonth = new Date().getMonth() + 1;
  const currentQuarter = academicQuarterForMonth(currentMonth);
  const period = filters.months.length ? filters.months.join(", ") : `Quarter ${currentQuarter}`;
  const total = (field: keyof SchoolMetric) => shown.reduce((sum, row) => sum + (Number(row[field]) || 0), 0);
  const average = (field: keyof SchoolMetric) => shown.length ? Math.round(total(field) / shown.length) : 0;
  const schoolCount = new Set(shown.map((row) => row.schoolId)).size;
  const overallCompletion = total("sessionTarget") ? Math.round((total("completedSessions") / total("sessionTarget")) * 100) : 0;
  const [historicTotals, setHistoricTotals] = useState({ schools: 0, groups: 0, students: 0 });
  useEffect(() => { const supabase = getSupabaseClient(); if (!supabase) return; let live = true; void (async () => {
    const { data: year } = await supabase.from("academic_years").select("id").eq("label", filters.academicYear).maybeSingle();
    if (!year?.id) return;
    const [schoolsResult, groupsResult, studentsResult] = await Promise.all([
      supabase.from("schools_partners").select("id", { count: "exact", head: true }),
      supabase.from("groups").select("id,school_grade_divisions!inner(academic_year_id)", { count: "exact", head: true }).eq("school_grade_divisions.academic_year_id", year.id),
      supabase.from("student_enrolments").select("id", { count: "exact", head: true }).eq("academic_year_id", year.id),
    ]);
    if (live) setHistoricTotals({ schools: schoolsResult.count ?? 0, groups: groupsResult.count ?? 0, students: studentsResult.count ?? 0 });
  })(); return () => { live = false; }; }, [filters.academicYear]);

  return <AppShell title="Reach & Attendance" description="Live programme scale, delivery, attendance and conversation completion." academicYear={filters.academicYear} academicYears={academicYears} onAcademicYearChange={(academicYear) => setFilters({ ...filters, academicYear, schools: [], groups: [] })}>
    <div className="reach-page-actions"><ReachAddRecordMenu academicYear={filters.academicYear} /></div>
    <DashboardFilters value={filters} onChange={setFilters} groups={groups} schools={schools} academicYears={academicYears} facilitatorGroupIds={facilitatorGroupIds} facilitators={facilitators} />
    {isFacilitatorView && <p className="facilitator-view-note">{filters.facilitator ? "Facilitator filter is active." : "Facilitator View is active."} Results below are displayed by the selected Group{shown.length === 1 ? "" : "s"}.</p>}
    {loading ? <p className="filter-state">Loading live programme data…</p> : <>
      <section className="metric-grid reach-scorecards">
        <Card index="1.1" number={`${schoolCount} of ${historicTotals.schools || schoolCount}`} label="Schools/Partners active" />
        <Card index="1.2" number={`${total("groups")} of ${historicTotals.groups || total("groups")}`} label="Groups active" />
        <Card index="1.3" number={`${total("students")} of ${historicTotals.students || total("students")}`} label="Students active" />
        <Card index="1.4" number={sessionCompletionView ? `${overallCompletion}%` : String(total("completedSessions"))} label={sessionCompletionView ? `Overall session completion · ${quarter ? `Quarter ${quarter}` : "current quarter"}` : `Sessions completed · ${period}`} />
        <Card index="1.5" number={`${average("attendanceRate")}%`} label="Average attendance" />
      </section>
      <section className="dashboard-grid"><article className="panel wide reach-summary-table"><div className="panel-heading"><div><p className="eyebrow">Reach & attendance summary · <KqBadge ids={["01", "02", "03", "04"]} /></p><h2>Programme delivery by {dimension}</h2><p>{sessionCompletionView ? "Session completion is calculated against the target for the selected quarter." : "Session completion becomes the number of completed sessions when the selected months do not form a defined quarter."}</p></div></div><div className="summary-table-wrap"><table><thead><tr><th>{dimension}</th><th>Students</th><th>Groups</th><th>{sessionCompletionView ? `Session completion${quarter ? ` · Quarter ${quarter}` : ""}` : "Sessions completed"}</th><th>Average session attendance</th><th>1:1 conversations completed</th><th>Classroom conversations completed</th></tr></thead><tbody>{shown.map((row) => <tr key={row.id}><th scope="row">{row.name}</th><td className="numeric-cell">{row.students}</td><td className="numeric-cell">{row.groups}</td><td className={`numeric-cell ${sessionCompletionView ? `percentage-cell ${row.sessionCompletion < 20 ? "low" : row.sessionCompletion <= 80 ? "medium" : "high"}` : ""}`}>{sessionCompletionView ? `${row.sessionCompletion}%` : row.completedSessions}</td><td className={`numeric-cell percentage-cell ${row.attendanceRate < 20 ? "low" : row.attendanceRate <= 80 ? "medium" : "high"}`}>{row.attendanceRate}%</td><td className={`numeric-cell percentage-cell ${row.oneToOneCompletion < 20 ? "low" : row.oneToOneCompletion <= 80 ? "medium" : "high"}`}>{row.oneToOneCompletion}%</td><td className={`numeric-cell percentage-cell ${row.classroomCompletion < 20 ? "low" : row.classroomCompletion <= 80 ? "medium" : "high"}`}>{row.classroomCompletion}%</td></tr>)}{!shown.length && <tr><td colSpan={7}>No data matches the selected filters.</td></tr>}</tbody></table></div></article></section>
      <section className="dashboard-grid"><AttendanceRanking academicYear={filters.academicYear} months={filters.months} schoolNames={filters.schools} groupKeys={filters.groups} selectedGroupIds={selectedGroups} /></section>
      <section className="dashboard-grid"><RecentReachRecords academicYear={filters.academicYear} selectedGroupIds={recordsGroupScope} /></section>
    </>}
  </AppShell>;
}
