-- Zimurgo Cashflow web app: schema, accessi e tempo reale
create table if not exists public.members (
  email text primary key,
  name text,
  created_at timestamptz not null default now()
);

create or replace function public.is_member() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.members m where lower(m.email) = lower(coalesce(auth.jwt() ->> 'email', '')))
$$;
revoke all on function public.is_member() from public, anon;
grant execute on function public.is_member() to authenticated;

create table if not exists public.settings (
  id int primary key default 1 check (id = 1),
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by text
);
create table if not exists public.accounts (
  id uuid primary key default gen_random_uuid(),
  name text not null, balance numeric(12,2) not null default 0, updated_on date, notes text,
  sort int not null default 0, updated_at timestamptz not null default now(), updated_by text
);
create table if not exists public.invoices (
  id uuid primary key default gen_random_uuid(),
  supplier text not null, inv_date date, number text, doc_type text not null default 'Fattura',
  amount numeric(12,2) not null, status text not null default 'da_pagare' check (status in ('da_pagare','pagata')),
  due date, category text, notes text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), updated_by text
);
create table if not exists public.fixed_costs (
  id uuid primary key default gen_random_uuid(),
  name text not null, category text, monthly numeric(12,2), annual numeric(12,2),
  day int check (day between 1 and 31), active boolean not null default true, notes text,
  updated_at timestamptz not null default now(), updated_by text
);
create table if not exists public.scheduled_payments (
  id uuid primary key default gen_random_uuid(),
  description text not null, due date not null, amount numeric(12,2) not null,
  paid boolean not null default false, notes text,
  updated_at timestamptz not null default now(), updated_by text
);
create table if not exists public.income_overrides (
  day date primary key, amount numeric(12,2) not null, note text,
  updated_at timestamptz not null default now(), updated_by text
);
create table if not exists public.withdrawals (
  id uuid primary key default gen_random_uuid(),
  day date not null, partner text not null, amount numeric(12,2) not null, notes text,
  updated_at timestamptz not null default now(), updated_by text
);
create table if not exists public.import_registry (
  id uuid primary key default gen_random_uuid(),
  supplier text, inv_date date, number text, amount numeric(12,2), origin text,
  created_at timestamptz not null default now(), created_by text
);

create or replace function public.touch() returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  new.updated_by := coalesce(auth.jwt() ->> 'email', new.updated_by);
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['settings','accounts','invoices','fixed_costs','scheduled_payments','income_overrides','withdrawals'] loop
    execute format('drop trigger if exists trg_touch on public.%I', t);
    execute format('create trigger trg_touch before insert or update on public.%I for each row execute function public.touch()', t);
  end loop;
  foreach t in array array['members','settings','accounts','invoices','fixed_costs','scheduled_payments','income_overrides','withdrawals','import_registry'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists members_all on public.%I', t);
    execute format('create policy members_all on public.%I for all to authenticated using (public.is_member()) with check (public.is_member())', t);
  end loop;
end $$;

-- tempo reale: chi è collegato vede subito le modifiche degli altri
do $$
declare t text;
begin
  foreach t in array array['settings','accounts','invoices','fixed_costs','scheduled_payments','income_overrides','withdrawals','import_registry','members'] loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object then null;
    end;
  end loop;
end $$;
