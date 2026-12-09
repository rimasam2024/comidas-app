-- Aplicada en Supabase el 2026-12-09 (migración body_metrics_girths)
alter table public.body_metrics
  add column neck_cm numeric check (neck_cm between 20 and 70),
  add column waist_cm numeric check (waist_cm between 40 and 200),
  add column hip_cm numeric check (hip_cm between 50 and 200),
  add column arm_cm numeric check (arm_cm between 15 and 70),
  add column arm_flexed_cm numeric check (arm_flexed_cm between 15 and 75),
  add column thigh_cm numeric check (thigh_cm between 25 and 100),
  add column calf_cm numeric check (calf_cm between 20 and 70),
  add column notes text check (char_length(notes) <= 300);
