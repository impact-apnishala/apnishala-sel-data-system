"use client";
import Link from "next/link";
import Image from "next/image";
import { ReactNode, useState } from "react";
import { AuthGate } from "@/components/AuthGate";
import { LogoutButton } from "@/components/LogoutButton";
import { ModalA11y } from "@/components/ModalA11y";

const navigation = [
  { href: "/reach", label: "Reach" },
  { href: "/ecosystem-and-assessment", label: "Ecosystem & Assessment" },
  { href: "/admin", label: "Admin" },
];

export function AppShell({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  const [collapsed, setCollapsed] = useState(false);
  return <AuthGate><ModalA11y /><div className={`app-shell${collapsed ? " sidebar-collapsed" : ""}`}><aside className="sidebar"><div className="brand"><div className="brand-logo"><Image src="/apni-shala-logo.png" alt="Apni Shala" width={58} height={55} priority /></div><div><strong>Apni Shala</strong><span>building skills for life</span><em>SEL Data System</em></div></div><nav>{navigation.map((item) => <Link key={item.href} href={item.href}>{item.label}</Link>)}</nav><div className="sidebar-bottom"><div className="profile"><div className="avatar">PL</div><div><strong>Programme Lead</strong><span>All Schools/Partners</span></div></div><LogoutButton /></div></aside><button className="sidebar-toggle" type="button" aria-label={collapsed ? "Show sidebar" : "Hide sidebar"} onClick={() => setCollapsed(!collapsed)}>{collapsed ? "›" : "‹"}</button><main className="main-content"><header className="page-header"><div><p className="eyebrow">2026-27 Academic Year</p><h1>{title}</h1><p>{description}</p></div><button className="secondary-button">Academic year: 2026-27</button></header>{children}</main></div></AuthGate>;
}
