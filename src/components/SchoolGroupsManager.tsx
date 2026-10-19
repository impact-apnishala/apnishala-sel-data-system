"use client";

import { useState } from "react";
import { AdminManager } from "@/components/AdminManager";
import styles from "./SchoolGroupsManager.module.css";

export function SchoolGroupsManager() {
  const [tab, setTab] = useState<"schools" | "groups">("schools");
  return <section>
    <div className={styles.tabs} role="tablist" aria-label="Schools and Groups management">
      <button type="button" role="tab" aria-selected={tab === "schools"} className={`${styles.tab} ${tab === "schools" ? styles.active : ""}`} onClick={() => setTab("schools")}>Manage Schools</button>
      <button type="button" role="tab" aria-selected={tab === "groups"} className={`${styles.tab} ${tab === "groups" ? styles.active : ""}`} onClick={() => setTab("groups")}>Manage Groups</button>
    </div>
    <AdminManager section={tab === "schools" ? "schools-partners" : "groups"} />
  </section>;
}
