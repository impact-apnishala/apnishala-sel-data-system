"use client";

import { useEffect, useMemo, useState } from "react";
import { getSupabaseClient } from "@/lib/supabase";

type Option = { id: string; name: string };
type Group = { id: string; group_name: string; school_grade_divisions: { school_partner_id: string } | { school_partner_id: string }[] | null };
type RecordRow = { id: string; type: "Session & attendance" | "1:1 conversation" | "Classroom conversation"; date: string; school: string; group: string; detail: string };
const first = <T,>(value: T | T[] | null | undefined) => Array.isArray(value) ? value[0] : value;

export function RecentReachRecords() {
  const [type, setType] = useState("all"); const [schoolId, setSchoolId] = useState(""); const [groupId, setGroupId] = useState(""); const [date, setDate] = useState("");
  const [schools, setSchools] = useState<Option[]>([]); const [groups, setGroups] = useState<Group[]>([]); const [records, setRecords] = useState<RecordRow[]>([]); const [notice, setNotice] = useState("");

  useEffect(() => { const supabase = getSupabaseClient(); if (!supabase) return; void supabase.from("schools_partners").select("id,name").eq("status", "active").order("name").then(({ data, error }) => { if (error) setNotice(`Could not load Schools/Partners: ${error.message}`); else setSchools((data ?? []) as Option[]); }); }, []);
  useEffect(() => { const supabase = getSupabaseClient(); if (!supabase) return; void supabase.from("groups").select("id,group_name,school_grade_divisions!inner(school_partner_id)").eq("status", "active").order("group_name").then(({ data, error }) => { if (error) setNotice(`Could not load Groups: ${error.message}`); else setGroups((data ?? []) as Group[]); }); }, []);
  const availableGroups = useMemo(() => groups.filter((group) => !schoolId || first(group.school_grade_divisions)?.school_partner_id === schoolId), [groups, schoolId]);
  useEffect(() => { if (groupId && !availableGroups.some((group) => group.id === groupId)) setGroupId(""); }, [groupId, availableGroups]);

  useEffect(() => {
    const supabase = getSupabaseClient(); if (!supabase) return;
    const groupsById = new Map(groups.map((group) => [group.id, group])); const schoolsById = new Map(schools.map((school) => [school.id, school.name]));
    const matchesGroup = (id: string) => { const group = groupsById.get(id); const matchingSchool = !schoolId || first(group?.school_grade_divisions)?.school_partner_id === schoolId; return Boolean(group && matchingSchool && (!groupId || group.id === groupId)); };
    const description = (groupIdForRecord: string) => { const group = groupsById.get(groupIdForRecord); const school = schoolsById.get(first(group?.school_grade_divisions)?.school_partner_id || "") || "—"; return { school, group: group?.group_name || "—" }; };
    void (async () => {
      setNotice("");
      const rows: RecordRow[] = [];
      if (type === "all" || type === "session") {
        const { data, error } = await supabase.from("sessions").select("id,group_id,session_date,topic").order("session_date", { ascending: false }).limit(150);
        if (error) { setNotice(`Could not load recent sessions: ${error.message}`); return; }
        for (const record of data ?? []) if (matchesGroup(record.group_id) && (!date || record.session_date === date)) { const mapped = description(record.group_id); rows.push({ id: `session-${record.id}`, type: "Session & attendance", date: record.session_date, ...mapped, detail: record.topic || "SEL session" }); }
      }
      if (type === "all" || type === "classroom") {
        const { data, error } = await supabase.from("classroom_conversations").select("id,group_id,conversation_date,conversation_notes").order("conversation_date", { ascending: false }).limit(150);
        if (error) { setNotice(`Could not load classroom conversations: ${error.message}`); return; }
        for (const record of data ?? []) if (matchesGroup(record.group_id) && (!date || record.conversation_date === date)) { const mapped = description(record.group_id); rows.push({ id: `classroom-${record.id}`, type: "Classroom conversation", date: record.conversation_date, ...mapped, detail: record.conversation_notes }); }
      }
      if (type === "all" || type === "one-to-one") {
        const { data, error } = await supabase.from("one_to_one_conversations").select("id,conversation_date,conversation_notes,student_enrolments!inner(programme_group_id,students!inner(name))").order("conversation_date", { ascending: false }).limit(150);
        if (error) { setNotice(`Could not load 1:1 conversations: ${error.message}`); return; }
        for (const record of data ?? []) { const enrolment = first(record.student_enrolments as { programme_group_id: string; students: { name: string } | { name: string }[] | null } | { programme_group_id: string; students: { name: string } | { name: string }[] | null }[] | null); if (!enrolment || !matchesGroup(enrolment.programme_group_id) || (date && record.conversation_date !== date)) continue; const mapped = description(enrolment.programme_group_id); rows.push({ id: `one-${record.id}`, type: "1:1 conversation", date: record.conversation_date, ...mapped, detail: first(enrolment.students)?.name || record.conversation_notes }); }
      }
      setRecords(rows.sort((a, b) => b.date.localeCompare(a.date)).slice(0, 50));
    })();
  }, [type, schoolId, groupId, date, groups, schools]);

  return <article className="panel wide recent-reach-records"><div className="panel-heading"><div><p className="eyebrow">Latest records</p><h2>Latest 50 programme records</h2><p>Sessions with attendance, 1:1 conversations, and classroom conversations.</p></div></div><div className="form-grid recent-record-filters"><label>Entry type<select value={type} onChange={(event) => setType(event.target.value)}><option value="all">All entry types</option><option value="session">Session & attendance</option><option value="one-to-one">1:1 conversation</option><option value="classroom">Classroom conversation</option></select></label><label>School/Partner<select value={schoolId} onChange={(event) => setSchoolId(event.target.value)}><option value="">All Schools/Partners</option>{schools.map((school) => <option key={school.id} value={school.id}>{school.name}</option>)}</select></label><label>Programme Group<select value={groupId} onChange={(event) => setGroupId(event.target.value)}><option value="">All Groups</option>{availableGroups.map((group) => <option key={group.id} value={group.id}>{group.group_name}</option>)}</select></label><label>Date<input type="date" value={date} onChange={(event) => setDate(event.target.value)} /></label></div>{notice ? <p className="form-error">{notice}</p> : <div className="session-table recent-record-table"><div className="session-table-head"><span>Type</span><span>Date</span><span>School/Partner</span><span>Programme Group</span><span>Record</span></div>{records.map((record) => <div className="session-table-row" key={record.id}><span>{record.type}</span><span>{record.date}</span><span>{record.school}</span><span>{record.group}</span><span>{record.detail}</span></div>)}{!records.length && <p className="empty-attendance">No records match these filters.</p>}</div>}</article>;
}
