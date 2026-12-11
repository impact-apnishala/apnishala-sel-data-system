"use client";

import { FormEvent, useEffect, useState } from "react";
import { getSupabaseClient } from "@/lib/supabase";
import { useProgrammeAccess } from "@/components/ProgrammeContext";

type School = { id: string; name: string };
type AcademicYear = { id: string; label: string };

const targetManagerRoles = ["admin", "associate_programme_lead", "programme_lead", "co_director", "director"];
const quarterNames = ["June–August", "September–November", "December–February", "March–May"];

function currentQuarter() {
  const month = new Date().getMonth() + 1;
  return month >= 6 && month <= 8 ? 1 : month >= 9 && month <= 11 ? 2 : month === 12 || month <= 2 ? 3 : 4;
}

export function SessionTargetsEntry({ academicYear, triggerLabel = "Submit Sessions Target" }: { academicYear: string; triggerLabel?: string }) {
  const access = useProgrammeAccess();
  const [open, setOpen] = useState(false);
  const [schools, setSchools] = useState<School[]>([]);
  const [academicYears, setAcademicYears] = useState<AcademicYear[]>([]);
  const [selectedAcademicYear, setSelectedAcademicYear] = useState(academicYear);
  const [quarter, setQuarter] = useState(currentQuarter());
  const [values, setValues] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => setSelectedAcademicYear(academicYear), [academicYear]);

  useEffect(() => {
    if (!open) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;
    let cancelled = false;
    setNotice("");
    void (async () => {
      const [{ data: years, error: yearError }, { data: schoolRows, error: schoolError }] = await Promise.all([
        supabase.from("academic_years").select("id,label").order("label", { ascending: false }),
        supabase.from("schools_partners").select("id,name").order("name"),
      ]);
      if (cancelled) return;
      if (yearError || schoolError) {
        setNotice(`Could not load target options: ${yearError?.message ?? schoolError?.message}`);
        return;
      }
      const availableYears = (years ?? []) as AcademicYear[];
      setAcademicYears(availableYears);
      setSchools((schoolRows ?? []) as School[]);
      if (!availableYears.some((year) => year.label === selectedAcademicYear) && availableYears[0]) {
        setSelectedAcademicYear(availableYears[0].label);
      }
    })();
    return () => { cancelled = true; };
  }, [open, selectedAcademicYear]);

  useEffect(() => {
    if (!open || !selectedAcademicYear) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;
    let cancelled = false;
    setLoading(true);
    setValues({});
    void (async () => {
      const { data: year, error: yearError } = await supabase.from("academic_years").select("id").eq("label", selectedAcademicYear).maybeSingle();
      if (cancelled) return;
      if (yearError || !year?.id) {
        setNotice(yearError ? `Could not load the selected academic year: ${yearError.message}` : "Academic year is not configured.");
        setLoading(false);
        return;
      }
      const { data, error } = await supabase.from("session_targets").select("school_partner_id,target_sessions").eq("academic_year_id", year.id).eq("quarter", quarter);
      if (cancelled) return;
      if (error) setNotice(`Could not load saved targets: ${error.message}`);
      else setValues(Object.fromEntries((data ?? []).map((row) => [row.school_partner_id, String(row.target_sessions)])));
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, [open, selectedAcademicYear, quarter]);

  async function save(event: FormEvent) {
    event.preventDefault();
    const supabase = getSupabaseClient();
    if (!supabase || saving) return;
    setSaving(true);
    setNotice("");
    const { data: year, error: yearError } = await supabase.from("academic_years").select("id").eq("label", selectedAcademicYear).maybeSingle();
    if (yearError || !year?.id) {
      setNotice(yearError ? `Could not load the selected academic year: ${yearError.message}` : "Academic year is not configured.");
      setSaving(false);
      return;
    }
    const rows = schools.filter((school) => values[school.id]?.trim() !== "").map((school) => ({
      academic_year_id: year.id,
      school_partner_id: school.id,
      quarter,
      target_sessions: Number(values[school.id]),
    }));
    if (!rows.length || rows.some((row) => !Number.isInteger(row.target_sessions) || row.target_sessions < 0)) {
      setNotice("Enter a whole-number target for at least one School/Partner.");
      setSaving(false);
      return;
    }
    const { error } = await supabase.from("session_targets").upsert(rows, { onConflict: "academic_year_id,school_partner_id,quarter" });
    setSaving(false);
    if (error) {
      setNotice(`Could not save targets: ${error.message}`);
      return;
    }
    setNotice(`Targets saved for ${selectedAcademicYear}, Quarter ${quarter}.`);
    window.setTimeout(() => setOpen(false), 1000);
  }

  if (!targetManagerRoles.includes(access.roleCode)) return null;

  return <>{open ? <div className="modal-backdrop" role="dialog" aria-modal="true">
    <form className="modal" onSubmit={save}>
      <div className="modal-heading">
        <div><p className="eyebrow">Session targets</p><h2>Submit Sessions Target</h2><p>{selectedAcademicYear} · Quarter {quarter}</p></div>
        <button className="icon-button" type="button" onClick={() => setOpen(false)}>×</button>
      </div>
      <p className="filter-state">Choose the academic year and quarter. You can add or correct targets for earlier quarters here. Targets are planned SEL sessions per active group.</p>
      <div className="form-grid">
        <label>Academic year<select required value={selectedAcademicYear} onChange={(event) => setSelectedAcademicYear(event.target.value)}>
          <option value="">Select academic year</option>
          {academicYears.map((year) => <option key={year.id} value={year.label}>{year.label}</option>)}
        </select></label>
        <label>Quarter<select required value={quarter} onChange={(event) => setQuarter(Number(event.target.value))}>
          {quarterNames.map((name, index) => <option key={name} value={index + 1}>Quarter {index + 1} · {name}</option>)}
        </select></label>
      </div>
      {loading ? <p className="filter-state" role="status">Loading saved targets…</p> : <div className="target-grid">{schools.map((school) => <label key={school.id}>{school.name}<input min="0" step="1" type="number" value={values[school.id] ?? ""} onChange={(event) => setValues((current) => ({ ...current, [school.id]: event.target.value }))} /></label>)}</div>}
      {notice && <p className="form-error" role="status">{notice}</p>}
      <div className="modal-footer"><button className="secondary-button" type="button" disabled={saving} onClick={() => setOpen(false)}>Cancel</button><button className="primary-button" type="submit" disabled={saving || loading}>{saving ? "Saving…" : "Save targets"}</button></div>
    </form>
  </div> : <button className="primary-button" type="button" onClick={() => setOpen(true)}>{triggerLabel}</button>}</>;
}
