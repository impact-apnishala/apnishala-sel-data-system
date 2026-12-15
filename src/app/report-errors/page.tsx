import { AppShell } from "@/components/AppShell";
import { ErrorReportForm } from "@/components/ErrorReportForm";

export default function ReportErrorsPage() {
  return <AppShell title="Report Errors" description="Report a problem with the IDS. This page is available to all signed-in users."><ErrorReportForm /></AppShell>;
}
