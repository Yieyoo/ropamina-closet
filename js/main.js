/* Ropamina · navegación, horario y estado "Abierto ahora". Depende de js/datos.js. */
(function () {
  'use strict';
  var D = window.ROPAMINA;

  /* ---------- Menú móvil ---------- */
  var toggle = document.querySelector('.nav__toggle');
  var menu = document.getElementById('menu');
  function setMenu(open) {
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? 'Cerrar menú' : 'Abrir menú');
    menu.classList.toggle('is-open', open);
  }
  if (toggle && menu) {
    toggle.addEventListener('click', function () { setMenu(toggle.getAttribute('aria-expanded') !== 'true'); });
    menu.addEventListener('click', function (e) { if (e.target.closest('a')) setMenu(false); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && toggle.getAttribute('aria-expanded') === 'true') { setMenu(false); toggle.focus(); }
    });
  }

  /* ---------- Video de la comunidad ----------
   * Se descarga y reproduce solo cuando está en pantalla. Con "reducir movimiento" se queda en la portada.
   * El botón permite pausarlo (WCAG 2.2.2). */
  var video = document.querySelector('[data-video-auto]');
  var quieto = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (video && !quieto && 'IntersectionObserver' in window) {
    var boton = video.parentNode.querySelector('.video-toggle');
    var pausadoPorUsuario = false;
    var play = function () { var r = video.play(); if (r && r.catch) r.catch(function () {}); };
    new IntersectionObserver(function (entradas) {
      entradas.forEach(function (e) {
        if (e.isIntersecting && !pausadoPorUsuario) play(); else video.pause();
      });
    }, { threshold: 0.25 }).observe(video);
    if (boton) {
      boton.hidden = false;
      boton.addEventListener('click', function () {
        pausadoPorUsuario = !pausadoPorUsuario;
        if (pausadoPorUsuario) video.pause(); else play();
        boton.setAttribute('aria-pressed', String(pausadoPorUsuario));
        boton.textContent = pausadoPorUsuario ? 'Reproducir video' : 'Pausar video';
      });
    }
  }

  if (!D) return;

  /* ---------- Utilidades de horario (compartidas con citas.js) ---------- */
  function aMinutos(hhmm) { var p = hhmm.split(':'); return Number(p[0]) * 60 + Number(p[1]); }
  function aTexto(min) { return Math.floor(min / 60) + ':' + String(min % 60).padStart(2, '0'); }
  function ahoraEnTienda() {
    var p = new Intl.DateTimeFormat('en-CA', { timeZone: D.zonaHoraria, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date());
    var g = function (t) { return Number(p.find(function (x) { return x.type === t; }).value); };
    var fecha = Date.UTC(g('year'), g('month') - 1, g('day'));
    return { fecha: fecha, dia: new Date(fecha).getUTCDay(), minutos: g('hour') * 60 + g('minute') };
  }
  function turnosDe(dia) { return (D.horario[dia] || []).map(function (t) { return [aMinutos(t[0]), aMinutos(t[1])]; }); }
  window.ROPAMINA_HORARIO = { aMinutos: aMinutos, aTexto: aTexto, ahoraEnTienda: ahoraEnTienda, turnosDe: turnosDe };

  /* ---------- Abierto ahora ---------- */
  var ahora = ahoraEnTienda();
  var hoyKey = new Date(ahora.fecha).toISOString().slice(0, 10);
  var cerradoHoy = D.citas.diasCerrados.indexOf(hoyKey) !== -1;
  var turnos = cerradoHoy ? [] : turnosDe(ahora.dia);
  var actual = turnos.find(function (t) { return ahora.minutos >= t[0] && ahora.minutos < t[1]; });
  var siguiente = turnos.find(function (t) { return ahora.minutos < t[0]; });
  var texto = actual ? 'Abierto ahora, cierra a las ' + aTexto(actual[1])
    : siguiente ? 'Cerrado ahora, abre a las ' + aTexto(siguiente[0]) : 'Cerrado ahora';
  document.querySelectorAll('[data-abierto]').forEach(function (el) { el.textContent = texto; });
  document.querySelectorAll('.status--pill').forEach(function (el) { el.classList.toggle('is-open', !!actual); });

  /* ---------- Tabla de horario desde datos.js ---------- */
  var NOMBRES = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
  var orden = [1, 2, 3, 4, 5, 6, 0];
  var fmt = function (d) { var t = D.horario[d] || []; return t.length ? t.map(function (x) { return x[0] + '–' + x[1]; }).join(' y ') : 'Cerrado'; };
  var grupos = [];
  orden.forEach(function (d) {
    var last = grupos[grupos.length - 1];
    if (last && last.texto === fmt(d)) last.hasta = d; else grupos.push({ desde: d, hasta: d, texto: fmt(d) });
  });
  var tbody = document.querySelector('[data-horario]');
  if (tbody) {
    tbody.textContent = '';
    grupos.forEach(function (g) {
      var tr = document.createElement('tr');
      var th = document.createElement('th'); th.scope = 'row';
      th.textContent = g.desde === g.hasta ? NOMBRES[g.desde] : NOMBRES[g.desde] + ' a ' + NOMBRES[g.hasta].toLowerCase();
      var td = document.createElement('td'); td.textContent = g.texto;
      tr.append(th, td); tbody.append(tr);
    });
  }

  /* ---------- Año del pie ---------- */
  var anio = document.querySelector('[data-anio]');
  if (anio) anio.textContent = new Date(ahora.fecha).getUTCFullYear();
})();
