/* Certificado público: se consulta por código (?c=TECH01-XXXX-XXXX), se verifica en Supabase
   y se puede descargar como PDF con la impresión del navegador. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const code = (new URLSearchParams(location.search).get('c') || '').trim().toUpperCase();

  function showSearch(text) {
    $('certStatus').textContent = text;
    $('certSearch').hidden = false;
    $('certCode').value = code;
  }
  $('certSearch').addEventListener('submit', event => {
    event.preventDefault();
    const value = $('certCode').value.trim().toUpperCase();
    if (value) location.href = 'certificado.html?c=' + encodeURIComponent(value);
  });

  function render(cert) {
    const url = location.origin + location.pathname + '?c=' + encodeURIComponent(cert.codigo);
    const date = new Date(cert.emitido_at).toLocaleDateString('es-GT', { dateStyle: 'long' });
    document.title = 'Certificado de ' + cert.nombre + ' · TECH01';
    $('certName').textContent = cert.nombre;
    $('certDate').textContent = 'Emitido el ' + date;
    $('certCodeText').textContent = cert.codigo;
    $('certUrl').textContent = url.replace(/^https?:\/\//, '');
    try {
      const qr = window.qrcode(0, 'M');
      qr.addData(url);
      qr.make();
      $('certQr').src = qr.createDataURL(4, 0);
    } catch (e) { $('certQr').hidden = true; }
    $('certStatus').innerHTML = '<span class="cert-valid">✓ Certificado válido</span> emitido el ' + date + '.';
    $('certButtons').hidden = false;
    $('cert').hidden = false;
    $('certPrint').addEventListener('click', () => window.print());
    $('certCopy').addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(url); $('certCopy').textContent = '¡Enlace copiado!'; }
      catch (e) { prompt('Copia este enlace:', url); }
    });
  }

  async function start() {
    if (!code) { showSearch('Escribe el código que aparece en el certificado para comprobar que es auténtico.'); return; }
    const cloud = window.TECH01_CLOUD;
    const session = cloud && cloud.enabled ? await cloud.ready : null;
    if (!session || !session.client) { showSearch('No se pudo conectar con el servidor del curso. Recarga la página.'); return; }
    const { data, error } = await session.client.rpc('ver_certificado', { p_codigo: code });
    if (error) { showSearch('No se pudo verificar el certificado: ' + error.message); return; }
    if (!data || !data.length) { showSearch('No existe ningún certificado con el código ' + code + '.'); return; }
    render(data[0]);
  }
  start();
})();
