/* Panel docente: revisar entregas del proyecto final (descargar, probar, aceptar o rechazar)
   y ver el avance de todos los estudiantes. Al aceptar, Supabase emite el certificado. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const status = $('adminStatus');
  let client = null;
  let filter = 'pendiente';
  let students = new Map(), entregas = [], certs = new Map();

  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };
  const fecha = iso => iso ? new Date(iso).toLocaleString('es-GT', { dateStyle: 'medium', timeStyle: 'short' }) : '—';
  const ESTADOS = { pendiente: 'Pendiente', aceptado: 'Aceptado', rechazado: 'Rechazado' };
  const nameOf = id => { const s = students.get(id); return (s && (s.full_name || s.email)) || 'Estudiante sin nombre'; };
  const slug = text => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'estudiante';

  async function load() {
    const [p, e, c] = await Promise.all([
      client.from('student_progress').select('user_id,full_name,email,data,updated_at,lugar_estudio,edad,grado,registrado_at'),
      client.from('entregas').select('*').order('enviado_at', { ascending: false }),
      client.from('certificados').select('codigo,user_id,nombre')
    ]);
    const error = p.error || e.error || c.error;
    if (error) throw error;
    students = new Map(p.data.map(s => [s.user_id, s]));
    entregas = e.data;
    certs = new Map(c.data.map(x => [x.user_id, x]));
    renderEntregas();
    renderStudents();
  }

  function renderEntregas() {
    const body = $('entregasBody');
    const list = entregas.filter(x => filter === 'todas' || x.estado === filter);
    document.querySelectorAll('[data-filter]').forEach(b => {
      const f = b.dataset.filter;
      const n = f === 'todas' ? entregas.length : entregas.filter(x => x.estado === f).length;
      b.textContent = { pendiente: 'Pendientes', aceptado: 'Aceptadas', rechazado: 'Rechazadas', todas: 'Todas' }[f] + ' (' + n + ')';
      b.setAttribute('aria-pressed', String(f === filter));
    });
    if (!list.length) {
      const tr = el('tr'); const td = el('td', 'admin-empty', 'No hay entregas en esta lista.');
      td.colSpan = 4; tr.append(td); body.replaceChildren(tr);
      return;
    }
    body.replaceChildren(...list.map(x => {
      const s = students.get(x.user_id) || {};
      const tr = el('tr');
      const who = el('td');
      who.append(el('b', null, nameOf(x.user_id)), el('small', null, s.email || ''));
      const state = el('td');
      state.append(el('span', 'estado-badge is-' + x.estado, ESTADOS[x.estado]));
      if (x.comentario) state.append(el('small', null, x.comentario));
      const cert = certs.get(x.user_id);
      if (cert) {
        const a = el('a', 'admin-cert', cert.codigo + ' ↗');
        a.href = 'certificado.html?c=' + encodeURIComponent(cert.codigo);
        a.target = '_blank';
        a.rel = 'noopener';
        state.append(a);
      }
      const actions = el('td', 'admin-actions');
      const btn = (label, cls, fn) => { const b = el('button', cls, label); b.type = 'button'; b.addEventListener('click', () => fn(x, b)); return b; };
      actions.append(
        btn('Descargar', 'admin-btn', download),
        btn('Probar', 'admin-btn', play),
        btn(x.estado === 'aceptado' ? 'Editar nombre' : 'Aceptar', 'admin-btn is-accept', y => review(y, true)),
        btn(x.estado === 'aceptado' ? 'Revocar' : 'Rechazar', 'admin-btn is-reject', y => review(y, false))
      );
      tr.append(who, el('td', null, fecha(x.enviado_at)), state, actions);
      return tr;
    }));
  }

  function renderStudents() {
    const total = (window.COURSE_ORDER || []).length;
    const rows = Array.from(students.values()).sort((a, b) => (a.full_name || '').localeCompare(b.full_name || ''));
    $('estudiantesCount').textContent = rows.length + (rows.length === 1 ? ' estudiante registrado' : ' estudiantes registrados');
    const byUser = new Map(entregas.map(x => [x.user_id, x]));
    $('estudiantesBody').replaceChildren(...rows.map(s => {
      const progress = (s.data && s.data['tech01-progress-v1']) || {};
      const done = Array.isArray(progress.completed)
        ? (total ? progress.completed.filter(id => window.COURSE_ORDER.includes(id)).length : progress.completed.length) : 0;
      const quiz = progress.quiz && typeof progress.quiz.score === 'number' ? progress.quiz.score + ' / 10' : '—';
      const ent = byUser.get(s.user_id);
      const tr = el('tr');
      const who = el('td');
      who.append(el('b', null, s.full_name || s.email || '—'), el('small', null, s.email || ''));
      const reg = el('td');
      if (s.registrado_at) {
        reg.append(el('b', null, s.lugar_estudio || '—'),
          el('small', null, [s.grado, s.edad != null ? s.edad + ' años' : ''].filter(Boolean).join(' · ')),
          el('small', null, 'Registrado: ' + fecha(s.registrado_at)));
      } else reg.append(el('small', null, 'Sin completar'));
      const prog = el('td');
      const pct = total ? Math.round(done / total * 100) : 0;
      const bar = el('progress'); bar.max = 100; bar.value = pct;
      prog.append(bar, el('small', null, total ? done + ' de ' + total + ' páginas · ' + pct + ' %' : done + ' páginas'));
      const proj = el('td');
      proj.append(el('span', 'estado-badge is-' + (ent ? ent.estado : 'sin'), ent ? ESTADOS[ent.estado] : 'Sin entregar'));
      tr.append(who, reg, prog, el('td', null, quiz), proj, el('td', null, fecha(s.updated_at)));
      return tr;
    }));
  }

  async function fetchFile(x) {
    const { data, error } = await client.storage.from('proyectos').download(x.archivo);
    if (error) throw error;
    return data.text();
  }

  async function download(x, button) {
    button.disabled = true;
    try {
      const text = await fetchFile(x);
      // Se descarga como archivo (no se abre aquí) para que el código del estudiante no corra en este sitio.
      const url = URL.createObjectURL(new Blob([text], { type: 'application/octet-stream' }));
      const a = el('a');
      a.href = url;
      a.download = slug(nameOf(x.user_id)) + '-proyecto.html';
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    } catch (e) {
      alert('No se pudo descargar el archivo: ' + e.message);
    } finally { button.disabled = false; }
  }

  async function play(x, button) {
    button.disabled = true;
    try {
      const text = await fetchFile(x);
      $('playTitle').textContent = nameOf(x.user_id);
      // iframe aislado (sandbox sin allow-same-origin): el juego no puede leer la sesión del docente.
      $('playFrame').srcdoc = text;
      $('playDialog').showModal();
    } catch (e) {
      alert('No se pudo abrir el juego: ' + e.message);
    } finally { button.disabled = false; }
  }
  $('playClose').addEventListener('click', () => $('playDialog').close());
  $('playDialog').addEventListener('close', () => { $('playFrame').srcdoc = ''; });

  let current = null;
  function review(x, accept) {
    current = { x, accept };
    const s = students.get(x.user_id) || {};
    const cert = certs.get(x.user_id);
    $('reviewTitle').textContent = accept
      ? (x.estado === 'aceptado' ? 'Editar nombre del certificado' : 'Aceptar proyecto y emitir certificado')
      : (x.estado === 'aceptado' ? 'Revocar aceptación y certificado' : 'Rechazar y pedir correcciones');
    $('reviewStudent').textContent = nameOf(x.user_id) + (s.email ? ' · ' + s.email : '');
    $('reviewNameField').hidden = !accept;
    $('reviewName').value = (cert && cert.nombre) || s.full_name || '';
    $('reviewName').required = accept;
    $('reviewComment').value = x.estado === (accept ? 'aceptado' : 'rechazado') ? (x.comentario || '') : '';
    $('reviewComment').required = !accept;
    $('reviewCommentHint').textContent = accept ? '(opcional)' : '(explica qué debe corregir)';
    $('reviewSubmit').textContent = accept ? (x.estado === 'aceptado' ? 'Guardar' : 'Aceptar y emitir certificado') : (x.estado === 'aceptado' ? 'Revocar' : 'Rechazar');
    $('reviewSubmit').disabled = false;
    $('reviewMsg').textContent = '';
    $('reviewDialog').showModal();
    (accept ? $('reviewName') : $('reviewComment')).focus();
  }
  $('reviewCancel').addEventListener('click', () => $('reviewDialog').close());
  $('reviewForm').addEventListener('submit', async event => {
    event.preventDefault();
    if (!current) return;
    $('reviewSubmit').disabled = true;
    $('reviewMsg').className = 'entrega-msg';
    $('reviewMsg').textContent = 'Guardando…';
    const { error } = await client.rpc('revisar_entrega', {
      p_user: current.x.user_id,
      p_aceptar: current.accept,
      p_comentario: $('reviewComment').value,
      p_nombre: current.accept ? $('reviewName').value : null
    });
    if (error) {
      $('reviewMsg').className = 'entrega-msg is-error';
      $('reviewMsg').textContent = error.message;
      $('reviewSubmit').disabled = false;
      return;
    }
    $('reviewDialog').close();
    await load().catch(e => alert('Se guardó, pero no se pudo actualizar la lista: ' + e.message));
  });

  document.querySelectorAll('[data-filter]').forEach(b => b.addEventListener('click', () => { filter = b.dataset.filter; renderEntregas(); }));

  async function start() {
    const cloud = window.TECH01_CLOUD;
    if (!cloud || !cloud.enabled) { status.textContent = 'El panel solo funciona en el sitio en línea, con Supabase configurado.'; return; }
    const session = await cloud.ready;
    if (!session || !session.user) { status.textContent = 'No se pudo conectar con el servidor. Recarga la página.'; return; }
    client = session.client;
    const { data: isAdmin, error } = await client.rpc('is_admin');
    if (error || !isAdmin) {
      status.textContent = error ? 'No se pudo comprobar tu acceso: ' + error.message
        : 'Esta página es solo para el docente. Tu cuenta (' + (session.user.email || '') + ') no tiene acceso.';
      return;
    }
    try {
      await load();
      status.textContent = 'Revisa los proyectos entregados. Al aceptar uno, el certificado del estudiante se genera automáticamente.';
      $('adminApp').hidden = false;
    } catch (e) {
      status.textContent = 'No se pudieron cargar los datos: ' + e.message;
    }
  }
  start();
})();
