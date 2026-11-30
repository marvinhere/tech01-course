/* Aceptación de la política de privacidad y cookies la primera vez que se entra al curso.
   Se guarda en este navegador (tech01-consent); al registrarse, Supabase guarda también la fecha
   de aceptación (supabase/registro.sql). Si cambia la política, sube VERSION para volver a pedirla. */
(() => {
  'use strict';
  const KEY = 'tech01-consent';
  const VERSION = 1;
  const read = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { return null; } };
  const saved = read();
  if (saved && saved.v >= VERSION) return;

  let storage = true;
  try { localStorage.setItem(KEY + '-test', '1'); localStorage.removeItem(KEY + '-test'); } catch (e) { storage = false; }
  if (!storage) return; // sin almacenamiento no se puede recordar la respuesta: no se bloquea el curso

  document.documentElement.classList.add('consent-gate');

  function show() {
    const screen = document.createElement('div');
    screen.className = 'consent-screen';
    screen.setAttribute('role', 'dialog');
    screen.setAttribute('aria-modal', 'true');
    screen.setAttribute('aria-labelledby', 'consentTitle');
    screen.innerHTML = '<div class="auth-card consent-card"><div class="auth-brand"></div>' +
      '<h1 id="consentTitle">Bienvenido a TECH01</h1>' +
      '<p class="auth-lead">Antes de entrar al curso, revisa y acepta cómo usamos tu información.</p>' +
      '<ul class="consent-list">' +
        '<li><b>Tu cuenta:</b> inicias sesión con Google; guardamos tu correo y los datos de tu registro (nombre, lugar de estudio, edad y grado) para darte seguimiento y emitir tu certificado.</li>' +
        '<li><b>Tu avance:</b> se guarda en tu cuenta para que continúes desde cualquier computadora.</li>' +
        '<li><b>Cookies y almacenamiento local:</b> el navegador guarda tu sesión y tu avance. Los videos de YouTube pueden usar sus propias cookies.</li>' +
        '<li>No usamos publicidad ni vendemos ni compartimos tus datos.</li>' +
      '</ul>' +
      '<label class="consent-check"><input type="checkbox" required> He leído y acepto la <a href="privacidad.html" target="_blank" rel="noopener">política de privacidad y cookies</a>.</label>' +
      '<button type="button" class="auth-submit" disabled>Aceptar y continuar</button>' +
      '<p class="auth-legal"><a href="privacidad.html" target="_blank" rel="noopener">Leer la política completa ↗</a></p></div>';
    const brand = document.querySelector('header .brand');
    if (brand) screen.querySelector('.auth-brand').innerHTML = brand.innerHTML;
    const check = screen.querySelector('input');
    const button = screen.querySelector('.auth-submit');
    check.addEventListener('change', () => { button.disabled = !check.checked; });
    button.addEventListener('click', () => {
      try { localStorage.setItem(KEY, JSON.stringify({ v: VERSION, at: new Date().toISOString() })); } catch (e) { /* nada */ }
      screen.remove();
      behind.forEach(el => el.removeAttribute('inert'));
      document.documentElement.classList.remove('consent-gate');
    });
    // El curso se ve detrás del modal, pero no se puede usar hasta aceptar.
    const behind = [...document.body.children].filter(el => !el.hasAttribute('inert'));
    behind.forEach(el => el.setAttribute('inert', ''));
    document.body.append(screen);
    check.focus();
  }

  if (document.readyState !== 'loading') show();
  else document.addEventListener('DOMContentLoaded', show, { once: true });
})();
