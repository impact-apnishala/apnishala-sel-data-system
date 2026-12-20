"use client";

import { AppShell } from "@/components/AppShell";
import { DashboardFilters, dashboardRecordGroupScope, useDashboardFilters } from "@/components/DashboardTools";
import { EcosystemAddRecordMenu } from "@/components/EcosystemAddRecordMenu";
import { SchoolMetric, useLiveProgrammeMetrics } from "@/components/useLiveProgrammeMetrics";
import { KqBadge } from "@/components/KqBadge";
import { RecentEcosystemRecords } from "@/components/RecentEcosystemRecords";

export default function EcosystemPage() {
  const { filters, setFilters, groups, schools, academicYears, facilitatorGroupIds, facilitatorFilterGroupIds, facilitators } = useDashboardFilters();
  const selectedGroups = facilitatorGroupIds.length ? facilitatorGroupIds : facilitatorFilterGroupIds;
  const recordsGroupScope = dashboardRecordGroupScope(groups, filters, selectedGroups);
  const { data, loading, isFacilitatorView } = useLiveProgrammeMetrics(filters.academicYear, filters.months, filters.schools, filters.groups, selectedGroups);
  const shown = data;
  const dimension = isFacilitatorView || filters.groups.length ? "Group" : "School/Partner";
  const total = (field: keyof SchoolMetric) => shown.reduce((sum, row) => sum + (Number(row[field]) || 0), 0);

  return <AppShell title="Ecosystem" description="Live educator and caregiver engagement, participation, and co-facilitation." academicYear={filters.academicYear} academicYears={academicYears} onAcademicYearChange={(academicYear) => setFilters({ ...filters, academicYear, schools: [], groups: [] })}>
    <div className="reach-page-actions"><EcosystemAddRecordMenu academicYear={filters.academicYear} /></div>
    <DashboardFilters value={filters} onChange={setFilters} groups={groups} schools={schools} academicYears={academicYears} facilitatorGroupIds={facilitatorGroupIds} facilitators={facilitators} />
    {isFacilitatorView && <p className="facilitator-view-note">{filters.facilitator ? "Facilitator filter is active." : "Facilitator View is active."} School-level engagement records are shown for the selected Groups within each School/Partner.</p>}
    {loading ? <p className="filter-state">Loading live programme data…</p> : <>
      <section className="metric-grid ecosystem-scorecards"><article className="metric"><small className="metric-index">Scorecard 2.1</small><strong>{total("educatorCompletion")}</strong><span>Educator engagements recorded</span></article><article className="metric"><small className="metric-index">Scorecard 2.2</small><strong>{total("caregiverCompletion")}</strong><span>Caregiver engagements recorded</span></article><article className="metric"><small className="metric-index">Scorecard 2.3</small><strong>{total("cofacilitated")}</strong><span>Co-facilitated sessions recorded</span></article></section>
      <section className="dashboard-grid"><article className="panel wide ecosystem-summary-table"><div className="panel-heading"><div><p className="eyebrow">2.1–2.5 · <KqBadge ids={["05", "06", "07", "08", "09"]} /></p><h2>Educator and caregiver engagement by {dimension}</h2><p>Engagement records, participation rates, and co-facilitated sessions in the selected period.</p></div></div><p className="coverage-explanation"><span className="coverage-key high">Green: high participation (over 80%)</span><span className="coverage-key medium">Yellow: medium participation (20–80%)</span><span className="coverage-key low">Red: low participation (under 20%)</span></p><div className="summary-table-wrap"><table><thead><tr><th>{dimension}</th><th>Educator engagements recorded</th><th>Educator participation rate</th><th>Caregiver engagements recorded</th><th>Caregiver participation rate</th><th>Co-facilitated sessions recorded</th></tr></thead><tbody>{shown.map((row) => <tr key={row.id}><th scope="row">{row.name}</th><td className="numeric-cell">{row.educatorCompletion}</td><td className={`numeric-cell percentage-cell ${(row.educatorParticipation ?? 0) < 20 ? "low" : (row.educatorParticipation ?? 0) <= 80 ? "medium" : "high"}`}>{row.educatorParticipation ?? 0}%</td><td className="numeric-cell">{row.caregiverCompletion}</td><td className={`numeric-cell percentage-cell ${row.caregiverParticipation < 20 ? "low" : row.caregiverParticipation <= 80 ? "medium" : "high"}`}>{row.caregiverParticipation}%</td><td className="numeric-cell">{row.cofacilitated}</td></tr>)}{!shown.length && <tr><td colSpan={6}>No data matches the selected filters.</td></tr>}</tbody></table></div></article></section>
      <section className="dashboard-grid"><RecentEcosystemRecords academicYear={filters.academicYear} selectedGroupIds={recordsGroupScope} /></section>
    </>}
  </AppShell>;
}
