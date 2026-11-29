/* Cuentas de estudiante con Google (Supabase) y avance guardado en la nube.
   - Pide iniciar sesión con Google antes de usar el curso.
   - Sube a Supabase todo lo que el curso guarda en localStorage (páginas completadas,
     examen, retos de Robi, laboratorio de Arduino) y lo restaura en cualquier computadora.
   - localStorage sigue siendo la copia de trabajo, así el resto del curso no cambia.
   Se desactiva si faltan los datos de assets/supabase-config.js o si el curso se abre con file://. */
(() => {
  'use strict';
  const CFG = window.TECH01_SUPABASE || {};
  const enabled = !!(CFG.url && CFG.anonKey) && /^https?:$/.test(location.protocol);
  // Otras páginas (entrega, panel docente, certificado) esperan aquí la sesión:
  // TECH01_CLOUD.ready → { client, user } (user es null sin sesión) o null si no hay conexión.
  let resolveReady;
  window.TECH01_CLOUD = { enabled, ready: new Promise(resolve => { resolveReady = resolve; }) };
  if (!enabled) { resolveReady(null); return; }

  const SDK_URL = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.js';
  const TABLE = 'student_progress';
  const AUTH_KEY = 'sb-tech01-auth';
  const OWNER = 'tech01-owner';         // id del estudiante dueño de los datos de este navegador
  const SYNCED_AT = 'tech01-synced-at'; // updated_at del servidor en la última sincronización
  const PROGRESS = 'tech01-progress-v1';
  const RELOAD_FLAG = 'tech01-sync-reload';
  const PERFIL = 'tech01-perfil';       // copia local del registro del estudiante (evita pedirlo en cada página)
  const LOCAL_ONLY = new Set(['tech01-admin', 'tech01-consent', OWNER, SYNCED_AT, PERFIL]);
  const isSynced = key => typeof key === 'string' && !LOCAL_ONLY.has(key) && !key.startsWith('sb-');

  // Acceso directo a localStorage, sin pasar por los avisos de cambios del curso.
  let nativeSet = null, nativeRemove = null;
  try { nativeSet = Storage.prototype.setItem; nativeRemove = Storage.prototype.removeItem; } catch (e) { resolveReady(null); return; }
  const ls = {
    get(key) { try { return localStorage.getItem(key); } catch (e) { return null; } },
    set(key, value) { try { nativeSet.call(localStorage, key, value); } catch (e) { /* sin espacio */ } },
    remove(key) { try { nativeRemove.call(localStorage, key); } catch (e) { /* nada */ } },
    keys() {
      const out = [];
      try { for (let i = 0; i < localStorage.length; i++) out.push(localStorage.key(i)); } catch (e) { /* nada */ }
      return out;
    }
  };

  // Páginas que se pueden ver sin iniciar sesión (el inicio muestra el botón en el navbar).
  const PUBLIC_PAGES = new Set(['index.html', 'privacidad.html', 'certificado.html']);
  const isPublic = PUBLIC_PAGES.has(location.pathname.split('/').pop() || 'index.html');

  // Sin sesión guardada se oculta el curso desde el primer momento (CSS: html.auth-gate).
  const hadToken = !!ls.get(AUTH_KEY);
  const startedGated = !isPublic && !hadToken;
  if (startedGated) document.documentElement.classList.add('auth-gate');

  const domReady = new Promise(resolve => {
    if (document.readyState !== 'loading') resolve();
    else document.addEventListener('DOMContentLoaded', resolve, { once: true });
  });

  /* ---------- Fusión del avance local y el de la nube ---------- */
  const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  function parse(raw) { try { return { ok: true, value: JSON.parse(raw) }; } catch (e) { return { ok: false }; } }
  function stable(value) {
    if (Array.isArray(value)) return '[' + value.map(stable).join(',') + ']';
    if (isObj(value)) return '{' + Object.keys(value).sort().map(k => JSON.stringify(k) + ':' + stable(value[k])).join(',') + '}';
    return JSON.stringify(value);
  }
  function canonical(raw) { const p = parse(raw); return p.ok ? stable(p.value) : raw; }
  const same = (a, b) => a === b || (a != null && b != null && canonical(a) === canonical(b));

  function mergeProgress(l, r, remoteNewer) {
    const out = remoteNewer ? { ...l, ...r } : { ...r, ...l };
    const list = [...(Array.isArray(r.completed) ? r.completed : []), ...(Array.isArray(l.completed) ? l.completed : [])];
    out.completed = Array.from(new Set(list.filter(x => typeof x === 'string')));
    const quizzes = [l.quiz, r.quiz].filter(q => isObj(q) && typeof q.score === 'number');
    quizzes.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
    out.quiz = quizzes[0] || null;
    return out;
  }
  const isScoreMap = v => isObj(v) && Object.keys(v).length > 0 &&
    Object.values(v).every(x => typeof x === 'number' || typeof x === 'boolean');

  // Nunca se pierde avance: páginas completadas se unen, retos superados se quedan con el mayor.
  // Para lo demás (código, circuitos) gana la copia más reciente.
  function mergeValue(key, localRaw, remoteRaw, remoteNewer) {
    if (localRaw == null) return remoteRaw;
    if (remoteRaw == null || same(localRaw, remoteRaw)) return localRaw;
    const l = parse(localRaw), r = parse(remoteRaw);
    if (l.ok && r.ok) {
      const a = l.value, b = r.value;
      if (key === PROGRESS && isObj(a) && isObj(b)) return JSON.stringify(mergeProgress(a, b, remoteNewer));
      if (isObj(a) && isObj(b) && typeof a.passed === 'number' && typeof b.passed === 'number') {
        return a.passed >= b.passed ? localRaw : remoteRaw;
      }
      if (isScoreMap(a) && isScoreMap(b)) {
        const out = { ...a };
        Object.keys(b).forEach(k => {
          const x = out[k], y = b[k];
          out[k] = typeof x === 'number' && typeof y === 'number' ? Math.max(x, y) : (x || y);
        });
        return JSON.stringify(out);
      }
    }
    return remoteNewer ? remoteRaw : localRaw;
  }

  // En la nube cada valor se guarda como JSON real (así el docente puede consultarlo).
  function toCloud(map) {
    const out = {};
    Object.keys(map).forEach(k => { const p = parse(map[k]); out[k] = p.ok ? p.value : map[k]; });
    return out;
  }
  function fromCloud(data) {
    const out = {};
    if (isObj(data)) Object.keys(data).forEach(k => {
      if (isSynced(k)) out[k] = typeof data[k] === 'string' ? data[k] : JSON.stringify(data[k]);
    });
    return out;
  }
  function collectLocal() {
    const out = {};
    ls.keys().forEach(k => { if (isSynced(k)) { const v = ls.get(k); if (v != null) out[k] = v; } });
    return out;
  }
  function clearLocal() {
    ls.keys().forEach(k => { if (isSynced(k) || k === OWNER || k === SYNCED_AT || k === PERFIL) ls.remove(k); });
  }

  /* ---------- Sincronización ---------- */
  let client = null, user = null, perfil = null, ready = false, timer = 0, running = null, again = false, signingOut = false;
  const deleted = new Set();

  function profile() {
    const meta = (user && user.user_metadata) || {};
    const name = (perfil && perfil.full_name) || meta.full_name || meta.name || user.email || null;
    return { email: user.email || meta.email || null, full_name: name };
  }

  async function runSync() {
    const res = await client.from(TABLE).select('data,updated_at').eq('user_id', user.id).maybeSingle();
    if (res.error) throw res.error;
    const row = res.data;
    const remote = row ? fromCloud(row.data) : {};
    const lastSync = Date.parse(ls.get(SYNCED_AT) || '') || 0;
    const remoteNewer = !!row && Date.parse(row.updated_at) > lastSync;

    const local = collectLocal();
    const pending = new Set(deleted);
    deleted.clear();
    const merged = {};
    new Set([...Object.keys(local), ...Object.keys(remote)]).forEach(k => {
      const v = pending.has(k) && local[k] == null ? null : mergeValue(k, local[k], remote[k], remoteNewer);
      if (v != null) merged[k] = v;
    });

    let localChanged = false;
    Object.keys(merged).forEach(k => {
      if (!same(local[k], merged[k])) { ls.set(k, merged[k]); localChanged = true; }
    });

    const remoteKeys = Object.keys(remote), mergedKeys = Object.keys(merged);
    const remoteChanged = !row || remoteKeys.length !== mergedKeys.length ||
      mergedKeys.some(k => !same(remote[k], merged[k]));
    if (remoteChanged) {
      const up = await client.from(TABLE)
        // full_name no se envía: lo escribe el estudiante en el registro (y es el del certificado).
        .upsert({ user_id: user.id, email: profile().email, data: toCloud(merged) })
        .select('updated_at').single();
      if (up.error) { pending.forEach(k => deleted.add(k)); throw up.error; }
      ls.set(SYNCED_AT, up.data.updated_at);
    } else {
      ls.set(SYNCED_AT, row.updated_at);
    }
    return localChanged;
  }

  async function sync() {
    if (running) { again = true; return running; }
    setStatus('saving');
    running = runSync();
    try {
      const changed = await running;
      setStatus('saved');
      return changed;
    } catch (e) {
      setStatus('offline');
      throw e;
    } finally {
      running = null;
      if (again) { again = false; schedule(); }
    }
  }

  function schedule(delay) {
    clearTimeout(timer);
    timer = setTimeout(() => {
      timer = 0;
      if (ready) sync().catch(() => {});
      else again = true; // se sube al terminar la primera sincronización
    }, delay == null ? 1500 : delay);
  }
  function flush() {
    if (timer && ready) { clearTimeout(timer); timer = 0; sync().catch(() => {}); }
  }

  // Detecta cada cambio del curso en esta pestaña…
  Storage.prototype.setItem = function (key, value) {
    nativeSet.apply(this, arguments);
    if (this === window.localStorage && isSynced(key)) { deleted.delete(key); schedule(); }
  };
  Storage.prototype.removeItem = function (key) {
    nativeRemove.apply(this, arguments);
    if (this === window.localStorage && isSynced(key)) { deleted.add(key); schedule(); }
  };
  // …y los de los juegos integrados (iframes) u otras pestañas del curso.
  window.addEventListener('storage', event => {
    if (event.storageArea !== localStorage) return;
    if (event.key === AUTH_KEY && !event.newValue && !signingOut) { clearLocal(); location.reload(); return; }
    if (!isSynced(event.key)) return;
    if (event.newValue === null) deleted.add(event.key); else deleted.delete(event.key);
    schedule();
  });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });
  window.addEventListener('pagehide', flush);
  window.addEventListener('online', () => { if (ready) schedule(0); });

  /* ---------- Interfaz ---------- */
  const GOOGLE_ICON = '<svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>';
  let screen = null;

  function showGate(mode, message) {
    document.documentElement.classList.add('auth-gate');
    if (!screen) {
      screen = document.createElement('div');
      screen.className = 'auth-screen';
      screen.setAttribute('role', 'dialog');
      screen.setAttribute('aria-modal', 'true');
      screen.setAttribute('aria-labelledby', 'authTitle');
      const brand = document.querySelector('header .brand');
      screen.innerHTML = '<div class="auth-card"><div class="auth-brand"></div>' +
        '<h1 id="authTitle">Inicia sesión para continuar</h1>' +
        '<p class="auth-lead">Entra con tu cuenta de Google. Tu avance queda guardado en tu cuenta y puedes continuar desde cualquier computadora.</p>' +
        '<button type="button" class="auth-google">' + GOOGLE_ICON + '<span>Continuar con Google</span></button>' +
        '<p class="auth-msg" role="status" aria-live="polite"></p>' +
        '<p class="auth-legal"><a href="index.html">← Volver al inicio</a> · <a href="privacidad.html">Política de privacidad</a></p></div>';
      if (brand) screen.querySelector('.auth-brand').innerHTML = brand.innerHTML;
      screen.querySelector('.auth-google').addEventListener('click', signIn);
      document.body.append(screen);
    }
    screen.dataset.mode = mode;
    const button = screen.querySelector('.auth-google');
    button.hidden = mode === 'loading';
    button.disabled = false;
    screen.querySelector('.auth-msg').textContent = message || (mode === 'loading' ? 'Cargando tu avance…' : '');
    if (mode === 'login') button.focus();
  }
  function hideGate() {
    document.documentElement.classList.remove('auth-gate');
    if (screen) { screen.remove(); screen = null; }
  }

  /* ---------- Registro del estudiante (solo la primera vez) ---------- */
  async function loadPerfil() {
    const cached = parse(ls.get(PERFIL) || '');
    if (cached.ok && isObj(cached.value) && cached.value.id === user.id) return cached.value;
    const res = await client.from(TABLE).select('full_name,registrado_at').eq('user_id', user.id).maybeSingle();
    if (res.error) return null; // sin conexión (o falta supabase/registro.sql): no se bloquea el curso
    const row = res.data || {};
    if (!row.registrado_at) return { id: user.id, registrado: false };
    const out = { id: user.id, registrado: true, full_name: row.full_name };
    ls.set(PERFIL, JSON.stringify(out));
    return out;
  }

  function showRegistro() {
    return new Promise(resolve => {
      document.documentElement.classList.add('auth-gate');
      if (screen) screen.remove();
      screen = document.createElement('div');
      screen.className = 'auth-screen';
      screen.dataset.mode = 'registro';
      screen.setAttribute('role', 'dialog');
      screen.setAttribute('aria-modal', 'true');
      screen.setAttribute('aria-labelledby', 'authTitle');
      screen.innerHTML = '<div class="auth-card registro-card"><div class="auth-brand"></div>' +
        '<h1 id="authTitle">Completa tu registro</h1>' +
        '<p class="auth-lead">Antes de empezar, cuéntanos un poco sobre ti. Solo se pide una vez.</p>' +
        '<form class="registro-form" novalidate>' +
          '<label class="registro-field"><span>Nombre completo</span>' +
            '<input name="nombre" type="text" autocomplete="name" maxlength="120" required></label>' +
          '<div class="registro-aviso" role="note"><b>Importante:</b> tu certificado se generará con el nombre exactamente como lo escribas aquí. ' +
            'Revisa mayúsculas, tildes y apellidos.' +
            '<span class="registro-preview">En tu certificado aparecerá: <b class="registro-preview-name">—</b></span></div>' +
          '<fieldset class="registro-field"><legend>Lugar de estudio</legend>' +
            '<label class="registro-option"><input type="radio" name="lugar" value="UVG" required> Universidad del Valle de Guatemala (UVG)</label>' +
            '<label class="registro-option"><input type="radio" name="lugar" value="otro"> Otro</label>' +
            '<input name="lugar_otro" type="text" maxlength="150" placeholder="Escribe el nombre de tu colegio o universidad" aria-label="Nombre de tu lugar de estudio" hidden>' +
          '</fieldset>' +
          '<div class="registro-row">' +
            '<label class="registro-field"><span>Edad</span><input name="edad" type="number" inputmode="numeric" min="8" max="99" required></label>' +
            '<label class="registro-field"><span>Grado actual</span><input name="grado" type="text" maxlength="80" placeholder="Ej.: 5.º bachillerato" required></label>' +
          '</div>' +
          '<button type="submit" class="auth-submit">Guardar y continuar</button>' +
          '<p class="auth-msg" role="status" aria-live="polite"></p>' +
        '</form>' +
        '<p class="auth-legal">¿No eres tú? <button type="button" class="registro-signout">Cerrar sesión</button> · <a href="privacidad.html">Política de privacidad</a></p></div>';
      const brand = document.querySelector('header .brand');
      if (brand) screen.querySelector('.auth-brand').innerHTML = brand.innerHTML;
      document.body.append(screen);

      const form = screen.querySelector('form');
      const f = form.elements;
      const msg = screen.querySelector('.auth-msg');
      const preview = screen.querySelector('.registro-preview-name');
      const clean = v => String(v || '').trim().replace(/\s+/g, ' ');
      const updatePreview = () => { preview.textContent = clean(f.nombre.value) || '—'; };
      const meta = user.user_metadata || {};
      f.nombre.value = meta.full_name || meta.name || '';
      updatePreview();
      f.nombre.addEventListener('input', updatePreview);
      form.addEventListener('change', () => {
        const otro = f.lugar.value === 'otro';
        f.lugar_otro.hidden = !otro;
        f.lugar_otro.required = otro;
        if (otro && document.activeElement && document.activeElement.value === 'otro') f.lugar_otro.focus();
      });
      screen.querySelector('.registro-signout').addEventListener('click', signOut);

      form.addEventListener('submit', async event => {
        event.preventDefault();
        const nombre = clean(f.nombre.value);
        const lugar = f.lugar.value === 'otro' ? clean(f.lugar_otro.value) : f.lugar.value;
        const edad = Number(f.edad.value);
        const grado = clean(f.grado.value);
        const fail = (text, input) => { screen.dataset.mode = 'error-registro'; msg.textContent = text; if (input) input.focus(); };
        if (nombre.length < 3) return fail('Escribe tu nombre completo.', f.nombre);
        if (!f.lugar.value) return fail('Elige tu lugar de estudio.', f.lugar[0]);
        if (lugar.length < 2) return fail('Escribe el nombre de tu lugar de estudio.', f.lugar_otro);
        if (!Number.isInteger(edad) || edad < 8 || edad > 99) return fail('Escribe una edad válida.', f.edad);
        if (!grado) return fail('Indica tu grado actual.', f.grado);

        const button = form.querySelector('.auth-submit');
        button.disabled = true;
        screen.dataset.mode = 'registro';
        msg.textContent = 'Guardando tu registro…';
        const { error } = await client.rpc('registrar_perfil', { p_nombre: nombre, p_lugar: lugar, p_edad: edad, p_grado: grado });
        if (error) { button.disabled = false; return fail('No se pudo guardar: ' + error.message); }
        const out = { id: user.id, registrado: true, full_name: nombre };
        ls.set(PERFIL, JSON.stringify(out));
        screen.remove();
        screen = null;
        resolve(out);
      });
      f.nombre.focus();
    });
  }

  let statusEl = null;
  function renderAccount() {
    const box = document.querySelector('.progress-box');
    if (!box || box.querySelector('.account-box')) return;
    const old = box.querySelector(':scope > p');
    const wrap = document.createElement('div');
    wrap.className = 'account-box';
    wrap.innerHTML = '<span class="account-status" aria-live="polite"></span>' +
      '<span class="account-name"></span>' +
      '<button type="button" class="account-signout">Cerrar sesión</button>';
    const p = profile();
    wrap.querySelector('.account-name').textContent = p.full_name || '';
    wrap.querySelector('.account-name').title = p.email || '';
    wrap.querySelector('.account-signout').addEventListener('click', signOut);
    if (old) old.replaceWith(wrap); else box.append(wrap);
    statusEl = wrap.querySelector('.account-status');
    setStatus(lastStatus);
  }
  let lastStatus = 'saved';
  function setStatus(state) {
    lastStatus = state;
    if (!statusEl) return;
    statusEl.dataset.state = state;
    statusEl.textContent = state === 'saving' ? 'Guardando tu avance…'
      : state === 'offline' ? 'Sin conexión: se guardará al reconectar'
      : '✓ Avance guardado en tu cuenta';
  }

  // Botón del navbar: "Iniciar sesión" sin cuenta, o nombre + "Salir" con la sesión abierta.
  function renderNav() {
    const header = document.querySelector('header');
    if (!header || header.querySelector('.nav-auth')) return;
    let el;
    if (user) {
      el = document.createElement('div');
      el.className = 'nav-auth nav-user';
      el.innerHTML = '<span class="nav-user-name"></span><button type="button" class="nav-signout">Salir</button>';
      const p = profile();
      const name = el.querySelector('.nav-user-name');
      name.textContent = String(p.full_name || p.email || '').split(' ')[0];
      name.title = p.email || '';
      el.querySelector('.nav-signout').addEventListener('click', signOut);
      addAdminLink(el);
    } else {
      el = document.createElement('button');
      el.type = 'button';
      el.className = 'nav-auth nav-login';
      el.setAttribute('aria-label', 'Iniciar sesión con Google');
      el.innerHTML = GOOGLE_ICON + '<span>Iniciar sesión</span>';
      el.addEventListener('click', signIn);
    }
    const search = header.querySelector('.search-trigger');
    const menu = header.querySelector('.mobile-menu');
    if (search) search.after(el); else if (menu) menu.before(el); else header.append(el);
  }

  // Enlace "Panel docente" solo para administradores (se consulta una vez por sesión del navegador).
  async function addAdminLink(container) {
    const cacheKey = 'tech01-is-admin-' + user.id;
    let admin = null;
    try { admin = sessionStorage.getItem(cacheKey); } catch (e) { /* nada */ }
    if (admin === null) {
      const { data, error } = await client.rpc('is_admin');
      if (error) return;
      admin = data ? '1' : '0';
      try { sessionStorage.setItem(cacheKey, admin); } catch (e) { /* nada */ }
    }
    if (admin !== '1') return;
    const link = document.createElement('a');
    link.className = 'nav-admin';
    link.href = 'admin.html';
    link.textContent = 'Panel docente';
    container.prepend(link);
  }

  function notice(text) {
    const el = document.createElement('div');
    el.className = 'lock-toast is-visible';
    el.setAttribute('role', 'status');
    el.textContent = text;
    document.body.append(el);
    setTimeout(() => el.remove(), 6000);
  }

  async function signIn(event) {
    const button = (event && event.currentTarget) || (screen && screen.querySelector('.auth-google'));
    if (button) button.disabled = true;
    const { error } = await client.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: location.origin + location.pathname, queryParams: { prompt: 'select_account' } }
    });
    if (!error) return;
    if (button) button.disabled = false;
    if (screen) showGate('login', 'No se pudo iniciar sesión: ' + error.message);
    else notice('No se pudo iniciar sesión: ' + error.message);
  }

  async function signOut() {
    signingOut = true;
    clearTimeout(timer);
    try { if (ready) await sync(); } catch (e) { /* se intentó guardar */ }
    try { await client.auth.signOut(); } catch (e) { /* la sesión local se borra igual */ }
    ls.remove(AUTH_KEY);
    clearLocal();
    location.href = 'index.html';
  }

  function loadSdk() {
    if (window.supabase && window.supabase.createClient) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = SDK_URL;
      s.onload = resolve;
      s.onerror = () => reject(new Error('sdk'));
      document.head.append(s);
    });
  }

  async function start() {
    // Mientras carga la librería de Supabase, la página protegida no queda en blanco.
    if (startedGated) domReady.then(() => { if (!user && !screen) showGate('loading', 'Cargando…'); });
    try {
      await loadSdk();
    } catch (e) {
      await domReady;
      if (startedGated) showGate('error', 'No se pudo conectar con el servidor del curso. Revisa tu conexión a internet y recarga la página.');
      else setStatus('offline');
      resolveReady(null);
      return;
    }
    client = window.supabase.createClient(CFG.url, CFG.anonKey, {
      auth: { storageKey: AUTH_KEY, persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' }
    });

    const params = new URLSearchParams(location.search);
    const oauthError = params.get('error_description') || params.get('error');

    // getSession espera a que Supabase canjee el ?code= de Google (y lo quite de la URL).
    // Por eso la URL no se toca antes: si se borra el código, la sesión nunca se crea.
    const { data, error } = await client.auth.getSession();
    const session = data && data.session;
    if (params.has('code') || oauthError) history.replaceState(null, '', location.pathname + location.hash);
    await domReady;
    if (!session) {
      if (error && hadToken) { setStatus('offline'); resolveReady(null); return; } // sin internet: se sigue con la copia local
      const message = oauthError ? 'No se pudo iniciar sesión: ' + oauthError : '';
      if (isPublic) { renderNav(); if (message) notice(message); resolveReady({ client, user: null }); return; }
      showGate('login', message);
      return;
    }
    user = session.user;

    // Otro estudiante usó este navegador: sus datos no se mezclan con los tuyos.
    const owner = ls.get(OWNER);
    if (owner && owner !== user.id) { clearLocal(); }
    ls.set(OWNER, user.id);

    perfil = await loadPerfil();
    let registeredNow = false;
    if (perfil && !perfil.registrado) { perfil = await showRegistro(); registeredNow = true; }

    if (startedGated || registeredNow) showGate('loading');
    renderAccount();
    renderNav();
    client.auth.onAuthStateChange(event => {
      if (event === 'SIGNED_OUT' && !signingOut) { clearLocal(); location.reload(); }
    });

    let changed = false;
    try { changed = await sync(); } catch (e) { /* sin conexión: se usa la copia local */ }
    ready = true;
    if (again) { again = false; schedule(); }
    if (changed || (owner && owner !== user.id)) {
      // El curso ya leyó el avance anterior: se recarga una vez para mostrar el de tu cuenta.
      let reloaded = null;
      try { reloaded = sessionStorage.getItem(RELOAD_FLAG); } catch (e) { /* nada */ }
      if (reloaded !== location.pathname) {
        try { sessionStorage.setItem(RELOAD_FLAG, location.pathname); } catch (e) { /* nada */ }
        location.reload();
        return;
      }
    }
    try { sessionStorage.removeItem(RELOAD_FLAG); } catch (e) { /* nada */ }
    hideGate();
    resolveReady({ client, user });
  }

  start();
})();
