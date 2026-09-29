import Link from "next/link";
import { AppShell } from "@/components/AppShell";

const details: Record<string, { title: string; description: string; action: string }> = {
  "schools-partners": { title: "Schools/Partners", description: "Maintain partner details, assigned codes, grades, divisions and programme status.", action: "Add School/Partner" },
  groups: { title: "Groups", description: "Maintain grade-division groups, academic years and weekly session schedules.", action: "Add Group" },
  students: { title: "Students", description: "Enrol students, maintain historical records and generate compliant Student UIDs.", action: "Add Student" },
  educators: { title: "Educators", description: "Maintain educator profiles and their linked Schools/Partners and Groups.", action: "Add Educator" },
  "staff-users": { title: "Staff & Users", description: "Set programme roles, application access, School/Partner scope and Group scope.", action: "Add Staff/User" },
  "academic-years": { title: "Academic Years", description: "Set academic years, two terms, programme calendar and planned targets.", action: "Add Academic Year" },
  "export-data": { title: "Export Data", description: "Export filtered, de-identified data where appropriate. Excel is the default format.", action: "Prepare Export" },
  "audit-log": { title: "Audit Log", description: "Review who created, edited, exported or archived records and when.", action: "View Audit Log" },
};

export default async function AdminSection({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  const item = details[section] ?? { title: "Admin", description: "This management area is not available.", action: "Back to Admin" };
  return <AppShell title={item.title} description={item.description}><section className="panel admin-section"><Link className="text-button" href="/admin">← Back to Admin</Link><h2>{item.title}</h2><p>This page will hold the validated data-entry table, search and filters for this area.</p><button className="primary-button">{item.action}</button></section></AppShell>;
}
