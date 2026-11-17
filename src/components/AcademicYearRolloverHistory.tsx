"use client";

import { useEffect, useState } from "react";
import { getSupabaseClient } from "@/lib/supabase";

type RolloverRun = {
  rollover_run_id: string;
  completed_at: string;
  source_academic_year: string;
  target_academic_year: string;
  school_partner: string;
  source_programme_group: string;
  students_moved: number;
  status: "completed" | "rolled_back";
  rolled_back_at: string | null;
};

export function AcademicYearRolloverHistory({ onUndone }: { onUndone?: () => void }) {
  const [runs, setRuns] = useState<RolloverRun[]>([]);
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(true);
  const [undoing, setUndoing] = useState("");
  const [pendingUndo, setPendingUndo] = useState<RolloverRun | null>(null);

  async function loadHistory() {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    setLoading(true);
    const { data, error } = await supabase.rpc("list_academic_year_rollover_history");
    setLoading(false);
    if (error) {
      setNotice(`Could not load rollover history: ${error.message}`);
      return;
    }
    setRuns((data ?? []) as RolloverRun[]);
  }

  useEffect(() => { void loadHistory(); }, []);

  async function undo(run: RolloverRun) {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    setUndoing(run.rollover_run_id);
    const { data, error } = await supabase.rpc("undo_academic_year_rollover", { p_rollover_run_id: run.rollover_run_id });
    setUndoing("");
    if (error) {
      setNotice(`Could not undo this rollover: ${error.message}`);
      return;
    }
    setPendingUndo(null);
    setNotice(`Rollover undone. ${data ?? run.students_moved} student${Number(data ?? run.students_moved) === 1 ? "" : "s"} restored safely.`);
    await loadHistory();
    onUndone?.();
  }

  return <section className="rollover-history">
    <div className="rollover-history-heading"><div><h3>Rollover history</h3><p>Only completed rollovers recorded after this feature is live can be undone here.</p></div><button className="secondary-button" type="button" disabled={loading} onClick={() => void loadHistory()}>{loading ? "Loading…" : "Refresh"}</button></div>
    {notice && <div className="manager-notice" role="status">{notice}</div>}
    <div className="summary-table-wrap"><table><thead><tr><th>Completed</th><th>School/Partner</th><th>Source group</th><th>Academic years</th><th>Students</th><th>Status</th><th>Action</th></tr></thead><tbody>{runs.map((run) => <tr key={run.rollover_run_id}><td>{new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short" }).format(new Date(run.completed_at))}</td><td>{run.school_partner}</td><td>{run.source_programme_group}</td><td>{run.source_academic_year} → {run.target_academic_year}</td><td>{run.students_moved}</td><td>{run.status === "rolled_back" ? "Undone" : "Completed"}</td><td>{run.status === "completed" ? <button className="danger-button" type="button" disabled={undoing === run.rollover_run_id} onClick={() => setPendingUndo(run)}>{undoing === run.rollover_run_id ? "Undoing…" : "Undo rollover"}</button> : "—"}</td></tr>)}{!loading && runs.length === 0 && <tr><td colSpan={7}>No recorded rollovers yet.</td></tr>}</tbody></table></div>
    {pendingUndo && <div className="modal-backdrop" role="dialog" aria-modal="true"><div className="modal rollover-review"><div className="modal-heading"><div><p className="eyebrow">Undo Academic Year Rollover</p><h2>Restore the earlier placement?</h2></div><button className="icon-button" type="button" onClick={() => setPendingUndo(null)}>×</button></div><p>This will undo the rollover of <strong>{pendingUndo.students_moved}</strong> student{pendingUndo.students_moved === 1 ? "" : "s"} from <strong>{pendingUndo.source_programme_group}</strong> at <strong>{pendingUndo.school_partner}</strong>.</p><p>The system will restore any earlier next-year placement, or remove only the enrolment created by this rollover. It will refuse to continue if later attendance, assessments, conversations, or caregiver-attendance records exist.</p><div className="modal-footer"><button className="secondary-button" type="button" disabled={!!undoing} onClick={() => setPendingUndo(null)}>Cancel</button><button className="danger-button" type="button" disabled={!!undoing} onClick={() => void undo(pendingUndo)}>{undoing ? "Undoing…" : "Undo rollover"}</button></div></div></div>}
  </section>;
}
