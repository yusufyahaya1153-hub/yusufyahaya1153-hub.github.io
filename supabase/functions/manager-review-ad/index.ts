import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.0";

const ALLOWED_ORIGIN = "https://yusufyahaya1153-hub.github.io";
const corsHeaders = {
  "Access-Control-Allow-Origin": ALLOWED_ORIGIN,
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
};
const json = (body: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });

Deno.serve(async (req: Request) => {
  if (req.headers.get("origin") && req.headers.get("origin") !== ALLOWED_ORIGIN) return json({ error: "Origin not allowed." }, 403);
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);

  const authorization = req.headers.get("Authorization") || "";
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  if (!token) return json({ error: "Administrator sign-in required." }, 401);

  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anonKey || !serviceKey) return json({ error: "Server configuration is incomplete. Contact the site administrator." }, 500);

  const userClient = createClient(url, anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: { user }, error: authError } = await userClient.auth.getUser(token);
  if (authError || !user) return json({ error: "Your session is invalid or expired. Sign in again." }, 401);

  const { data: profile, error: profileError } = await userClient.from("profiles").select("role").eq("id", user.id).maybeSingle();
  if (profileError) return json({ error: "Could not verify administrator permissions." }, 403);
  if (profile?.role !== "admin") return json({ error: "Administrator access required." }, 403);

  let body: { ad_id?: unknown; decision?: unknown };
  try {
    const raw = await req.text();
    if (raw.length > 8000) return json({ error: "Request is too large." }, 413);
    body = JSON.parse(raw);
  } catch {
    return json({ error: "Invalid JSON request." }, 400);
  }
  const adId = typeof body.ad_id === "string" ? body.ad_id : "";
  const decision = body.decision;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(adId)) return json({ error: "A valid advertisement ID is required." }, 400);
  if (decision !== "approved" && decision !== "rejected") return json({ error: "Decision must be approved or rejected." }, 400);

  const adminClient = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const update = await adminClient.from("ads").update({ status: decision })
    .eq("id", adId).eq("status", "pending").neq("user_id", user.id)
    .select("id,status").maybeSingle();
  if (update.error) return json({ error: "The review could not be saved. Please try again." }, 500);
  if (!update.data) return json({ error: "This advertisement is no longer pending or cannot be reviewed by its owner." }, 409);
  return json({ ok: true, advertisement: update.data });
});