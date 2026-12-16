"use client";

import { useEffect, useRef } from "react";
import { AttendanceEntry } from "@/components/AttendanceEntry";
import { DashboardEntry } from "@/components/DashboardEntry";
import { SessionTargetsEntry } from "@/components/SessionTargetsEntry";
import { StudentManagerEntry } from "@/components/StudentManagerEntry";

export function ReachAddRecordMenu({ academicYear }: { academicYear: string }) {
  const menuRef = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    function closeWhenOutside(event: PointerEvent) {
      const menu = menuRef.current;
      if (menu?.open && event.target instanceof Node && !menu.contains(event.target)) menu.open = false;
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape" && menuRef.current?.open) {
        event.preventDefault();
        menuRef.current.open = false;
      }
    }
    document.addEventListener("pointerdown", closeWhenOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => { document.removeEventListener("pointerdown", closeWhenOutside); document.removeEventListener("keydown", closeOnEscape); };
  }, []);

  return <details className="add-record-menu" ref={menuRef}>
    <summary className="primary-button">+ Add a Record</summary>
    <div className="add-record-options">
      <StudentManagerEntry triggerLabel="Add a Student" />
      <SessionTargetsEntry academicYear={academicYear} triggerLabel="Add Session Targets" />
      <AttendanceEntry academicYear={academicYear} triggerLabel="Add Attendance" />
      <DashboardEntry kind="conversation" triggerLabel="Add 1:1 Conversation" conversationMode="one-to-one" />
      <DashboardEntry kind="conversation" triggerLabel="Add Classroom Conversation" conversationMode="classroom" />
    </div>
  </details>;
}
