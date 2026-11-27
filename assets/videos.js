/* Keep the original embedded players visible. Use the actual HTTP(S) origin when available. */
(function (root) {
  'use strict';
  function initializeVideos(env) {
    const doc = env.document;
    const cards = Array.from(doc.querySelectorAll('.youtube-video'));
    if (!cards.length) return;
    const hosted = /^https?:$/.test(env.location.protocol);
    const active = [];
    function showAlternative(card, explanation, title) {
      card.querySelector('.video-frame').hidden = false;
      card.querySelector('.video-local-message').hidden = true;
      card.querySelector('[data-video-explanation]').textContent = explanation;
      card.querySelector('.video-local-message h3').textContent = title;
      card.querySelector('[data-video-status]').textContent = explanation;
    }
    cards.forEach(function (card, index) {
      const frame = card.querySelector('iframe');
      if (!hosted) {
        frame.src = frame.dataset.src;
        frame.referrerPolicy = 'strict-origin-when-cross-origin';
        card.querySelector('.video-frame').hidden = false;
        card.querySelector('.video-local-message').hidden = true;
        card.querySelector('[data-video-status]').textContent = 'Para reproducir aquí, abre el curso con INICIAR-CURSO.';
        return;
      }
      const url = new URL(frame.dataset.src);
      url.searchParams.set('origin', env.location.origin);
      frame.id = 'tech01-youtube-' + index;
      frame.referrerPolicy = 'strict-origin-when-cross-origin';
      frame.src = url.href;
      card.querySelector('.video-frame').hidden = false;
      card.querySelector('.video-local-message').hidden = true;
      card.querySelector('[data-video-status]').textContent = 'Reproduce tu clase aquí';
      active.push({ card: card, frame: frame });
    });
    if (!active.length) return;
    function bindPlayers() {
      active.forEach(function (entry) {
        if (entry.frame.dataset.apiBound === 'true') return;
        try {
          new env.YT.Player(entry.frame.id, {
            events: {
              onError: function (event) {
                const reason = Number(event.data) === 153
                  ? 'YouTube no pudo identificar esta página. Puedes seguir con la clase abriendo el video directamente en YouTube.'
                  : 'Este video no pudo reproducirse dentro de la página. Abre YouTube para continuar la clase.';
                showAlternative(entry.card, reason, 'Sigamos aprendiendo en YouTube.');
              }
            }
          });
          entry.frame.dataset.apiBound = 'true';
        } catch (error) {
          // The direct link remains available if the optional API is blocked.
        }
      });
    }
    if (env.YT && typeof env.YT.Player === 'function') {
      bindPlayers();
    } else {
      const previous = env.onYouTubeIframeAPIReady;
      env.onYouTubeIframeAPIReady = function () {
        try { if (typeof previous === 'function') previous(); }
        finally { bindPlayers(); }
      };
      if (!doc.getElementById('youtube-iframe-api')) {
        const script = doc.createElement('script');
        script.id = 'youtube-iframe-api';
        script.src = 'https://www.youtube.com/iframe_api';
        script.async = true;
        script.referrerPolicy = 'strict-origin-when-cross-origin';
        doc.head.appendChild(script);
      }
    }
  }
  if (typeof module === 'object' && module.exports) module.exports = { initializeVideos: initializeVideos };
  else initializeVideos(root);
})(typeof window === 'object' ? window : globalThis);
