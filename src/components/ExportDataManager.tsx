"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { getSupabaseClient } from "@/lib/supabase";
import { useProgrammeAccess } from "@/components/ProgrammeContext";

type Option = { id: string; name: string };
const first = <T,>(value: T | T[] | null | undefined) => Array.isArray(value) ? value[0] : value;
const download = (rows: Record<string, unknown>[], filename: string) => { const headers = [...new Set(rows.flatMap((row) => Object.keys(row)))]; const escape = (value: unknown) => `"${String(value ?? "").replaceAll('"', '""')}"`; const csv = [headers.map(escape).join(","), ...rows.map((row) => headers.map((header) => escape(row[header])).join(","))].join("\n"); const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" })); const link = document.createElement("a"); link.href = url; link.download = filename; link.click(); URL.revokeObjectURL(url); };
const downloadBlob = (blob: Blob, filename: string) => { const url = URL.createObjectURL(blob); const link = document.createElement("a"); link.href = url; link.download = filename; link.click(); window.setTimeout(() => URL.revokeObjectURL(url), 1000); };
const fetchAllPages = async <T,>(fetchPage: (from: number, to: number) => Promise<{ data: T[] | null; error: { message: string } | null }>) => {
  const records: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await fetchPage(from, from + 999);
    if (error) return { data: records, error };
    records.push(...(data ?? []));
    if ((data ?? []).length < 1000) return { data: records, error: null };
  }
};

// Keep this registry aligned with the public application tables. A full snapshot
// exports the raw rows (including IDs and relationships) so it can serve as a
// complete off-site data backup rather than an analysis-only export.
const BACKUP_TABLES = [
  { name: "profiles", keys: ["id"] },
  { name: "academic_years", keys: ["id"] },
  { name: "schools_partners", keys: ["id"] },
  { name: "school_grade_divisions", keys: ["id"] },
  { name: "groups", keys: ["id"] },
  { name: "user_school_partner_access", keys: ["profile_id", "school_partner_id"] },
  { name: "user_group_access", keys: ["profile_id", "group_id"] },
  { name: "students", keys: ["id"] },
  { name: "student_enrolments", keys: ["id"] },
  { name: "staff", keys: ["id"] },
  { name: "educators", keys: ["id"] },
  { name: "educator_groups", keys: ["educator_id", "group_id"] },
  { name: "sessions", keys: ["id"] },
  { name: "session_attendance", keys: ["id"] },
  { name: "audit_log", keys: ["id"] },
  { name: "admin_records", keys: ["id"] },
  { name: "programme_activity_records", keys: ["id"] },
  { name: "staff_school_partner_assignments", keys: ["staff_id", "school_partner_id"] },
  { name: "staff_group_assignments", keys: ["staff_id", "group_id"] },
  { name: "one_to_one_conversations", keys: ["id"] },
  { name: "classroom_conversations", keys: ["id"] },
  { name: "educator_engagements", keys: ["id"] },
  { name: "caregiver_engagements", keys: ["id"] },
  { name: "caregiver_attendance_sessions", keys: ["id"] },
  { name: "caregiver_attendance_records", keys: ["id"] },
  { name: "cofacilitation_records", keys: ["id"] },
  { name: "assessment_records", keys: ["id"] },
  { name: "academic_year_plans", keys: ["academic_year_id"] },
  { name: "educator_attendance_sessions", keys: ["id"] },
  { name: "educator_attendance_records", keys: ["id"] },
  { name: "student_duplicate_decisions", keys: ["id"] },
  { name: "session_targets", keys: ["id"] },
  { name: "academic_year_rollover_runs", keys: ["id"] },
  { name: "academic_year_rollover_run_students", keys: ["rollover_run_id", "student_id"] },
  { name: "community_visits", keys: ["id"] },
  { name: "formative_assessments", keys: ["id"] },
  { name: "school_partner_academic_years", keys: ["id"] },
  { name: "system_error_reports", keys: ["id"] },
] as const;

