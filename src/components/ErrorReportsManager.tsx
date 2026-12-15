"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useProgrammeAccess } from "@/components/ProgrammeContext";
import { getSupabaseClient } from "@/lib/supabase";

type ReportStatus = "new" | "in_progress" | "completed";
type ErrorReport = {
  id: string;
  reporter_name: string;
  reporter_email: string;
  reporter_role: string;
  page_number: string;
  page_name: string;
  page_other: string | null;
  chart_reference: string | null;
  error_type: string;
  error_type_other: string | null;
  description: string;
  steps_to_reproduce: string;
  exact_error_message: string | null;
  impact: string;
  attempted_workaround: string | null;
  screenshot_link: string | null;
  record_reference: string | null;
  severity: string;
  escalation_contact: string;
  incident_status: ReportStatus;
  notification_status: string;
  created_at: string;
  status_updated_at: string;
};

const statusLabels: Record<ReportStatus, string> = { new: "New", in_progress: "In progress", completed: "Completed" };
const severityOrder: Record<string, number> = { urgent: 0, high: 1, normal: 2, low: 3 };
const recipientLabels: Record<string, string> = { abhijeet_durve: "Abhijeet Durve", akash_gaikwad: "Akash Gaikwad", anand_goalkeep: "Anand Goalkeep" };

function reportCode(id: string) { return `ERR-${id.slice(0, 8).toUpperCase()}`; }
function formatDate(value: string) { return new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value)); }

