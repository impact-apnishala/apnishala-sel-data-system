"use client";

import { ReactNode, useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { getSupabaseClient } from "@/lib/supabase";

const admins = new Set(["admin", "associate_programme_lead", "programme_lead", "co_director"]);

export function AuthGate({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [state, setState] = useState<"checking" | "allowed" | "denied">(() => getSupabaseClient() ? "checking" : "allowed");

  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) { router.replace("/login"); return; }
      const { data: profile } = await supabase.from("profiles").select("role,status").eq("id", data.user.id).maybeSingle();
      if (!profile || profile.status !== "active") { await supabase.auth.signOut(); router.replace("/login"); return; }
      if (pathname.startsWith("/admin") && !admins.has(profile.role)) { router.replace("/reach"); return; }
      setState("allowed");
    });
  }, [pathname, router]);

  if (state !== "allowed") return <main className="auth-loading">Checking access…</main>;
  return <>{children}</>;
}
