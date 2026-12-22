import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.0";
const ALLOWED_ORIGIN = "https://yusufyahaya1153-hub.github.io";
const corsHeaders = {
  "Access-Control-Allow-Origin": ALLOWED_ORIGIN,
  "Access-Control-Allow-Headers": "content-type, apikey, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
};
const json = (body: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
Deno.serve(async (req: Request) => {
  if (req.headers.get("origin") !== ALLOWED_ORIGIN) return json({ error: "Origin not allowed." }, 403);
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);
  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceKey) return json({ error: "Status lookup is temporarily unavailable." }, 503);
  let body: Record<string, unknown>;
  try {
    const raw = await req.text();
    if (raw.length > 3000) return json({ error: "Request is too large." }, 413);
    body = JSON.parse(raw);
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("invalid");
  } catch { return json({ error: "Enter your campaign tracking code." }, 400); }
  const trackingCode = typeof body.tracking_code === "string" ? body.tracking_code.trim().toLowerCase() : "";
  if (!/^[0-9a-f]{64}$/.test(trackingCode)) return json({ error: "That tracking code is not valid." }, 400);
  const ip = req.headers.get("cf-connecting-ip") || req.headers.get("x-real-ip") ||
    (req.headers.get("x-forwarded-for") || "").split(",")[0].trim();
  if (!ip) return json({ error: "Unable to verify this request. Please retry." }, 400);
  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const fingerprint = await sha256(`status:${ip}:${serviceKey}`);
  const { data: allowed, error: rateError } = await admin.rpc("consume_advertiser_rate_limit", {
    p_fingerprint: fingerprint, p_limit: 15, p_window_seconds: 3600,
  });
  if (rateError) return json({ error: "Status lookup protection is temporarily unavailable." }, 503);
  if (allowed !== true) return json({ error: "Too many status checks. Please try again later." }, 429);
  const tokenHash = await sha256(trackingCode);
  const { data, error } = await admin.from("advertiser_submissions")
    .select("id,status,manager_note,quoted_price,currency,payment_instructions,scheduled_start,scheduled_end,published_at,impressions,clicks,created_at,updated_at")
    .eq("tracking_token_hash", tokenHash).maybeSingle();
  if (error) return json({ error: "Could not retrieve campaign status." }, 500);
  if (!data) return json({ error: "No campaign was found for that tracking code." }, 404);
  return json({
    ok: true,
    campaign: {
      reference: data.id.slice(0, 8).toUpperCase(),
      status: data.status,
      manager_note: data.manager_note,
      quoted_price: data.quoted_price,
      currency: data.currency,
      payment_instructions: data.payment_instructions,
      scheduled_start: data.scheduled_start,
      scheduled_end: data.scheduled_end,
      published_at: data.published_at,
      impressions: data.impressions,
      clicks: data.clicks,
      submitted_at: data.created_at,
      updated_at: data.updated_at,
    },
  });
});
