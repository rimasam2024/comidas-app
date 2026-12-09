-- Aplicada en Supabase el 2026-12-09 (migración leftovers_and_body_metrics)
create table public.leftovers(
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  recipe text not null check (char_length(recipe) between 1 and 120),
  servings numeric not null check (servings > 0 and servings <= 20),
  place text not null default 'nevera' check (place in ('nevera','congelador')),
  cooked_on date not null default current_date,
  expires_on date not null,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index leftovers_hh on public.leftovers(household_id, expires_on);
alter table public.leftovers enable row level security;
create policy "members all leftovers" on public.leftovers for all
  using (public.is_member(household_id)) with check (public.is_member(household_id));

create table public.body_metrics(
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  user_id uuid not null,
  day date not null default current_date,
  weight_kg numeric check (weight_kg between 20 and 400),
  height_cm numeric check (height_cm between 80 and 250),
  fat_pct numeric check (fat_pct between 1 and 75),
  water_pct numeric check (water_pct between 20 and 80),
  muscle_pct numeric check (muscle_pct between 10 and 90),
  age integer check (age between 10 and 120),
  sex text check (sex in ('h','m')),
  bmr_kcal integer check (bmr_kcal between 500 and 5000),
  activity numeric check (activity between 1.1 and 2.5),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index body_metrics_hh on public.body_metrics(household_id, user_id, day desc);
alter table public.body_metrics enable row level security;
create policy "members all body metrics" on public.body_metrics for all
  using (public.is_member(household_id))
  with check (public.is_member(household_id) and exists(select 1 from public.household_members m where m.household_id = body_metrics.household_id and m.user_id = body_metrics.user_id));

create or replace function public.set_member_goals(p_user uuid, p_kcal integer, p_protein integer)
returns void language plpgsql security definer set search_path = public as $$
declare h uuid;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  select household_id into h from public.household_members where user_id = p_user
    and public.is_member(household_id) limit 1;
  if h is null then raise exception 'not in your household'; end if;
  if p_kcal is not null and (p_kcal < 800 or p_kcal > 6000) then raise exception 'kcal out of range'; end if;
  if p_protein is not null and (p_protein < 20 or p_protein > 400) then raise exception 'protein out of range'; end if;
  update public.household_members set kcal_goal = p_kcal, protein_goal = p_protein
    where user_id = p_user and household_id = h;
end $$;
revoke all on function public.set_member_goals(uuid,integer,integer) from public, anon;
grant execute on function public.set_member_goals(uuid,integer,integer) to authenticated;

alter publication supabase_realtime add table public.leftovers, public.body_metrics;
