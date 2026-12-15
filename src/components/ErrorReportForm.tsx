"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { useProgrammeAccess } from "@/components/ProgrammeContext";
import { getSupabaseClient } from "@/lib/supabase";

const escalationContacts = {
  abhijeet_durve: { name: "Abhijeet Durve", email: "abhijeet.dhurve@apnishala.org" },
  akash_gaikwad: { name: "Akash Gaikwad", email: "akash@apnishala.org" },
  anand_goalkeep: { name: "Anand Goalkeep", email: "anand@goalkeep.org" },
} as const;

const errorTypes = ["Data or calculation is incorrect", "Page, chart or table does not load", "Filter or dropdown problem", "Cannot add, edit, delete or save", "Access, permissions or sign-in", "Import or export problem", "Layout or display issue", "Other"];
const severityInfo: Record<string, string> = {
  urgent: "Suspected data exposure or loss, or the whole IDS is unavailable. Stop the affected workflow and contact the selected administrator immediately.",
  high: "An important workflow is blocked for multiple users. Escalate the same working day.",
  normal: "One user is affected or a safe workaround exists. Review at the next support check-in.",
  low: "Cosmetic or usability issue. It can be reviewed with routine feedback.",
};

export function ErrorReportForm() {
  const access = useProgrammeAccess();
  const [reporterEmail, setReporterEmail] = useState("");
  const [pageNumber, setPageNumber] = useState("");
  const [pageNumberOther, setPageNumberOther] = useState("");
  const [pageName, setPageName] = useState("");
  const [pageOther, setPageOther] = useState("");
  const [chartReference, setChartReference] = useState("");
  const [errorType, setErrorType] = useState("");
  const [errorTypeOther, setErrorTypeOther] = useState("");
  const [description, setDescription] = useState("");
  const [steps, setSteps] = useState("");
  const [exactError, setExactError] = useState("");
  const [impact, setImpact] = useState("");
  const [workaround, setWorkaround] = useState("");
  const [screenshotLink, setScreenshotLink] = useState("");
  const [recordReference, setRecordReference] = useState("");
  const [severity, setSeverity] = useState("");
  const [escalationContact, setEscalationContact] = useState<keyof typeof escalationContacts | "">("");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ kind: "success" | "warning" | "error"; text: string; reportId?: string } | null>(null);

  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    void supabase.auth.getUser().then(({ data }) => setReporterEmail(data.user?.email ?? ""));
  }, []);

  async function submitReport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setNotice(null);
    const supabase = getSupabaseClient();
    if (!supabase) { setNotice({ kind: "error", text: "The IDS connection is unavailable. Please retry when the system is reachable." }); return; }
    const { data: authData, error: authError } = await supabase.auth.getUser();
    if (authError || !authData.user) { setNotice({ kind: "error", text: "Your sign-in could not be confirmed. Sign in again, then submit the report." }); return; }

    setSaving(true);
    if (!escalationContact) {
      setSaving(false);
      setNotice({ kind: "error", text: "Select an escalation contact before submitting." });
      return;
    }
    const contact = escalationContacts[escalationContact];
    const { data: saved, error } = await supabase.from("system_error_reports").insert({
      reported_by: authData.user.id,
      reporter_name: access.name,
      reporter_email: authData.user.email ?? reporterEmail,
      reporter_role: access.role || "Unknown",
      page_number: pageNumber === "Other" ? pageNumberOther.trim() : pageNumber,
      page_name: pageName,
      page_other: pageName === "Other" ? pageOther.trim() : null,
      chart_reference: chartReference.trim() || null,
      error_type: errorType,
      error_type_other: errorType === "Other" ? errorTypeOther.trim() : null,
      description: description.trim(),
      steps_to_reproduce: steps.trim(),
      exact_error_message: exactError.trim() || null,
      impact: impact.trim(),
      attempted_workaround: workaround.trim() || null,
      screenshot_link: screenshotLink.trim() || null,
      record_reference: recordReference.trim() || null,
      severity,
      escalation_contact: escalationContact,
    }).select("id").single();

    if (error || !saved) {
      setSaving(false);
      setNotice({ kind: "error", text: `Could not save the report: ${error?.message ?? "No report ID was returned."}` });
      return;
    }

    const reportId = `ERR-${saved.id.slice(0, 8).toUpperCase()}`;
    const { error: emailError } = await supabase.functions.invoke("send-error-report", { body: { report_id: saved.id } });
    setSaving(false);
    if (emailError) {
      setNotice({ kind: "warning", text: `Report ${reportId} is saved in the IDS, but it has not been emailed to ${contact.name}. Email delivery is pending service configuration.`, reportId });
      return;
    }
    setNotice({ kind: "success", text: `Report ${reportId} was saved and emailed to ${contact.name}.`, reportId });
    setPageNumber(""); setPageNumberOther(""); setPageName(""); setPageOther(""); setChartReference(""); setErrorType(""); setErrorTypeOther("");
    setDescription(""); setSteps(""); setExactError(""); setImpact(""); setWorkaround(""); setScreenshotLink(""); setRecordReference(""); setSeverity(""); setEscalationContact("");
  }

  return <section className="panel manager-panel error-report-panel">
    <div className="error-report-heading"><div><p className="eyebrow">Support and issue reporting</p><h2>Report an IDS error</h2><p>Your report is saved in the IDS with the selected escalation contact. The submission time, your signed-in name, email and role are added automatically. Email notification will start once its delivery service is configured.</p></div><Link className="text-button" href="/reach">Back to the IDS</Link></div>
    <form className="error-report-form" onSubmit={(event) => void submitReport(event)}>
      <fieldset><legend>Where did you find the error?</legend>
        <div className="form-grid error-report-grid">
          <label>Your name<input required readOnly value={access.name === "Loading…" ? "" : access.name} /></label>
          <label>Your email<input required readOnly value={reporterEmail} placeholder="Loading signed-in email…" /></label>
          <label>Your role<input required readOnly value={access.role} placeholder="Loading role…" /></label>
          <label>Page number<select required value={pageNumber} onChange={(event) => setPageNumber(event.target.value)}><option value="">Select page…</option><option value="1">1</option><option value="2">2</option><option value="3">3</option><option value="Admin">Admin</option><option value="Other">Other</option></select></label>
          {pageNumber === "Other" && <label>Other page number or section<input required value={pageNumberOther} onChange={(event) => setPageNumberOther(event.target.value)} placeholder="Enter the page number or section" /></label>}
          <label>Page name<select required value={pageName} onChange={(event) => setPageName(event.target.value)}><option value="">Select page…</option><option>Reach &amp; Attendance</option><option>Ecosystem</option><option>Assessments</option><option>Admin</option><option>Other</option></select></label>
          {pageName === "Other" && <label>Other page name<input required value={pageOther} onChange={(event) => setPageOther(event.target.value)} placeholder="Enter the page or section name" /></label>}
          <label>Chart, scorecard, table or tile number<input value={chartReference} onChange={(event) => setChartReference(event.target.value)} placeholder="For example: 2.6, 1.5, or Other / not numbered" /></label>
        </div>
      </fieldset>
      <fieldset><legend>What happened?</legend>
        <div className="form-grid error-report-grid">
          <label>Error type<select required value={errorType} onChange={(event) => setErrorType(event.target.value)}><option value="">Choose the closest type…</option>{errorTypes.map((type) => <option key={type}>{type}</option>)}</select></label>
          {errorType === "Other" && <label>Other error type<input required value={errorTypeOther} onChange={(event) => setErrorTypeOther(event.target.value)} placeholder="Describe the type of error" /></label>}
          <label className="error-report-full">Describe this specific error<textarea required rows={4} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="What is wrong, and what did you expect to happen?" /></label>
          <label className="error-report-full">Steps to reproduce<textarea required rows={3} value={steps} onChange={(event) => setSteps(event.target.value)} placeholder="What did you select or click immediately before the error?" /></label>
          <label className="error-report-full">Exact error message, if shown<textarea rows={2} value={exactError} onChange={(event) => setExactError(event.target.value)} placeholder="Copy the message exactly as it appears" /></label>
          <label className="error-report-full">Impact<textarea required rows={2} value={impact} onChange={(event) => setImpact(event.target.value)} placeholder="Who is affected? Is the workflow blocked? Is there a safe workaround?" /></label>
          <label className="error-report-full">What have you already tried?<textarea rows={2} value={workaround} onChange={(event) => setWorkaround(event.target.value)} placeholder="List refreshes, changed filters, or other checks already done" /></label>
          <label>Screenshot or screen recording link (optional)<input type="url" value={screenshotLink} onChange={(event) => setScreenshotLink(event.target.value)} placeholder="https://…" /><small>Hide student names and personal details before sharing.</small></label>
          <label>Record ID (optional)<input value={recordReference} onChange={(event) => setRecordReference(event.target.value)} placeholder="Include only if needed to locate the record" /></label>
        </div>
      </fieldset>
      <fieldset><legend>How urgently should this be handled?</legend>
        <div className="form-grid error-report-grid">
          <label>Severity<select required value={severity} onChange={(event) => setSeverity(event.target.value)}><option value="">Select severity…</option><option value="urgent">Urgent</option><option value="high">High</option><option value="normal">Normal</option><option value="low">Low</option></select><small>{severity ? severityInfo[severity] : "Urgent: suspected data exposure/loss or whole IDS unavailable. High: important workflow blocked for multiple users. Normal: one user affected or workaround exists. Low: cosmetic/usability issue."}</small></label>
          <label>Escalation contact<select required value={escalationContact} onChange={(event) => setEscalationContact(event.target.value as keyof typeof escalationContacts | "")}><option value="">Select who should receive this report…</option><option value="abhijeet_durve">Abhijeet Durve</option><option value="akash_gaikwad">Akash Gaikwad</option><option value="anand_goalkeep">Anand Goalkeep</option></select><small>Email notification will be sent to the selected administrator once delivery is configured.</small></label>
        </div>
      </fieldset>
      <p className="error-report-privacy">Do not include passwords, access tokens or project secrets. For suspected data exposure, stop the affected workflow and notify the selected contact immediately; do not wait for a routine response.</p>
      <button className="primary-button" type="submit" disabled={saving || !reporterEmail || !access.role || !access.name || access.name === "Loading…"}>{saving ? "Saving report…" : "Submit error report"}</button>
      {notice && <div className={`error-report-notice ${notice.kind}`} role={notice.kind === "error" ? "alert" : "status"}><span>{notice.text}</span></div>}
    </form>
  </section>;
}
