"use client";

import { getSupabaseClient } from "@/lib/supabase";
import { useRouter } from "next/navigation";

export function LogoutButton() {
  const router = useRouter();
  async function logout() {
    await getSupabaseClient()?.auth.signOut();
    router.replace("/login");
  }
  return <button className="logout-button" onClick={logout}>Log out</button>;
}
