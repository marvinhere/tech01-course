/* Entrega del proyecto final: el estudiante sube su index.html, ve el estado de la revisión
   y, cuando el docente la acepta, el enlace a su certificado. */
(() => {
  'use strict';
  const box = document.getElementById('entrega');
  if (!box) return;
  const BUCKET = 'proyectos';
  const MAX_BYTES = 10 * 1024 * 1024;
  let client = null, user = null;

  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };
  const fecha = iso => new Date(iso).toLocaleString('es-GT', { dateStyle: 'long', timeStyle: 'short' });

  function frame(children) {
    box.replaceChildren(el('h2', null, 'Entrega del proyecto final'), ...children);
  }
  function message(text) {
    frame([el('p', 'entrega-help', text)]);
  }

  async function load() {
    const [ent, cert] = await Promise.all([
      client.from('entregas').select('*').eq('user_id', user.id).maybeSingle(),
      client.from('certificados').select('codigo').eq('user_id', user.id).maybeSingle()
    ]);
    if (ent.error) throw ent.error;
    render(ent.data, cert.data && cert.data.codigo);
  }

  function render(entrega, codigo) {
    const parts = [];
    const estado = entrega ? entrega.estado : 'sin';
    const status = el('div', 'entrega-status is-' + estado);
    const title = el('b', null, {
      sin: 'Aún no has entregado tu videojuego',
      pendiente: '⏳ Entregado · pendiente de revisión',
      rechazado: '↺ Tu docente pidió correcciones',
      aceptado: '✓ ¡Proyecto aceptado!'
    }[estado]);
    status.append(title);
    if (entrega) status.append(el('span', null, 'Enviado el ' + fecha(entrega.enviado_at)));
    if (entrega && entrega.comentario) {
      const c = el('p', 'entrega-comment');
      c.append(el('b', null, 'Comentario del docente: '), document.createTextNode(entrega.comentario));
      status.append(c);
    }
    parts.push(status);

    if (estado === 'aceptado') {
      if (codigo) {
        const a = el('a', 'button', 'Ver y descargar mi certificado ↗');
        a.href = 'certificado.html?c=' + encodeURIComponent(codigo);
        parts.push(a);
      } else {
        parts.push(el('p', 'entrega-help', 'Tu certificado se está generando. Recarga la página en unos momentos.'));
      }
      frame(parts);
      return;
    }

    parts.push(el('p', 'entrega-help', estado === 'sin'
      ? 'Cuando termines los ocho pasos, descarga el archivo index.html desde ChatGPT y súbelo aquí. Tu docente lo revisará; si lo acepta, se generará tu certificado automáticamente.'
      : 'Puedes subir una nueva versión de tu archivo. Reemplazará a la anterior y volverá a quedar pendiente de revisión.'));

    const form = el('form', 'entrega-form');
    const input = el('input');
    input.type = 'file';
    input.accept = '.html,.htm,text/html';
    input.required = true;
    input.setAttribute('aria-label', 'Archivo index.html de tu videojuego');
    const button = el('button', 'button', estado === 'sin' ? 'Subir mi proyecto' : 'Subir nueva versión');
    button.type = 'submit';
    const msg = el('p', 'entrega-msg');
    msg.setAttribute('role', 'status');
    form.append(input, button);
    form.addEventListener('submit', async event => {
      event.preventDefault();
      const file = input.files && input.files[0];
      if (!file) return;
      button.disabled = true;
      msg.className = 'entrega-msg';
      msg.textContent = 'Subiendo tu proyecto…';
      try {
        await upload(file);
        await load();
      } catch (e) {
        msg.className = 'entrega-msg is-error';
        msg.textContent = e.message || 'No se pudo subir el archivo. Inténtalo de nuevo.';
        button.disabled = false;
      }
    });
    parts.push(form, msg);
    frame(parts);
  }

  async function upload(file) {
    if (!/\.html?$/i.test(file.name)) throw new Error('El archivo debe ser .html (por ejemplo, index.html).');
    if (file.size > MAX_BYTES) throw new Error('El archivo pesa más de 10 MB.');
    const text = await file.text();
    if (!/<html|<script|<canvas/i.test(text)) throw new Error('Ese archivo no parece ser tu videojuego. Sube el index.html que descargaste de ChatGPT.');
    const blob = new Blob([text], { type: 'text/html' });
    const up = await client.storage.from(BUCKET).upload(user.id + '/proyecto.html', blob, { upsert: true, contentType: 'text/html' });
    if (up.error) throw new Error('No se pudo subir el archivo: ' + up.error.message);
    const reg = await client.rpc('registrar_entrega');
    if (reg.error) throw new Error(reg.error.message);
  }

  async function start() {
    const cloud = window.TECH01_CLOUD;
    if (!cloud || !cloud.enabled) {
      message('Para entregar tu proyecto, abre el curso en línea e inicia sesión con tu cuenta de Google.');
      return;
    }
    message('Cargando tu entrega…');
    const session = await cloud.ready;
    if (!session || !session.user) {
      message('No se pudo conectar con el servidor del curso. Revisa tu conexión y recarga la página.');
      return;
    }
    client = session.client;
    user = session.user;
    try { await load(); } catch (e) { message('No se pudo cargar tu entrega: ' + (e.message || 'error de conexión') + '.'); }
  }

  start();
})();
