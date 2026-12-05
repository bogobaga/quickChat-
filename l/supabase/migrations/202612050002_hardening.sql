-- Follow-up hardening. Run after 202612050001_initial.sql.
create index if not exists enquiries_created_at_idx on public.enquiries (created_at desc);
create index if not exists services_sort_idx on public.services (sort_order);

-- Same rate limiter as before, but also prunes stale rows so the table cannot grow forever.
create or replace function public.consume_enquiry_rate_limit(p_ip_hash text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare current_row public.enquiry_rate_limits%rowtype;
begin
  delete from public.enquiry_rate_limits where window_start < now() - interval '1 day';
  insert into public.enquiry_rate_limits (ip_hash, window_start, request_count)
  values (p_ip_hash, now(), 1) on conflict (ip_hash) do nothing;
  select * into current_row from public.enquiry_rate_limits where ip_hash = p_ip_hash for update;
  if current_row.window_start < now() - interval '1 hour' then
    update public.enquiry_rate_limits set window_start = now(), request_count = 1 where ip_hash = p_ip_hash;
    return true;
  end if;
  if current_row.request_count >= 5 then return false; end if;
  update public.enquiry_rate_limits set request_count = request_count + 1 where ip_hash = p_ip_hash;
  return true;
end;
$$;
revoke all on function public.consume_enquiry_rate_limit(text) from public, anon, authenticated;
grant execute on function public.consume_enquiry_rate_limit(text) to service_role;
