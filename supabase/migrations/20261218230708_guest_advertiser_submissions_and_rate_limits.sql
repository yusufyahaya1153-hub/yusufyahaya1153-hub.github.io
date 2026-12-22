-- Guest advertiser submissions: production schema and access controls.
-- Applied to Supabase project yibyxhikvmiqlshrlhfz.
create table if not exists public.advertiser_submissions (
  id uuid primary key default gen_random_uuid(),
  tracking_token_hash text not null unique check (tracking_token_hash ~ '^[0-9a-f]{64}$'),
  business_name text not null check (char_length(business_name) between 2 and 120),
  contact_person text not null check (char_length(contact_person) between 2 and 120),
  country text not null check (char_length(country) between 2 and 80),
  phone_whatsapp text not null check (char_length(phone_whatsapp) between 7 and 32),
  ad_type text not null check (ad_type in ('standard_banner','featured_banner','sponsored_article','custom_campaign')),
  duration text not null check (duration in ('7_days','14_days','30_days','custom')),
  budget text not null check (char_length(budget) between 2 and 80),
  website_url text check (website_url is null or char_length(website_url) <= 500),
  banner_image_url text check (banner_image_url is null or char_length(banner_image_url) <= 1000),
  destination_url text check (destination_url is null or char_length(destination_url) <= 500),
  campaign_details text not null check (char_length(campaign_details) between 20 and 3000),
  status text not null default 'pending' check (status in ('pending','approved','rejected','changes_requested','awaiting_payment','paid','scheduled','published','paused','completed')),
  manager_note text check (manager_note is null or char_length(manager_note) <= 2000),
  quoted_price numeric(12,2) check (quoted_price is null or quoted_price >= 0),
  currency text not null default 'NGN' check (currency in ('NGN','USD','GBP','EUR')),
  payment_instructions text check (payment_instructions is null or char_length(payment_instructions) <= 3000),
  payment_reference text check (payment_reference is null or char_length(payment_reference) <= 160),
  payment_verified_at timestamptz,
  scheduled_start timestamptz,
  scheduled_end timestamptz,
  published_at timestamptz,
  impressions bigint not null default 0 check (impressions >= 0),
  clicks bigint not null default 0 check (clicks >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (scheduled_end is null or scheduled_start is null or scheduled_end > scheduled_start),
  check (status <> 'paid' or payment_verified_at is not null),
  check (status not in ('published','scheduled') or payment_verified_at is not null)
);
create index if not exists advertiser_submissions_status_created_idx on public.advertiser_submissions (status, created_at desc);
create index if not exists advertiser_submissions_published_idx on public.advertiser_submissions (published_at desc) where status = 'published';

create table if not exists public.advertiser_campaign_events (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null references public.advertiser_submissions(id) on delete cascade,
  event_type text not null check (event_type in ('impression','click')),
  created_at timestamptz not null default now()
);
create index if not exists advertiser_campaign_events_submission_type_created_idx on public.advertiser_campaign_events (submission_id, event_type, created_at desc);

alter table public.advertiser_submissions enable row level security;
alter table public.advertiser_campaign_events enable row level security;
revoke all on table public.advertiser_submissions from anon, authenticated;
revoke all on table public.advertiser_campaign_events from anon, authenticated;
grant select, update on table public.advertiser_submissions to authenticated;
grant select on table public.advertiser_campaign_events to authenticated;

create policy "Admins read advertiser submissions" on public.advertiser_submissions for select to authenticated using ((select public.is_admin()));
create policy "Admins update advertiser submissions" on public.advertiser_submissions for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "Admins read campaign events" on public.advertiser_campaign_events for select to authenticated using ((select public.is_admin()));

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to service_role;
create table if not exists private.advertiser_rate_limits (
  fingerprint text not null check (fingerprint ~ '^[0-9a-f]{64}$'),
  window_start timestamptz not null,
  request_count integer not null default 0 check (request_count >= 0),
  primary key (fingerprint, window_start)
);
revoke all on table private.advertiser_rate_limits from public, anon, authenticated;
grant select, insert, update on table private.advertiser_rate_limits to service_role;

create or replace function private.consume_advertiser_rate_limit(
  p_fingerprint text, p_limit integer default 3, p_window_seconds integer default 3600
) returns boolean language plpgsql set search_path = '' as $$
declare v_window_start timestamptz; v_count integer;
begin
  if current_setting('request.jwt.claim.role', true) is distinct from 'service_role' then raise exception 'not_allowed'; end if;
  if p_fingerprint !~ '^[0-9a-f]{64}$' or p_limit < 1 or p_limit > 20 or p_window_seconds < 60 or p_window_seconds > 86400 then
    raise exception 'invalid_rate_limit_parameters';
  end if;
  v_window_start := to_timestamp(floor(extract(epoch from clock_timestamp()) / p_window_seconds) * p_window_seconds);
  insert into private.advertiser_rate_limits (fingerprint, window_start, request_count)
  values (p_fingerprint, v_window_start, 1)
  on conflict (fingerprint, window_start) do update
    set request_count = private.advertiser_rate_limits.request_count + 1
  returning request_count into v_count;
  return v_count <= p_limit;
end; $$;
revoke all on function private.consume_advertiser_rate_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function private.consume_advertiser_rate_limit(text, integer, integer) to service_role;