const BACKUP_COLUMNS: Record<string, string[]> = {
  profiles: ["id", "staff_id", "role", "status", "must_change_password", "created_at"],
  academic_years: ["id", "label", "start_date", "term_1_start", "term_2_start", "end_date", "status", "created_at"],
  schools_partners: ["id", "name", "assigned_code", "address", "map_location", "programme_start_date", "sel_transformation_phase", "coordinator_name", "coordinator_email", "coordinator_phone", "status", "created_at"],
  school_grade_divisions: ["id", "school_partner_id", "academic_year_id", "grade", "division", "status"],
  groups: ["id", "school_grade_division_id", "group_name", "session_schedule", "status", "staff_manager_id", "facilitator_id", "session_day", "session_start_time", "session_end_time", "group_reference"],
  user_school_partner_access: ["profile_id", "school_partner_id"], user_group_access: ["profile_id", "group_id"],
  students: ["id", "student_uid", "name", "gender", "enrollment_year", "status", "joining_date", "leaving_date", "created_at"],
  student_enrolments: ["id", "student_id", "group_id", "academic_year_id", "status", "programme_group_id"],
  staff: ["id", "staff_uid", "name", "role", "work_email", "status"],
  educators: ["id", "educator_uid", "name", "phone", "email", "designation", "school_partner_id", "status"],
  educator_groups: ["educator_id", "group_id"],
  sessions: ["id", "session_uid", "group_id", "session_date", "topic", "delivery_status", "reason", "created_at", "facilitator_id"],
  session_attendance: ["id", "session_id", "student_enrolment_id", "status", "attendance_uid"],
  audit_log: ["id", "actor_user_id", "action", "entity_type", "entity_id", "before_data", "after_data", "created_at"],
  admin_records: ["id", "entity_type", "display_name", "status", "fields", "created_by", "created_at", "updated_at"],
  programme_activity_records: ["id", "activity_type", "payload", "created_by", "created_at", "updated_at"],
  staff_school_partner_assignments: ["staff_id", "school_partner_id"], staff_group_assignments: ["staff_id", "group_id"],
  one_to_one_conversations: ["id", "student_enrolment_id", "term", "conversation_date", "conversation_notes", "evidence_link", "created_at", "updated_at"],
  classroom_conversations: ["id", "group_id", "conversation_date", "conversation_month", "conversation_notes", "evidence_link", "created_at", "updated_at"],
  educator_engagements: ["id", "engagement_date", "facilitator_ids", "total_participants", "engagement_type", "school_partner_id", "engagement_details", "engagement_mode", "plan_link", "photo_uploaded", "successes", "challenges", "school_vision_values", "school_culture", "professional_development", "pedagogical_approach", "child_protection", "systems_structures_evaluation", "infrastructure_usability", "resources_to_share", "school_action_items", "suggestions_testimonials", "other_notes", "created_at", "updated_at", "media_link"],
  caregiver_engagements: ["id", "engagement_date", "facilitator_ids", "total_participants", "engagement_type", "school_partner_id", "engagement_details", "engagement_mode", "plan_link", "photo_uploaded", "successes", "challenges", "family_engagement", "communication_dignity", "partnerships", "school_management_committee", "resources_to_share", "school_action_items", "suggestions_testimonials", "other_notes", "created_at"],
  caregiver_attendance_sessions: ["id", "attendance_date", "school_partner_id", "group_id", "facilitator_ids", "created_at", "engagement_id"], caregiver_attendance_records: ["id", "attendance_session_id", "student_enrolment_id", "status"],
  cofacilitation_records: ["id", "school_partner_id", "group_id", "educator_id", "facilitator_id", "cofacilitation_date", "plan_link", "topic_covered", "cofacilitation_notes", "classroom_conversation", "created_at", "updated_at", "session_id"],
  assessment_records: ["id", "assessment_type", "assessment_stage", "group_id", "student_enrolment_id", "assessment_date", "item_responses", "created_by", "created_at", "updated_at", "competency_scores"],
  academic_year_plans: ["academic_year_id", "sessions_per_group_annual", "classroom_conversations_per_group_monthly", "one_to_one_conversations_per_student_term", "educator_engagements_per_school_monthly", "caregiver_engagements_per_group_monthly", "created_at", "updated_at"],
  educator_attendance_sessions: ["id", "attendance_date", "school_partner_id", "group_id", "engagement_id", "facilitator_ids", "created_at"], educator_attendance_records: ["id", "attendance_session_id", "educator_id", "status"],
  student_duplicate_decisions: ["id", "student_low_id", "student_high_id", "decision", "survivor_student_id", "decided_by", "decided_at"],
  session_targets: ["id", "academic_year_id", "school_partner_id", "quarter", "target_sessions", "created_at", "updated_at"],
  academic_year_rollover_runs: ["id", "source_academic_year_id", "target_academic_year_id", "school_partner_id", "source_programme_group_id", "created_by", "created_at", "status", "rolled_back_by", "rolled_back_at"],
  academic_year_rollover_run_students: ["rollover_run_id", "student_id", "target_enrolment_id", "had_existing_enrolment", "previous_group_id", "previous_programme_group_id", "previous_status", "applied_group_id", "applied_programme_group_id", "applied_status"],
  community_visits: ["id", "facilitator_id", "school_partner_id", "group_id", "visit_term", "visit_date", "grade", "student_enrolment_ids", "houses_visited", "plan_link", "photo_link", "community_learning", "successes", "challenges", "family_caregiver_engagement", "communication_with_dignity", "partnerships", "school_management_committee", "caregiver_observations", "resources_to_share", "school_action_items", "suggestions_testimonials", "other_notes", "created_at"],
  formative_assessments: ["id", "academic_year_id", "school_partner_id", "group_id", "grade", "module_number", "session_status", "shift", "goal", "classroom_responses", "assessment_tools_used", "facilitator_observations", "recall_definition", "explain_relate", "personal_examples", "imagines_application", "module_success", "next_steps", "created_by", "created_at", "updated_at", "assessment_date"],
  school_partner_academic_years: ["id", "school_partner_id", "academic_year_id", "status", "created_at"],
  system_error_reports: ["id", "reported_by", "reporter_name", "reporter_email", "reporter_role", "page_number", "page_name", "page_other", "chart_reference", "error_type", "error_type_other", "description", "steps_to_reproduce", "exact_error_message", "impact", "attempted_workaround", "screenshot_link", "record_reference", "severity", "escalation_contact", "notification_status", "notification_error", "notification_message_id", "incident_status", "status_updated_at", "status_updated_by", "created_at"],
};

