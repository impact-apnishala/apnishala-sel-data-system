"use client";

import { useEffect, useState } from "react";
import { getSupabaseClient } from "@/lib/supabase";
import { useProgrammeAccess } from "@/components/ProgrammeContext";

type Related<T> = T | T[] | null;
type GroupOption = { id: string; label: string };
const first = <T,>(value: Related<T>) => Array.isArray(value) ? value[0] : value;
const storageKey = "apni-shala-facilitator-view-groups";

export function FacilitatorViewButton() {
  const access = useProgrammeAccess();
  const [open, setOpen] = useState(false); const [groups, setGroups] = useState<GroupOption[]>([]); const [selected, setSelected] = useState<string[]>([]); const [notice, setNotice] = useState("");
  useEffect(() => { try { setSelected(JSON.parse(window.sessionStorage.getItem(storageKey) || "[]")); } catch { setSelected([]); } }, []);
  useEffect(() => { if (!open) return; const supabase = getSupabaseClient(); if (!supabase) return; supabase.from("groups").select("id,group_name,school_grade_divisions!inner(school_partner_id,schools_partners!inner(name))").eq("status", "active").order("group_name").then(({ data, error }) => { if (error) { setNotice(`Could not load Groups: ${error.message}`); return; } type Row = { id: string; group_name: string; school_grade_divisions: Related<{ school_partner_id: string; schools_partners: Related<{ name: string }> }> }; const available = ((data ?? []) as unknown as Row[]).flatMap((row) => { const structure = first(row.school_grade_divisions); const school = first(structure?.schools_partners); const hasSpecificGroupAssignments = access.groupIds.length > 0; const isAssigned = hasSpecificGroupAssignments ? access.groupIds.includes(row.id) : Boolean(structure && access.schoolIds.includes(structure.school_partner_id)); return isAssigned ? [{ id: row.id, label: `${school?.name || "School/Partner"} · ${row.group_name}` }] : []; }).sort((a, b) => a.label.localeCompare(b.label)); setGroups(available); setSelected((current) => current.filter((id) => available.some((group) => group.id === id)).slice(0, 15)); }); }, [open, access.groupIds, access.schoolIds]);
  const toggle = (id: string) => setSelected((current) => current.includes(id) ? current.filter((value) => value !== id) : current.length === 15 ? current : [...current, id]);
  const selectAllVisible = () => {
    setSelected(groups.slice(0, 15).map((group) => group.id));
  };
  function apply() { window.sessionStorage.setItem(storageKey, JSON.stringify(selected)); window.dispatchEvent(new Event("apni-shala-facilitator-view-change")); setOpen(false); }
  function clear() { setSelected([]); window.sessionStorage.removeItem(storageKey); window.dispatchEvent(new Event("apni-shala-facilitator-view-change")); setOpen(false); }
  return <><button className="secondary-button" type="button" onClick={() => setOpen(true)}>Facilitator View{selected.length ? `: ${selected.length} Groups` : ""}</button>{open && <div className="modal-backdrop" role="dialog" aria-modal="true"><section className="modal facilitator-view-modal"><div className="modal-heading"><div><p className="eyebrow">Group-focused dashboard</p><h2>Facilitator View</h2><p>Select up to 15 assigned Groups. School/Partner comparison charts will switch to Group comparisons.</p></div><button className="icon-button" aria-label="Close Facilitator View" type="button" onClick={() => setOpen(false)}>×</button></div><div className="facilitator-picker-actions"><p className="filter-state"><strong>{selected.length}/15 selected.</strong> Only your assigned Groups are listed.</p><button className="secondary-button" type="button" onClick={selectAllVisible} disabled={!groups.length}>Select all Groups</button></div><div className="facilitator-group-picker">{groups.map((group) => <label key={group.id}><input type="checkbox" checked={selected.includes(group.id)} disabled={!selected.includes(group.id) && selected.length >= 15} onChange={() => toggle(group.id)} />{group.label}</label>)}{!groups.length && <p>No assigned active Groups are available.</p>}</div>{notice && <p className="form-error">{notice}</p>}<div className="modal-footer"><button className="secondary-button" type="button" onClick={clear}>Clear view</button><button className="primary-button" type="button" onClick={apply}>Apply selected Groups</button></div></section></div>}</>;
}
