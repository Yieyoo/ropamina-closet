/* Ropamina · solicitud de cita por WhatsApp.
 * Arma una SOLICITUD: no aparta horarios ni confirma nada. Ropamina confirma por WhatsApp.
 * Depende de js/datos.js y js/main.js (window.ROPAMINA_HORARIO). */
(function () {
  'use strict';
  var D = window.ROPAMINA, H = window.ROPAMINA_HORARIO;
  var form = document.getElementById('form-cita');
  if (!D || !H || !form) return;

  var MES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  var DIA = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  var DAY = 86400000;

  var el = {
    motivos: form.querySelector('[data-motivos]'),
    titulo: form.querySelector('[data-mes-titulo]'),
    dias: form.querySelector('[data-dias]'),
    horas: form.querySelector('[data-horas]'),
    prev: form.querySelector('[data-mes="-1"]'),
    next: form.querySelector('[data-mes="1"]'),
    nombre: form.querySelector('#nombre'),
    resumen: form.querySelector('[data-resumen]'),
    error: form.querySelector('#error-cita')
  };

  var ahora = H.ahoraEnTienda();
  var hoy = ahora.fecha;
  var limite = hoy + D.citas.diasHaciaAdelante * DAY;
  var state = { motivo: 0, mOff: 0, dia: null, hora: null };

  var cerrado = function (t) { return H.turnosDeFecha(t).length === 0; };
  function horarios(t) {
    if (cerrado(t)) return [];
    var out = [], paso = D.citas.intervaloMinutos;
    H.turnosDeFecha(t).forEach(function (r) {
      for (var m = r[0]; m + paso <= r[1]; m += paso) {
        if (t !== hoy || m >= ahora.minutos + D.citas.anticipacionMinutos) out.push(m);
      }
    });
    return out;
  }
  var disponible = function (t) { return t >= hoy && t <= limite && horarios(t).length > 0; };
  var fechaLarga = function (t) { var d = new Date(t); return DIA[d.getUTCDay()] + ' ' + d.getUTCDate() + ' de ' + MES[d.getUTCMonth()]; };
  var base = new Date(hoy);
  var maxOff = (new Date(limite).getUTCFullYear() - base.getUTCFullYear()) * 12 + new Date(limite).getUTCMonth() - base.getUTCMonth();

  function boton(texto, clase, pressed) {
    var b = document.createElement('button');
    b.type = 'button'; b.className = clase; b.textContent = texto;
    b.setAttribute('aria-pressed', String(!!pressed));
    return b;
  }

  /* ---------- Motivos ---------- */
  function renderMotivos() {
    el.motivos.textContent = '';
    D.citas.motivos.forEach(function (m, i) {
      var b = boton(m, 'opt', state.motivo === i);
      b.addEventListener('click', function () { state.motivo = i; renderMotivos(); renderResumen(); });
      el.motivos.append(b);
    });
  }

  /* ---------- Calendario ---------- */
  function renderCalendario(focoClave) {
    var primero = Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + state.mOff, 1);
    var p = new Date(primero), y = p.getUTCFullYear(), m = p.getUTCMonth();
    var total = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    var lead = (p.getUTCDay() + 6) % 7;
    el.titulo.textContent = MES[m] + ' ' + y;
    el.prev.disabled = state.mOff <= 0;
    el.next.disabled = state.mOff >= maxOff;
    el.dias.textContent = '';
    for (var i = 0; i < lead; i++) { var s = document.createElement('span'); s.className = 'day day--blank'; s.setAttribute('aria-hidden', 'true'); el.dias.append(s); }
    for (var d = 1; d <= total; d++) {
      var t = Date.UTC(y, m, d), ok = disponible(t), cierre = cerrado(t) && t >= hoy;
      var b = boton(String(d), 'day', state.dia === t);
      b.dataset.t = t;
      if (t === hoy) b.classList.add('day--today');
      if (cierre) b.classList.add('day--closed');
      b.disabled = !ok;
      b.tabIndex = -1;
      b.setAttribute('aria-label', fechaLarga(t) + (t === hoy ? ', hoy' : '') + (cierre ? ', cerrado' : !ok ? ', no disponible' : ''));
      b.addEventListener('click', elegirDia);
      el.dias.append(b);
    }
    // Un solo día entra al orden de tabulación; las flechas recorren el resto.
    var enfocable = el.dias.querySelector('.day[aria-pressed="true"]') || el.dias.querySelector('.day:not(:disabled):not(.day--blank)');
    if (enfocable) enfocable.tabIndex = 0;
    if (focoClave) { var f = el.dias.querySelector('[data-t="' + focoClave + '"]'); if (f) { f.tabIndex = 0; f.focus(); } }
    // Marca las semanas que ya pasaron completas: en celular se ocultan para que el calendario ocupe menos.
    var celdas = el.dias.children;
    for (var w = 0; w + 7 <= celdas.length; w += 7) {
      var pasada = true;
      for (var c = w; c < w + 7; c++) { if (celdas[c].dataset.t && Number(celdas[c].dataset.t) >= hoy) { pasada = false; break; } }
      if (pasada) for (c = w; c < w + 7; c++) celdas[c].classList.add('day--semana-pasada');
    }
  }
  function elegirDia(e) {
    state.dia = Number(e.currentTarget.dataset.t); state.hora = null;
    renderCalendario(state.dia); renderHoras(); renderResumen(); limpiarError();
  }
  el.dias.addEventListener('keydown', function (e) {
    var mov = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    if (!mov || !e.target.dataset.t) return;
    e.preventDefault();
    var t = Number(e.target.dataset.t);
    for (var n = 1; n <= 31; n++) {
      var dest = t + Math.sign(mov) * Math.abs(mov) * n * DAY;
      if (dest < hoy || dest > limite) return;
      var b = el.dias.querySelector('[data-t="' + dest + '"]');
      if (!b) {
        var dm = new Date(dest);
        var off = (dm.getUTCFullYear() - base.getUTCFullYear()) * 12 + dm.getUTCMonth() - base.getUTCMonth();
        state.mOff = off; renderCalendario(); b = el.dias.querySelector('[data-t="' + dest + '"]');
      }
      if (b && !b.disabled) { el.dias.querySelectorAll('.day').forEach(function (x) { x.tabIndex = -1; }); b.tabIndex = 0; b.focus(); return; }
    }
  });
  el.prev.addEventListener('click', function () { if (state.mOff > 0) { state.mOff--; renderCalendario(); } });
  el.next.addEventListener('click', function () { if (state.mOff < maxOff) { state.mOff++; renderCalendario(); } });

  /* ---------- Horarios ---------- */
  function renderHoras() {
    el.horas.textContent = '';
    if (state.dia === null) {
      var p = document.createElement('p'); p.className = 'hint';
      p.textContent = 'Elige un día primero.';
      el.horas.append(p);
      if (popup) popup.actualiza();
      return;
    }
    horarios(state.dia).forEach(function (m) {
      var texto = H.aTexto(m);
      var b = boton(texto, 'opt', state.hora === texto);
      b.setAttribute('aria-label', 'A las ' + texto);
      b.addEventListener('click', function () {
        state.hora = texto; renderHoras(); renderResumen(); limpiarError();
        if (popup) popup.cerrar(); else el.horas.querySelector('[aria-pressed="true"]').focus();
      });
      el.horas.append(b);
    });
    if (popup) popup.actualiza();
  }

  /* ---------- Celular: las horas salen en un popup ----------
   * En lugar de la lista de horas hay un botón; al tocarlo se abre una ventana desde abajo con las horas.
   * Al elegir una se cierra sola. En PC no se crea nada. */
  var popup = null;
  if (window.matchMedia('(max-width: 639px)').matches && typeof HTMLDialogElement === 'function') {
    popup = (function () {
      var campo = el.horas.closest('.field--hora');
      var abre = document.createElement('button');
      abre.type = 'button'; abre.className = 'hora-boton';
      abre.setAttribute('aria-haspopup', 'dialog');
      var dlg = document.createElement('dialog');
      dlg.className = 'hora-popup';
      dlg.setAttribute('aria-labelledby', 'hora-popup-titulo');
      var cab = document.createElement('div'); cab.className = 'hora-popup__cab';
      var tit = document.createElement('p'); tit.className = 'hora-popup__titulo'; tit.id = 'hora-popup-titulo'; tit.textContent = 'Elige la hora';
      var sub = document.createElement('p'); sub.className = 'hora-popup__fecha';
      var x = document.createElement('button'); x.type = 'button'; x.className = 'hora-popup__cerrar'; x.setAttribute('aria-label', 'Cerrar'); x.textContent = '×';
      var txt = document.createElement('div'); txt.append(tit, sub);
      cab.append(txt, x);
      el.horas.before(abre);
      dlg.append(cab, el.horas);
      campo.append(dlg);
      abre.addEventListener('click', function () { if (state.dia !== null) dlg.showModal(); });
      x.addEventListener('click', function () { dlg.close(); });
      // Tocar fuera de la ventana (en el fondo oscuro) también la cierra.
      dlg.addEventListener('click', function (e) { if (e.target === dlg) dlg.close(); });
      return {
        boton: abre,
        abrir: function () { if (state.dia !== null) dlg.showModal(); },
        cerrar: function () { dlg.close(); abre.focus(); },
        actualiza: function () {
          abre.disabled = state.dia === null;
          abre.classList.toggle('is-elegida', !!state.hora);
          abre.textContent = state.dia === null ? 'Elige un día primero' : state.hora ? 'A las ' + state.hora + ' · cambiar' : 'Ver horarios';
          sub.textContent = state.dia === null ? '' : fechaLarga(state.dia);
        }
      };
    })();
  }

  /* ---------- Resumen y envío ---------- */
  var motivo = function () { return D.citas.motivos[state.motivo]; };
  function renderResumen() {
    var txt = 'Elige día y hora para ver tu cita aquí.';
    if (state.dia !== null) txt = motivo() + ', ' + fechaLarga(state.dia) + (state.hora ? ' a las ' + state.hora : '. Falta la hora.');
    el.resumen.textContent = txt;
  }
  function limpiarError() { el.error.hidden = true; el.error.textContent = ''; el.nombre.removeAttribute('aria-invalid'); }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var nombre = el.nombre.value.replace(/\s+/g, ' ').trim().slice(0, 60);
    var faltan = [];
    if (state.dia === null) faltan.push('el día');
    if (!state.hora) faltan.push('la hora');
    if (!nombre) faltan.push('tu nombre');
    if (faltan.length) {
      el.error.textContent = 'Para enviar tu solicitud falta ' + faltan.join(', ').replace(/, ([^,]*)$/, ' y $1') + '.';
      el.error.hidden = false;
      if (!nombre) el.nombre.setAttribute('aria-invalid', 'true');
      if (state.dia !== null && !state.hora && popup) { popup.abrir(); return; }
      var foco = state.dia === null ? el.dias.querySelector('.day[tabindex="0"]') : !state.hora ? el.horas.querySelector('button') : el.nombre;
      if (foco) foco.focus();
      return;
    }
    var mensaje = 'Hola, Ropamina. Quiero solicitar una cita. Soy ' + nombre + '.' +
      ' Motivo: ' + motivo() + '.' +
      ' Día: ' + fechaLarga(state.dia) + '.' +
      ' Hora: ' + state.hora + '.' +
      ' Quedo pendiente de su confirmación.';
    var url = 'https://wa.me/' + D.whatsapp + '?text=' + encodeURIComponent(mensaje);
    // Sin 'noopener' en las opciones: con él, window.open devuelve null y no se puede saber si se abrió.
    var w = window.open(url, '_blank');
    if (w) w.opener = null; else window.location.href = url;
  });
  el.nombre.addEventListener('input', function () { if (el.nombre.value.trim()) limpiarError(); });

  renderMotivos(); renderCalendario(); renderHoras(); renderResumen();
})();
