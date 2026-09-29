"use client";

import { useState } from "react";
import Image from "next/image";
import { getSupabaseClient } from "@/lib/supabase";

export default function LoginPage() {
  const [message, setMessage] = useState("");
  async function signIn() {
    const supabase = getSupabaseClient();
    if (!supabase) { setMessage("Sign-in is being configured. Please try again shortly."); return; }
    const { error } = await supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo: `${window.location.origin}/reach` } });
    if (error) setMessage(error.message);
  }
  return <main className="login-page"><section className="login-card"><div className="login-logo"><Image src="/apni-shala-logo.png" alt="Apni Shala" width={105} height={99} priority /></div><p className="eyebrow">SEL Data System</p><h1>Welcome</h1><p>Sign in with your approved Google Workspace account to access programme data.</p><button className="primary-button" onClick={signIn}>Continue with Google</button>{message && <small>{message}</small>}</section></main>;
}
