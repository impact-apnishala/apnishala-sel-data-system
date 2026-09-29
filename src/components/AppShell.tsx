import Link from "next/link";
import { ReactNode } from "react";

const navigation = [
  { href: "/reach", label: "Reach" },
  { href: "/ecosystem-and-assessment", label: "Ecosystem & Assessment" },
  { href: "/admin", label: "Admin" },
];

export function AppShell({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return <div className="app-shell"><aside className="sidebar"><div className="brand"><div className="brand-logo" aria-label="Apni Shala"><span>A</span><span>p</span><span>n</span><span>i</span><span>S</span><span>h</span><span>a</span><span>l</span><span>a</span></div><div><strong>Apni Shala</strong><span>building skills for life</span><em>SEL Data System</em></div></div><nav>{navigation.map((item) => <Link key={item.href} href={item.href}>{item.label}</Link>)}</nav><div className="profile"><div className="avatar">PL</div><div><strong>Programme Lead</strong><span>All Schools/Partners</span></div></div></aside><main className="main-content"><header className="page-header"><div><p className="eyebrow">2026-27 Academic Year</p><h1>{title}</h1><p>{description}</p></div><button className="secondary-button">Academic year: 2026-27</button></header>{children}</main></div>;
}
