-- Registration metadata for individual and business advertiser accounts.
-- Apply after 202612170001_business_payments_analytics.sql in Supabase SQL Editor.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_type text;
begin
  v_type := case when new.raw_user_meta_data ->> 'account_type' = 'business' then 'business' else 'individual' end;
  insert into public.profiles (id, display_name, phone, phone_country_code, phone_e164, account_type, business_name)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data ->> 'display_name',''), nullif(new.phone,''), 'New member'),
    new.phone,
    nullif(new.raw_user_meta_data ->> 'phone_country_code',''),
    new.phone,
    v_type,
    case when v_type='business' then nullif(trim(new.raw_user_meta_data ->> 'business_name'),'') else null end
  )
  on conflict (id) do update set
    phone=coalesce(excluded.phone,public.profiles.phone),
    phone_e164=coalesce(excluded.phone_e164,public.profiles.phone_e164),
    phone_country_code=coalesce(excluded.phone_country_code,public.profiles.phone_country_code),
    account_type=excluded.account_type,
    business_name=coalesce(excluded.business_name,public.profiles.business_name);
  return new;
end;
$$;