const csvForObjects = (rows: Record<string, unknown>[], knownHeaders?: string[]) => {
  const headers = knownHeaders ?? [...new Set(rows.flatMap((row) => Object.keys(row)))];
  const escape = (value: unknown) => {
    const text = value == null ? "" : typeof value === "object" ? JSON.stringify(value) : String(value);
    return `"${text.replaceAll('"', '""')}"`;
  };
  return `\uFEFF${[headers.map(escape).join(","), ...rows.map((row) => headers.map((header) => escape(row[header])).join(","))].join("\r\n")}`;
};

const crc32 = (bytes: Uint8Array) => {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
};

const zipFiles = (files: { name: string; content: string }[]) => {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;
  const date = new Date();
  const dosTime = (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2);
  const dosDate = ((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
  const write16 = (view: DataView, at: number, value: number) => view.setUint16(at, value, true);
  const write32 = (view: DataView, at: number, value: number) => view.setUint32(at, value, true);
  for (const file of files) {
    const name = encoder.encode(file.name);
    const data = encoder.encode(file.content);
    const checksum = crc32(data);
    const local = new Uint8Array(30 + name.length + data.length);
    const localView = new DataView(local.buffer);
    write32(localView, 0, 0x04034b50); write16(localView, 4, 20); write16(localView, 6, 0x0800);
    write16(localView, 8, 0); write16(localView, 10, dosTime); write16(localView, 12, dosDate);
    write32(localView, 14, checksum); write32(localView, 18, data.length); write32(localView, 22, data.length);
    write16(localView, 26, name.length); write16(localView, 28, 0); local.set(name, 30); local.set(data, 30 + name.length);
    localParts.push(local);
    const central = new Uint8Array(46 + name.length);
    const centralView = new DataView(central.buffer);
    write32(centralView, 0, 0x02014b50); write16(centralView, 4, 20); write16(centralView, 6, 20);
    write16(centralView, 8, 0x0800); write16(centralView, 10, 0); write16(centralView, 12, dosTime); write16(centralView, 14, dosDate);
    write32(centralView, 16, checksum); write32(centralView, 20, data.length); write32(centralView, 24, data.length);
    write16(centralView, 28, name.length); write16(centralView, 30, 0); write16(centralView, 32, 0);
    write16(centralView, 34, 0); write16(centralView, 36, 0); write32(centralView, 38, 0); write32(centralView, 42, offset);
    central.set(name, 46); centralParts.push(central); offset += local.length;
  }
  const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0);
  const end = new Uint8Array(22);
  const endView = new DataView(end.buffer);
  write32(endView, 0, 0x06054b50); write16(endView, 4, 0); write16(endView, 6, 0);
  write16(endView, 8, files.length); write16(endView, 10, files.length); write32(endView, 12, centralSize);
  write32(endView, 16, offset); write16(endView, 20, 0);
  const archive = new Uint8Array(offset + centralSize + end.length);
  let cursor = 0;
  for (const part of [...localParts, ...centralParts, end]) { archive.set(part, cursor); cursor += part.length; }
  return new Blob([archive.buffer], { type: "application/zip" });
};

export function ExportDataManager() {
  const access = useProgrammeAccess();
  const [startDate, setStartDate] = useState(""); const [endDate, setEndDate] = useState(""); const [dataType, setDataType] = useState(""); const [assessmentType, setAssessmentType] = useState(""); const [school, setSchool] = useState(""); const [group, setGroup] = useState(""); const [enrollmentStatus, setEnrollmentStatus] = useState(""); const [schools, setSchools] = useState<Option[]>([]); const [groups, setGroups] = useState<Option[]>([]); const [deidentified, setDeidentified] = useState(false); const [notice, setNotice] = useState(""); const [isBackingUp, setIsBackingUp] = useState(false);
  useEffect(() => { const supabase = getSupabaseClient(); if (!supabase) return; void supabase.from("schools_partners").select("id,name").eq("status", "active").order("name").then(({ data }) => setSchools((data ?? []) as Option[])); }, []);
  useEffect(() => { const supabase = getSupabaseClient(); if (!supabase || !school) { setGroups([]); setGroup(""); return; } void supabase.from("groups").select("id,group_name,school_grade_divisions!inner(school_partner_id)").eq("status", "active").order("group_name").then(({ data }) => setGroups(((data ?? []) as any[]).flatMap((row) => first(row.school_grade_divisions)?.school_partner_id === school ? [{ id: row.id, name: row.group_name }] : []))); }, [school]);
  const groupCompatible = !["educator_engagement", "caregiver_engagement"].includes(dataType);
  async function exportData() {
    if (!dataType) { setNotice("Choose a data type."); return; }
    if (dataType === "complete_backup") {
      if (access.roleCode !== "admin") { setNotice("A complete database backup is available only to active Admin accounts."); return; }
      const supabase = getSupabaseClient();
      if (!supabase) { setNotice("The database connection is unavailable. Please sign in again and retry."); return; }
      setIsBackingUp(true); setNotice(`Creating a complete snapshot of ${BACKUP_TABLES.length} database tables…`);
      try {
        const files: { name: string; content: string }[] = [];
        const manifest: Record<string, unknown>[] = [];
        for (const table of BACKUP_TABLES) {
          let rows: Record<string, unknown>[] = [];
          for (let from = 0; ; from += 1000) {
            let query: any = supabase.from(table.name).select("*");
            for (const key of table.keys) query = query.order(key, { ascending: true });
            const { data, error } = await query.range(from, from + 999);
            if (error) throw new Error(`Could not export ${table.name}: ${error.message}`);
            const page = (data ?? []) as Record<string, unknown>[];
            rows.push(...page);
            if (page.length < 1000) break;
          }
          files.push({ name: `${table.name}.csv`, content: csvForObjects(rows, BACKUP_COLUMNS[table.name]) });
          manifest.push({ table: table.name, file: `${table.name}.csv`, records: rows.length });
          setNotice(`Snapshot progress: ${files.length} of ${BACKUP_TABLES.length} tables prepared…`);
        }
        files.push({ name: "backup_manifest.csv", content: csvForObjects(manifest, ["table", "file", "records"]) });
        files.push({ name: "README.txt", content: "Apni Shala SEL IDS database snapshot\n\nThis archive contains a CSV for every public application table included in the backup registry, plus a manifest with record counts. IDs and relationships are preserved. This complete backup contains identifiable student and staff information: store it only in a restricted Apni Shala Google Drive folder.\n\nThis is a data export, not a one-click database restore. Keep the Supabase schema and migrations separately. Supabase Storage files, authentication credentials, project secrets, and data outside public application tables are not included. Update the app backup registry whenever a public application table is added.\n" });
        const archive = zipFiles(files);
        const createdOn = new Date().toISOString().slice(0, 10);
        downloadBlob(archive, `apni-shala-sel-database-backup-${createdOn}.zip`);
        const recordCount = manifest.reduce((sum, row) => sum + Number(row.records), 0);
        const { error: logError } = await supabase.rpc("log_export", { p_filters: { data_type: "complete_database_backup", tables: BACKUP_TABLES.length, included_tables: BACKUP_TABLES.map(({ name }) => name), created_on: createdOn }, p_row_count: recordCount });
        setNotice(logError ? `Backup downloaded (${BACKUP_TABLES.length} tables, ${recordCount} rows). Audit logging reported: ${logError.message}` : `Complete backup downloaded: ${BACKUP_TABLES.length} tables and ${recordCount} rows. Store it in the restricted Drive backup folder.`);
      } catch (error) {
        setNotice(error instanceof Error ? error.message : "The complete database backup could not be created. No partial backup was downloaded.");
      } finally {
        setIsBackingUp(false);
      }
      return;
    }
    if (dataType === "assessment" && !assessmentType) { setNotice("Choose one assessment type before exporting."); return; }
    if (dataType !== "enrolment" && (!startDate || !endDate)) { setNotice("Choose a start and end date for this data type. Leave dates blank only to export all enrolment data."); return; }
    if (startDate && endDate && startDate > endDate) { setNotice("Start date must be on or before end date."); return; }
    const supabase = getSupabaseClient(); if (!supabase) return; let rows: Record<string, unknown>[] = [];
    if (dataType === "enrolment") {
      const enrolments: any[] = [];
      for (let from = 0; ; from += 1000) {
        let query: any = supabase.from("student_enrolments").select("status,academic_years(label),students!inner(student_uid,name,gender,joining_date,leaving_date),academic_groups:groups!student_enrolments_group_id_fkey(id,group_name,school_grade_divisions!inner(school_partner_id,schools_partners!inner(name))),programme_groups:groups!student_enrolments_programme_group_id_fkey(id,group_name,school_grade_divisions!inner(school_partner_id,schools_partners!inner(name)))").range(from, from + 999);
        if (group) query = query.eq("programme_group_id", group);
        if (enrollmentStatus) query = query.eq("status", enrollmentStatus);
        const { data, error } = await query;
        if (error) { setNotice(`Could not export enrolment data: ${error.message}`); return; }
        enrolments.push(...(data ?? []));
        if ((data ?? []).length < 1000) break;
      }
      rows = enrolments.flatMap((row: any) => {
        const academicGroup = first(row.academic_groups); const programmeGroup = first(row.programme_groups); const structure = first(programmeGroup?.school_grade_divisions); const student = first(row.students);
        if (school && structure?.school_partner_id !== school) return [];
        if (startDate && (!student?.joining_date || student.joining_date < startDate)) return [];
        if (endDate && (!student?.joining_date || student.joining_date > endDate)) return [];
        return [{ data_type: "Enrollment", school_partner: first(structure?.schools_partners)?.name, academic_group: academicGroup?.group_name, programme_group: programmeGroup?.group_name, academic_year: first(row.academic_years)?.label, joining_date: student?.joining_date, leaving_date: student?.leaving_date, enrolment_status: row.status, student_uid: deidentified ? "" : student?.student_uid, student_name: deidentified ? "" : student?.name, gender: student?.gender }];
      });
    }
    if (dataType === "attendance") {
      const { data, error } = await fetchAllPages<any>((from, to) => {
        let query: any = supabase.from("session_attendance").select("id,attendance_uid,status,sessions!inner(session_uid,session_date,groups!inner(id,group_name,school_grade_divisions!inner(school_partner_id,schools_partners!inner(name)))),student_enrolments!inner(students!inner(student_uid,name))").gte("sessions.session_date", startDate).lte("sessions.session_date", endDate).order("id").range(from, to);
        if (group) query = query.eq("sessions.group_id", group);
        return query;
      });
      if (error) { setNotice(`Could not export attendance data: ${error.message}`); return; }
      rows = (data ?? []).flatMap((row: any) => { const session = first(row.sessions); const groupRow = first(session?.groups); const structure = first(groupRow?.school_grade_divisions); if ((group && groupRow?.id !== group) || (school && structure?.school_partner_id !== school)) return []; const student = first(first(row.student_enrolments)?.students); return [{ data_type: "Attendance", attendance_uid: row.attendance_uid, session_uid: session?.session_uid, session_date: session?.session_date, school_partner: first(structure?.schools_partners)?.name, programme_group: groupRow?.group_name, attendance_status: row.status, student_uid: deidentified ? "" : student?.student_uid, student_name: deidentified ? "" : student?.name }]; });
    }
    if (dataType === "assessment") {
      const { data, error } = await fetchAllPages<any>((from, to) => {
        let query: any = supabase.from("assessment_records").select("id,assessment_type,assessment_stage,assessment_date,item_responses,groups!inner(id,group_name,school_grade_divisions!inner(school_partner_id,schools_partners!inner(name))),student_enrolments!inner(students!inner(student_uid,name))").gte("assessment_date", startDate).lte("assessment_date", endDate).eq("assessment_type", assessmentType).order("id").range(from, to);
        if (group) query = query.eq("group_id", group);
        return query;
      });
      if (error) { setNotice(`Could not export assessment data: ${error.message}`); return; }
      rows = (data ?? []).flatMap((row: any) => { const groupRow = first(row.groups); const structure = first(groupRow?.school_grade_divisions); if (school && structure?.school_partner_id !== school) return []; const student = first(first(row.student_enrolments)?.students); const responses = row.item_responses || {}; return [{ data_type: "Assessment", assessment_type: row.assessment_type, assessment_stage: row.assessment_stage, assessment_date: row.assessment_date, school_partner: first(structure?.schools_partners)?.name, programme_group: groupRow?.group_name, student_uid: deidentified ? "" : student?.student_uid, student_name: deidentified ? "" : student?.name, ...responses }]; });
    }
    if (dataType === "educator_engagement" || dataType === "caregiver_engagement") {
      const table = dataType === "educator_engagement" ? "educator_engagements" : "caregiver_engagements";
      const { data, error } = await supabase.from(table).select("*,schools_partners!inner(id,name)").gte("engagement_date", startDate).lte("engagement_date", endDate);
      if (error) { setNotice(`Could not export ${dataType.replaceAll("_", " ")} data: ${error.message}`); return; }
      const source = (data ?? []) as any[];
      const staffIds = [...new Set(source.flatMap((row) => row.facilitator_ids ?? []))];
      const { data: staffRows, error: staffError } = staffIds.length ? await supabase.from("staff").select("id,name,work_email").in("id", staffIds) : { data: [], error: null };
      if (staffError) { setNotice(`Could not export facilitator details: ${staffError.message}`); return; }
      const staffById = new Map((staffRows ?? []).map((item: any) => [item.id, `${item.name}${item.work_email ? ` (${item.work_email})` : ""}`]));
      rows = source.flatMap((row) => {
        const schoolRow = first(row.schools_partners);
        if (school && schoolRow?.id !== school) return [];
        const shared = { data_type: dataType === "educator_engagement" ? "Educator Engagement" : "Caregiver Engagement", engagement_date: row.engagement_date, school_partner: schoolRow?.name, facilitator_names: (row.facilitator_ids ?? []).map((id: string) => staffById.get(id) ?? id).join("; "), total_participants: row.total_participants, engagement_type: row.engagement_type, details_of_engagement: (row.engagement_details ?? []).join("; "), mode_of_engagement: row.engagement_mode, plan_link: row.plan_link, media_link: row.media_link, photo_uploaded: row.photo_uploaded, successes: row.successes, challenges: row.challenges, resources_to_share: row.resources_to_share, school_action_items: row.school_action_items, suggestions_testimonials: row.suggestions_testimonials, other_notes: row.other_notes };
        return [dataType === "educator_engagement" ? { ...shared, school_vision_values: row.school_vision_values, school_culture: row.school_culture, professional_development: row.professional_development, pedagogical_approach: row.pedagogical_approach, child_protection: row.child_protection, systems_structures_evaluation: row.systems_structures_evaluation, infrastructure_usability: row.infrastructure_usability } : { ...shared, family_engagement: row.family_engagement, communication_dignity: row.communication_dignity, partnerships: row.partnerships, school_management_committee: row.school_management_committee }];
      });
    }
    if (dataType === "one_to_one_conversation") { let query: any = supabase.from("one_to_one_conversations").select("term,conversation_date,conversation_notes,evidence_link,student_enrolments!inner(id,programme_group_id,academic_years(label),students!inner(student_uid,name),programme_groups:groups!student_enrolments_programme_group_id_fkey(id,group_name,school_grade_divisions!inner(school_partner_id,schools_partners!inner(name))))").gte("conversation_date", startDate).lte("conversation_date", endDate); const { data, error } = await query; if (error) { setNotice(`Could not export 1:1 conversations: ${error.message}`); return; } rows = (data ?? []).flatMap((row: any) => { const enrolment = first(row.student_enrolments); const groupRow = first(enrolment?.programme_groups); const structure = first(groupRow?.school_grade_divisions); if ((group && enrolment?.programme_group_id !== group) || (school && structure?.school_partner_id !== school)) return []; const student = first(enrolment?.students); return [{ data_type: "1:1 Conversation", conversation_date: row.conversation_date, term: row.term, school_partner: first(structure?.schools_partners)?.name, programme_group: groupRow?.group_name, academic_year: first(enrolment?.academic_years)?.label, conversation_notes: row.conversation_notes, evidence_link: row.evidence_link, student_uid: deidentified ? "" : student?.student_uid, student_name: deidentified ? "" : student?.name }]; }); }
    if (dataType === "classroom_conversation") { let query: any = supabase.from("classroom_conversations").select("conversation_date,conversation_month,conversation_notes,evidence_link,groups!inner(id,group_name,school_grade_divisions!inner(school_partner_id,schools_partners!inner(name)))").gte("conversation_date", startDate).lte("conversation_date", endDate); if (group) query = query.eq("group_id", group); const { data, error } = await query; if (error) { setNotice(`Could not export classroom conversations: ${error.message}`); return; } rows = (data ?? []).flatMap((row: any) => { const groupRow = first(row.groups); const structure = first(groupRow?.school_grade_divisions); if (school && structure?.school_partner_id !== school) return []; return [{ data_type: "Classroom Conversation", conversation_date: row.conversation_date, conversation_month: row.conversation_month, school_partner: first(structure?.schools_partners)?.name, programme_group: groupRow?.group_name, conversation_notes: row.conversation_notes, evidence_link: row.evidence_link }]; }); }
    if (dataType === "cofacilitation") { let query: any = supabase.from("cofacilitation_records").select("cofacilitation_date,plan_link,topic_covered,cofacilitation_notes,classroom_conversation,schools_partners!inner(id,name),groups!inner(id,group_name),educators!inner(name,email),staff!inner(name,work_email),sessions(session_uid,session_date,topic)").gte("cofacilitation_date", startDate).lte("cofacilitation_date", endDate); if (group) query = query.eq("group_id", group); const { data, error } = await query; if (error) { setNotice(`Could not export co-facilitation records: ${error.message}`); return; } rows = (data ?? []).flatMap((row: any) => { const schoolRow = first(row.schools_partners); const groupRow = first(row.groups); if (school && schoolRow?.id !== school) return []; const educator = first(row.educators); const facilitator = first(row.staff); const session = first(row.sessions); return [{ data_type: "Co-facilitation", cofacilitation_date: row.cofacilitation_date, school_partner: schoolRow?.name, programme_group: groupRow?.group_name, educator_name: educator?.name, educator_email: educator?.email, facilitator_name: facilitator?.name, facilitator_email: facilitator?.work_email, session_uid: session?.session_uid, session_date: session?.session_date, session_topic: session?.topic, plan_link: row.plan_link, topic_covered: row.topic_covered, notes_of_cofacilitation: row.cofacilitation_notes, classroom_conversation: row.classroom_conversation }]; }); }
    if (!rows.length) { setNotice("No records match the selected filters."); return; }
    download(rows, `apni-shala-export-${startDate || "all"}-to-${endDate || "all"}-${dataType}.csv`);
    const { error } = await supabase.rpc("log_export", { p_filters: { start_date: startDate, end_date: endDate, data_type: dataType, assessment_type: assessmentType || null, school_partner_id: school || null, group_id: group || null, enrollment_status: enrollmentStatus || null, deidentified }, p_row_count: rows.length });
    setNotice(error ? `Export completed, but audit logging failed: ${error.message}` : `${rows.length} record${rows.length === 1 ? "" : "s"} exported successfully.`);
  }
  const isCompleteBackup = dataType === "complete_backup";
  const canCreateCompleteBackup = access.roleCode === "admin";
  return <section className="panel manager-panel">
    <Link className="text-button" href="/admin">← Back to Admin</Link>
    <h2>Export Data</h2>
    <p>Export filtered records for analysis, or choose Complete database backup to download every current public application table as a single ZIP. Complete backups include identifiable data and are intended for restricted storage. Exports are logged securely.</p>
    <div className="form-grid export-grid">
      {!isCompleteBackup && <>
        <label>Start date (optional for Enrollment)<input type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} /></label>
        <label>End date (optional for Enrollment)<input type="date" value={endDate} onChange={(event) => setEndDate(event.target.value)} /></label>
        <label>School/Partner<select value={school} onChange={(event) => setSchool(event.target.value)}><option value="">All Schools/Partners</option>{schools.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}</select></label>
        <label>Group<select disabled={!school || !groupCompatible} value={group} onChange={(event) => setGroup(event.target.value)}><option value="">{groupCompatible ? "All Groups" : "Not recorded for this data type"}</option>{groups.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}</select></label>
        {dataType === "enrolment" && <label>Enrollment status<select value={enrollmentStatus} onChange={(event) => setEnrollmentStatus(event.target.value)}><option value="">All statuses</option><option value="active">Active</option><option value="dropout">Dropout</option><option value="pass_out">Passed out</option></select></label>}
      </>}
      <label>Data type<select value={dataType} onChange={(event) => { setDataType(event.target.value); setAssessmentType(""); if (["educator_engagement", "caregiver_engagement"].includes(event.target.value)) setGroup(""); }}><option value="">Select…</option>{canCreateCompleteBackup && <option value="complete_backup">Complete database backup (all tables)</option>}<option value="enrolment">Enrollment</option><option value="attendance">Attendance</option><option value="assessment">Assessments</option><option value="caregiver_engagement">Caregiver Engagement</option><option value="educator_engagement">Educator Engagement</option><option value="one_to_one_conversation">1:1 Conversations</option><option value="classroom_conversation">Classroom Conversations</option><option value="cofacilitation">Co-facilitation</option></select></label>
      {dataType === "assessment" && <label>Assessment type<select value={assessmentType} onChange={(event) => setAssessmentType(event.target.value)}><option value="">Select one…</option><option value="obs_k_to_3">OBS (K to 3)</option><option value="obs_4_to_10">OBS (4 to 10)</option><option value="sjt">SJT</option><option value="sr">SR</option></select></label>}
    </div>
    {isCompleteBackup && <div className="manager-notice" role="note"><strong>Complete snapshot:</strong> exports all {BACKUP_TABLES.length} current public database tables, including student enrolments, sessions and attendance, OBS/SJT/SR/Formative assessments, educator and caregiver engagement and attendance, conversations, co-facilitation, community visits, staff access, school/group/year setup, rollover history, and audit records. Filters and the de-identification option do not apply. The ZIP contains student and staff identifiers; save it only in a restricted Drive folder.</div>}
    {!isCompleteBackup && <label className="checkbox-label"><input type="checkbox" checked={deidentified} onChange={(event) => setDeidentified(event.target.checked)} />Export de-identified student data</label>}
    <button className="primary-button" type="button" disabled={isBackingUp} onClick={() => void exportData()}>{isBackingUp ? "Preparing complete backup…" : isCompleteBackup ? "Download complete backup ZIP" : "Export data"}</button>
    {notice && <div className="manager-notice" role="status">{notice}</div>}
  </section>;
}