export function ErrorReportsManager() {
  const access = useProgrammeAccess();
  const [reports, setReports] = useState<ErrorReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [savingId, setSavingId] = useState("");
  const [notice, setNotice] = useState("");

  const loadReports = useCallback(async () => {
    const supabase = getSupabaseClient();
    if (!supabase) { setError("The IDS connection is unavailable."); setLoading(false); return; }
    setLoading(true);
    const { data, error: loadError } = await supabase.from("system_error_reports").select("*").order("created_at", { ascending: false });
    if (loadError) { setError(`Could not load reported errors: ${loadError.message}`); setReports([]); }
    else { setError(""); setReports((data ?? []) as ErrorReport[]); }
    setLoading(false);
  }, []);

  useEffect(() => { if (access.roleCode === "admin") void loadReports(); else if (access.roleCode) setLoading(false); }, [access.roleCode, loadReports]);

  const sortedReports = useMemo(() => [...reports].sort((a, b) => {
    const aDone = a.incident_status === "completed" ? 1 : 0;
    const bDone = b.incident_status === "completed" ? 1 : 0;
    if (aDone !== bDone) return aDone - bDone;
    if (!aDone && severityOrder[a.severity] !== severityOrder[b.severity]) return (severityOrder[a.severity] ?? 9) - (severityOrder[b.severity] ?? 9);
    const aDate = new Date(a.incident_status === "completed" ? a.status_updated_at : a.created_at).getTime();
    const bDate = new Date(b.incident_status === "completed" ? b.status_updated_at : b.created_at).getTime();
    return aDone ? bDate - aDate : bDate - aDate;
  }), [reports]);

  async function updateStatus(report: ErrorReport, status: ReportStatus) {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    setSavingId(report.id); setNotice("");
    const { data: authData } = await supabase.auth.getUser();
    const now = new Date().toISOString();
    const { error: updateError } = await supabase.from("system_error_reports").update({ incident_status: status, status_updated_at: now, status_updated_by: authData.user?.id ?? null }).eq("id", report.id);
    if (updateError) setNotice(`Could not update ${reportCode(report.id)}: ${updateError.message}`);
    else { setReports((current) => current.map((item) => item.id === report.id ? { ...item, incident_status: status, status_updated_at: now } : item)); setNotice(`${reportCode(report.id)} marked ${statusLabels[status].toLowerCase()}.`); }
    setSavingId("");
  }

  if (!access.roleCode && access.name === "Loading…") return <section className="panel error-report-queue"><p>Loading administrator access…</p></section>;
  if (access.roleCode !== "admin") return <section className="panel error-report-queue"><h2>Admin access required</h2><p>This queue is available to active Admin users. All signed-in IDS users can submit reports from the Report Errors page.</p></section>;

  return <section className="panel error-report-queue">
    <header className="error-report-queue-header"><div><p className="eyebrow">Admin review queue</p><h2>Reported errors</h2><p>New and in-progress reports stay above completed reports. Use the status selector to track follow-up.</p></div><button className="secondary-button" type="button" onClick={() => void loadReports()} disabled={loading}>{loading ? "Refreshing…" : "Refresh"}</button></header>
    {notice && <p className="error-queue-notice" role="status">{notice}</p>}
    {error && <div className="error-report-notice error" role="alert">{error}</div>}
    {loading && !reports.length ? <p>Loading reported errors…</p> : !sortedReports.length ? <p>No errors have been reported yet.</p> : <div className="error-report-table-wrap" role="region" aria-label="Reported errors; scroll horizontally to view all columns" tabIndex={0}>
      <table className="error-report-table"><thead><tr><th>Report</th><th>Reported by</th><th>Page / chart</th><th>Error and impact</th><th>Severity</th><th>Escalation contact</th><th>Email</th><th>Status</th></tr></thead><tbody>
        {sortedReports.map((report) => {
          const hasInvestigationDetails = Boolean(report.steps_to_reproduce || report.exact_error_message || report.impact || report.attempted_workaround || report.record_reference || report.screenshot_link);
          return <tr key={report.id} className={report.incident_status === "completed" ? "completed" : ""}>
          <td><strong>{reportCode(report.id)}</strong><small>{formatDate(report.created_at)}</small></td>
          <td><strong>{report.reporter_name}</strong><small>{report.reporter_email}</small><small>{report.reporter_role}</small></td>
          <td><strong>{report.page_number} · {report.page_name}{report.page_other ? ` (${report.page_other})` : ""}</strong><small>{report.chart_reference || "No chart number"}</small></td>
          <td className="error-report-detail"><strong>{report.error_type}{report.error_type_other ? `: ${report.error_type_other}` : ""}</strong><p>{report.description}</p>{hasInvestigationDetails && <details><summary>Additional details</summary><dl>{report.steps_to_reproduce && <><dt>Steps to reproduce</dt><dd>{report.steps_to_reproduce}</dd></>}{report.exact_error_message && <><dt>Exact error</dt><dd>{report.exact_error_message}</dd></>}{report.impact && <><dt>Impact</dt><dd>{report.impact}</dd></>}{report.attempted_workaround && <><dt>Already tried</dt><dd>{report.attempted_workaround}</dd></>}{report.record_reference && <><dt>Record ID</dt><dd>{report.record_reference}</dd></>}{report.screenshot_link && <><dt>Evidence</dt><dd><a href={report.screenshot_link} target="_blank" rel="noreferrer">Open evidence link</a></dd></>}</dl></details>}</td>
          <td><span className={`error-severity ${report.severity}`}>{report.severity}</span></td>
          <td>{recipientLabels[report.escalation_contact] || report.escalation_contact}</td>
          <td><span className={`notification-state ${report.notification_status}`}>{report.notification_status.replaceAll("_", " ")}</span></td>
          <td><label className="error-status-label"><span className="sr-only">Status for {reportCode(report.id)}</span><select className={`error-status-select ${report.incident_status}`} value={report.incident_status} disabled={savingId === report.id} onChange={(event) => void updateStatus(report, event.target.value as ReportStatus)}><option value="new">New</option><option value="in_progress">In progress</option><option value="completed">Completed</option></select>{savingId === report.id && <small>Saving…</small>}</label></td>
          </tr>;
        })}
      </tbody></table>
    </div>}
  </section>;
}
