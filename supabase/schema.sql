-- TECH01 · Registro de estudiantes y avance del curso.
-- Ejecuta este archivo una vez en Supabase → SQL Editor → New query → Run.

-- Un registro por estudiante. "data" guarda el avance completo del curso
-- (páginas completadas, examen, retos de Robi y laboratorio de Arduino).
create table if not exists public.student_progress (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  email      text,
  full_name  text,
  data       jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- La fecha de actualización la pone el servidor (sirve para detectar cambios desde otra computadora).
create or replace function public.tech01_touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists student_progress_touch on public.student_progress;
create trigger student_progress_touch
  before insert or update on public.student_progress
  for each row execute function public.tech01_touch_updated_at();

-- Seguridad: cada estudiante solo puede leer y modificar su propio registro.
alter table public.student_progress enable row level security;

drop policy if exists "Estudiante lee su avance" on public.student_progress;
create policy "Estudiante lee su avance" on public.student_progress
  for select to authenticated using (auth.uid() = user_id);

drop policy if exists "Estudiante crea su avance" on public.student_progress;
create policy "Estudiante crea su avance" on public.student_progress
  for insert to authenticated with check (auth.uid() = user_id);

drop policy if exists "Estudiante actualiza su avance" on public.student_progress;
create policy "Estudiante actualiza su avance" on public.student_progress
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Resumen para el docente: consúltalo en Table Editor o en SQL Editor
--   select * from public.resumen_estudiantes;
-- security_invoker hace que la vista respete las políticas de arriba,
-- así un estudiante nunca puede ver a los demás a través de la API.
create or replace view public.resumen_estudiantes
with (security_invoker = true) as
select
  p.full_name                                                         as estudiante,
  p.email                                                             as correo,
  coalesce(jsonb_array_length(p.data #> '{tech01-progress-v1,completed}'), 0)
                                                                      as paginas_completadas,
  (p.data #>> '{tech01-progress-v1,quiz,score}')::int                 as examen_puntos,
  (p.data #>> '{tech01-progress-v1,last}')                            as ultima_pagina,
  p.created_at                                                        as registrado,
  p.updated_at                                                        as ultima_actividad
from public.student_progress p
order by p.full_name;
