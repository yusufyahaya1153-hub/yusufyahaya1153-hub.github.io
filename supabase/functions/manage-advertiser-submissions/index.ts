import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.0";
const ALLOWED_ORIGIN = "https://yusufyahaya1153-hub.github.io";
const corsHeaders = {
  "Access-Control-Allow-Origin": ALLOWED_ORIGIN,
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
};
const json = (body: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin");
  if (origin && origin !== ALLOWED_ORIGIN) return json({ error: "Origin not allowed." }, 403);
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);

  const authorization = req.headers.get("Authorization") || "";
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  if (!token) return json({ error: "Manager sign-in required." }, 401);

  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anonKey || !serviceKey) return json({ error: "Server configuration is incomplete." }, 500);

  const userClient = createClient(url, anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: { user }, error: authError } = await userClient.auth.getUser(token);
  if (authError || !user) return json({ error: "Your manager session is invalid or expired." }, 401);
  const { data: profile, error: profileError } = await userClient.from("profiles").select("role").eq("id", user.id).maybeSingle();
  if (profileError || profile?.role !== "admin") return json({ error: "Administrator access required." }, 403);

  let body: Record<string, unknown>;
  try {
    const raw = await req.text();
    if (raw.length > 12000) return json({ error: "Request is too large." }, 413);
    body = JSON.parse(raw);
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("invalid");
  } catch { return json({ error: "Invalid JSON request." }, 400); }

  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const action = typeof body.action === "string" ? body.action : "";

  if (action === "list") {
    const { data, error } = await admin.from("advertiser_submissions")
      .select("id,business_name,contact_person,country,phone_whatsapp,ad_type,duration,budget,website_url,banner_image_url,destination_url,campaign_details,status,manager_note,quoted_price,currency,payment_instructions,payment_reference,payment_verified_at,scheduled_start,scheduled_end,published_at,impressions,clicks,created_at,updated_at")
      .order("created_at", { ascending: false }).limit(100);
    if (error) return json({ error: "Could not load campaign requests." }, 500);
    return json({ ok: true, submissions: data || [] });
  }

  const id = typeof body.submission_id === "string" ? body.submission_id : "";
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
    return json({ error: "A valid campaign reference is required." }, 400);
  }
  const note = typeof body.manager_note === "string" ? body.manager_note.trim().slice(0, 2000) : null;
  let patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  let expectedStatus: string | string[] = "pending";

  if (action === "review") {
    const decision = body.decision;
    if (!["approved", "rejected", "changes_requested"].includes(String(decision))) return json({ error: "Choose a valid review decision." }, 400);
    patch.status = decision;
    patch.manager_note = note;
  } else if (action === "quote") {
    const price = Number(body.quoted_price);
    const currency = typeof body.currency === "string" ? body.currency : "NGN";
    const instructions = typeof body.payment_instructions === "string" ? body.payment_instructions.trim().slice(0, 3000) : "";
    if (!Number.isFinite(price) || price < 0 || price > 1000000000 || !["NGN","USD","GBP","EUR"].includes(currency) || instructions.length < 10) {
      return json({ error: "Enter a valid price, currency and official payment instructions." }, 400);
    }
    expectedStatus = "approved";
    patch = { ...patch, status: "awaiting_payment", quoted_price: price, currency, payment_instructions: instructions, manager_note: note };
  } else if (action === "verify_payment") {
    expectedStatus = "awaiting_payment";
    patch = { ...patch, status: "paid", payment_reference: typeof body.payment_reference === "string" ? body.payment_reference.trim().slice(0,160) : null, payment_verified_at: new Date().toISOString(), manager_note: note };
  } else if (action === "publish") {
    expectedStatus = "paid";
    patch = { ...patch, status: "published", published_at: new Date().toISOString(), manager_note: note };
  } else if (action === "schedule") {
    const start = typeof body.scheduled_start === "string" ? body.scheduled_start : "";
    const end = typeof body.scheduled_end === "string" ? body.scheduled_end : "";
    if (!start || !end || !Number.isFinite(Date.parse(start)) || !Number.isFinite(Date.parse(end)) || Date.parse(end) <= Date.parse(start)) {
      return json({ error: "Enter a valid campaign start and end time." }, 400);
    }
    expectedStatus = "paid";
    patch = { ...patch, status: "scheduled", scheduled_start: new Date(start).toISOString(), scheduled_end: new Date(end).toISOString(), manager_note: note };
  } else if (action === "pause") {
    expectedStatus = "published";
    patch = { ...patch, status: "paused", manager_note: note };
  } else if (action === "complete") {
    expectedStatus = ["published", "paused"];
    patch = { ...patch, status: "completed", manager_note: note };
  } else {
    return json({ error: "Unknown manager action." }, 400);
  }

  let query = admin.from("advertiser_submissions").update(patch).eq("id", id);
  if (Array.isArray(expectedStatus)) query = query.in("status", expectedStatus);
  else query = query.eq("status", expectedStatus);
  const { data, error } = await query.select("id,status,quoted_price,currency,payment_verified_at,published_at,scheduled_start,scheduled_end").maybeSingle();
  if (error) return json({ error: "The campaign update could not be saved." }, 500);
  if (!data) return json({ error: "The campaign is not in the required stage for this action." }, 409);
  return json({ ok: true, campaign: data });
});
