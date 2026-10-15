"use client";

import { AttendanceEntry } from "@/components/AttendanceEntry";
import { DashboardEntry } from "@/components/DashboardEntry";
import { SessionTargetsEntry } from "@/components/SessionTargetsEntry";
import { StudentManagerEntry } from "@/components/StudentManagerEntry";

export function ReachAddRecordMenu({ academicYear }: { academicYear: string }) {
  return <details className="add-record-menu">
    <summary className="primary-button">+ Add a Record</summary>
    <div className="add-record-options">
      <StudentManagerEntry triggerLabel="Add a Student" />
      <SessionTargetsEntry academicYear={academicYear} triggerLabel="Add Session Targets" />
      <AttendanceEntry triggerLabel="Add Attendance" />
      <DashboardEntry kind="conversation" triggerLabel="Add 1:1 Conversation" conversationMode="one-to-one" />
      <DashboardEntry kind="conversation" triggerLabel="Add Classroom Conversation" conversationMode="classroom" />
    </div>
  </details>;
}
