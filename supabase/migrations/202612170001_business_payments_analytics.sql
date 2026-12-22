-- YUSUF83 Ads: business accounts, manager moderation, Paystack payments and privacy-conscious analytics.
-- Apply after the original supabase/schema.sql. Payment verification must only be called by a trusted server/webhook.

alter table public.profiles
  add column if not exists account_type text not null default 'individual',
  add column if not exists business_name text,
  add column if not exists business_website text,
  add column if not exists phone_country_code text,
  add column if not exists phone_e164 text;

alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check check (role in ('user','manager','admin'));
alter table public.profiles drop constraint if exists profiles_account_type_check;
alter table public.profiles add constraint profiles_account_type_check check (account_type in ('individual','business'));

-- Users may edit their own profile fields, but can never grant themselves a privileged role.
drop policy if exists "Members update own profile" on public.profiles;
create policy "Members update own nonprivileged profile fields" on public.profiles
for update to authenticated
using (id = (select auth.uid()))
with check (id = (select auth.uid()) and role = (select p.role from public.profiles p where p.id = (select auth.uid())));

create or replace function public.is_manager_or_admin()
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and role in ('manager','admin')
  );
$$;

-- Payment state is deliberately separate from moderation state.
alter table public.ads
  add column if not exists payment_status text not null default 'unpaid',
  add column if not exists reviewed_by uuid references auth.users(id),
  add column if not exists reviewed_at timestamptz,
  add column if not exists rejection_reason text;

alter table public.ads drop constraint if exists ads_payment_status_check;
alter table public.ads add constraint ads_payment_status_check
  check (payment_status in ('unpaid','pending','paid','failed','refunded'));

