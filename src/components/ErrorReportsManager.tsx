"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useProgrammeAccess } from "@/components/ProgrammeContext";
import { getSupabaseClient } from "@/lib/supabase";

type ReportStatus = "new" | "in_progress" | "resolved";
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
  steps_to_reproduce: string | null;
  exact_error_message: string | null;
  impact: string | null;
  attempted_workaround: string | null;
  screenshot_link: string | null;
  record_reference: string | null;
  severity: string;
  escalation_contact: string;
  incident_status: ReportStatus;
  notification_status: string;
  notification_error?: string | null;
  notification_message_id?: string | null;
  created_at: string;
  status_updated_at: string;
};

const statusLabels: Record<ReportStatus, string> = { new: "New", in_progress: "In progress", resolved: "Resolved" };
const severityOrder: Record<string, number> = { urgent: 0, high: 1, normal: 2, low: 3 };
const recipientLabels: Record<string, string> = { abhijeet_durve: "Abhijeet Durve", akash_gaikwad: "Akash Gaikwad", anand_goalkeep: "Anand Goalkeep" };
const recipientEmails: Record<string, string> = { abhijeet_durve: "abhijeet.dhurve@apnishala.org", akash_gaikwad: "akash@apnishala.org", anand_goalkeep: "anand@goalkeep.org" };

function reportCode(id: string) { return `ERR-${id.slice(0, 8).toUpperCase()}`; }
function formatDate(value: string) { return new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value)); }

