"use client";

import { useState } from "react";
import { ErrorReportForm } from "@/components/ErrorReportForm";
import { ErrorReportsManager } from "@/components/ErrorReportsManager";

type ReportErrorsTab = "reported" | "submit";

export function ErrorReportsWorkspace() {
  const [tab, setTab] = useState<ReportErrorsTab>("reported");

  return <>
    <div className="error-report-tabs" role="tablist" aria-label="Report Errors">
      <button type="button" role="tab" aria-selected={tab === "reported"} className={tab === "reported" ? "active" : ""} onClick={() => setTab("reported")}>Reported Errors</button>
      <button type="button" role="tab" aria-selected={tab === "submit"} className={tab === "submit" ? "active" : ""} onClick={() => setTab("submit")}>Report Errors</button>
    </div>
    <div role="tabpanel" className="error-report-tab-panel">
      {tab === "reported" ? <ErrorReportsManager /> : <ErrorReportForm />}
    </div>
  </>;
}
