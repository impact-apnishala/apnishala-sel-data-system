import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const recipients = {
  abhijeet_durve: { name: "Abhijeet Durve", email: "abhijeet.dhurve@apnishala.org" },
  akash_gaikwad: { name: "Akash Gaikwad", email: "akash@apnishala.org" },
  anand_goalkeep: { name: "Anand Goalkeep", email: "anand@goalkeep.org" },
} as const;
const json = (body: Record<string, unknown>, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { ...corsHeaders, "Content-Type": "application/json" },
});

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const resendKey = Deno.env.get("RESEND_API_KEY");
  const fromEmail = Deno.env.get("IDS_REPORT_FROM_EMAIL");
  if (!supabaseUrl || !anonKey || !serviceKey) return json({ error: "Supabase function configuration is incomplete." }, 500);

  const authorization = request.headers.get("Authorization");
  if (!authorization) return json({ error: "Sign-in is required." }, 401);
  const userClient = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: authorization } } });
  const { data: authData, error: authError } = await userClient.auth.getUser();
  if (authError || !authData.user) return json({ error: "Your sign-in could not be verified." }, 401);

  let reportId = "";
  try {
    const body = await request.json();
    reportId = typeof body.report_id === "string" ? body.report_id : "";
  } catch {
    return json({ error: "A report ID is required." }, 400);
  }
  if (!/^[0-9a-f-]{36}$/i.test(reportId)) return json({ error: "The report ID is invalid." }, 400);

  const serviceClient = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: report, error: loadError } = await serviceClient.from("system_error_reports").select("*").eq("id", reportId).maybeSingle();
  if (loadError || !report) return json({ error: "The saved report could not be found." }, 404);
  if (report.reported_by !== authData.user.id) return json({ error: "You can only request notification for your own report." }, 403);
  if (report.notification_status === "sent") return json({ sent: true, already_sent: true });

  const recipient = recipients[report.escalation_contact as keyof typeof recipients];
  if (!recipient) return json({ error: "The selected escalation contact is not valid." }, 400);
  if (!resendKey || !fromEmail) {
    const explanation = "Email delivery is not configured. Add RESEND_API_KEY and IDS_REPORT_FROM_EMAIL to Supabase Function secrets.";
    await serviceClient.from("system_error_reports").update({ notification_status: "config_missing", notification_error: explanation }).eq("id", reportId);
    return json({ error: "The report was saved, but its email service is not configured yet." }, 503);
  }

  const reference = report.chart_reference || "Not specified";
  const subject = `[IDS ${String(report.severity).toUpperCase()}] ${report.page_name} · ${reference} · ${report.reporter_name}`;
  const text = [
    "Apni Shala IDS error report",
    `Report ID: ERR-${String(report.id).slice(0, 8).toUpperCase()}`,
    `Submitted: ${report.created_at}`,
    `Reporter: ${report.reporter_name} <${report.reporter_email}> (${report.reporter_role})`,
    `Page: ${report.page_number} — ${report.page_name}${report.page_other ? ` (${report.page_other})` : ""}`,
    `Chart/scorecard/table/tile: ${reference}`,
    `Error type: ${report.error_type}${report.error_type_other ? ` — ${report.error_type_other}` : ""}`,
    `Severity: ${String(report.severity).toUpperCase()}`,
    `Description: ${report.description}`,
    `Steps to reproduce: ${report.steps_to_reproduce}`,
    `Exact error: ${report.exact_error_message || "Not provided"}`,
    `Impact: ${report.impact}`,
    `Already tried/workaround: ${report.attempted_workaround || "Not provided"}`,
    `Screenshot/recording: ${report.screenshot_link || "Not provided"}`,
    `Record reference: ${report.record_reference || "Not provided"}`,
  ].join("\n\n");

  let providerResult: { id?: string; message?: string } = {};
  try {
    const emailResponse = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${resendKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: fromEmail, to: [recipient.email], reply_to: report.reporter_email, subject, text }),
    });
    providerResult = await emailResponse.json().catch(() => ({}));
    if (!emailResponse.ok) throw new Error(providerResult.message || `Email provider returned ${emailResponse.status}.`);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Email delivery failed.";
    await serviceClient.from("system_error_reports").update({ notification_status: "failed", notification_error: message }).eq("id", reportId);
    return json({ error: "The report was saved, but the email notification failed." }, 502);
  }

  const { error: updateError } = await serviceClient.from("system_error_reports").update({ notification_status: "sent", notification_error: null, notification_message_id: providerResult.id || null }).eq("id", reportId);
  if (updateError) console.error("Error report email was sent, but notification status could not be updated:", updateError.message);
  return json({ sent: true, recipient: recipient.name, message_id: providerResult.id || null });
});
