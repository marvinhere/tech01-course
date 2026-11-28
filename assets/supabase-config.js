/* Conexión con Supabase para guardar el avance de cada estudiante en la nube.
   Copia estos dos valores desde Supabase → Project Settings → API.
   La clave publicable (anon/publishable key) es pública por diseño: la seguridad la dan las políticas de supabase/schema.sql.
   Si los dejas vacíos, el curso funciona como antes (avance solo en este navegador, sin inicio de sesión). */
window.TECH01_SUPABASE = {
  url: 'https://ndjqtocjnvnjyseupers.supabase.co',
  anonKey: 'sb_publishable_0WnOT0DiNkunRMjcTUf5xQ_xaCSUtj4'
};
