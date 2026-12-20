"use client";

import { useEffect, useMemo, useState } from "react";
import { getSupabaseClient } from "@/lib/supabase";
import { useProgrammeAccess } from "@/components/ProgrammeContext";

type Option = { id: string; name: string };
type Group = { id: string; group_name: string; school_grade_divisions: { school_partner_id: string } | { school_partner_id: string }[] | null };
type Kind = "Educator engagement" | "Caregiver engagement" | "Educator attendance" | "Caregiver attendance" | "Co-facilitation" | "Community visit";
type Row = { id: string; table: string; kind: Kind; date: string; schoolId: string; groupId?: string; detail: string };
const first = <T,>(value: T | T[] | null | undefined) => Array.isArray(value) ? value[0] : value;

export function RecentEcosystemRecords({ academicYear, selectedGroupIds = [] }: { academicYear: string; selectedGroupIds?: string[] }) {
  const access = useProgrammeAccess();
  const [kind, setKind] = useState("all"); const [schoolId, setSchoolId] = useState(""); const [groupId, setGroupId] = useState(""); const [date, setDate] = useState("");
  const [schools, setSchools] = useState<Option[]>([]); const [groups, setGroups] = useState<Group[]>([]); const [records, setRecords] = useState<Row[]>([]); const [notice, setNotice] = useState(""); const [filtersYear, setFiltersYear] = useState(""); const [yearStart, setYearStart] = useState(""); const [yearEnd, setYearEnd] = useState(""); const [editing, setEditing] = useState<Row | null>(null); const [editDate, setEditDate] = useState(""); const [editDetail, setEditDetail] = useState("");
  const facilitatorOnly = access.roleCode === "facilitator" && !access.isOrgWide;
  const facilitatorViewActive = selectedGroupIds.length > 0;
  const canUseSchool = (id: string) => !facilitatorOnly || access.schoolIds.includes(id);
  const canUseGroup = (id?: string) => (!facilitatorOnly || !id || access.groupIds.includes(id)) && (!facilitatorViewActive || !id || selectedGroupIds.includes(id));

  useEffect(() => {
    const supabase = getSupabaseClient(); let live = true;
    setFiltersYear(""); setRecords([]); setGroups([]);
    if (!supabase) return () => { live = false; };
    void (async () => {
      const { data: year, error: yearError } = await supabase.from("academic_years").select("id,start_date,end_date").eq("label", academicYear).maybeSingle();
      if (yearError || !year?.id) {
        if (live) { setNotice(`Could not load academic year filters: ${yearError?.message || `Academic year ${academicYear} was not found.`}`); setSchools([]); setGroups([]); }
        return;
      }
      const [schoolResult, groupResult] = await Promise.all([
        supabase.from("schools_partners").select("id,name").eq("status", "active").order("name"),
        supabase.from("groups").select("id,group_name,school_grade_divisions!inner(school_partner_id,academic_year_id)").eq("status", "active").eq("school_grade_divisions.academic_year_id", year.id).eq("school_grade_divisions.status", "active").order("group_name"),
      ]);
      if (!live) return;
      if (schoolResult.error || groupResult.error) { setNotice(`Could not load filters: ${schoolResult.error?.message || groupResult.error?.message}`); return; }
      setSchools((schoolResult.data ?? []) as Option[]); setGroups((groupResult.data ?? []) as Group[]); setYearStart(year.start_date || ""); setYearEnd(year.end_date || ""); setNotice(""); setFiltersYear(academicYear);
    })();
    return () => { live = false; };
  }, [academicYear]);
  const selectedSchoolIds = useMemo(() => new Set(groups.filter((item) => selectedGroupIds.includes(item.id)).map((item) => first(item.school_grade_divisions)?.school_partner_id).filter((id): id is string => Boolean(id))), [groups, selectedGroupIds.join(",")]);
  const visibleSchools = useMemo(() => schools.filter((item) => canUseSchool(item.id) && (!facilitatorViewActive || selectedSchoolIds.has(item.id))), [schools, access.schoolIds.join(","), facilitatorOnly, facilitatorViewActive, selectedSchoolIds]);
  const visibleGroups = useMemo(() => groups.filter((item) => canUseGroup(item.id) && (!schoolId || first(item.school_grade_divisions)?.school_partner_id === schoolId)), [groups, schoolId, access.groupIds.join(","), selectedGroupIds.join(","), facilitatorOnly, facilitatorViewActive]);
  useEffect(() => { if (groupId && !visibleGroups.some((item) => item.id === groupId)) setGroupId(""); }, [groupId, visibleGroups]);

  async function load() {
    const supabase = getSupabaseClient(); if (!supabase || filtersYear !== academicYear) return; setNotice("");
    const groupIdsForYear = groups.map((item) => item.id);
    const schoolOnlyRecords = (table: "educator_engagements" | "caregiver_engagements", dateColumn: "engagement_date") => {
      let query = supabase.from(table).select("id,engagement_date,school_partner_id,engagement_type").order(dateColumn, { ascending: false }).limit(150);
      if (yearStart && yearEnd) query = query.gte(dateColumn, yearStart).lte(dateColumn, yearEnd);
      return query;
    };
    const groupScopedResults = groupIdsForYear.length ? [
      supabase.from("educator_attendance_sessions").select("id,attendance_date,school_partner_id,group_id").in("group_id", groupIdsForYear).order("attendance_date", { ascending: false }).limit(150),
      supabase.from("caregiver_attendance_sessions").select("id,attendance_date,school_partner_id,group_id").in("group_id", groupIdsForYear).order("attendance_date", { ascending: false }).limit(150),
      supabase.from("cofacilitation_records").select("id,cofacilitation_date,school_partner_id,group_id,topic_covered").in("group_id", groupIdsForYear).order("cofacilitation_date", { ascending: false }).limit(150),
      supabase.from("community_visits").select("*").in("group_id", groupIdsForYear).order("visit_date", { ascending: false }).limit(150),
    ] : [
      Promise.resolve({ data: [], error: null }),
      Promise.resolve({ data: [], error: null }),
      Promise.resolve({ data: [], error: null }),
      Promise.resolve({ data: [], error: null }),
    ];
    const [educator, caregiver, educatorAttendance, caregiverAttendance, cofacilitation, communityVisits] = await Promise.all([
      schoolOnlyRecords("educator_engagements", "engagement_date"),
      schoolOnlyRecords("caregiver_engagements", "engagement_date"),
      ...groupScopedResults,
    ]);
    const error = [educator, caregiver, educatorAttendance, caregiverAttendance, cofacilitation, communityVisits].find((result) => result.error)?.error;
    if (error) { setNotice(`Could not load ecosystem records: ${error.message}`); return; }
    const yearGroupIds = new Set(groups.map((item) => item.id));
    const rows: Row[] = ([
      ...((educator.data ?? []) as any[]).map((item) => ({ id: item.id, table: "educator_engagements", kind: "Educator engagement" as Kind, date: item.engagement_date, schoolId: item.school_partner_id, detail: item.engagement_type || "Educator engagement", source: item })),
      ...((caregiver.data ?? []) as any[]).map((item) => ({ id: item.id, table: "caregiver_engagements", kind: "Caregiver engagement" as Kind, date: item.engagement_date, schoolId: item.school_partner_id, detail: item.engagement_type || "Caregiver engagement", source: item })),
      ...((educatorAttendance.data ?? []) as any[]).map((item) => ({ id: item.id, table: "educator_attendance_sessions", kind: "Educator attendance" as Kind, date: item.attendance_date, schoolId: item.school_partner_id, groupId: item.group_id, detail: "Attendance recorded" })),
      ...((caregiverAttendance.data ?? []) as any[]).map((item) => ({ id: item.id, table: "caregiver_attendance_sessions", kind: "Caregiver attendance" as Kind, date: item.attendance_date, schoolId: item.school_partner_id, groupId: item.group_id, detail: "Attendance recorded" })),
      ...((cofacilitation.data ?? []) as any[]).map((item) => ({ id: item.id, table: "cofacilitation_records", kind: "Co-facilitation" as Kind, date: item.cofacilitation_date, schoolId: item.school_partner_id, groupId: item.group_id, detail: item.topic_covered || "Co-facilitation" })),
      ...((communityVisits.data ?? []) as any[]).map((item) => ({ id: item.id, table: "community_visits", kind: "Community visit" as Kind, date: item.visit_date, schoolId: item.school_partner_id, groupId: item.group_id, detail: `${item.visit_term === "term_2" ? "Term 2" : "Term 1"} · ${item.houses_visited} houses visited`, source: item })),
    ] as Row[]).filter((item) => canUseSchool(item.schoolId) && (item.groupId ? yearGroupIds.has(item.groupId) : (!yearStart || !yearEnd || (item.date >= yearStart && item.date <= yearEnd))) && (!facilitatorViewActive || (item.groupId ? selectedGroupIds.includes(item.groupId) : selectedSchoolIds.has(item.schoolId))) && canUseGroup(item.groupId) && (kind === "all" || item.kind === kind) && (!schoolId || item.schoolId === schoolId) && (!groupId || item.groupId === groupId) && (!date || item.date === date)).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 50);
    setRecords(rows);
  }
  useEffect(() => { void load(); }, [academicYear, filtersYear, yearStart, yearEnd, groups, kind, schoolId, groupId, date, access.schoolIds.join(","), access.groupIds.join(","), selectedGroupIds.join(","), selectedSchoolIds, facilitatorOnly]);
  const schoolName = (id: string) => schools.find((school) => school.id === id)?.name || "—";
  const groupName = (id?: string) => groups.find((group) => group.id === id)?.group_name || "—";
  function beginEdit(record: Row) { document.querySelector("details.add-record-menu")?.setAttribute("open", ""); if (record.table === "community_visits") { const source = (record as Row & { source?: unknown }).source; window.dispatchEvent(new CustomEvent("apni-shala-edit-community-visit", { detail: source || record })); return; } if (record.table === "educator_engagements" || record.table === "caregiver_engagements") { window.dispatchEvent(new CustomEvent("apni-shala-edit-ecosystem-engagement", { detail: { id: record.id, kind: record.kind } })); return; } if (record.table === "educator_attendance_sessions" || record.table === "caregiver_attendance_sessions") { window.dispatchEvent(new CustomEvent("apni-shala-edit-ecosystem-attendance", { detail: { id: record.id, kind: record.kind } })); return; } setEditing(record); setEditDate(record.date); setEditDetail(record.detail); }
  async function save() { if (!editing || !editDate) return; const supabase = getSupabaseClient(); if (!supabase) return; const payload = editing.table.endsWith("engagements") ? { engagement_date: editDate, engagement_type: editDetail.trim() || editing.detail } : editing.table.includes("attendance_sessions") ? { attendance_date: editDate } : editing.table === "community_visits" ? { visit_date: editDate } : { cofacilitation_date: editDate, topic_covered: editDetail.trim() || editing.detail }; const { error } = await supabase.from(editing.table).update(payload).eq("id", editing.id); if (error) { setNotice(`Could not update this record: ${error.message}`); return; } setEditing(null); setNotice("Record updated successfully."); await load(); }
  async function remove(record: Row) { if (!window.confirm(`Delete this ${record.kind.toLowerCase()} record? This cannot be undone.`)) return; const supabase = getSupabaseClient(); if (!supabase) return; const { error } = await supabase.from(record.table).delete().eq("id", record.id); if (error) { setNotice(`Could not delete this record: ${error.message}`); return; } setNotice("Record deleted successfully."); await load(); }

  return <article className="panel wide recent-ecosystem-records">
    <div className="panel-heading"><div><p className="eyebrow">Latest records</p><h2>Latest 50 ecosystem records</h2><p>Educator and caregiver engagements, attendance, and co-facilitation. Academic year: <strong>{academicYear}</strong>.</p></div><button className="secondary-button" type="button" onClick={() => { setKind("all"); setSchoolId(""); setGroupId(""); setDate(""); }}>Reset filters</button></div>
    <div className="form-grid recent-record-filters">
      <label>Entry type<select value={kind} onChange={(event) => setKind(event.target.value)}><option value="all">All entry types</option>{["Educator engagement", "Caregiver engagement", "Educator attendance", "Caregiver attendance", "Co-facilitation", "Community visit"].map((item) => <option key={item}>{item}</option>)}</select></label>
      <label>School/Partner<select value={schoolId} onChange={(event) => { setSchoolId(event.target.value); setGroupId(""); }}><option value="">All Schools/Partners</option>{visibleSchools.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      <label>Programme Group<select value={groupId} disabled={!schoolId} onChange={(event) => setGroupId(event.target.value)}><option value="">{schoolId ? "All Groups" : "Select School/Partner first"}</option>{schoolId && visibleGroups.map((item) => <option key={item.id} value={item.id}>{item.group_name}</option>)}</select></label>
      <label>Date<input type="date" value={date} onChange={(event) => setDate(event.target.value)} /></label>
    </div>
    {notice && <p className="form-error">{notice}</p>}
    <div className="session-table recent-record-table ecosystem-recent-table">
      <div className="session-table-head"><span>Type</span><span>Date</span><span>School/Partner</span><span>Programme Group</span><span>Details</span><span>Actions</span></div>
      {records.map((record) => <div className="session-table-row" key={`${record.table}-${record.id}`}><span>{record.kind}</span><span>{record.date}</span><span>{schoolName(record.schoolId)}</span><span>{groupName(record.groupId)}</span><span>{record.detail}</span><span className="conversation-actions"><button className="secondary-button icon-action" type="button" title="Edit record" aria-label="Edit record" onClick={() => beginEdit(record)}>✎</button><button className="danger-icon-button" type="button" title="Delete record" aria-label="Delete record" onClick={() => void remove(record)}>🗑</button></span></div>)}
      {!records.length && <p className="empty-attendance">No ecosystem records match these filters.</p>}
    </div>
    {editing && <div className="modal-backdrop" role="dialog" aria-modal="true"><div className="modal"><div className="modal-heading"><div><p className="eyebrow">Latest ecosystem records</p><h2>Edit {editing.kind}</h2></div><button className="icon-button" type="button" onClick={() => setEditing(null)}>×</button></div><div className="form-grid"><label>Date<input type="date" value={editDate} onChange={(event) => setEditDate(event.target.value)} /></label>{!editing.table.includes("attendance_sessions") && editing.table !== "community_visits" && <label>{editing.table.endsWith("engagements") ? "Engagement type" : "Topic"}<input value={editDetail} onChange={(event) => setEditDetail(event.target.value)} /></label>}</div><p className="filter-state">{editing.table === "community_visits" ? "Update the visit date here; the visit details remain unchanged." : "Attendance participant marks remain unchanged when its date is updated."}</p><div className="modal-footer"><button className="secondary-button" type="button" onClick={() => setEditing(null)}>Cancel</button><button className="primary-button" type="button" onClick={() => void save()}>Save changes</button></div></div></div>}
  </article>;
}
