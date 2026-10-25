"use client";

import { CSSProperties } from "react";
import { AppShell } from "@/components/AppShell";
import { AssessmentAddRecordMenu } from "@/components/AssessmentAddRecordMenu";
import { AssessmentFollowupTables } from "@/components/AssessmentFollowupTables";
import { ChartContext, DashboardFilters, useDashboardFilters } from "@/components/DashboardTools";
import { SchoolMetric, useLiveProgrammeMetrics } from "@/components/useLiveProgrammeMetrics";
import { KqBadge } from "@/components/KqBadge";
import { RecentAssessmentRecords } from "@/components/RecentAssessmentRecords";

const assessmentTypes = [["obs_k_to_3", "OBS K–3"], ["obs_4_to_10", "OBS 4–10"], ["sjt", "SJT"], ["sr", "SR"]] as const;
const placeholderSupportNeeds = [["01-A0", "Identifying emotions", 48], ["02-A0", "Goals & hopes", 42], ["03-A0", "Conflict resolution", 56], ["04-A1", "Directing thoughts & feelings", 39], ["05-B0", "Information gathering", 46], ["06-A0", "Providing help", 35]] as const;

function ProgressPlaceholder({ data }: { data: SchoolMetric[] }) {
  return <><div className="progress-legend"><span className="improved">Scores Improved</span><span className="consistent">Consistent</span><span className="regressed">Scores Regressed</span></div><div className="school-stacks fixed-ground" style={{ "--chart-columns": Math.max(1, data.length) } as CSSProperties}>{data.map((school, index) => { const improved = 48 + (index % 4) * 5; const consistent = 31 - (index % 3) * 3; const regressed = 100 - improved - consistent; return <div className="stack-item" key={school.id}><div className="stack-column"><i className="improved" style={{ height: `${improved}%` }} /><i className="consistent" style={{ height: `${consistent}%` }} /><i className="regressed" style={{ height: `${regressed}%` }} /></div><span>{school.name}</span></div>; })}</div></>;
}

export default function AssessmentsPage() {
  const { filters, setFilters, groups, schools, facilitatorGroupIds, facilitatorFilterGroupIds, facilitators } = useDashboardFilters();
  const selectedGroups = facilitatorGroupIds.length ? facilitatorGroupIds : facilitatorFilterGroupIds;
  const { data, loading, isFacilitatorView } = useLiveProgrammeMetrics(filters.academicYear, filters.months, filters.schools, filters.groups, selectedGroups);
  const shown = data;
  const dimension = isFacilitatorView || filters.groups.length ? "Group" : "School/Partner";
  const assessmentTotal = Math.round(shown.reduce((sum, row) => sum + Object.values(row.assessment).reduce((subtotal, value) => subtotal + value, 0), 0) / Math.max(1, shown.length * 4));

  return <AppShell title="Assessments" description="Assessment completion, support needs, scores and progress.">
    <div className="reach-page-actions"><AssessmentAddRecordMenu /></div>
    <DashboardFilters value={filters} onChange={setFilters} groups={groups} schools={schools} facilitatorGroupIds={facilitatorGroupIds} facilitators={facilitators} />
    {isFacilitatorView && <p className="facilitator-view-note">{filters.facilitator ? "Facilitator filter is active." : "Facilitator View is active."} Assessment results are displayed by the selected Group{shown.length === 1 ? "" : "s"}.</p>}
    {loading ? <p className="filter-state">Loading live programme data…</p> : <>
      <section className="metric-grid ecosystem-scorecards"><article className="metric"><strong>{assessmentTotal}%</strong><span>SEL assessments completed</span></article></section>
      <section className="dashboard-grid"><article className="panel wide"><div className="panel-heading"><div><p className="eyebrow">2.6 · <KqBadge ids="10" /></p><h2>Assessment completion by {dimension}</h2></div></div><div className="assessment-heatmap"><div /><b>OBS K–3</b><b>OBS 4–10</b><b>SJT</b><b>SR</b>{shown.flatMap((scope) => [<span key={`${scope.id}-label`}>{scope.name}</span>, ...assessmentTypes.map(([key]) => { const eligible = scope.assessmentEligible[key] ?? 0; if (!eligible) return <i key={`${scope.id}-${key}`} className="none">No eligible students<small>Not applicable</small></i>; const value = scope.assessment[key]; const level = value >= 80 ? "high" : value < 20 ? "low" : "mid"; return <i key={`${scope.id}-${key}`} className={level}>{value}%<small>{level === "high" ? "High" : level === "mid" ? "Partial" : "Low"}</small></i>; })])}</div><ChartContext rowCount={shown.length} subject={dimension} /></article></section>
      <section className="dashboard-grid"><AssessmentFollowupTables table="pending" academicYear={filters.academicYear} schoolNames={filters.schools} groupKeys={filters.groups} /></section>
      <section className="dashboard-grid"><article className="panel wide"><p className="eyebrow">2.8 · <KqBadge ids="11" /></p><h2>SEL competency needing the most support by group</h2><p className="placeholder-note">Illustrative placeholder data — this will use the assessment scoring and bucket-conversion rules once configured.</p><div className="ranked-bars dense">{placeholderSupportNeeds.map(([group, competency, value]) => <div key={group}><span>{group} · {competency}</span><b><i style={{ width: `${value}%` }} /></b><strong>{value}%</strong></div>)}</div></article></section>
      <section className="dashboard-grid"><AssessmentFollowupTables table="scores" academicYear={filters.academicYear} schoolNames={filters.schools} groupKeys={filters.groups} /></section>
      <section className="dashboard-grid"><article className="panel wide"><p className="eyebrow">2.10 · <KqBadge ids="12" /></p><h2>Pre–post SEL progress by {dimension}</h2><p className="placeholder-note">Illustrative placeholder data — live results will appear after the response-to-score conversion rules are supplied.</p><ProgressPlaceholder data={shown} /><ChartContext rowCount={shown.length} subject={dimension} /></article></section>
      <section className="dashboard-grid"><AssessmentFollowupTables table="progress" academicYear={filters.academicYear} schoolNames={filters.schools} groupKeys={filters.groups} /></section>
      <section className="dashboard-grid"><RecentAssessmentRecords /></section>
    </>}
  </AppShell>;
}
