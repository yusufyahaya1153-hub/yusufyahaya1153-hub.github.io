import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.0";

const ALLOWED_ORIGIN = "https://yusufyahaya1153-hub.github.io";
const corsHeaders = {
  "Access-Control-Allow-Origin": ALLOWED_ORIGIN,
  "Access-Control-Allow-Headers": "authorization, content-type, apikey, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
};
const json = (body: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });

function clean(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}
function optionalUrl(value: unknown, httpsOnly = false): string | null {
  const raw = clean(value, 1000);
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (httpsOnly ? parsed.protocol !== "https:" : !["https:", "http:"].includes(parsed.protocol)) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}
async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function randomToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin");
  if (origin !== ALLOWED_ORIGIN) return json({ error: "Origin not allowed." }, 403);
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceKey) {
    return json({ error: "Campaign submission is being securely configured. Please try again later." }, 503);
  }

  let body: Record<string, unknown>;
  try {
    const raw = await req.text();
    if (raw.length > 12000) return json({ error: "Request is too large." }, 413);
    body = JSON.parse(raw);
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("invalid");
  } catch {
    return json({ error: "Invalid form submission." }, 400);
  }

  // Lightweight anti-spam protection: hidden honeypot plus server-side IP rate limiting.
  // The frontend should include an off-screen, non-user-facing company_website_confirm field.
  if (clean(body.company_website_confirm, 200)) {
    return json({ error: "Invalid campaign request." }, 400);
  }

  const ip = req.headers.get("cf-connecting-ip") ||
    req.headers.get("x-real-ip") ||
    (req.headers.get("x-forwarded-for") || "").split(",")[0].trim();
  if (!ip) return json({ error: "Unable to verify this request. Please retry from your browser." }, 400);

  const businessName = clean(body.business_name, 120);
  const contactPerson = clean(body.contact_person, 120);
  const country = clean(body.country, 80);
  const phone = clean(body.phone_whatsapp, 32);
  const adType = clean(body.ad_type, 40);
  const duration = clean(body.duration, 20);
  const budget = clean(body.budget, 80);
  const campaignDetails = clean(body.campaign_details, 3000);
  const websiteUrl = optionalUrl(body.website_url);
  const bannerImageUrl = optionalUrl(body.banner_image_url, true);
  const destinationUrl = optionalUrl(body.destination_url);

  if (businessName.length < 2 || contactPerson.length < 2 || country.length < 2 ||
      !/^\+?[0-9() .-]{7,32}$/.test(phone) ||
      !["standard_banner", "featured_banner", "sponsored_article", "custom_campaign"].includes(adType) ||
      !["7_days", "14_days", "30_days", "custom"].includes(duration) ||
      budget.length < 2 || campaignDetails.length < 20) {
    return json({ error: "Please complete all required fields with valid information." }, 400);
  }
  if ((clean(body.website_url, 500) && !websiteUrl) ||
      (clean(body.banner_image_url, 1000) && !bannerImageUrl) ||
      (clean(body.destination_url, 500) && !destinationUrl)) {
    return json({ error: "Please use valid website links. Banner image links must use HTTPS." }, 400);
  }

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const fingerprint = await sha256(`${ip}:${serviceKey}`);
  const { data: allowed, error: rateError } = await admin.rpc("consume_advertiser_rate_limit", {
    p_fingerprint: fingerprint,
    p_limit: 3,
    p_window_seconds: 3600,
  });
  if (rateError) {
    console.error("rate limit check failed");
    return json({ error: "Submission protection is temporarily unavailable. Please retry later." }, 503);
  }
  if (allowed !== true) return json({ error: "Too many campaign requests from this connection. Please try again later." }, 429);

  const trackingCode = randomToken();
  const trackingHash = await sha256(trackingCode);
  const { data, error } = await admin.from("advertiser_submissions").insert({
    tracking_token_hash: trackingHash,
    business_name: businessName,
    contact_person: contactPerson,
    country,
    phone_whatsapp: phone,
    ad_type: adType,
    duration,
    budget,
    website_url: websiteUrl,
    banner_image_url: bannerImageUrl,
    destination_url: destinationUrl,
    campaign_details: campaignDetails,
    status: "pending",
  }).select("id, created_at").single();

  if (error || !data) {
    console.error("advertiser submission insert failed");
    return json({ error: "We could not save your campaign request. Please try again." }, 500);
  }
  return json({
    ok: true,
    reference: data.id,
    tracking_code: trackingCode,
    status: "pending",
    message: "Your campaign request has been received for review. Save your tracking code to check its status.",
  }, 201);
});