create table if not exists public.ad_payments (
  id uuid primary key default gen_random_uuid(),
  ad_id uuid not null references public.ads(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null default 'paystack' check (provider = 'paystack'),
  reference text not null unique,
  amount_kobo bigint not null check (amount_kobo > 0),
  currency text not null default 'NGN' check (currency = 'NGN'),
  status text not null default 'pending' check (status in ('pending','success','failed','refunded')),
  paystack_transaction_id text,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists ad_payments_ad_created_idx on public.ad_payments(ad_id,created_at desc);
create index if not exists ad_payments_user_created_idx on public.ad_payments(user_id,created_at desc);

create table if not exists public.ad_views (
  id bigint generated always as identity primary key,
  ad_id uuid not null references public.ads(id) on delete cascade,
  viewer_session uuid not null,
  viewed_at timestamptz not null default now(),
  referrer_host text,
  unique(ad_id,viewer_session)
);
create index if not exists ad_views_ad_viewed_idx on public.ad_views(ad_id,viewed_at desc);

alter table public.ad_payments enable row level security;
alter table public.ad_views enable row level security;

drop policy if exists "Approved ads public and owners see own" on public.ads;
create policy "Published paid ads public and owners see own" on public.ads
for select to anon,authenticated
using (
  (status = 'approved' and payment_status = 'paid')
  or user_id = (select auth.uid())
  or public.is_manager_or_admin()
);

drop policy if exists "Admins manage all ads" on public.ads;
create policy "Admins manage all ads" on public.ads
for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy "Ad owners read own payments" on public.ad_payments
for select to authenticated using (user_id = (select auth.uid()) or public.is_admin());
create policy "Managers read payments" on public.ad_payments
for select to authenticated using (public.is_manager_or_admin());

create policy "Managers read ad analytics" on public.ad_views
for select to authenticated using (public.is_manager_or_admin());

-- Managers can approve/reject ads, but cannot review their own advertisements.
create or replace function public.manager_review_ad(
  p_ad_id uuid,
  p_decision text,
  p_rejection_reason text default null
)
returns public.ads
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ad public.ads;
begin
  if not public.is_manager_or_admin() then
    raise exception 'Manager or admin access required';
  end if;
  if p_decision not in ('approved','rejected') then
    raise exception 'Decision must be approved or rejected';
  end if;

  select * into v_ad from public.ads where id = p_ad_id for update;
  if not found then raise exception 'Advertisement not found'; end if;
  if v_ad.user_id = (select auth.uid()) then
    raise exception 'You cannot review your own advertisement';
  end if;
  if v_ad.status not in ('pending','approved') then
    raise exception 'This advertisement cannot be reviewed in its current state';
  end if;

  update public.ads
  set status = p_decision,
      payment_status = case when p_decision = 'rejected' then 'unpaid' else 'unpaid' end,
      reviewed_by = (select auth.uid()),
      reviewed_at = now(),
      rejection_reason = case when p_decision = 'rejected' then nullif(trim(p_rejection_reason),'') else null end,
      updated_at = now()
  where id = p_ad_id
  returning * into v_ad;
  return v_ad;
end;
$$;

-- This function is reserved for the trusted Paystack webhook Edge Function.
-- It is not executable by anon/authenticated clients.
create or replace function public.confirm_paystack_payment(
  p_reference text,
  p_transaction_id text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_payment public.ad_payments;
begin
  select * into v_payment from public.ad_payments
  where reference = p_reference for update;
  if not found then raise exception 'Payment reference not found'; end if;
  if v_payment.status = 'success' then return v_payment.ad_id; end if;

  update public.ad_payments
  set status='success', paystack_transaction_id=p_transaction_id,
      paid_at=coalesce(paid_at,now()), updated_at=now()
  where id=v_payment.id;

  update public.ads
  set payment_status='paid', status='approved', updated_at=now()
  where id=v_payment.ad_id and status='approved';

  return v_payment.ad_id;
end;
$$;
revoke all on function public.confirm_paystack_payment(text,text) from public, anon, authenticated;
grant execute on function public.confirm_paystack_payment(text,text) to service_role;

-- A viewer session UUID is generated by the browser; no IP address or personal identity is stored.
create or replace function public.record_ad_view(p_ad_id uuid, p_viewer_session uuid, p_referrer_host text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_viewer_session is null then raise exception 'Viewer session is required'; end if;
  if not exists(select 1 from public.ads where id=p_ad_id and status='approved' and payment_status='paid') then
    return;
  end if;
  insert into public.ad_views(ad_id,viewer_session,referrer_host)
  values(p_ad_id,p_viewer_session,left(p_referrer_host,120))
  on conflict(ad_id,viewer_session) do nothing;
end;
$$;
revoke all on function public.record_ad_view(uuid,uuid,text) from public;
grant execute on function public.record_ad_view(uuid,uuid,text) to anon, authenticated;

create or replace function public.manager_dashboard_stats()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare v_result jsonb;
begin
  if not public.is_manager_or_admin() then raise exception 'Manager or admin access required'; end if;
  select jsonb_build_object(
    'pending_ads',(select count(*) from public.ads where status='pending'),
    'approved_awaiting_payment',(select count(*) from public.ads where status='approved' and payment_status<>'paid'),
    'published_ads',(select count(*) from public.ads where status='approved' and payment_status='paid'),
    'paid_payments',(select count(*) from public.ad_payments where status='success'),
    'gross_revenue_kobo',(select coalesce(sum(amount_kobo),0) from public.ad_payments where status='success'),
    'total_ad_views',(select count(*) from public.ad_views),
    'views_last_30_days',(select count(*) from public.ad_views where viewed_at >= now()-interval '30 days')
  ) into v_result;
  return v_result;
end;
$$;
revoke all on function public.manager_dashboard_stats() from public, anon;
grant execute on function public.manager_dashboard_stats() to authenticated;

-- Admin-only role assignment; never expose role changes through public registration metadata.
create or replace function public.admin_set_member_role(p_user_id uuid,p_role text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then raise exception 'Admin access required'; end if;
  if p_role not in ('user','manager','admin') then raise exception 'Invalid role'; end if;
  update public.profiles set role=p_role,updated_at=now() where id=p_user_id;
  if not found then raise exception 'Profile not found'; end if;
end;
$$;
revoke all on function public.admin_set_member_role(uuid,text) from public, anon;
grant execute on function public.admin_set_member_role(uuid,text) to authenticated;

-- Existing ads remain unpublished until their payment is verified through Paystack.
