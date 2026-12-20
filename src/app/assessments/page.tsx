"use client";

import { CSSProperties, useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { AssessmentAddRecordMenu } from "@/components/AssessmentAddRecordMenu";
import { AssessmentFollowupTables } from "@/components/AssessmentFollowupTables";
import { ChartContext, DashboardFilters, dashboardRecordGroupScope, useDashboardFilters } from "@/components/DashboardTools";
import { SchoolMetric, useLiveProgrammeMetrics } from "@/components/useLiveProgrammeMetrics";
import { KqBadge } from "@/components/KqBadge";
import { RecentAssessmentRecords } from "@/components/RecentAssessmentRecords";
import { getSupabaseClient } from "@/lib/supabase";

const assessmentTypes = [["obs_k_to_3", "OBS K–3"], ["obs_4_to_10", "OBS 4–10"], ["sjt", "SJT"], ["sr", "SR"]] as const;
const competencies = ["Self Awareness", "Self Management", "Relationship Skills", "Social Awareness", "Responsible decision making"] as const;
const placeholderCompetencyNeeds = [["Anand Nagar MPS", [64, 51, 38, 75, 42]], ["Chembur Naka MPS", [47, 68, 56, 44, 59]], ["Ghatla Marathi MPS", [72, 61, 49, 58, 35]], ["Ghatla Marathi Secondary", [53, 45, 67, 40, 62]], ["Kajupada MPS", [39, 57, 46, 71, 52]], ["Gurunanak High School", [62, 43, 55, 49, 68]]] as const;
// TEMPORARY PRESENTATION-ONLY DATA FOR CHART 2.10 — delete this constant and ProgressPlaceholder once live pre/post score conversion is available.
// Values are percentage of matched students: improved, consistent, regressed. They are not stored in Supabase and do not affect any other chart or export.
const chart210DummyProgress = [
  { name: "Anand Nagar MPS", improved: 48, consistent: 31, regressed: 21 },
  { name: "Chembur Naka MPS", improved: 53, consistent: 28, regressed: 19 },
  { name: "Ghatla Marathi MPS", improved: 58, consistent: 25, regressed: 17 },
  { name: "Ghatla Marathi Secondary", improved: 63, consistent: 31, regressed: 6 },
  { name: "Kajupada MPS", improved: 48, consistent: 28, regressed: 24 },
  { name: "Gurunanak High School", improved: 53, consistent: 25, regressed: 22 },
] as const;
const placeholderSchools = chart210DummyProgress.map(({ name }, index) => ({ id: `sample-school-${index}`, name }));

function ProgressPlaceholder({ data, restrictToSelection = false }: { data: { id: string; name: string }[]; restrictToSelection?: boolean }) {
  const scopes = data.length ? data : restrictToSelection ? [] : placeholderSchools;
  return <><div className="progress-legend"><span className="improved">Scores Improved</span><span className="consistent">Consistent</span><span className="regressed">Scores Regressed</span></div><div className="school-stacks fixed-ground" style={{ "--chart-columns": Math.max(1, scopes.length) } as CSSProperties}>{scopes.map((school, index) => { const values = chart210DummyProgress.find((sample) => sample.name === school.name) ?? chart210DummyProgress[index % chart210DummyProgress.length]; const segmentStyle = (value: number) => ({ flex: `${value} 1 0` }); return <div className="stack-item" key={school.id}><div className="stack-column"><i className="improved" style={segmentStyle(values.improved)} aria-label={`${values.improved}% scores improved`}>{values.improved}%</i><i className="consistent" style={segmentStyle(values.consistent)} aria-label={`${values.consistent}% scores consistent`}>{values.consistent}%</i><i className="regressed" style={segmentStyle(values.regressed)} aria-label={`${values.regressed}% scores regressed`}>{values.regressed}%</i></div><span>{school.name}</span></div>; })}</div></>;
}

function CompetencySupportHeatmap({ scopeNames = [], restrictToSelection = false }: { scopeNames?: string[]; restrictToSelection?: boolean }) {
  const scopes = scopeNames.length ? scopeNames.map((name, index) => [name, placeholderCompetencyNeeds[index % placeholderCompetencyNeeds.length][1]] as const) : restrictToSelection ? [] : placeholderCompetencyNeeds;
  return <><p className="coverage-explanation"><span className="coverage-key high">Green: high</span><span className="coverage-key medium">Yellow: medium</span><span className="coverage-key low">Red: low</span></p><div className="assessment-heatmap competency-heatmap"><div />{competencies.map((competency) => <b key={competency}>{competency}</b>)}{scopes.flatMap(([school, values]) => [<span key={`${school}-label`}>{school}</span>, ...values.map((value, index) => { const level = value >= 80 ? "high" : value < 20 ? "low" : "medium"; return <i key={`${school}-${competencies[index]}`} className="coverage-cell"><strong className={level}>{value}%</strong></i>; })])}</div></>;
}

function AssessmentCompletionHeatmap({ data, stage, dimension, academicYear, schoolNames, groupKeys, selectedGroupIds }: { data: SchoolMetric[]; stage: "pre" | "post"; dimension: string; academicYear: string; schoolNames: string[]; groupKeys: string[]; selectedGroupIds: string[] }) {
  const [completed, setCompleted] = useState<Record<string, Record<string, number>>>({});
  useEffect(() => { const supabase = getSupabaseClient(); if (!supabase) return; let live = true; void (async () => {
    const { data: directory, error: directoryError } = await supabase.rpc("dashboard_directory", { p_academic_year_label: academicYear });
    if (directoryError || !directory?.academic_year_id) { if (live) setCompleted({}); return; }
    const rawSchools = (directory.schools ?? []) as { id: string; name: string; assigned_code: string }[];
    const rawGroups = (directory.groups ?? []) as { id: string; group_name: string; school_id: string }[];
    const schoolById = new Map(rawSchools.map((school) => [school.id, school]));
    const selectedGroupSet = new Set(selectedGroupIds);
    const allowedGroups = rawGroups.filter((group) => { const school = schoolById.get(group.school_id); const schoolOk = !schoolNames.length || Boolean(school && schoolNames.includes(school.name)); const groupKey = school ? `${school.name}::${group.group_name}` : ""; const groupOk = !groupKeys.length || groupKeys.includes(groupKey); const selectedOk = !selectedGroupIds.length || selectedGroupSet.has(group.id); return schoolOk && groupOk && selectedOk; });
    const groupIds = allowedGroups.map((group) => group.id); if (!groupIds.length) { if (live) setCompleted({}); return; }
    const groupScopes = new Map(allowedGroups.map((group) => { const school = schoolById.get(group.school_id); return [group.id, { school: school?.name ?? "", group: `${school?.assigned_code || school?.name || "School"} · ${group.group_name}` }]; }));
    // Fetch the active denominator and assessment records concurrently. These
    // used to run one after the other, so the chart waited for two full scans.
    const fetchPages = async <T,>(loadPage: (from: number) => Promise<{ data: T[] | null; error: { message: string } | null }>) => {
      const rows: T[] = [];
      for (let from = 0; ; from += 1000) {
        const result = await loadPage(from);
        if (result.error || !result.data?.length) break;
        rows.push(...result.data);
        if (result.data.length < 1000) break;
      }
      return rows;
    };
    const [activeEnrollments, records] = await Promise.all([
      fetchPages<{ id: string }>(async (from) => supabase.from("student_enrolments").select("id").eq("academic_year_id", directory.academic_year_id).eq("status", "active").in("programme_group_id", groupIds).range(from, from + 999)),
      fetchPages<{ group_id: string; student_enrolment_id: string; assessment_type: string }>(async (from) => supabase.from("assessment_records").select("group_id,student_enrolment_id,assessment_type").eq("assessment_stage", stage).in("group_id", groupIds).range(from, from + 999)),
    ]);
    const activeEnrollmentIds = activeEnrollments.map((row) => row.id);
    if (!activeEnrollmentIds.length) { if (live) setCompleted({}); return; }
    const activeEnrollmentSet = new Set(activeEnrollmentIds);
    const counts: Record<string, Record<string, Set<string>>> = {};
    for (const record of records) { if (!activeEnrollmentSet.has(record.student_enrolment_id)) continue; const scope = groupScopes.get(record.group_id); if (!scope) continue; const keys = dimension === "Group" ? [scope.group] : [scope.school]; for (const key of keys) { if (!key) continue; counts[key] ||= {}; counts[key][record.assessment_type] ||= new Set(); counts[key][record.assessment_type].add(record.student_enrolment_id); } }
    if (!live) return; const result: Record<string, Record<string, number>> = {}; for (const [scope, byType] of Object.entries(counts)) result[scope] = Object.fromEntries(Object.entries(byType).map(([type, ids]) => [type, ids.size])); setCompleted(result);
  })(); return () => { live = false; }; }, [academicYear, stage, dimension, schoolNames.join(","), groupKeys.join(","), selectedGroupIds.join(","), data.map((scope) => scope.id).join(",")]);
  return <><p className="coverage-explanation"><span className="coverage-key high">Green: high coverage (over 80%)</span><span className="coverage-key medium">Yellow: medium coverage (20–80%)</span><span className="coverage-key low">Red: low coverage (under 20%)</span></p><div className="assessment-heatmap"><div /><b>OBS K–3</b><b>OBS 4–10</b><b>SJT</b><b>SR</b>{data.flatMap((scope) => [<span key={`${scope.id}-label`}>{scope.name}</span>, ...assessmentTypes.map(([key]) => { const eligible = scope.assessmentEligible[key] ?? 0; if (!eligible) return <i key={`${scope.id}-${key}`} className="none">No eligible students</i>; const numerator = completed[scope.name]?.[key] ?? 0; const value = Math.round((numerator / eligible) * 100); const level = value >= 80 ? "high" : value < 20 ? "low" : "medium"; return <i key={`${scope.id}-${key}`} className="coverage-cell"><strong className={level}>{value}%</strong></i>; })])}</div></>;
}

function AssessmentOutcomeScorecards({ academicYear, schoolNames, groupKeys, selectedGroupIds }: { academicYear: string; schoolNames: string[]; groupKeys: string[]; selectedGroupIds: string[] }) {
  const [summary, setSummary] = useState<{ improved: number; compared: number; paired: number; planned: number } | null>(null);
  useEffect(() => { const supabase = getSupabaseClient(); if (!supabase) return; let live = true; void (async () => {
    const { data: year } = await supabase.from("academic_years").select("id").eq("label", academicYear).maybeSingle();
    if (!year?.id) { if (live) setSummary({ improved: 0, compared: 0, paired: 0, planned: 0 }); return; }
    const enrolments: any[] = [];
    for (let from = 0; ; from += 1000) { const { data: rows, error } = await supabase.from("student_enrolments").select("id,programme_group:groups!student_enrolments_programme_group_id_fkey(id,group_name,school_grade_divisions!inner(schools_partners!inner(name)))").eq("academic_year_id", year.id).eq("status", "active").range(from, from + 999); if (error || !rows?.length) break; enrolments.push(...rows); if (rows.length < 1000) break; }
    const eligible = new Map<string, readonly string[]>();
    const filteredIds: string[] = [];
    for (const row of enrolments) { const group = Array.isArray(row.programme_group) ? row.programme_group[0] : row.programme_group; const structure = Array.isArray(group?.school_grade_divisions) ? group.school_grade_divisions[0] : group?.school_grade_divisions; const school = Array.isArray(structure?.schools_partners) ? structure.schools_partners[0] : structure?.schools_partners; const groupKey = school && group ? `${school.name}::${group.group_name}` : ""; const grade = Number.parseInt(String(group?.group_name ?? ""), 10); if (!group || !school || (schoolNames.length && !schoolNames.includes(school.name)) || (groupKeys.length && !groupKeys.includes(groupKey)) || (selectedGroupIds.length && !selectedGroupIds.includes(group.id))) continue; eligible.set(row.id, grade <= 3 ? ["obs_k_to_3"] : grade <= 5 ? ["obs_4_to_10"] : ["obs_4_to_10", "sjt", "sr"]); filteredIds.push(row.id); }
    const records: any[] = [];
    for (let batchStart = 0; batchStart < filteredIds.length; batchStart += 500) { const batch = filteredIds.slice(batchStart, batchStart + 500); for (let from = 0; ; from += 1000) { const { data: rows, error } = await supabase.from("assessment_records").select("student_enrolment_id,assessment_type,assessment_stage,assessment_date,item_responses").in("student_enrolment_id", batch).range(from, from + 999); if (error) { console.error("Could not load assessment outcome records", error); break; } if (!rows?.length) break; records.push(...rows); if (rows.length < 1000) break; } }
    const latest = new Map<string, any>();
    for (const record of records) { const key = `${record.student_enrolment_id}-${record.assessment_type}-${record.assessment_stage}`; if (!latest.has(key) || latest.get(key).assessment_date < record.assessment_date) latest.set(key, record); }
    let improved = 0; let compared = 0; let paired = 0; let planned = 0;
    for (const [enrolmentId, types] of eligible) { planned += types.length; const pre: number[] = []; const post: number[] = []; for (const type of types) { const before = latest.get(`${enrolmentId}-${type}-pre`); const after = latest.get(`${enrolmentId}-${type}-post`); const average = (record: any) => { const values = Object.values(record?.item_responses ?? {}).map(Number).filter(Number.isFinite); return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null; }; const preScore = average(before); const postScore = average(after); if (preScore !== null && postScore !== null) { paired += 1; pre.push(preScore); post.push(postScore); } } if (pre.length) { compared += 1; if (post.reduce((sum, value) => sum + value, 0) / post.length > pre.reduce((sum, value) => sum + value, 0) / pre.length) improved += 1; } }
    if (live) setSummary({ improved, compared, paired, planned });
  })(); return () => { live = false; }; }, [academicYear, schoolNames.join(","), groupKeys.join(","), selectedGroupIds.join(",")]);
  const hasLiveImprovement = Boolean(summary?.compared);
  const hasLiveCoverage = Boolean(summary?.paired);
  const improvementRate = hasLiveImprovement ? Math.round((summary!.improved / summary!.compared) * 100) : summary ? 58 : null;
  const coverage = hasLiveCoverage ? Math.round((summary!.paired / summary!.planned) * 100) : summary ? 43 : null;
  return <><article className="metric"><small className="metric-index">Scorecard 3.1</small><strong>{improvementRate === null ? "—" : `${improvementRate}%`}</strong><span>Students showing SEL improvement</span><small>{hasLiveImprovement ? `${summary!.improved} of ${summary!.compared} students with both stages` : summary ? "Sample data — replaced when matched pre–post records exist" : "Loading assessment data…"}</small></article><article className="metric"><small className="metric-index">Scorecard 3.2</small><strong>{coverage === null ? "—" : `${coverage}%`}</strong><span>Pre–post assessment coverage</span><small>{hasLiveCoverage ? `${summary!.paired} of ${summary!.planned} eligible assessment pairs` : summary ? "Sample data — replaced when matched pre–post records exist" : "Loading assessment data…"}</small></article></>;
}

export default function AssessmentsPage() {
  const { filters, setFilters, groups, schools, academicYears, facilitatorGroupIds, facilitatorFilterGroupIds, facilitators } = useDashboardFilters();
  const selectedGroups = facilitatorGroupIds.length ? facilitatorGroupIds : facilitatorFilterGroupIds;
  const recordsGroupScope = dashboardRecordGroupScope(groups, filters, selectedGroups);
  const { data, loading, isFacilitatorView } = useLiveProgrammeMetrics(filters.academicYear, filters.months, filters.schools, filters.groups, selectedGroups);
  const shown = data;
  const [assessmentStage, setAssessmentStage] = useState<"pre" | "post">("pre");
  const dimension = isFacilitatorView || filters.groups.length ? "Group" : "School/Partner";
  const assessmentTotal = Math.round(shown.reduce((sum, row) => sum + Object.values(row.assessment).reduce((subtotal, value) => subtotal + value, 0), 0) / Math.max(1, shown.length * 4));

  return <AppShell title="Assessments" description="Assessment completion, support needs, scores and progress." academicYear={filters.academicYear} academicYears={academicYears} onAcademicYearChange={(academicYear) => setFilters({ ...filters, academicYear, schools: [], groups: [] })}>
    <div className="reach-page-actions"><AssessmentAddRecordMenu academicYear={filters.academicYear} /></div>
    <DashboardFilters value={filters} onChange={setFilters} groups={groups} schools={schools} academicYears={academicYears} facilitatorGroupIds={facilitatorGroupIds} facilitators={facilitators} />
    {isFacilitatorView && <p className="facilitator-view-note">{filters.facilitator ? "Facilitator filter is active." : "Facilitator View is active."} Assessment results are displayed by the selected Group{shown.length === 1 ? "" : "s"}.</p>}
    {loading ? <p className="filter-state">Loading live programme data…</p> : <>
      <section className="metric-grid ecosystem-scorecards"><article className="metric"><small className="metric-index">Scorecard 3.3</small><strong>{assessmentTotal}%</strong><span>SEL assessments completed</span></article><AssessmentOutcomeScorecards academicYear={filters.academicYear} schoolNames={filters.schools} groupKeys={filters.groups} selectedGroupIds={selectedGroups} /></section>
      <section className="dashboard-grid"><article className="panel wide"><div className="panel-heading"><div><p className="eyebrow">2.6 · <KqBadge ids="10" /></p><h2>{assessmentStage === "pre" ? "Pre-assessment" : "Post-assessment"} completion by {dimension}</h2></div><div className="chart-toggle" aria-label="Assessment stage"><button className={assessmentStage === "pre" ? "selected" : ""} aria-pressed={assessmentStage === "pre"} type="button" onClick={() => setAssessmentStage("pre")}>Pre</button><button className={assessmentStage === "post" ? "selected" : ""} aria-pressed={assessmentStage === "post"} type="button" onClick={() => setAssessmentStage("post")}>Post</button></div></div><AssessmentCompletionHeatmap data={shown} stage={assessmentStage} dimension={dimension} academicYear={filters.academicYear} schoolNames={filters.schools} groupKeys={filters.groups} selectedGroupIds={selectedGroups} /><ChartContext rowCount={shown.length} subject={dimension} /></article></section>
      <section className="dashboard-grid"><AssessmentFollowupTables table="pending" academicYear={filters.academicYear} schoolNames={filters.schools} groupKeys={filters.groups} selectedGroupIds={selectedGroups} selectedScopeNames={shown.map((scope) => scope.name)} assessmentStage={assessmentStage} onAssessmentStageChange={setAssessmentStage} /></section>
      <section className="dashboard-grid"><article className="panel wide"><div className="panel-heading"><div><p className="eyebrow">2.8 · <KqBadge ids="11" /></p><h2>SEL competency needing the most support by School/Partner · {assessmentStage === "pre" ? "Pre" : "Post"}</h2></div><div className="chart-toggle" aria-label="Assessment stage"><button className={assessmentStage === "pre" ? "selected" : ""} aria-pressed={assessmentStage === "pre"} type="button" onClick={() => setAssessmentStage("pre")}>Pre</button><button className={assessmentStage === "post" ? "selected" : ""} aria-pressed={assessmentStage === "post"} type="button" onClick={() => setAssessmentStage("post")}>Post</button></div></div>{assessmentStage === "pre" ? <><p className="placeholder-note">Sample data — this will be replaced automatically when competency scoring rules and live results are available.</p><CompetencySupportHeatmap scopeNames={isFacilitatorView ? shown.map((scope) => scope.name) : []} restrictToSelection={isFacilitatorView} /></> : <p className="empty-attendance">Post-assessment competency scores will appear here once the scoring and bucket-conversion rules are configured.</p>}</article></section>
      <section className="dashboard-grid"><AssessmentFollowupTables table="scores" academicYear={filters.academicYear} schoolNames={filters.schools} groupKeys={filters.groups} selectedGroupIds={selectedGroups} selectedScopeNames={shown.map((scope) => scope.name)} /></section>
      <section className="dashboard-grid"><article className="panel wide"><p className="eyebrow">2.10 · <KqBadge ids="12" /></p><h2>Pre–post SEL progress by School/Partner</h2><p className="placeholder-note">Sample data — this will be replaced automatically when the response-to-score conversion rules are supplied.</p><ProgressPlaceholder data={shown} restrictToSelection={isFacilitatorView} /><ChartContext rowCount={shown.length} subject="School/Partner" /></article></section>
      <section className="dashboard-grid"><AssessmentFollowupTables table="progress" academicYear={filters.academicYear} schoolNames={filters.schools} groupKeys={filters.groups} selectedGroupIds={selectedGroups} selectedScopeNames={shown.map((scope) => scope.name)} /></section>
      <section className="dashboard-grid"><RecentAssessmentRecords academicYear={filters.academicYear} selectedGroupIds={recordsGroupScope} /></section>
    </>}
  </AppShell>;
}
