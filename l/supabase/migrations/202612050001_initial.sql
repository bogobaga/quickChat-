-- GreenLine demo schema. Public visitors can submit through the Edge Function only.
create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'admin' check (role in ('admin')),
  created_at timestamptz not null default now()
);

create table if not exists public.enquiries (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 100),
  email text not null check (char_length(email) <= 254 and email ~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
  phone text not null check (char_length(phone) between 7 and 30),
  service text not null check (char_length(service) between 2 and 100),
  message text not null check (char_length(message) between 10 and 2000),
  status text not null default 'pending' check (status in ('pending','contacted','completed')),
  created_at timestamptz not null default now()
);

create table if not exists public.services (
  id uuid primary key default gen_random_uuid(),
  title text not null unique check (char_length(title) between 2 and 100),
  description text not null check (char_length(description) between 5 and 500),
  sort_order integer not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.enquiry_rate_limits (
  ip_hash text primary key,
  window_start timestamptz not null,
  request_count integer not null default 1 check (request_count > 0)
);
alter table public.enquiry_rate_limits enable row level security;

create or replace function public.consume_enquiry_rate_limit(p_ip_hash text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare current_row public.enquiry_rate_limits%rowtype;
begin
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

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'admin');
$$;
revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to anon, authenticated;

alter table public.profiles enable row level security;
alter table public.enquiries enable row level security;
alter table public.services enable row level security;

drop policy if exists "Admins read own admin profile" on public.profiles;
create policy "Admins read own admin profile" on public.profiles for select to authenticated using (id = (select auth.uid()) and role = 'admin');
drop policy if exists "Admins read enquiries" on public.enquiries;
create policy "Admins read enquiries" on public.enquiries for select to authenticated using ((select public.is_admin()));
drop policy if exists "Admins update enquiries" on public.enquiries;
create policy "Admins update enquiries" on public.enquiries for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
drop policy if exists "Admins delete enquiries" on public.enquiries;
create policy "Admins delete enquiries" on public.enquiries for delete to authenticated using ((select public.is_admin()));
drop policy if exists "Anyone reads active services" on public.services;
create policy "Anyone reads active services" on public.services for select to anon, authenticated using (active or (select public.is_admin()));
drop policy if exists "Admins update services" on public.services;
create policy "Admins update services" on public.services for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
drop policy if exists "Admins insert services" on public.services;
create policy "Admins insert services" on public.services for insert to authenticated with check ((select public.is_admin()));
drop policy if exists "Admins delete services" on public.services;
create policy "Admins delete services" on public.services for delete to authenticated using ((select public.is_admin()));

revoke all on public.profiles, public.enquiries, public.services, public.enquiry_rate_limits from anon, authenticated;
grant usage on schema public to anon, authenticated;
grant select on public.profiles to authenticated;
grant select, update, delete on public.enquiries to authenticated;
grant select on public.services to anon, authenticated;
grant insert, update, delete on public.services to authenticated;
-- Edge Function runs with the service role and inserts enquiries after validation.
grant all on public.enquiries, public.enquiry_rate_limits to service_role;

insert into public.services (title,description,sort_order) values
 ('General plumbing','From dripping taps to pipework upgrades, reliable help for everyday plumbing.',1),
 ('Boiler installation','Thoughtful boiler replacements and installations, tailored to your home.',2),
 ('Boiler repairs','Careful fault finding and repairs to help restore warmth and hot water.',3),
 ('Central heating','Heating system maintenance, improvements and new installations.',4),
 ('Radiator installation & repairs','Radiator installation, balancing and repairs for cosy, even heat.',5),
 ('Emergency plumbing','Urgent plumbing support. Call to check availability in your area.',6),
 ('Commercial plumbing','Practical plumbing support for workplaces and commercial properties.',7)
on conflict (title) do nothing;

-- No profile rows are created by public signup. Insert one manually for each approved admin:
-- insert into public.profiles (id, role) values ('AUTH_USER_UUID_HERE', 'admin');
