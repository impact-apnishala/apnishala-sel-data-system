"use client";

import { ReactNode, createContext, useContext, useEffect, useState } from "react";
import { getSupabaseClient } from "@/lib/supabase";

export type ProgrammeAccess = { name: string; role: string; roleCode: string; schoolLabel: string; schoolIds: string[]; groupIds: string[]; isOrgWide: boolean };
const AccessContext = createContext<ProgrammeAccess>({ name: "Loading…", role: "", roleCode: "", schoolLabel: "Loading access…", schoolIds: [], groupIds: [], isOrgWide: false });
const labels: Record<string, string> = { facilitator: "Facilitator", associate_programme_lead: "Associate Programme Lead", programme_lead: "Programme Lead", admin: "Admin", director: "Director", co_director: "Co-Director" };

export function ProgrammeAccessProvider({ children }: { children: ReactNode }) {
  const [access, setAccess] = useState<ProgrammeAccess>({ name: "Loading…", role: "", roleCode: "", schoolLabel: "Loading access…", schoolIds: [], groupIds: [], isOrgWide: false });
  useEffect(() => { const supabase = getSupabaseClient(); if (!supabase) return; void (async () => { const { data: auth } = await supabase.auth.getUser(); if (!auth.user) return; const { data: profile } = await supabase.from("profiles").select("id,role,staff_id").eq("id", auth.user.id).maybeSingle(); if (!profile) return; const orgWide = ["programme_lead", "admin", "director", "co_director"].includes(profile.role); const staffQuery = profile.staff_id ? supabase.from("staff").select("name").eq("id", profile.staff_id).maybeSingle() : supabase.from("staff").select("name").eq("work_email", auth.user.email || "").maybeSingle(); const [{ data: staff }, { data: schoolAccess }, { data: groupAccess }] = await Promise.all([staffQuery, supabase.from("user_school_partner_access").select("school_partner_id").eq("profile_id", profile.id), supabase.from("user_group_access").select("group_id").eq("profile_id", profile.id)]); const assigned = (schoolAccess ?? []).map((row) => row.school_partner_id); setAccess({ name: staff?.name || auth.user.user_metadata?.full_name || auth.user.email?.split("@")[0] || "Programme user", role: labels[profile.role] || profile.role, roleCode: profile.role, schoolLabel: orgWide ? "All Schools/Partners" : assigned.length ? `${assigned.length} assigned School${assigned.length === 1 ? "/Partner" : "s/Partners"}` : "No assignments", schoolIds: assigned, groupIds: (groupAccess ?? []).map((row) => row.group_id), isOrgWide: orgWide }); })(); }, []);
  return <AccessContext.Provider value={access}>{children}</AccessContext.Provider>;
}
export const useProgrammeAccess = () => useContext(AccessContext);
