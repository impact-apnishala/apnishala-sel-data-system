import { AppShell } from "@/components/AppShell";
import { AdminManager } from "@/components/AdminManager";
import { DuplicateChecker } from "@/components/DuplicateChecker";
import { ExportDataManager } from "@/components/ExportDataManager";
import { ImportsManager } from "@/components/ImportsManager";
import { StudentCsvImport } from "@/components/StudentCsvImport";
import { SessionsAttendanceCsvImport } from "@/components/SessionsAttendanceCsvImport";
import { SchoolGroupsManager } from "@/components/SchoolGroupsManager";
import { AcademicYearRollover } from "@/components/AcademicYearRollover";
import { ErrorReportForm } from "@/components/ErrorReportForm";
import { ErrorReportsManager } from "@/components/ErrorReportsManager";

const details: Record<string, { title: string; description: string; action: string }> = {
  "schools-partners": { title: "Manage Schools & Groups", description: "Maintain School/Partner details, groups, facilitators, and session schedules.", action: "Manage Schools & Groups" },
  groups: { title: "Groups", description: "Maintain grade-division groups, academic years and weekly session schedules.", action: "Add Group" },
  students: { title: "Students", description: "Enrol students, maintain historical records and generate compliant Student UIDs.", action: "Add Student" },
  "import-students": { title: "Import Students", description: "Validate a CSV and create student and enrolment records together.", action: "Import Students CSV" },
  "import-sessions-attendance": { title: "Import Sessions & Attendance", description: "Validate linked CSVs and save sessions with their attendance records together.", action: "Import Sessions & Attendance" },
  imports: { title: "Bulk Import", description: "Validate CSV templates before securely importing programme data.", action: "Choose an Import" },
  "duplicate-checker": { title: "Duplicate Checker", description: "Review potential duplicate student records.", action: "Check students" },
  educators: { title: "Educators", description: "Maintain educator profiles and their linked Schools/Partners and Groups.", action: "Add Educator" },
  "staff-users": { title: "Staff & Users", description: "Set programme roles, application access, School/Partner scope and Group scope.", action: "Add Staff/User" },
  "academic-years": { title: "Academic Years", description: "Set academic years, two terms, programme calendar and planned targets.", action: "Add Academic Year" },
  "academic-year-rollover": { title: "Academic Year Rollover", description: "Move selected students into a new academic year while retaining their historical enrolments.", action: "Rollover Students" },
  "export-data": { title: "Export Data", description: "Export filtered, de-identified data where appropriate. Excel is the default format.", action: "Prepare Export" },
  "report-errors": { title: "Report Errors", description: "Submit an IDS error report and notify the selected escalation contact.", action: "Submit Error Report" },
  "error-reports": { title: "Reported Errors", description: "Review submitted reports and track follow-up status.", action: "Review Reports" },
};

export default async function AdminSection({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  const item = details[section] ?? { title: "Admin", description: "This management area is not available.", action: "Back to Admin" };
  return <AppShell title={item.title} description={item.description}>{section === "schools-partners" ? <SchoolGroupsManager /> : section === "export-data" ? <ExportDataManager /> : section === "report-errors" ? <ErrorReportForm /> : section === "error-reports" ? <ErrorReportsManager /> : section === "import-students" ? <StudentCsvImport /> : section === "import-sessions-attendance" ? <SessionsAttendanceCsvImport /> : section === "imports" ? <ImportsManager /> : section === "duplicate-checker" ? <DuplicateChecker /> : section === "academic-year-rollover" ? <AcademicYearRollover /> : <AdminManager section={section} />}</AppShell>;
}
