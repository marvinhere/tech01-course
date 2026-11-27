/* Avance obligatorio: cada página del curso se desbloquea al completar la anterior.
   Las páginas siguen el orden de COURSE_ORDER; un módulo se desbloquea cuando el anterior está completo. */
(() => {
  'use strict';
  const ORDER = window.COURSE_ORDER || [];
  const LINKS = window.COURSE_LINKS || {};
  const MODULES = window.COURSE_MODULES || [];
  const KEY = 'tech01-progress-v1';
  if (!ORDER.length) return;

  // Páginas de resumen de cada módulo (índice = número de módulo).
  const MODULE_PAGES = ['bienvenida.html', 'semana-1.html', 'semana-2.html', 'semana-3.html', 'semana-4.html', 'semana-5.html'];
  // Páginas complementarias que se abren al terminar el curso.
  const AFTER_COURSE = ['actividad.html'];
  const pageId = {};
  Object.keys(LINKS).forEach(id => { pageId[LINKS[id]] = id; });

  function completed() {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) || 'null');
      return saved && Array.isArray(saved.completed) ? saved.completed : [];
    } catch (e) {
      return null; // Sin almacenamiento no se puede comprobar el avance: no se bloquea nada.
    }
  }

  function fileOf(href) {
    try {
      const url = new URL(href, location.href);
      if (url.origin !== location.origin && location.protocol !== 'file:') return null;
      return url.pathname.split('/').pop() || 'index.html';
    } catch (e) {
      return null;
    }
  }

  let done = [];
  let firstPending = 0;
  // Modo administrador (truco): escribe "tech01" en cualquier página para activarlo o desactivarlo.
  const ADMIN_KEY = 'tech01-admin';
  function isAdmin() {
    try { return localStorage.getItem(ADMIN_KEY) === '1'; } catch (e) { return false; }
  }

  function evaluate() {
    if (isAdmin()) { firstPending = ORDER.length; return; }
    const list = completed();
    if (list === null) { firstPending = ORDER.length; return; }
    done = list;
    firstPending = ORDER.findIndex(id => !done.includes(id));
    if (firstPending < 0) firstPending = ORDER.length;
  }

  // Devuelve el id de la página pendiente que bloquea un archivo, o null si está abierto.
  function blockerFor(file) {
    if (!file) return null;
    let index = -1;
    if (AFTER_COURSE.includes(file)) index = ORDER.length;
    else if (pageId[file] !== undefined) index = ORDER.indexOf(pageId[file]);
    if (index < 0 || index <= firstPending) return null;
    return ORDER[firstPending];
  }

  // Las páginas de cada semana siempre se pueden abrir para ver su ruta;
  // solo se marca con candado el módulo que todavía no se ha alcanzado.
  function moduleLocked(file) {
    const m = MODULE_PAGES.indexOf(file);
    if (m < 0) return false;
    const first = (MODULES[m] || [])[0];
    const index = first ? ORDER.indexOf(first) : -1;
    return index > firstPending;
  }

  function setLock(link, blocker) {
    const locked = !!blocker;
    const was = link.classList.contains('course-locked');
    link.classList.toggle('course-locked', locked);
    if (locked) {
      link.setAttribute('aria-disabled', 'true');
      link.setAttribute('title', 'Bloqueado: primero completa las lecciones anteriores');
    } else if (was) {
      link.removeAttribute('aria-disabled');
      link.removeAttribute('title');
    }
  }

  function apply() {
    evaluate();
    document.querySelectorAll('a[href]').forEach(link => {
      if (link.closest('#searchResults')) return;
      const file = fileOf(link.getAttribute('href'));
      setLock(link, blockerFor(file));
      const locked = moduleLocked(file);
      link.classList.toggle('module-locked', locked);
      if (locked) link.setAttribute('title', 'Módulo bloqueado: puedes ver su ruta, pero sus lecciones se abren al terminar el módulo anterior');
      else if (link.classList.contains('module-link') || link.classList.contains('module-card')) link.removeAttribute('title');
    });
    // Íconos de candado en el menú lateral, la lista de lecciones y las tarjetas del inicio.
    document.querySelectorAll('.side-check').forEach(el => {
      const link = el.closest('a');
      if (link && (link.classList.contains('course-locked') || link.classList.contains('module-locked'))) el.textContent = '🔒';
      else if (el.textContent === '🔒') el.textContent = '';
    });
    document.querySelectorAll('.done-dot').forEach(el => {
      const link = el.closest('a');
      if (link && link.classList.contains('course-locked')) el.textContent = '🔒';
      else if (el.textContent === '🔒') el.textContent = '';
    });
    document.querySelectorAll('.module-card').forEach(card => {
      const icon = card.querySelector('.card-top span:last-child');
      if (icon) icon.textContent = card.classList.contains('module-locked') ? '🔒' : '↗';
    });
    lockCurrentPage();
  }

  // Si se abre directamente una página bloqueada, se oculta su contenido.
  let pageLocked = false;
  function lockCurrentPage() {
    const blocker = blockerFor(fileOf(location.href));
    const main = document.getElementById('main');
    if (!main) return;
    if (blocker && !pageLocked) {
      pageLocked = true;
      document.body.classList.add('page-locked');
      const box = document.createElement('div');
      box.className = 'lock-screen';
      box.innerHTML = '<span class="lock-screen-icon" aria-hidden="true">🔒</span>' +
        '<h1>Esta lección todavía está bloqueada</h1>' +
        '<p>En TECH01 avanzas paso a paso: completa primero las lecciones anteriores para desbloquear esta.</p>' +
        '<a class="button" href=""></a>';
      const link = box.querySelector('a');
      link.href = LINKS[blocker] || 'contenido.html';
      link.textContent = 'Ir a la lección pendiente →';
      const crumb = main.querySelector('.breadcrumb');
      if (crumb) crumb.after(box); else main.prepend(box);
    } else if (!blocker && pageLocked) {
      pageLocked = false;
      document.body.classList.remove('page-locked');
      const box = main.querySelector('.lock-screen');
      if (box) box.remove();
    }
  }

  function toast(text) {
    let el = document.querySelector('.lock-toast');
    if (!el) {
      el = document.createElement('div');
      el.className = 'lock-toast';
      el.setAttribute('role', 'status');
      document.body.append(el);
    }
    el.textContent = text;
    el.classList.add('is-visible');
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => el.classList.remove('is-visible'), 3200);
  }

  // Bloquea los clics hacia páginas bloqueadas (también en los resultados del buscador)
  // y evita desmarcar una página ya completada.
  document.addEventListener('click', event => {
    const button = event.target.closest('.complete-button');
    if (button && button.getAttribute('aria-pressed') === 'true') {
      event.preventDefault();
      event.stopImmediatePropagation();
      toast('Esta página ya está completada. Tu avance no se puede deshacer.');
      return;
    }
    const link = event.target.closest('a[href]');
    if (!link) return;
    const blocker = blockerFor(fileOf(link.getAttribute('href')));
    if (!blocker) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const current = pageId[fileOf(location.href)];
    toast(current === blocker
      ? 'Completa esta página para continuar.'
      : 'Bloqueado. Primero completa las lecciones anteriores.');
  }, true);

  // Se vuelve a evaluar cada vez que el curso guarda el avance.
  try {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      original.apply(this, arguments);
      if (key === KEY) setTimeout(apply, 0);
    };
  } catch (e) { /* sin almacenamiento no hay bloqueo */ }
  window.addEventListener('storage', event => { if (event.key === KEY) apply(); });

  function renderAdminBadge() {
    const on = isAdmin();
    document.body.classList.toggle('admin-mode', on);
    let badge = document.querySelector('.admin-badge');
    if (on && !badge) {
      badge = document.createElement('div');
      badge.className = 'admin-badge';
      badge.textContent = '🔓 Modo administrador · escribe tech01 para salir';
      document.body.append(badge);
    } else if (!on && badge) badge.remove();
  }

  let typed = '';
  document.addEventListener('keydown', event => {
    const target = event.target;
    if (target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
    if (event.ctrlKey || event.metaKey || event.altKey || event.key.length !== 1) return;
    typed = (typed + event.key.toLowerCase()).slice(-6);
    if (typed !== 'tech01') return;
    typed = '';
    const on = !isAdmin();
    try {
      if (on) localStorage.setItem(ADMIN_KEY, '1'); else localStorage.removeItem(ADMIN_KEY);
    } catch (e) { return; }
    apply();
    renderAdminBadge();
    window.dispatchEvent(new CustomEvent('tech01-admin-change', { detail: { on } }));
    toast(on ? '🔓 Truco activado: todo el curso está desbloqueado.' : '🔒 Truco desactivado: vuelve el avance paso a paso.');
  });
  window.addEventListener('storage', event => {
    if (event.key === ADMIN_KEY) { apply(); renderAdminBadge(); window.dispatchEvent(new CustomEvent('tech01-admin-change')); }
  });

  apply();
  renderAdminBadge();
})();
