/* Conexión con Supabase para guardar el avance de cada estudiante en la nube.
   Copia estos dos valores desde Supabase → Project Settings → API.
   La "anon public key" es pública por diseño: la seguridad la dan las políticas de supabase/schema.sql.
   Si los dejas vacíos, el curso funciona como antes (avance solo en este navegador, sin inicio de sesión). */
window.TECH01_SUPABASE = {
  url: '',      // p. ej. 'https://abcdefghijkl.supabase.co'
  anonKey: ''   // p. ej. 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...'
};
