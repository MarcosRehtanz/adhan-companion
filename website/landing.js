/* ==========================================================================
   Adhani — Interacciones de la landing: carrusel del escaparate, modal de video
   de Windows (marco dorado), selector de acento y fondo islámico dinámico.
   Sin dependencias.
   ========================================================================== */

(function () {
  'use strict';

  /* ---------------- Carrusel "Una experiencia diseñada para tu tranquilidad" ---------------- */

  var carousel = document.getElementById('experiencia');
  if (carousel) {
    var track = carousel.querySelector('.showcase-track');
    var slides = Array.prototype.slice.call(carousel.querySelectorAll('.showcase-pane'));
    var dotsBox = carousel.querySelector('.carousel-dots');
    // Flechas: primero dentro del carrusel; si no existen, buscarlas en todo el documento
    var btnPrev = carousel.querySelector('.carousel-arrow.prev') || document.querySelector('.carousel-arrow.prev');
    var btnNext = carousel.querySelector('.carousel-arrow.next') || document.querySelector('.carousel-arrow.next');
    var index = 0;
    var autoTimer = null;
    var AUTO_MS = 6500;

    // Los dots se generan desde las diapositivas
    slides.forEach(function (_, i) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'carousel-dot' + (i === 0 ? ' active' : '');
      b.setAttribute('aria-label', 'Ir a la vista ' + (i + 1));
      b.addEventListener('click', function () { go(i, true); });
      dotsBox.appendChild(b);
    });
    var dots = Array.prototype.slice.call(dotsBox.children);

    function go(i, user) {
      index = (i + slides.length) % slides.length;
      track.style.transform = 'translateX(-' + (index * 100) + '%)';
      slides.forEach(function (s, k) { s.classList.toggle('active', k === index); });
      dots.forEach(function (d, k) { d.classList.toggle('active', k === index); });
      if (user) restartAuto();
    }

    function restartAuto() {
      if (autoTimer) clearInterval(autoTimer);
      autoTimer = setInterval(function () { go(index + 1); }, AUTO_MS);
    }

    btnPrev.addEventListener('click', function () { go(index - 1, true); });
    btnNext.addEventListener('click', function () { go(index + 1, true); });

    // Pausar el automático con hover/focus (accesibilidad) y reanudar al salir
    carousel.addEventListener('mouseenter', function () { if (autoTimer) clearInterval(autoTimer); });
    carousel.addEventListener('mouseleave', restartAuto);
    carousel.addEventListener('focusin', function () { if (autoTimer) clearInterval(autoTimer); });
    carousel.addEventListener('focusout', restartAuto);

    // Deslizamiento por gesto (táctil)
    var startX = null;
    track.addEventListener('touchstart', function (e) { startX = e.touches[0].clientX; }, { passive: true });
    track.addEventListener('touchend', function (e) {
      if (startX === null) return;
      var dx = e.changedTouches[0].clientX - startX;
      if (Math.abs(dx) > 45) go(index + (dx < 0 ? 1 : -1), true);
      startX = null;
    }, { passive: true });

    // Flechas del teclado cuando el carrusel tiene foco
    carousel.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowRight') go(index + 1, true);
      else if (e.key === 'ArrowLeft') go(index - 1, true);
    });

    go(0);
    restartAuto();
  }

  /* ---------------- Modal de video de Windows (marco dorado metalizado) ---------------- */

  var modal = document.getElementById('video-modal');
  var openBtn = document.getElementById('open-video-windows');
  if (modal && openBtn) {
    // El atributo hidden del HTML se quita al abrir; si el navegador no lo soporta, usar clase.
    var video = modal.querySelector('video');
    var playBtn = modal.querySelector('[data-video-toggle]');
    var closeBtn = modal.querySelector('[data-video-close]');
    var lastFocus = null;

    function setToggleLabel() {
      if (!playBtn || !video) return;
      playBtn.querySelector('span').textContent = video.paused ? 'Reproducir' : 'Pausar';
    }

    function openModal() {
      lastFocus = document.activeElement;
      modal.hidden = false;
      modal.classList.add('is-open'); // display:flex primero (sin transición aún)
      requestAnimationFrame(function () {
        requestAnimationFrame(function () { modal.classList.add('shown'); }); // luego el fade
      });
      document.body.style.overflow = 'hidden';
      try { video.currentTime = 0; } catch (_) {}
      var p = video.play();
      if (p && p.catch) p.catch(function () {});
      closeBtn.focus();
    }

    function closeModal() {
      modal.classList.remove('shown');
      document.body.style.overflow = '';
      setTimeout(function () {
        modal.classList.remove('is-open');
        modal.hidden = true;
      }, 280);
      if (lastFocus && lastFocus.focus) lastFocus.focus();
    }

    openBtn.addEventListener('click', function (ev) {
      ev.preventDefault();
      openModal();
    });
    closeBtn.addEventListener('click', closeModal);
    modal.addEventListener('click', function (ev) {
      if (ev.target === modal) closeModal();
    });
    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' && !modal.hidden) closeModal();
    });
    if (playBtn) {
      playBtn.addEventListener('click', function () {
        if (video.paused) { video.play(); } else { video.pause(); }
      });
      video.addEventListener('play', setToggleLabel);
      video.addEventListener('pause', setToggleLabel);
      video.addEventListener('ended', setToggleLabel);
    }
  }

  /* ---------------- Selector de acento en las vistas del escaparate ---------------- */

  // Mismas paletas que Apariencia en la app: [solid (claro), bright (oscuro)].
  var accents = {
    verde:   ['#0e6f63', '#4fbfae'],
    azul:    ['#245cac', '#90bcff'],
    violeta: ['#7043a5', '#ccb0ff'],
    rosa:    ['#a53660', '#ffa5c4'],
    ambar:   ['#805600', '#f1cb75']
  };
  var darkScheme = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  function accentValue(name) {
    return accents[name][darkScheme && darkScheme.matches ? 1 : 0];
  }
  var accentBar = document.getElementById('accent-picker');
  if (accentBar) {
    var box = accentBar.querySelector('.accent-chips');
    var current = null;
    Object.keys(accents).forEach(function (name) {
      var chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'accent-chip accent-' + name;
      chip.setAttribute('aria-pressed', 'false');
      chip.innerHTML = '<span class="accent-swatch" aria-hidden="true"></span><span>' +
        name.charAt(0).toUpperCase() + name.slice(1) + '</span>';
      chip.addEventListener('click', function () {
        if (current === name) {
          // desactivar: volver al verde institucional
          document.documentElement.style.removeProperty('--accent');
          current = null;
        } else {
          document.documentElement.style.setProperty('--accent', accentValue(name));
          current = name;
        }
        Array.prototype.forEach.call(box.children, function (c) {
          c.setAttribute('aria-pressed', String(current !== null && c.classList.contains('accent-' + current)));
        });
      });
      box.appendChild(chip);
    });
  }

  /* ---------------- Título del hero con efecto máquina de escribir ---------------- */

  var typeLines = document.querySelectorAll('[data-type-text]');
  if (typeLines.length) {
    var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    function typeLine(el, done) {
      var text = el.getAttribute('data-type-text');
      if (reduceMotion) { el.textContent = text; if (done) done(); return; }
      el.classList.add('is-typing'); // cursor parpadeante mientras escribe
      var i = 0;
      (function step() {
        el.textContent = text.slice(0, i);
        if (i <= text.length) {
          i++;
          setTimeout(step, 34 + Math.random() * 26);
        } else {
          el.classList.remove('is-typing');
          if (done) done();
        }
      })();
    }

    // Encadenar las dos líneas y empezar cuando el hero entra en pantalla
    function startTyping() {
      typeLine(typeLines[0], function () {
        typeLine(typeLines[1]);
      });
    }

    var heroEl = document.querySelector('.hero-title');
    if ('IntersectionObserver' in window && heroEl) {
      var ioType = new IntersectionObserver(function (entries) {
        entries.forEach(function (e) {
          if (e.isIntersecting) { ioType.disconnect(); startTyping(); }
        });
      }, { threshold: 0.4 });
      ioType.observe(heroEl);
    } else {
      startTyping();
    }
  }

  /* ---------------- Fondo dinámico con patrones islámicos ---------------- */

  var canvas = document.getElementById('islamic-bg-canvas');
  if (canvas && canvas.getContext && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    var ctx = canvas.getContext('2d');
    var W = 0, H = 0, DPR = Math.min(window.devicePixelRatio || 1, 2);
    var motes = [];

    function resize() {
      W = canvas.clientWidth; H = canvas.clientHeight;
      canvas.width = Math.floor(W * DPR);
      canvas.height = Math.floor(H * DPR);
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    }

    function seedMotes() {
      motes = [];
      var n = Math.max(14, Math.floor((W * H) / 90000));
      for (var i = 0; i < n; i++) {
        motes.push({
          x: Math.random() * W,
          y: Math.random() * H,
          r: 0.6 + Math.random() * 1.8,
          vx: (Math.random() - 0.5) * 0.14,
          vy: -0.05 - Math.random() * 0.14,
          tw: Math.random() * Math.PI * 2
        });
      }
    }

    // Estrella de ocho puntas (como la del logo): dos cuadrados girados
    function star(cx, cy, rad, rot, alpha) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(rot);
      ctx.strokeStyle = 'rgba(196, 154, 69,' + alpha + ')';
      ctx.lineWidth = 1;
      for (var q = 0; q < 2; q++) {
        ctx.beginPath();
        var s = rad * 0.72;
        ctx.rect(-s / 2, -s / 2, s, s);
        ctx.stroke();
        ctx.rotate(Math.PI / 4);
      }
      ctx.restore();
    }

    var t = 0;

    // Rejilla de estrellas de ocho puntas desplazándose lentamente (patrón islámico vivo)
    var GRID = 190;
    var driftX = 0, driftY = 0;

    function drawGrid() {
      var cols = Math.ceil(W / GRID) + 2;
      var rows = Math.ceil(H / GRID) + 2;
      for (var r = 0; r < rows; r++) {
        for (var c = 0; c < cols; c++) {
          var x = c * GRID + ((r % 2) * GRID / 2) + driftX;
          var y = r * GRID + driftY;
          var pulse = (0.05 + 0.03 * Math.sin(t * 2 + (c + r) * 0.9)).toFixed(3);
          star(x, y, GRID * 0.42, t * 0.15 + (c % 3) * 0.4, pulse);
        }
      }
    }

    function frame() {
      t += 0.0035;
      driftX = -((t * 6) % GRID);   // deriva lenta diagonal del patrón
      driftY = -((t * 4) % GRID);
      ctx.clearRect(0, 0, W, H);

      drawGrid();

      // constelación suave: líneas entre motas cercanas
      ctx.strokeStyle = 'rgba(196, 154, 69, 0.10)';
      ctx.lineWidth = 0.7;
      for (var i = 0; i < motes.length; i++) {
        var a = motes[i];
        for (var j = i + 1; j < motes.length; j++) {
          var b = motes[j];
          var dx = a.x - b.x, dy = a.y - b.y;
          var d2 = dx * dx + dy * dy;
          if (d2 < 130 * 130) {
            ctx.globalAlpha = 1 - Math.sqrt(d2) / 130;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();
          }
        }
      }
      ctx.globalAlpha = 1;

      // motas doradas que derivan como polvo de luz
      for (var k = 0; k < motes.length; k++) {
        var m = motes[k];
        m.x += m.vx; m.y += m.vy; m.tw += 0.02;
        if (m.y < -6) { m.y = H + 6; m.x = Math.random() * W; }
        if (m.x < -6) m.x = W + 6; else if (m.x > W + 6) m.x = -6;
        var glow = 0.28 + 0.22 * Math.sin(m.tw);
        ctx.fillStyle = 'rgba(208, 160, 80,' + glow.toFixed(3) + ')';
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // estrellas lentas flotando (tres racimos, respiración senoidal)
      star(W * (0.12 + 0.02 * Math.sin(t)), H * (0.2 + 0.03 * Math.cos(t * 0.8)), 46, t * 0.4, 0.07);
      star(W * (0.86 - 0.02 * Math.cos(t * 0.9)), H * (0.7 + 0.02 * Math.sin(t * 0.7)), 62, -t * 0.3, 0.06);
      star(W * 0.62, H * (0.12 + 0.02 * Math.sin(t * 1.2)), 30, t * 0.5, 0.05);

      requestAnimationFrame(frame);
    }

    resize();
    seedMotes();
    window.addEventListener('resize', function () { resize(); seedMotes(); });
    requestAnimationFrame(frame);
  }

  /* ---------------- Header fijo: estado compacto al hacer scroll ---------------- */

  var header = document.querySelector('.site-header');
  if (header) {
    var syncHeader = function () {
      header.classList.toggle('scrolled', window.scrollY > 24);
    };
    syncHeader();
    window.addEventListener('scroll', syncHeader, { passive: true });
  }

  /* ---------------- Entradas cinematográficas de sección ----------------
     Donde el navegador soporta animation-timeline (CSS) el fundido ya va
     ligado al scroll; para el resto, un IntersectionObserver revela la
     escena una sola vez. Si el usuario pide menos movimiento, se muestra
     directa (CSS reduced-motion) y no hace falta observar. */

  var scenes = Array.prototype.slice.call(document.querySelectorAll('.scene'));
  if (scenes.length && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    if ('IntersectionObserver' in window) {
      var ioScene = new IntersectionObserver(function (entries) {
        entries.forEach(function (e) {
          if (e.isIntersecting) {
            e.target.classList.add('is-visible');
            ioScene.unobserve(e.target);
          }
        });
      }, { threshold: 0.08, rootMargin: '0px 0px -60px 0px' });
      scenes.forEach(function (s) { ioScene.observe(s); });
    } else {
      scenes.forEach(function (s) { s.classList.add('is-visible'); });
    }
  } else {
    scenes.forEach(function (s) { s.classList.add('is-visible'); });
  }
})();
