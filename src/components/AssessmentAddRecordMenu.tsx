import { DashboardEntry } from "@/components/DashboardEntry";

export function AssessmentAddRecordMenu({ academicYear }: { academicYear: string }) {
  return <DashboardEntry kind="assessment" academicYear={academicYear} />;
}
