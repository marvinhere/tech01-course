/* Bloquea el avance de una actividad integrada (Robi, Arduino…) hasta completarla. */
(() => {
  'use strict';
  const gate = document.querySelector('[data-robi-gate]');
  if (!gate) return;
  const total = Number(gate.dataset.total) || 8;
  const game = gate.dataset.game;
  const key = gate.dataset.storage;
  const unit = gate.dataset.unit || 'retos';
  const unitOne = gate.dataset.unitOne || 'reto';
  const lockText = gate.dataset.lockText || ('Supera los ' + total + ' retos de Robi para completar esta actividad y seguir con el curso.');
  const frame = document.querySelector('iframe[data-robi-game]');
  const completion = document.querySelector('.completion');
  const button = completion && completion.querySelector('.complete-button');
  const nextLinks = Array.from(document.querySelectorAll('.page-navigation a:last-child, [data-gate-next]'));
  const count = gate.querySelector('[data-gate-count]');
  const bar = gate.querySelector('[data-gate-bar]');
  const message = gate.querySelector('[data-gate-msg]');
  let passed = 0;
  let unlocked = false; // la actividad lo activa cuando el estudiante falla dos veces (p. ej. Arduino)
  let autoMarked = false;

  if (completion) {
    const lockMessage = document.createElement('p');
    lockMessage.className = 'gate-lock-msg';
    lockMessage.textContent = lockText;
    completion.querySelector('div').append(lockMessage);
  }

  function fromStorage() {
    try {
      const saved = JSON.parse(localStorage.getItem(key) || '{}');
      if (saved && saved.unlocked === true) unlocked = true;
      if (saved && typeof saved.passed === 'number') return saved.passed;
      let n = 0;
      for (let i = 0; i < total; i++) if (saved[i]) n++;
      return n;
    } catch (e) {
      return 0;
    }
  }

  const isAdmin = () => { try { return localStorage.getItem('tech01-admin') === '1'; } catch (e) { return false; } };

  function apply() {
    const passedAll = passed >= total;
    const admin = isAdmin() && !passedAll && !unlocked;
    const done = passedAll || unlocked || admin;
    if (count) count.textContent = passed + ' / ' + total;
    if (bar) { bar.max = total; bar.value = passed; }
    if (message) {
      message.textContent = done
        ? '¡Completaste los ' + total + ' ' + unit + '! La siguiente lección ya está desbloqueada.'
        : passed === 0
          ? 'Completa los ' + total + ' ' + unit + ' para desbloquear la siguiente lección.'
          : 'Vas muy bien. Te faltan ' + (total - passed) + ' ' + (total - passed === 1 ? unitOne : unit) + ' para desbloquear la siguiente lección.';
    }
    gate.classList.toggle('is-done', done);
    if (completion) completion.classList.toggle('is-locked', !done);
    nextLinks.forEach(link => {
      link.classList.toggle('is-locked', !done);
      link.setAttribute('aria-disabled', String(!done));
      if (done) link.removeAttribute('tabindex'); else link.setAttribute('tabindex', '-1');
    });
    if (admin && message) message.textContent = 'Modo administrador: actividad desbloqueada sin completar los ' + unit + '.';
    if (unlocked && !passedAll && message) message.textContent = 'Fallaste dos veces, así que ya puedes seguir con la siguiente lección. Vuelve cuando quieras para terminar los ' + unit + ' que faltan.';
    if ((passedAll || unlocked) && !autoMarked) {
      autoMarked = true;
      if (button && button.getAttribute('aria-pressed') !== 'true') button.click();
    }
  }

  function update(value, unlock) {
    const n = Math.min(total, Math.max(0, Number(value) || 0));
    let changed = false;
    if (n > passed) { passed = n; changed = true; }
    if (unlock === true && !unlocked) { unlocked = true; changed = true; }
    if (changed) apply();
  }

  // Impide avanzar mientras la actividad esté bloqueada.
  document.addEventListener('click', event => {
    const blocked = event.target.closest('a.is-locked, .completion.is-locked .complete-button');
    if (!blocked) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    gate.scrollIntoView({ behavior: 'smooth', block: 'center' });
    gate.classList.remove('is-pulsing');
    void gate.offsetWidth;
    gate.classList.add('is-pulsing');
  }, true);

  window.addEventListener('message', event => {
    if (!frame || event.source !== frame.contentWindow) return;
    const data = event.data;
    if (!data || (data.type !== 'tech01-robi' && data.type !== 'tech01-activity') || data.game !== game) return;
    update(data.passed, data.unlocked);
  });
  // Si el juego se abre en otra pestaña, el avance llega por el almacenamiento compartido.
  window.addEventListener('storage', event => { if (event.key === key) { const n = fromStorage(); update(n, unlocked); apply(); } });
  window.addEventListener('tech01-admin-change', apply);

  passed = fromStorage();
  apply();
})();
