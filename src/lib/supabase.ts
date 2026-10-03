import { createClient } from "@supabase/supabase-js";

// Database types will be generated from the Apni Shala project in the next schema pass.
// Keep the existing client permissive until then, rather than treating all tables as `never`.
let browserClient: ReturnType<typeof createClient<any>> | null | undefined;

export function getSupabaseClient() {
  if (browserClient !== undefined) return browserClient;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  browserClient = url && key ? createClient<any>(url, key) : null;
  return browserClient;
}
