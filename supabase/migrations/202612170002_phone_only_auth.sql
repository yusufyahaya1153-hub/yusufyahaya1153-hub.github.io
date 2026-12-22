-- Temporary phone-only password authentication support.
-- Phone sign-in is configured in Supabase Auth settings; no email field is used by the app.
-- Keep phone numbers in international E.164 format (for example, +2348012345678).

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name, phone)
  values (
    new.id,
    coalesce(
      new.raw_user_meta_data ->> 'display_name',
      nullif(new.phone, ''),
      'New member'
    ),
    new.phone
  )
  on conflict (id) do update
    set phone = coalesce(excluded.phone, public.profiles.phone);
  return new;
end;
$$;
