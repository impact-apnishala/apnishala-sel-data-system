"use client";

import { AppShell } from "@/components/AppShell";
import { DashboardFilters, useDashboardFilters } from "@/components/DashboardTools";
import { EcosystemAddRecordMenu } from "@/components/EcosystemAddRecordMenu";
import { SchoolMetric, useLiveProgrammeMetrics } from "@/components/useLiveProgrammeMetrics";
import { KqBadge } from "@/components/KqBadge";
import { RecentEcosystemRecords } from "@/components/RecentEcosystemRecords";

function Bars({ data, field, suffix = "%" }: { data: SchoolMetric[]; field: keyof SchoolMetric; suffix?: string }) {
  const max = Math.max(1, ...data.map((row) => Number(row[field]) || 0));
  return <div className="ranked-bars dense">{data.map((row) => { const value = row[field]; const noAttendance = field === "educatorParticipation" && value === null; return <div key={row.id}><span>{row.name}</span><b><i style={{ width: `${noAttendance ? 0 : ((Number(value) || 0) / max) * 100}%` }} /></b><strong>{noAttendance ? "No attendance recorded" : `${Number(value)}${suffix}`}</strong></div>; })}</div>;
}

function Panel({ id, kq, title, field, data, dimension }: { id: string; kq: string; title: string; field: keyof SchoolMetric; data: SchoolMetric[]; dimension: string }) {
  return <article className="panel"><div className="panel-heading"><div><p className="eyebrow">{id} · <KqBadge ids={kq} /></p><h2>{title}</h2></div></div><Bars data={data} field={field} /><p className="chart-context"><span><strong>Data coverage:</strong> {data.length} {dimension}{data.length === 1 ? "" : "s"} shown</span></p></article>;
}

export default function EcosystemPage() {
  const { filters, setFilters, groups, schools, facilitatorGroupIds, facilitatorFilterGroupIds, facilitators } = useDashboardFilters();
  const selectedGroups = facilitatorGroupIds.length ? facilitatorGroupIds : facilitatorFilterGroupIds;
  const { data, loading, isFacilitatorView } = useLiveProgrammeMetrics(filters.academicYear, filters.months, filters.schools, filters.groups, selectedGroups);
  const shown = data;
  const dimension = isFacilitatorView || filters.groups.length ? "Group" : "School/Partner";
  const total = (field: keyof SchoolMetric) => shown.reduce((sum, row) => sum + (Number(row[field]) || 0), 0);

  return <AppShell title="Ecosystem" description="Live educator and caregiver engagement, participation, and co-facilitation.">
    <div className="reach-page-actions"><EcosystemAddRecordMenu /></div>
    <DashboardFilters value={filters} onChange={setFilters} groups={groups} schools={schools} facilitatorGroupIds={facilitatorGroupIds} facilitators={facilitators} />
    {isFacilitatorView && <p className="facilitator-view-note">{filters.facilitator ? "Facilitator filter is active." : "Facilitator View is active."} School-level engagement records are shown for the selected Groups within each School/Partner.</p>}
    {loading ? <p className="filter-state">Loading live programme data…</p> : <>
      <section className="metric-grid ecosystem-scorecards"><article className="metric"><strong>{total("educatorCompletion")}</strong><span>Educator engagements recorded</span></article><article className="metric"><strong>{total("caregiverCompletion")}</strong><span>Caregiver engagements recorded</span></article><article className="metric"><strong>{total("cofacilitated")}</strong><span>Co-facilitated sessions recorded</span></article></section>
      <section className="dashboard-grid"><article className="panel wide ecosystem-summary-table"><div className="panel-heading"><div><p className="eyebrow">2.1, 2.3 & 2.5 · <KqBadge ids={["05", "07", "09"]} /></p><h2>Educator and caregiver engagement by {dimension}</h2><p>Counts of records entered for each School/Partner in the selected period.</p></div></div><div className="summary-table-wrap"><table><thead><tr><th>{dimension}</th><th>Educator engagements recorded</th><th>Caregiver engagements recorded</th><th>Co-facilitated sessions recorded</th></tr></thead><tbody>{shown.map((row) => <tr key={row.id}><th scope="row">{row.name}</th><td>{row.educatorCompletion}</td><td>{row.caregiverCompletion}</td><td>{row.cofacilitated}</td></tr>)}{!shown.length && <tr><td colSpan={4}>No data matches the selected filters.</td></tr>}</tbody></table></div></article></section>
      <section className="dashboard-grid"><Panel id="2.2" kq="06" title={`Educator participation rate by ${dimension}`} field="educatorParticipation" data={shown} dimension={dimension} /><Panel id="2.4" kq="08" title={`Caregiver participation rate by ${dimension}`} field="caregiverParticipation" data={shown} dimension={dimension} /></section>
      <section className="dashboard-grid"><RecentEcosystemRecords /></section>
    </>}
  </AppShell>;
}
