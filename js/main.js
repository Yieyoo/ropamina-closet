/* Ropamina · navegación, horario y estado "Abierto ahora". Depende de js/datos.js. */
(function () {
  'use strict';
  var D = window.ROPAMINA;

  /* ---------- Siempre iniciar arriba ----------
     El navegador recuerda dónde se quedó el scroll al recargar o volver a abrir la página.
     Lo desactivamos para que siempre empiece desde arriba, aunque la dirección traiga una sección (#citas). */
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  function irArriba() {
    if (location.hash) history.replaceState(null, '', location.pathname + location.search);
    window.scrollTo(0, 0);
  }
  irArriba();
  window.addEventListener('load', irArriba);
  window.addEventListener('pageshow', function (e) { if (e.persisted) irArriba(); });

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
    // Tocar fuera del menú (o del botón) también lo cierra.
    document.addEventListener('click', function (e) {
      if (toggle.getAttribute('aria-expanded') === 'true' && !menu.contains(e.target) && !toggle.contains(e.target)) setMenu(false);
    });
  }

  /* ---------- Showroom en celular: baraja de polaroids ----------
   * Al tocar (o con Enter / espacio) la foto de arriba sale y pasa al fondo del mazo. */
  (function () { // bloque propio: sus variables no chocan con las del horario
    var mazo = document.querySelector('.moodboard');
    if (mazo && window.matchMedia('(max-width: 639px)').matches) {
      var cartas = Array.prototype.slice.call(mazo.querySelectorAll('.photo'));
      var orden = cartas.map(function (_, i) { return i; });
      // La vista completa del showroom va hasta el final en el HTML, así que en la baraja sale al último.
      var acomoda = function () { orden.forEach(function (idx, pos) { cartas[idx].dataset.pos = pos; }); };
      acomoda();
      mazo.setAttribute('role', 'button');
      mazo.setAttribute('tabindex', '0');
      mazo.setAttribute('aria-label', 'Ver la siguiente foto del showroom');
      var pista = document.createElement('p');
      pista.className = 'baraja__pista';
      pista.textContent = 'Toca la foto para ver la siguiente';
      mazo.after(pista);
      var ocupado = false;
      var siguiente = function () {
        if (ocupado) return;
        ocupado = true;
        var arriba = cartas[orden[0]];
        arriba.classList.add('se-va');
        setTimeout(function () { arriba.classList.remove('se-va'); orden.push(orden.shift()); acomoda(); ocupado = false; }, 380);
      };
      mazo.addEventListener('click', siguiente);
      mazo.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); siguiente(); } });
    }
  })();

  /* ---------- Contador de seguidores ----------
   * Al aparecer en pantalla sube de 1 a 30,000 y termina en el texto original ("+ de 30 mil"). */
  var contador = document.querySelector('[data-contar]');
  if (contador && 'IntersectionObserver' in window && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    var meta = Number(contador.dataset.contar), final = contador.textContent, DURACION = 2000;
    // Aparta el ancho del texto final para que, mientras cuenta, el resto del renglón no se mueva.
    contador.style.display = getComputedStyle(contador).display === 'block' ? 'block' : 'inline-block';
    contador.style.minWidth = Math.ceil(contador.getBoundingClientRect().width) + 'px';
    contador.textContent = '1';
    var obs = new IntersectionObserver(function (entradas) {
      if (!entradas[0].isIntersecting) return;
      obs.disconnect();
      var t0 = null;
      (function paso(t) {
        if (t0 === null) t0 = t;
        var k = Math.min((t - t0) / DURACION, 1), suave = 1 - Math.pow(1 - k, 3);
        contador.textContent = k < 1 ? Math.max(1, Math.round(meta * suave)).toLocaleString('es-MX') : final;
        if (k < 1) requestAnimationFrame(paso);
        else contador.parentNode.classList.add('is-listo'); // al terminar, el dato da un pequeño salto
      })(performance.now());
    }, { threshold: 0.6 });
    obs.observe(contador);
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
  var aRangos = function (lista) { return (lista || []).map(function (t) { return [aMinutos(t[0]), aMinutos(t[1])]; }); };
  function turnosDe(dia) { return aRangos(D.horario[dia]); }
  // Turnos de una fecha concreta (ms UTC a medianoche): días cerrados y días especiales mandan sobre el horario semanal.
  function turnosDeFecha(t) {
    var clave = new Date(t).toISOString().slice(0, 10), especiales = D.citas.diasEspeciales || {};
    if (D.citas.diasCerrados.indexOf(clave) !== -1) return [];
    if (especiales[clave]) return aRangos(especiales[clave]);
    return turnosDe(new Date(t).getUTCDay());
  }
  window.ROPAMINA_HORARIO = { aMinutos: aMinutos, aTexto: aTexto, ahoraEnTienda: ahoraEnTienda, turnosDe: turnosDe, turnosDeFecha: turnosDeFecha };

  /* ---------- Abierto ahora ---------- */
  var ahora = ahoraEnTienda();
  var turnos = turnosDeFecha(ahora.fecha);
  var actual = turnos.find(function (t) { return ahora.minutos >= t[0] && ahora.minutos < t[1]; });
  var siguiente = turnos.find(function (t) { return ahora.minutos < t[0]; });
  // "Abierto" + "Cierra a las…", o "Cerrado" (en rojo) + "Abre a las…" si todavía abre más tarde hoy.
  var estado = actual ? 'Abierto' : 'Cerrado';
  var detalle = actual ? 'Cierra a las ' + aTexto(actual[1]) : siguiente ? 'Abre a las ' + aTexto(siguiente[0]) : '';
  document.querySelectorAll('[data-abierto]').forEach(function (el) {
    el.textContent = '';
    var e = document.createElement('strong');
    e.className = 'status__estado';
    e.textContent = estado;
    el.append(e);
    if (detalle) {
      var d = document.createElement('span');
      d.className = 'status__detalle';
      d.textContent = detalle;
      el.append(' ', d);
    }
    var cont = el.closest('.status');
    if (cont) { cont.classList.toggle('is-open', !!actual); cont.classList.toggle('is-closed', !actual); }
  });

  /* ---------- Tabla de horario desde datos.js ---------- */
  var NOMBRES = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
  var orden = [1, 2, 3, 4, 5, 6, 0];
  var fmt = function (d) { var t = D.horario[d] || []; return t.length ? t.map(function (x) { return x[0] + '–' + x[1]; }).join(' y ') : (D.notasHorario && D.notasHorario[d]) || 'Cerrado'; };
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
      // Cada horario va en su propio bloque para que no se parta a la mitad (p. ej. "16:00–" / "18:00").
      var td = document.createElement('td');
      var esNota = !/\d–\d/.test(g.texto);
      (esNota ? [g.texto] : g.texto.split(' y ')).forEach(function (r, i) {
        if (i) td.append(' y ');
        var sp = document.createElement('span'); sp.className = esNota ? 'hours__nota' : 'hours__rango'; sp.textContent = r; td.append(sp);
      });
      tr.append(th, td); tbody.append(tr);
    });
  }

  /* ---------- Mapa ----------
   * El iframe tiene loading="lazy" y solo empieza a descargar cuando ya casi lo ves.
   * Cuando la página termina de cargar, se pide en segundo plano para que ya esté listo al llegar. */
  var mapa = document.querySelector('.map iframe');
  if (mapa) {
    var cargarMapa = function () { setTimeout(function () { mapa.loading = 'eager'; }, 1200); };
    if (document.readyState === 'complete') cargarMapa(); else window.addEventListener('load', cargarMapa);
  }

  /* ---------- Año del pie ---------- */
  var anio = document.querySelector('[data-anio]');
  if (anio) anio.textContent = new Date(ahora.fecha).getUTCFullYear();
})();
