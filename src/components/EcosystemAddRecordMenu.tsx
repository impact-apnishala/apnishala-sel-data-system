"use client";

import { useEffect, useRef } from "react";
import { DashboardEntry } from "@/components/DashboardEntry";
import { CommunityVisitEntry } from "@/components/CommunityVisitEntry";

export function EcosystemAddRecordMenu() {
  const menuRef = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    function closeWhenOutside(event: PointerEvent) { const menu = menuRef.current; if (menu?.open && event.target instanceof Node && !menu.contains(event.target)) menu.open = false; }
    function closeOnEscape(event: KeyboardEvent) { if (event.key === "Escape" && menuRef.current?.open) { event.preventDefault(); menuRef.current.open = false; } }
    document.addEventListener("pointerdown", closeWhenOutside); document.addEventListener("keydown", closeOnEscape);
    return () => { document.removeEventListener("pointerdown", closeWhenOutside); document.removeEventListener("keydown", closeOnEscape); };
  }, []);
  return <details className="add-record-menu" ref={menuRef}><summary className="primary-button">+ Add a Record</summary><div className="add-record-options"><DashboardEntry kind="educator" /><DashboardEntry kind="caregiver" /><DashboardEntry kind="cofacilitation" /><CommunityVisitEntry /></div></details>;
}
