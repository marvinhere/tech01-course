-- TECH01 · Registro del estudiante al iniciar sesión por primera vez.
-- Ejecuta este archivo una vez en Supabase → SQL Editor → New query → Run
-- (después de schema.sql y entregas.sql). Se puede volver a ejecutar sin perder datos.
--
-- full_name pasa a ser el nombre que escribe el estudiante (es el que usa el certificado).

alter table public.student_progress
  add column if not exists lugar_estudio text,
  add column if not exists edad          int,
  add column if not exists grado         text,
  add column if not exists registrado_at timestamptz,
  add column if not exists acepta_politicas_at timestamptz;

-- La fecha de registro la pone el servidor y no se puede cambiar después.
create or replace function public.tech01_keep_registrado_at()
returns trigger language plpgsql as $$
begin
  if tg_op = 'UPDATE' and old.registrado_at is not null then
    new.registrado_at := old.registrado_at;
  elsif new.registrado_at is not null then
    new.registrado_at := now();
  end if;
  return new;
end;
$$;

drop trigger if exists student_progress_registrado on public.student_progress;
create trigger student_progress_registrado
  before insert or update on public.student_progress
  for each row execute function public.tech01_keep_registrado_at();

-- El sitio llama a esta función al enviar el formulario de registro.
create or replace function public.registrar_perfil(
  p_nombre text, p_lugar text, p_edad int, p_grado text
)
returns timestamptz language plpgsql security definer set search_path = public as $$
declare
  uid    uuid := auth.uid();
  nombre text := regexp_replace(trim(coalesce(p_nombre, '')), '\s+', ' ', 'g');
  lugar  text := trim(coalesce(p_lugar, ''));
  grado  text := trim(coalesce(p_grado, ''));
  fecha  timestamptz;
begin
  if uid is null then raise exception 'Debes iniciar sesión.'; end if;
  if length(nombre) < 3 or length(nombre) > 120 then raise exception 'Escribe tu nombre completo.'; end if;
  if length(lugar) < 2 or length(lugar) > 150 then raise exception 'Indica tu lugar de estudio.'; end if;
  if p_edad is null or p_edad < 8 or p_edad > 99 then raise exception 'Escribe una edad válida.'; end if;
  if length(grado) < 1 or length(grado) > 80 then raise exception 'Indica tu grado actual.'; end if;

  insert into public.student_progress as sp (user_id, email, full_name, lugar_estudio, edad, grado, registrado_at, acepta_politicas_at)
  values (uid, auth.jwt() ->> 'email', nombre, lugar, p_edad, grado, now(), now())
  on conflict (user_id) do update
    set full_name = excluded.full_name, lugar_estudio = excluded.lugar_estudio,
        edad = excluded.edad, grado = excluded.grado, registrado_at = excluded.registrado_at,
        acepta_politicas_at = coalesce(sp.acepta_politicas_at, now())
  returning registrado_at into fecha;
  return fecha;
end;
$$;

revoke execute on function public.registrar_perfil(text, text, int, text) from public, anon;
grant execute on function public.registrar_perfil(text, text, int, text) to authenticated;

-- El resumen del docente ahora incluye los datos del registro (columnas nuevas al final).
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
  p.updated_at                                                        as ultima_actividad,
  p.lugar_estudio                                                     as lugar_estudio,
  p.edad                                                              as edad,
  p.grado                                                             as grado,
  p.registrado_at                                                     as fecha_registro,
  p.acepta_politicas_at                                               as acepta_politicas
from public.student_progress p
order by p.full_name;
