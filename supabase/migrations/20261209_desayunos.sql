-- Desayunos: nuevo slot en meal_log y desayunos habituales por persona
alter table public.meal_log drop constraint meal_log_slot_check;
alter table public.meal_log add constraint meal_log_slot_check
  check (slot = any (array['desayuno','comida','cena','otro']));

create table public.breakfast_presets(
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  items jsonb not null check (jsonb_typeof(items) = 'object'),
  created_at timestamptz not null default now()
);
create index breakfast_presets_hh on public.breakfast_presets(household_id, user_id);
alter table public.breakfast_presets enable row level security;
create policy "members read presets" on public.breakfast_presets for select
  using (public.is_member(household_id));
create policy "own presets write" on public.breakfast_presets for all
  using (public.is_member(household_id) and user_id = auth.uid())
  with check (public.is_member(household_id) and user_id = auth.uid());
