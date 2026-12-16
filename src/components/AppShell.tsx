"use client";
import Link from "next/link";
import Image from "next/image";
import { ReactNode, useState } from "react";
import { AuthGate } from "@/components/AuthGate";
import { LogoutButton } from "@/components/LogoutButton";
import { ModalA11y } from "@/components/ModalA11y";
import { ProgrammeAccessProvider, useProgrammeAccess } from "@/components/ProgrammeContext";
import { FacilitatorViewButton } from "@/components/FacilitatorViewButton";

const navigation = [
  { href: "/reach", label: "Reach & Attendance", icon: "reach" },
  { href: "/ecosystem", label: "Ecosystem", icon: "ecosystem" },
  { href: "/assessments", label: "Assessments", icon: "assessment" },
  { href: "/admin", label: "Admin", icon: "admin" },
  { href: "/report-errors", label: "Report Errors", icon: "report" },
];

function NavigationIcon({ name }: { name: string }) {
  if (name === "reach") return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 19V11M10 19V5M16 19v-8M22 19V8" /></svg>;
  if (name === "ecosystem") return <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3" /><path d="M12 2v4M12 18v4M2 12h4M18 12h4M4.9 4.9l2.8 2.8M16.3 16.3l2.8 2.8M19.1 4.9l-2.8 2.8M7.7 16.3l-2.8 2.8" /></svg>;
  if (name === "assessment") return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3h14v18H5zM8 8h8M8 12h8M8 16h4" /><path d="m15 16 1.5 1.5L20 14" /></svg>;
  if (name === "report") return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 2.8 20h18.4L12 3Z" /><path d="M12 9v5M12 17.5v.1" /></svg>;
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v14H4zM8 9h8M8 13h5" /></svg>;
}

type AcademicYearOption = { value: string; label: string };
export function AppShell({ title, description, children, academicYear, academicYears, onAcademicYearChange }: { title: string; description: string; children: ReactNode; academicYear?: string; academicYears?: AcademicYearOption[]; onAcademicYearChange?: (value: string) => void }) {
  return <AuthGate><ProgrammeAccessProvider><Shell title={title} description={description} academicYear={academicYear} academicYears={academicYears} onAcademicYearChange={onAcademicYearChange}>{children}</Shell></ProgrammeAccessProvider></AuthGate>;
}

function Shell({ title, description, children, academicYear, academicYears, onAcademicYearChange }: { title: string; description: string; children: ReactNode; academicYear?: string; academicYears?: AcademicYearOption[]; onAcademicYearChange?: (value: string) => void }) {
  const [collapsed, setCollapsed] = useState(false);
  const access = useProgrammeAccess();
  const visibleNavigation = navigation.filter((item) => item.href !== "/admin" || ["admin", "associate_programme_lead", "programme_lead", "co_director", "director"].includes(access.roleCode));
  const initials = access.name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase() || "AS";
  return <><ModalA11y /><div className={`app-shell${collapsed ? " sidebar-collapsed" : ""}`}><aside className="sidebar"><div className="brand"><div className="brand-logo"><Image src="/apni-shala-logo.png" alt="Apni Shala" width={58} height={55} priority /></div><div className="brand-copy"><strong>Apni Shala</strong><span>building skills for life</span><em>SEL Data System</em></div></div><nav>{visibleNavigation.map((item) => <Link key={item.href} href={item.href} aria-label={item.label} title={collapsed ? item.label : undefined}><span className="sidebar-nav-icon"><NavigationIcon name={item.icon} /></span><span className="sidebar-nav-label">{item.label}</span></Link>)}</nav><div className="sidebar-bottom"><div className="profile"><div className="avatar">{initials}</div><div><strong>{access.name}</strong><span>{access.role || "Loading role…"}</span><span>{access.schoolLabel}</span></div></div><LogoutButton /></div></aside><button className="sidebar-toggle" type="button" aria-label={collapsed ? "Show sidebar" : "Hide sidebar"} onClick={() => setCollapsed(!collapsed)}>{collapsed ? "›" : "‹"}</button><main className="main-content"><header className="page-header"><div><p className="eyebrow">{academicYear ? `${academicYear} Academic Year` : "SEL Data System"}</p><h1>{title}</h1><p>{description}</p></div><div className="header-actions"><FacilitatorViewButton />{academicYear && academicYears && onAcademicYearChange ? <label className="header-academic-year"><span>Academic year</span><select aria-label="Academic year" value={academicYear} onChange={(event) => onAcademicYearChange(event.target.value)}>{academicYears.map((year) => <option key={year.value} value={year.value}>{year.label}</option>)}</select></label> : academicYear && <span className="secondary-button">Academic year: {academicYear}</span>}</div></header>{children}</main></div></>;
}
