"use client";

import { useState } from "react";
import { AdminManager } from "@/components/AdminManager";

export function StudentManagerEntry({ triggerLabel = "+ Add/Edit Students", academicYear = "" }: { triggerLabel?: string; academicYear?: string }) {
  const [open, setOpen] = useState(false);

  return <>
    <button className="primary-button" type="button" onClick={() => setOpen(true)}>{triggerLabel}</button>
    {open && <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Manage Students">
      <div className="modal student-manager-entry" style={{ width: "min(1180px, 100%)", position: "relative" }}>
        <button className="icon-button" style={{ position: "absolute", top: 12, right: 12, zIndex: 2 }} type="button" aria-label="Close student management" onClick={() => setOpen(false)}>×</button>
        <div style={{ maxHeight: "84vh", overflow: "auto" }}><AdminManager section="students" initialAcademicYear={academicYear} /></div>
      </div>
    </div>}
  </>;
}
