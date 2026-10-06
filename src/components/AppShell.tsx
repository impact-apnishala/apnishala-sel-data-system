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
  { href: "/reach", label: "Reach & Attendance" },
  { href: "/ecosystem-and-assessment", label: "Ecosystem & Assessment" },
  { href: "/admin", label: "Admin" },
];

export function AppShell({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return <AuthGate><ProgrammeAccessProvider><Shell title={title} description={description}>{children}</Shell></ProgrammeAccessProvider></AuthGate>;
}

function Shell({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  const [collapsed, setCollapsed] = useState(false);
  const access = useProgrammeAccess();
  const visibleNavigation = navigation.filter((item) => item.href !== "/admin" || ["admin", "programme_lead", "co_director"].includes(access.roleCode));
  const initials = access.name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase() || "AS";
  return <><ModalA11y /><div className={`app-shell${collapsed ? " sidebar-collapsed" : ""}`}><aside className="sidebar"><div className="brand"><div className="brand-logo"><Image src="/apni-shala-logo.png" alt="Apni Shala" width={58} height={55} priority /></div><div><strong>Apni Shala</strong><span>building skills for life</span><em>SEL Data System</em></div></div><nav>{visibleNavigation.map((item) => <Link key={item.href} href={item.href}>{item.label}</Link>)}</nav><div className="sidebar-bottom"><div className="profile"><div className="avatar">{initials}</div><div><strong>{access.name}</strong><span>{access.role || "Loading role…"}</span><span>{access.schoolLabel}</span></div></div><LogoutButton /></div></aside><button className="sidebar-toggle" type="button" aria-label={collapsed ? "Show sidebar" : "Hide sidebar"} onClick={() => setCollapsed(!collapsed)}>{collapsed ? "›" : "‹"}</button><main className="main-content"><header className="page-header"><div><p className="eyebrow">2026-27 Academic Year</p><h1>{title}</h1><p>{description}</p></div><div className="header-actions"><FacilitatorViewButton /><button className="secondary-button">Academic year: 2026-27</button></div></header>{children}</main></div></>;
}