export function ErrorReportsManager() {
  const access = useProgrammeAccess();
  const [reports, setReports] = useState<ErrorReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [savingId, setSavingId] = useState("");
  const [notice, setNotice] = useState("");
  const [selectedReport, setSelectedReport] = useState<ErrorReport | null>(null);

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
  useEffect(() => {
    if (!selectedReport) return;
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === "Escape") setSelectedReport(null); };
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [selectedReport]);

  const sortedReports = useMemo(() => [...reports].sort((a, b) => {
    const aResolved = a.incident_status === "resolved" ? 1 : 0;
    const bResolved = b.incident_status === "resolved" ? 1 : 0;
    if (aResolved !== bResolved) return aResolved - bResolved;
    if (!aResolved && severityOrder[a.severity] !== severityOrder[b.severity]) return (severityOrder[a.severity] ?? 9) - (severityOrder[b.severity] ?? 9);
    const aDate = new Date(a.incident_status === "resolved" ? a.status_updated_at : a.created_at).getTime();
    const bDate = new Date(b.incident_status === "resolved" ? b.status_updated_at : b.created_at).getTime();
    return bDate - aDate;
  }), [reports]);
  const reported = sortedReports.filter((report) => report.incident_status !== "resolved");
  const resolved = sortedReports.filter((report) => report.incident_status === "resolved");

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

  function renderTable(items: ErrorReport[], tableTitle: string, emptyMessage: string) {
    return <section className="error-report-list-section" aria-label={tableTitle}>
      <header><h3>{tableTitle}</h3><span>{items.length} {items.length === 1 ? "report" : "reports"}</span></header>
      {!items.length ? <p className="error-report-empty">{emptyMessage}</p> : <div className="error-report-table-wrap" role="region" aria-label={tableTitle} tabIndex={0}>
        <table className="error-report-table"><thead><tr><th>Report ID</th><th>Reported by</th><th>Page</th><th>View error</th><th>Severity</th><th>Status</th></tr></thead><tbody>
          {items.map((report) => <tr key={report.id} className={report.incident_status === "resolved" ? "resolved" : ""}>
            <td><strong>{reportCode(report.id)}</strong><small>{formatDate(report.created_at)}</small></td>
            <td><strong>{report.reporter_name}</strong><small>{report.reporter_email}</small><small>{report.reporter_role}</small></td>
            <td>{report.page_number} - {report.page_name}{report.page_other ? ` (${report.page_other})` : ""}</td>
            <td><button type="button" className="error-view-button" onClick={() => setSelectedReport(report)}>View Error</button></td>
            <td><span className={`error-severity ${report.severity}`}>{report.severity}</span></td>
            <td><label className="error-status-label"><span className="sr-only">Status for {reportCode(report.id)}</span><select className={`error-status-select ${report.incident_status}`} value={report.incident_status} disabled={savingId === report.id} onChange={(event) => void updateStatus(report, event.target.value as ReportStatus)}><option value="new">New</option><option value="in_progress">In progress</option><option value="resolved">Resolved</option></select>{savingId === report.id && <small>Saving…</small>}</label></td>
          </tr>)}
        </tbody></table>
      </div>}
    </section>;
  }

  if (!access.roleCode && access.name === "Loading…") return <section className="panel error-report-queue"><p>Loading administrator access…</p></section>;
  if (access.roleCode !== "admin") return <section className="panel error-report-queue"><h2>Admin access required</h2><p>This queue is available to active Admin users. All signed-in IDS users can submit reports from the Report Errors page.</p></section>;

  return <>
    <section className="panel error-report-queue">
      <header className="error-report-queue-header"><div><p className="eyebrow">Admin review queue</p><h2>Reported errors</h2><p>New and in-progress issues appear in the first table. Mark an issue Resolved to move it to the second table.</p></div><button className="secondary-button" type="button" onClick={() => void loadReports()} disabled={loading}>{loading ? "Refreshing…" : "Refresh"}</button></header>
      {notice && <p className="error-queue-notice" role="status">{notice}</p>}
      {error && <div className="error-report-notice error" role="alert">{error}</div>}
      {loading && !reports.length ? <p>Loading reported errors…</p> : <div className="error-report-lists">
        {renderTable(reported, "Reported Errors", "There are no new or in-progress reports.")}
        {renderTable(resolved, "Resolved Reported Errors", "No reports have been resolved yet.")}
      </div>}
    </section>
    {selectedReport && <div className="error-details-backdrop" role="presentation" onMouseDown={() => setSelectedReport(null)}><section className="panel error-details-dialog" role="dialog" aria-modal="true" aria-labelledby="error-details-title" onMouseDown={(event) => event.stopPropagation()}>
      <header><div><p className="eyebrow">{reportCode(selectedReport.id)}</p><h2 id="error-details-title">Reported error details</h2></div><button type="button" className="secondary-button" onClick={() => setSelectedReport(null)}>Close</button></header>
      <dl className="error-details-grid">
        <dt>Reported by</dt><dd>{selectedReport.reporter_name} · {selectedReport.reporter_email} · {selectedReport.reporter_role}</dd>
        <dt>Submitted</dt><dd>{formatDate(selectedReport.created_at)}</dd>
        <dt>Page</dt><dd>{selectedReport.page_number} - {selectedReport.page_name}{selectedReport.page_other ? ` (${selectedReport.page_other})` : ""}</dd>
        <dt>Chart / scorecard / table</dt><dd>{selectedReport.chart_reference || "Not provided"}</dd>
        <dt>Error type</dt><dd>{selectedReport.error_type}{selectedReport.error_type_other ? ` — ${selectedReport.error_type_other}` : ""}</dd>
        <dt>Description</dt><dd className="error-details-text">{selectedReport.description}</dd>
        {selectedReport.exact_error_message && <><dt>Exact error message</dt><dd className="error-details-text">{selectedReport.exact_error_message}</dd></>}
        {selectedReport.steps_to_reproduce && <><dt>Steps to reproduce</dt><dd className="error-details-text">{selectedReport.steps_to_reproduce}</dd></>}
        {selectedReport.impact && <><dt>Impact</dt><dd className="error-details-text">{selectedReport.impact}</dd></>}
        {selectedReport.attempted_workaround && <><dt>Already tried</dt><dd className="error-details-text">{selectedReport.attempted_workaround}</dd></>}
        {selectedReport.screenshot_link && <><dt>Evidence link</dt><dd><a href={selectedReport.screenshot_link} target="_blank" rel="noreferrer">Open link</a></dd></>}
        {selectedReport.record_reference && <><dt>Record ID</dt><dd>{selectedReport.record_reference}</dd></>}
        <dt>Severity</dt><dd><span className={`error-severity ${selectedReport.severity}`}>{selectedReport.severity}</span></dd>
        <dt>Escalation contact</dt><dd>{recipientLabels[selectedReport.escalation_contact] || selectedReport.escalation_contact}</dd>
        <dt>Email sent</dt><dd>{selectedReport.notification_status === "sent" ? "Yes" : "Not confirmed"}{recipientEmails[selectedReport.escalation_contact] ? ` · To: ${recipientEmails[selectedReport.escalation_contact]}` : ""}</dd>
        <dt>Email delivery status</dt><dd><span className={`notification-state ${selectedReport.notification_status}`}>{selectedReport.notification_status.replaceAll("_", " ")}</span></dd>
        {selectedReport.notification_error && <><dt>Email delivery detail</dt><dd className="error-details-text">{selectedReport.notification_error}</dd></>}
        {selectedReport.notification_message_id && <><dt>Email message ID</dt><dd className="error-details-text">{selectedReport.notification_message_id}</dd></>}
        <dt>Status</dt><dd>{statusLabels[selectedReport.incident_status]}</dd>
      </dl>
    </section></div>}
  </>;
}
