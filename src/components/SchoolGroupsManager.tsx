"use client";

import { useState } from "react";
import { AdminManager } from "@/components/AdminManager";

export function SchoolGroupsManager() {
  const [tab, setTab] = useState<"schools" | "groups">("schools");
  return <section>
    <div className="admin-manager-tabs" role="tablist" aria-label="Schools and Groups management">
      <button type="button" role="tab" aria-selected={tab === "schools"} className={tab === "schools" ? "active" : ""} onClick={() => setTab("schools")}>Manage Schools</button>
      <button type="button" role="tab" aria-selected={tab === "groups"} className={tab === "groups" ? "active" : ""} onClick={() => setTab("groups")}>Manage Groups</button>
    </div>
    <AdminManager section={tab === "schools" ? "schools-partners" : "groups"} />
  </section>;
}
