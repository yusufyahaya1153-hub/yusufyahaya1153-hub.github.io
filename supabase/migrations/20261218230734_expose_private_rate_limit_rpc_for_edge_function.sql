-- Expose only a service-role-only rate-limit RPC for the public Edge Function.
-- The backing rate-limit table remains in the private schema.
create or replace function public.consume_advertiser_rate_limit(
  p_fingerprint text,
  p_limit integer default 3,
  p_window_seconds integer default 3600
)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  v_window_start timestamptz;
  v_count integer;
begin
  if current_setting('request.jwt.claim.role', true) is distinct from 'service_role' then
    raise exception 'not_allowed';
  end if;
  if p_fingerprint !~ '^[0-9a-f]{64}$'
     or p_limit < 1 or p_limit > 20
     or p_window_seconds < 60 or p_window_seconds > 86400 then
    raise exception 'invalid_rate_limit_parameters';
  end if;
  v_window_start := to_timestamp(
    floor(extract(epoch from clock_timestamp()) / p_window_seconds) * p_window_seconds
  );
  insert into private.advertiser_rate_limits (fingerprint, window_start, request_count)
  values (p_fingerprint, v_window_start, 1)
  on conflict (fingerprint, window_start)
  do update set request_count = private.advertiser_rate_limits.request_count + 1
  returning request_count into v_count;
  return v_count <= p_limit;
end;
$$;
revoke all on function public.consume_advertiser_rate_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.consume_advertiser_rate_limit(text, integer, integer) to service_role;
