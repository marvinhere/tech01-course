-- TECH01 · Entregas del proyecto final, panel docente y certificados.
-- Ejecuta este archivo una vez en Supabase → SQL Editor → New query → Run
-- (después de schema.sql). Se puede volver a ejecutar sin perder datos.

-- ---------------------------------------------------------------------------
-- Administradores (docentes). Agrega tu correo de Google con:
--   insert into public.admins (email) values ('tu-correo@gmail.com');
-- ---------------------------------------------------------------------------
create table if not exists public.admins (
  email text primary key
);
alter table public.admins enable row level security;  -- sin políticas: nadie la lee por la API

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.admins
    where lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;

-- El docente puede ver el avance de todos los estudiantes (y la vista resumen_estudiantes).
drop policy if exists "Docente lee todo el avance" on public.student_progress;
create policy "Docente lee todo el avance" on public.student_progress
  for select to authenticated using (public.is_admin());

-- ---------------------------------------------------------------------------
-- Entregas: una por estudiante. Solo se modifican con las funciones de abajo.
-- ---------------------------------------------------------------------------
create table if not exists public.entregas (
  user_id      uuid primary key references auth.users (id) on delete cascade,
  archivo      text not null,
  estado       text not null default 'pendiente' check (estado in ('pendiente', 'aceptado', 'rechazado')),
  comentario   text,
  enviado_at   timestamptz not null default now(),
  revisado_at  timestamptz,
  revisado_por text
);
alter table public.entregas enable row level security;

drop policy if exists "Ver mi entrega o todas si soy docente" on public.entregas;
create policy "Ver mi entrega o todas si soy docente" on public.entregas
  for select to authenticated using (auth.uid() = user_id or public.is_admin());

-- ---------------------------------------------------------------------------
-- Certificados: los crea el sistema al aceptar una entrega.
-- ---------------------------------------------------------------------------
create table if not exists public.certificados (
  codigo     text primary key,
  user_id    uuid not null unique references auth.users (id) on delete cascade,
  nombre     text not null,
  emitido_at timestamptz not null default now()
);
alter table public.certificados enable row level security;

drop policy if exists "Ver mi certificado o todos si soy docente" on public.certificados;
create policy "Ver mi certificado o todos si soy docente" on public.certificados
  for select to authenticated using (auth.uid() = user_id or public.is_admin());

-- ---------------------------------------------------------------------------
-- Archivos: bucket privado "proyectos", carpeta = id del estudiante.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('proyectos', 'proyectos', false, 10485760, array['text/html'])
on conflict (id) do update
  set public = false, file_size_limit = 10485760, allowed_mime_types = array['text/html'];

-- El estudiante sube a su propia carpeta mientras su entrega no esté aceptada.
drop policy if exists "Estudiante sube su proyecto" on storage.objects;
create policy "Estudiante sube su proyecto" on storage.objects
  for insert to authenticated with check (
    bucket_id = 'proyectos'
    and (storage.foldername(name))[1] = auth.uid()::text
    and not exists (select 1 from public.entregas e where e.user_id = auth.uid() and e.estado = 'aceptado')
  );

drop policy if exists "Estudiante reemplaza su proyecto" on storage.objects;
create policy "Estudiante reemplaza su proyecto" on storage.objects
  for update to authenticated using (
    bucket_id = 'proyectos'
    and (storage.foldername(name))[1] = auth.uid()::text
    and not exists (select 1 from public.entregas e where e.user_id = auth.uid() and e.estado = 'aceptado')
  );

drop policy if exists "Ver proyecto propio o todos si soy docente" on storage.objects;
create policy "Ver proyecto propio o todos si soy docente" on storage.objects
  for select to authenticated using (
    bucket_id = 'proyectos'
    and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin())
  );

-- ---------------------------------------------------------------------------
-- Funciones que usa el sitio
-- ---------------------------------------------------------------------------

-- El estudiante registra (o vuelve a enviar) su entrega después de subir el archivo.
create or replace function public.registrar_entrega()
returns public.entregas language plpgsql security definer set search_path = public as $$
declare
  uid  uuid := auth.uid();
  ruta text;
  fila public.entregas;
begin
  if uid is null then raise exception 'Debes iniciar sesión.'; end if;
  ruta := uid::text || '/proyecto.html';
  if not exists (select 1 from storage.objects where bucket_id = 'proyectos' and name = ruta) then
    raise exception 'No se encontró el archivo subido.';
  end if;
  if exists (select 1 from public.entregas where user_id = uid and estado = 'aceptado') then
    raise exception 'Tu proyecto ya fue aceptado.';
  end if;
  insert into public.entregas (user_id, archivo, estado, enviado_at)
  values (uid, ruta, 'pendiente', now())
  on conflict (user_id) do update
    set archivo = excluded.archivo, estado = 'pendiente', comentario = null,
        enviado_at = now(), revisado_at = null, revisado_por = null
  returning * into fila;
  return fila;
end;
$$;

-- El docente acepta o rechaza. Al aceptar se emite el certificado; al rechazar uno aceptado, se revoca.
create or replace function public.revisar_entrega(
  p_user uuid, p_aceptar boolean, p_comentario text default null, p_nombre text default null
)
returns text language plpgsql security definer set search_path = public as $$
declare
  nombre_cert text;
  cod text;
begin
  if not public.is_admin() then raise exception 'Solo el docente puede revisar entregas.'; end if;
  update public.entregas
     set estado = case when p_aceptar then 'aceptado' else 'rechazado' end,
         comentario = nullif(trim(coalesce(p_comentario, '')), ''),
         revisado_at = now(),
         revisado_por = auth.jwt() ->> 'email'
   where user_id = p_user;
  if not found then raise exception 'Ese estudiante no tiene entrega.'; end if;

  if not p_aceptar then
    delete from public.certificados where user_id = p_user;
    return null;
  end if;

  nombre_cert := nullif(trim(coalesce(p_nombre, '')), '');
  if nombre_cert is null then
    select coalesce(full_name, email) into nombre_cert from public.student_progress where user_id = p_user;
  end if;
  if nombre_cert is null then raise exception 'Escribe el nombre que aparecerá en el certificado.'; end if;

  select codigo into cod from public.certificados where user_id = p_user;
  if cod is null then
    cod := 'TECH01-' || upper(substr(md5(gen_random_uuid()::text), 1, 4)) || '-' ||
                        upper(substr(md5(gen_random_uuid()::text), 1, 4));
    insert into public.certificados (codigo, user_id, nombre) values (cod, p_user, nombre_cert);
  else
    update public.certificados set nombre = nombre_cert where user_id = p_user;
  end if;
  return cod;
end;
$$;

-- Verificación pública de un certificado (cualquiera con el código, sin iniciar sesión).
create or replace function public.ver_certificado(p_codigo text)
returns table (codigo text, nombre text, emitido_at timestamptz)
language sql stable security definer set search_path = public as $$
  select c.codigo, c.nombre, c.emitido_at from public.certificados c
  where c.codigo = upper(trim(p_codigo));
$$;

revoke execute on function public.registrar_entrega() from public, anon;
revoke execute on function public.revisar_entrega(uuid, boolean, text, text) from public, anon;
grant execute on function public.registrar_entrega() to authenticated;
grant execute on function public.revisar_entrega(uuid, boolean, text, text) to authenticated;
grant execute on function public.ver_certificado(text) to anon, authenticated;
grant execute on function public.is_admin() to authenticated;
