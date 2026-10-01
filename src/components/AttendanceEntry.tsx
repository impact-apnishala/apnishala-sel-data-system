"use client";

import { useEffect, useState } from "react";
import { getSupabaseClient } from "@/lib/supabase";

type Status = "P" | "A" | "H";
type Option = { id: string; name: string };
type Learner = { enrolmentId: string; studentUid: string; name: string };
type GroupRow = {
  id: string;
  group_name: string;
  school_grade_divisions: { school_partner_id: string } | { school_partner_id: string }[] | null;
};
type EnrolmentRow = {
  id: string;
  students: { student_uid: string; name: string; status: string } | { student_uid: string; name: string; status: string }[] | null;
};

const statuses: Status[] = ["P", "A", "H"];

export function AttendanceEntry() {
  const [open, setOpen] = useState(false);
  const [notice, setNotice] = useState("");
  const [schools, setSchools] = useState<Option[]>([]);
  const [groups, setGroups] = useState<Option[]>([]);
  const [staff, setStaff] = useState<Option[]>([]);
  const [learners, setLearners] = useState<Learner[]>([]);
  const [schoolId, setSchoolId] = useState("");
  const [groupId, setGroupId] = useState("");
  const [facilitatorId, setFacilitatorId] = useState("");
  const [date, setDate] = useState("");
  const [topic, setTopic] = useState("");
  const [deliveryStatus, setDeliveryStatus] = useState("completed");
  const [status, setStatus] = useState<Record<string, Status>>({});

  useEffect(() => {
    if (!open) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;

    Promise.all([
      supabase.from("schools_partners").select("id, name").eq("status", "active").order("name"),
      supabase.from("staff").select("id, name, work_email").eq("status", "active").order("name"),
      supabase.auth.getUser(),
    ]).then(([schoolResult, staffResult, userResult]) => {
      if (schoolResult.error || staffResult.error) {
        setNotice(`Could not load session options: ${schoolResult.error?.message ?? staffResult.error?.message}`);
        return;
      }
      const loadedStaff = (staffResult.data ?? []) as (Option & { work_email: string | null })[];
      setSchools((schoolResult.data ?? []) as Option[]);
      setStaff(loadedStaff);
      const signedInEmail = userResult.data.user?.email?.toLowerCase();
      const signedInStaff = loadedStaff.find((member) => member.work_email?.toLowerCase() === signedInEmail);
      if (signedInStaff) setFacilitatorId(signedInStaff.id);
    });
  }, [open]);

  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    const query = schoolId
      ? supabase.from("groups").select("id, group_name, school_grade_divisions!inner(school_partner_id)").eq("status", "active").order("group_name")
      : Promise.resolve({ data: [], error: null });

    query.then((result) => {
      if (result.error) {
        setNotice(`Could not load groups: ${result.error.message}`);
        return;
      }
      const validGroups = ((result.data ?? []) as GroupRow[]).flatMap((group) => {
        const relation = Array.isArray(group.school_grade_divisions)
          ? group.school_grade_divisions[0]
          : group.school_grade_divisions;
        return relation?.school_partner_id === schoolId ? [{ id: group.id, name: group.group_name }] : [];
      });
      setGroups(validGroups);
      setGroupId("");
      setLearners([]);
      setStatus({});
    });
  }, [schoolId]);

  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    const query = groupId
      ? supabase.from("student_enrolments").select("id, students!inner(student_uid, name, status)").eq("group_id", groupId).eq("status", "active")
      : Promise.resolve({ data: [], error: null });

    query.then((result) => {
      if (result.error) {
        setNotice(`Could not load active students: ${result.error.message}`);
        return;
      }
      const activeLearners = ((result.data ?? []) as EnrolmentRow[]).flatMap((enrolment) => {
        const student = Array.isArray(enrolment.students) ? enrolment.students[0] : enrolment.students;
        return student?.status === "active"
          ? [{ enrolmentId: enrolment.id, studentUid: student.student_uid, name: student.name }]
          : [];
      });
      setLearners(activeLearners);
      setStatus(Object.fromEntries(activeLearners.map((learner) => [learner.enrolmentId, "A"] as const)));
    });
  }, [groupId]);

  const markAll = (value: Status) => setStatus(Object.fromEntries(learners.map((learner) => [learner.enrolmentId, value])));

  async function save() {
    setNotice("");
    if (!schoolId || !groupId || !date || !facilitatorId) {
      setNotice("Select a School/Partner, Group, date, and Facilitator before saving.");
      return;
    }
    const supabase = getSupabaseClient();
    if (!supabase) {
      setNotice("Database connection is not configured.");
      return;
    }

    const sessionUid = `SES-${date.replaceAll("-", "")}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    const { data: session, error: sessionError } = await supabase
      .from("sessions")
      .insert({
        session_uid: sessionUid,
        group_id: groupId,
        facilitator_id: facilitatorId,
        session_date: date,
        topic: topic.trim() || null,
        delivery_status: deliveryStatus,
      })
      .select("id")
      .single();

    if (sessionError || !session) {
      setNotice(`Could not save this SEL session: ${sessionError?.message ?? "No session was created."}`);
      return;
    }

    if (learners.length) {
      const { error: attendanceError } = await supabase.from("session_attendance").insert(
        learners.map((learner, index) => ({
          attendance_uid: `ATT-${sessionUid}-${String(index + 1).padStart(3, "0")}`,
          session_id: session.id,
          student_enrolment_id: learner.enrolmentId,
          status: status[learner.enrolmentId] ?? "A",
        })),
      );
      if (attendanceError) {
        await supabase.from("sessions").delete().eq("id", session.id);
        setNotice(`Could not save attendance: ${attendanceError.message}`);
        return;
      }
    }

    setOpen(false);
    setNotice(`${sessionUid} saved with ${learners.length} attendance record${learners.length === 1 ? "" : "s"}.`);
  }

  return <>
    <button className="primary-button" onClick={() => { setNotice(""); setOpen(true); }}>+ Add Attendance</button>
    {notice && !open && <span className="entry-saved">{notice}</span>}
    {open && <div className="modal-backdrop" role="dialog" aria-modal="true"><section className="modal">
      <div className="modal-heading"><div><p className="eyebrow">Session and attendance</p><h2>Record SEL session</h2></div><button className="icon-button" type="button" onClick={() => setOpen(false)}>×</button></div>
      <div className="form-grid">
        <label>School/Partner<select required value={schoolId} onChange={(event) => setSchoolId(event.target.value)}><option value="">Select…</option>{schools.map((school) => <option key={school.id} value={school.id}>{school.name}</option>)}</select></label>
        <label>Group<select required disabled={!schoolId} value={groupId} onChange={(event) => setGroupId(event.target.value)}><option value="">{schoolId ? "Select…" : "Choose a School/Partner first"}</option>{groups.map((group) => <option key={group.id} value={group.id}>{group.name}</option>)}</select></label>
        <label>Date<input type="date" required value={date} onChange={(event) => setDate(event.target.value)} /></label>
        <label>Session topic<input value={topic} onChange={(event) => setTopic(event.target.value)} placeholder="Enter session topic" /></label>
        <label>Facilitator<select required value={facilitatorId} onChange={(event) => setFacilitatorId(event.target.value)}><option value="">Select…</option>{staff.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}</select></label>
        <label>Delivery status<select value={deliveryStatus} onChange={(event) => setDeliveryStatus(event.target.value)}><option value="completed">Completed</option><option value="cancelled">Cancelled</option><option value="rescheduled">Rescheduled</option></select></label>
      </div>
      <div className="attendance-toolbar"><strong>Mark all students</strong><button type="button" onClick={() => markAll("P")}>Present</button><button type="button" onClick={() => markAll("A")}>Absent</button><button type="button" onClick={() => markAll("H")}>Holiday</button></div>
      <div className="attendance-grid"><div className="table-head">Student</div><div className="table-head">Attendance</div>{learners.map((learner) => <div className="attendance-row" key={learner.enrolmentId}><div className="student-cell"><strong>{learner.name}</strong><span>{learner.studentUid}</span></div><div className="status-set">{statuses.map((value) => <button type="button" key={value} className={status[learner.enrolmentId] === value ? `selected ${value.toLowerCase()}` : ""} onClick={() => setStatus({ ...status, [learner.enrolmentId]: value })}>{value}</button>)}</div></div>)}{groupId && !learners.length && <p className="empty-attendance">No active students are enrolled in this group yet.</p>}{!groupId && <p className="empty-attendance">Select a Group to load its active students.</p>}</div>
      {notice && <p className="form-error">{notice}</p>}
      <div className="modal-footer"><button className="secondary-button" type="button" onClick={() => setOpen(false)}>Cancel</button><button className="primary-button" type="button" onClick={save}>Save session and attendance</button></div>
    </section></div>}
  </>;
}
