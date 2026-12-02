-- ==============================================================================
-- INTERIOR DESIGNERS DATABASE — SUPABASE SQL SCHEMA (OPEN TEAM ACCESS)
-- Run this entire script in Supabase Dashboard -> SQL Editor -> New Query -> Run
-- ==============================================================================

create extension if not exists pgcrypto;

-- 1. Interior Designers Directory Table
create table if not exists public.interior_designers (
    id uuid primary key default gen_random_uuid(),
    person_name text not null,
    firm_name text not null,
    area text not null,
    east_west text not null default ''
        check (east_west in ('', 'East', 'West')),
    region text not null default '',
    mobile_no text not null default '',
    address text not null default '',
    remarks text not null default '',
    sales_person text not null default '',
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

-- Safe migration if upgrading from an earlier schema version
alter table public.interior_designers add column if not exists region text not null default '';

create index if not exists idx_interior_designers_area
    on public.interior_designers (area);

create index if not exists idx_interior_designers_region
    on public.interior_designers (region);

create index if not exists idx_interior_designers_east_west
    on public.interior_designers (east_west);

create index if not exists idx_interior_designers_firm
    on public.interior_designers (firm_name);

create index if not exists idx_interior_designers_person
    on public.interior_designers (person_name);

create index if not exists idx_interior_designers_mobile
    on public.interior_designers (mobile_no);

create index if not exists idx_interior_designers_created
    on public.interior_designers (created_at desc);

-- Auto-update updated_at timestamp whenever an entry is edited
create or replace function public.set_interior_designers_updated_at()
returns trigger
language plpgsql
as $$
begin
    new.updated_at = now();
    return new;
end;
$$;

drop trigger if exists trg_interior_designers_updated_at on public.interior_designers;
create trigger trg_interior_designers_updated_at
before update on public.interior_designers
for each row
execute function public.set_interior_designers_updated_at();

-- 2. Sales Team People Table (Managed in Settings tab)
create table if not exists public.designer_sales_team (
    id uuid primary key default gen_random_uuid(),
    name text not null,
    role text not null default 'Sales Executive',
    phone text not null default '',
    created_at timestamptz not null default now()
);

create index if not exists idx_designer_sales_team_name
    on public.designer_sales_team (name);

-- 3. Row-Level Security (Open link access for anon key usage)
alter table public.interior_designers enable row level security;
alter table public.designer_sales_team enable row level security;

drop policy if exists "Allow open read interior_designers" on public.interior_designers;
create policy "Allow open read interior_designers"
on public.interior_designers for select
to anon, authenticated
using (true);

drop policy if exists "Allow open insert interior_designers" on public.interior_designers;
create policy "Allow open insert interior_designers"
on public.interior_designers for insert
to anon, authenticated
with check (true);

drop policy if exists "Allow open update interior_designers" on public.interior_designers;
create policy "Allow open update interior_designers"
on public.interior_designers for update
to anon, authenticated
using (true)
with check (true);

drop policy if exists "Allow open delete interior_designers" on public.interior_designers;
create policy "Allow open delete interior_designers"
on public.interior_designers for delete
to anon, authenticated
using (true);

drop policy if exists "Allow open read designer_sales_team" on public.designer_sales_team;
create policy "Allow open read designer_sales_team"
on public.designer_sales_team for select
to anon, authenticated
using (true);

drop policy if exists "Allow open insert designer_sales_team" on public.designer_sales_team;
create policy "Allow open insert designer_sales_team"
on public.designer_sales_team for insert
to anon, authenticated
with check (true);

drop policy if exists "Allow open update designer_sales_team" on public.designer_sales_team;
create policy "Allow open update designer_sales_team"
on public.designer_sales_team for update
to anon, authenticated
using (true)
with check (true);

drop policy if exists "Allow open delete designer_sales_team" on public.designer_sales_team;
create policy "Allow open delete designer_sales_team"
on public.designer_sales_team for delete
to anon, authenticated
using (true);

-- 4. Explicit Table Permissions (Required for Publishable / Anon API Keys)
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on table public.interior_designers to anon, authenticated;
grant select, insert, update, delete on table public.designer_sales_team to anon, authenticated;

notify pgrst, 'reload schema';
