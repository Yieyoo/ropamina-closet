/* Ropamina · panel de citas
 * Los datos viven en Supabase (ver supabase/01-esquema.sql). La seguridad la dan las reglas (RLS):
 * solo las usuarias registradas como administradoras pueden leer o escribir.
 * Horario normal, intervalo y motivos salen de ../js/datos.js (el mismo archivo que usa la página).
 * Al entrar se carga todo a memoria; cada cambio se guarda primero en la base y luego se pinta.
 *
 * Cómo está armado:
 *  - S guarda el estado (pantalla, pestaña, cita abierta, días cerrados, horarios apagados…).
 *  - render() vuelve a pintar todo a partir de S y regresa el foco al mismo control,
 *    para que quien usa teclado no pierda su lugar.
 *  - La ventana "hoja" (<dialog>) sirve para cambiar fecha u hora y para abrir un horario extra.
 */
(function () {
  'use strict';

  var R = window.ROPAMINA;
  var E = { clientas: [], citas: [] }; // se llena desde la base (cargarTodo)
  var sb = window.supabase.createClient(window.PANEL_CONFIG.url, window.PANEL_CONFIG.llave);
  var usuario = null; // sesión de la administradora
  var PASO = R.citas.intervaloMinutos, MOTIVOS = R.citas.motivos;
  var app = document.getElementById('app');
  var hoja = document.getElementById('hoja');
  var aviso = document.getElementById('aviso');

  var DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  var DIAS_CAL = ['L', 'M', 'Mi', 'J', 'V', 'S', 'D'];
  var MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

  /* ---------- Fechas y horas ---------- */
  var pad = function (n) { return String(n).padStart(2, '0'); };
  var ymd = function (d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
  var fechaDe = function (s) { var p = s.split('-'); return new Date(+p[0], +p[1] - 1, +p[2], 12); };
  var sumaDias = function (s, n) { var d = fechaDe(s); d.setDate(d.getDate() + n); return ymd(d); };
  var sumaMeses = function (s, n) { var d = fechaDe(s); return ymd(new Date(d.getFullYear(), d.getMonth() + n, 1, 12)); };
  var aMin = function (t) { var p = t.split(':'); return +p[0] * 60 + +p[1]; };
  var aTexto = function (m) { return pad(Math.floor(m / 60)) + ':' + pad(m % 60); };
  var capital = function (s) { return s.charAt(0).toUpperCase() + s.slice(1); };
  var largo = function (s) { var d = fechaDe(s); return DIAS[d.getDay()] + ' ' + d.getDate() + ' de ' + MESES[d.getMonth()]; };
  var corto = function (s) { var d = fechaDe(s); return capital(DIAS[d.getDay()].slice(0, 3)) + ' ' + d.getDate() + ' ' + MESES[d.getMonth()].slice(0, 3); };
  var HOY = ymd(new Date());
  var MANANA = sumaDias(HOY, 1);
  var relativo = function (s) { return s === HOY ? 'Hoy' : s === MANANA ? 'Mañana' : capital(largo(s)); };
  var ahoraMin = function () { var d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
  var esc = function (s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var sinAcentos = function (s) { return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); };
  var plural = function (n, uno, varios) { return n + ' ' + (n === 1 ? uno : varios); };

  /* ---------- Estado ---------- */
  var S = {
    pantalla: 'entrar', pestana: 'hoy', cita: null, clienta: null, confirmar: false,
    mes: HOY.slice(0, 8) + '01', dia: HOY,
    cerrados: {}, apagados: {}, extras: {},
    cupoNormal: 3, cupos: {}, // cupo normal por horario y cupos especiales ('fecha|hora': n)
    q: '', frecuentes: false, foco: null
  };
  var H = null; // estado de la ventana (hoja): { tipo, fecha, hora, mes, volverA }

  /* ---------- Base de datos (Supabase) ---------- */
  var conSegundos = function (h) { return h.length === 5 ? h + ':00' : h; };
  var telVisible = function (d) { return d.slice(0, 2) + ' ' + d.slice(2, 6) + ' ' + d.slice(6); };
  var aCita = function (r) {
    return { id: r.id, clientaId: r.clienta_id, fecha: r.fecha, hora: r.hora.slice(0, 5), motivo: r.motivo, nota: r.nota || '', estado: r.estado, origen: r.origen };
  };
  // Trae todas las filas aunque sean más de 1,000 (Supabase entrega de 1,000 en 1,000).
  async function todas(consulta) {
    var filas = [], desde = 0;
    for (;;) {
      var r = await consulta().range(desde, desde + 999);
      if (r.error) throw r.error;
      filas = filas.concat(r.data);
      if (r.data.length < 1000) return filas;
      desde += 1000;
    }
  }
  async function cargarTodo() {
    var desde = sumaDias(HOY, -400); // historial de poco más de un año
    var res = await Promise.all([
      sb.from('ajustes').select('cupo_normal').eq('id', 1).maybeSingle(),
      todas(function () { return sb.from('clientas').select('id, nombre, telefono').order('nombre'); }),
      todas(function () { return sb.from('citas').select('id, clienta_id, fecha, hora, motivo, nota, estado, origen').gte('fecha', desde).order('fecha').order('hora'); }),
      todas(function () { return sb.from('dias_cerrados').select('fecha').gte('fecha', desde); }),
      todas(function () { return sb.from('horarios_apagados').select('fecha, hora').gte('fecha', desde); }),
      todas(function () { return sb.from('horarios_extra').select('fecha, hora').gte('fecha', desde); }),
      todas(function () { return sb.from('cupos_especiales').select('fecha, hora, cupo').gte('fecha', desde); })
    ]);
    if (res[0].error) throw res[0].error;
    S.cupoNormal = res[0].data ? res[0].data.cupo_normal : 3;
    E.clientas = res[1].map(function (k) { return { id: k.id, nombre: k.nombre, telefono: telVisible(k.telefono) }; });
    E.citas = res[2].map(aCita);
    S.cerrados = {}; res[3].forEach(function (x) { S.cerrados[x.fecha] = true; });
    S.apagados = {}; res[4].forEach(function (x) { S.apagados[x.fecha + '|' + x.hora.slice(0, 5)] = true; });
    S.extras = {}; res[5].forEach(function (x) { (S.extras[x.fecha] = S.extras[x.fecha] || []).push(x.hora.slice(0, 5)); });
    S.cupos = {}; res[6].forEach(function (x) { S.cupos[x.fecha + '|' + x.hora.slice(0, 5)] = x.cupo; });
  }
  function mensajeError(err) {
    var m = (err && err.message) || '';
    if (/lleno/i.test(m)) return m;
    if (/JWT|session|token/i.test(m)) return 'Tu sesión se venció. Vuelve a entrar.';
    if (/fetch|network|Failed/i.test(m)) return 'No se pudo guardar: revisa tu internet e inténtalo de nuevo.';
    return 'No se pudo guardar. Inténtalo de nuevo.' + (m ? ' (' + m + ')' : '');
  }
  // Guarda en la base y, solo si salió bien, aplica el cambio en pantalla. Si falla, avisa y recarga.
  var ocupado = false;
  async function guardar(operacion, alTerminar) {
    if (ocupado) return false;
    ocupado = true; document.body.classList.add('guardando');
    try {
      var r = await operacion();
      if (r && r.error) throw r.error;
      if (alTerminar) alTerminar(r);
      render();
      return true;
    } catch (err) {
      console.warn(err);
      avisar(mensajeError(err));
      try { await cargarTodo(); } catch (e2) { /* sin conexión: se queda lo que había */ }
      render();
      return false;
    } finally {
      ocupado = false; document.body.classList.remove('guardando');
    }
  }

  /* ---------- Reglas del negocio (en memoria) ---------- */
  function horariosBase(f) {
    if (R.citas.diasCerrados.indexOf(f) >= 0) return [];
    var rangos = R.citas.diasEspeciales[f] || R.horario[fechaDe(f).getDay()] || [];
    var out = [];
    rangos.forEach(function (r) { for (var m = aMin(r[0]); m + PASO <= aMin(r[1]); m += PASO) out.push(aTexto(m)); });
    return out;
  }
  function horarios(f) {
    if (S.cerrados[f]) return [];
    var todos = horariosBase(f).concat(S.extras[f] || []);
    return todos.filter(function (h, i) { return todos.indexOf(h) === i; }).sort();
  }
  var esExtra = function (f, h) { return (S.extras[f] || []).indexOf(h) >= 0 && horariosBase(f).indexOf(h) < 0; };
  var apagado = function (f, h) { return !!S.apagados[f + '|' + h]; };
  // Cupo de un horario: el especial de esa hora o, si no tiene, el cupo normal.
  var cupoDe = function (f, h) { return S.cupos[f + '|' + h] || S.cupoNormal; };
  var CUPO_MAX = 10;
  var porFecha = function (a, b) { return (a.fecha + a.hora).localeCompare(b.fecha + b.hora); };
  var activas = function () { return E.citas.filter(function (c) { return c.estado !== 'cancelada'; }); };
  function citasDe(f, h, sinId) {
    return activas().filter(function (c) { return c.fecha === f && (h == null || c.hora === h) && c.id !== sinId; }).sort(porFecha);
  }
  var clientaDe = function (c) { return E.clientas.find(function (k) { return k.id === c.clientaId; }); };
  var citasDeClienta = function (id) { return E.citas.filter(function (c) { return c.clientaId === id; }); };
  var visitas = function (id) { return citasDeClienta(id).filter(function (c) { return c.estado === 'vino'; }).length; };
  var faltas = function (id) { return citasDeClienta(id).filter(function (c) { return c.estado === 'no vino'; }).length; };
  var yaPaso = function (c) { return c.fecha < HOY || (c.fecha === HOY && aMin(c.hora) <= ahoraMin()); };
  function proxima(id) {
    return citasDeClienta(id).filter(function (c) { return c.estado === 'pendiente' && !yaPaso(c); }).sort(porFecha)[0];
  }
  // Número de visita que representa esta cita: las veces que ya vino antes, más esta.
  function etiquetaVisita(c) {
    var antes = citasDeClienta(c.clientaId).filter(function (x) { return x.estado === 'vino' && porFecha(x, c) < 0; }).length;
    return antes === 0 ? 'Nueva' : (antes + 1) + 'ª visita';
  }
  // Lugares libres = horarios abiertos × cupo − citas activas (sin horarios apagados ni días cerrados).
  function lugaresLibres(f, sinId) {
    return horarios(f).reduce(function (t, h) {
      return apagado(f, h) ? t : t + Math.max(0, cupoDe(f, h) - citasDe(f, h, sinId).length);
    }, 0);
  }
  function recordatorio(c) {
    var d = fechaDe(c.fecha); d.setHours(0, aMin(c.hora), 0, 0);
    return d - new Date() <= 864e5 ? 'enviado' : 'programado';
  }
  var waLink = function (tel) { return 'https://wa.me/52' + tel.replace(/\D/g, ''); };
  // Mensajes ya escritos para que ella solo los envíe desde su WhatsApp.
  function waTexto(k, c, tipo) {
    var nombre = k.nombre.split(' ')[0], cuando = c.fecha === HOY ? 'hoy' : c.fecha === MANANA ? 'mañana' : 'el ' + largo(c.fecha);
    var t = tipo === 'confirmar'
      ? 'Hola ' + nombre + ', te confirmo tu cita en Ropamina ' + cuando + ' a las ' + c.hora + '. Te esperamos en Cuicuilco 38, Letrán Valle. ¡Gracias!'
      : 'Hola ' + nombre + ', te recuerdo tu cita en Ropamina ' + cuando + ' a las ' + c.hora + '. ¡Te esperamos!';
    return waLink(k.telefono) + '?text=' + encodeURIComponent(t);
  }
  var claseMotivo = function (m) { return m === MOTIVOS[0] ? 'etiqueta--comprar' : 'etiqueta--intercambio'; };
  function textoEstado(c) {
    if (c.estado === 'vino') return ['vino', 'Vino'];
    if (c.estado === 'no vino') return ['novino', 'No vino'];
    if (c.estado === 'cancelada') return ['cancelada', 'Cancelada'];
    return yaPaso(c) ? ['pendiente', 'Sin marcar'] : ['proxima', 'Próxima'];
  }

  /* ---------- Íconos (decorativos: siempre llevan texto al lado) ---------- */
  var svg = function (d, extra) { return '<svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"' + (extra || '') + '>' + d + '</svg>'; };
  var I = {
    citas: svg('<rect x="3.5" y="5" width="17" height="15.5" rx="1"/><path d="M3.5 10h17M8 3v4M16 3v4M8 14h3"/>'),
    horarios: svg('<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>'),
    clientas: svg('<circle cx="9" cy="8.5" r="3.2"/><path d="M3 19.5c.6-3.3 3-5 6-5s5.4 1.7 6 5"/><path d="M15.5 5.6a3 3 0 0 1 0 5.8M18 14.8c1.6.7 2.7 2.3 3 4.7"/>'),
    salir: svg('<path d="M10 4H5v16h5M14 8l4 4-4 4M18 12H9"/>'),
    atras: svg('<path d="M15 5l-7 7 7 7"/>'),
    adelante: svg('<path d="M9 5l7 7-7 7"/>'),
    palomita: svg('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
    reloj: svg('<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>'),
    mas: svg('<path d="M12 5v14M5 12h14"/>'),
    estrella: svg('<path d="M12 4l2.4 5 5.4.6-4 3.7 1.1 5.4L12 16l-4.9 2.7 1.1-5.4-4-3.7 5.4-.6z"/>'),
    wa: '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><path d="M17.47 14.38c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.16-.17.2-.35.22-.64.08-.3-.15-1.26-.47-2.39-1.48-.88-.79-1.48-1.76-1.65-2.06-.17-.3-.02-.46.13-.6.13-.14.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.03-.52-.07-.15-.67-1.61-.91-2.2-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.8.37-.27.3-1.04 1.02-1.04 2.48s1.07 2.88 1.21 3.07c.15.2 2.1 3.2 5.08 4.49.71.31 1.26.49 1.7.63.71.22 1.36.2 1.87.12.57-.09 1.76-.72 2-1.41.25-.7.25-1.29.18-1.41-.08-.13-.27-.2-.57-.35m-5.42 7.4h-.01a9.87 9.87 0 0 1-5.03-1.38l-.36-.21-3.74.98 1-3.65-.24-.37a9.86 9.86 0 0 1-1.51-5.26c0-5.45 4.44-9.88 9.89-9.88 2.64 0 5.12 1.03 6.99 2.9a9.83 9.83 0 0 1 2.89 6.99c0 5.45-4.44 9.88-9.88 9.88m8.41-18.3A11.82 11.82 0 0 0 12.05 0C5.5 0 .16 5.34.16 11.89c0 2.1.55 4.14 1.59 5.95L.06 24l6.3-1.65a11.88 11.88 0 0 0 5.68 1.45h.01c6.55 0 11.89-5.34 11.89-11.89a11.82 11.82 0 0 0-3.48-8.41z"/></svg>'
  };

  /* ---------- Pantalla: Entrar ---------- */
  function vistaEntrar() {
    return '<main class="entrar">' +
      '<form class="entrar__caja" data-form="entrar" novalidate>' +
        '<img class="entrar__logo" src="../img/logo-512.png" alt="Ropamina Closet" width="96" height="96">' +
        '<div><p class="antetitulo">Ropamina Closet</p><h1 class="titulo titulo--entrar" id="titulo" tabindex="-1">Panel de citas</h1></div>' +
        '<p class="entrar__lead">Entra para ver tu agenda del día.</p>' +
        '<label class="campo"><span>Correo</span><input type="email" name="correo" autocomplete="username" inputmode="email" required data-k="correo" value="' + esc(S.correo || '') + '"></label>' +
        '<label class="campo"><span>Contraseña</span><input type="password" name="contrasena" autocomplete="current-password" required data-k="contrasena"></label>' +
        (S.errorEntrar ? '<p class="error-form" role="alert">' + esc(S.errorEntrar) + '</p>' : '') +
        '<button class="boton boton--negro boton--ancho" data-k="entrar"' + (S.entrando ? ' disabled' : '') + '>' + (S.entrando ? 'Entrando…' : 'Entrar') + '</button>' +
      '</form></main>';
  }

  /* ---------- Marco: menú lateral (compu) y barra de abajo (celular) ---------- */
  var SECCIONES = [
    { id: 'citas', lateral: 'Mis citas', barra: 'Citas', icono: I.citas },
    { id: 'dispo', lateral: 'Disponibilidad', barra: 'Horarios', icono: I.horarios },
    { id: 'clientas', lateral: 'Clientas', barra: 'Clientas', icono: I.clientas }
  ];
  function marco(ante, titulo, contenido, extra) {
    var actual = function (id) { return S.pantalla === id ? ' aria-current="page"' : ''; };
    return '<div class="marco">' +
      '<aside class="lateral">' +
        '<img class="lateral__logo" src="../img/logo-512.png" alt="Ropamina Closet" width="96" height="96">' +
        '<nav aria-label="Secciones del panel"><ul class="lateral__menu">' +
          SECCIONES.map(function (s) {
            return '<li><button class="lateral__item" data-ir="' + s.id + '" data-k="l-' + s.id + '"' + actual(s.id) + '>' + s.icono + '<span>' + s.lateral + '</span></button></li>';
          }).join('') +
        '</ul></nav>' +
        '<button class="lateral__item lateral__salir" data-accion="salir" data-k="l-salir">' + I.salir + '<span>Salir</span></button>' +
        '<p class="lateral__pie">' + esc(usuario && usuario.email || '') + '</p>' +
      '</aside>' +
      '<div class="cuerpo">' +
        '<header class="cabeza">' +
          '<img class="cabeza__logo" src="../img/logo-512.png" alt="Ropamina Closet" width="48" height="48">' +
          '<div class="cabeza__texto"><p class="antetitulo">' + ante + '</p><h1 class="titulo' + (titulo.length > 12 ? ' titulo--largo' : '') + '" id="titulo" tabindex="-1">' + titulo + '</h1></div>' +
          (extra ? '<div class="cabeza__extra' + (S.cita ? ' cabeza__extra--detalle' : '') + '">' + extra + '</div>' : '') +
        '</header>' +
        '<main class="contenido">' + contenido + '</main>' +
      '</div>' +
      '<nav class="barra" aria-label="Secciones del panel">' +
        SECCIONES.map(function (s) {
          return '<button class="barra__item" data-ir="' + s.id + '" data-k="b-' + s.id + '"' + actual(s.id) + (s.barra !== s.lateral ? ' aria-label="' + s.lateral + '"' : '') + '>' + s.icono + '<span>' + s.barra + '</span></button>';
        }).join('') +
        '<button class="barra__item" data-accion="salir" data-k="b-salir">' + I.salir + '<span>Salir</span></button>' +
      '</nav>' +
    '</div>';
  }

  /* ---------- Pantalla: Mis citas ---------- */
  function tarjeta(c) {
  	var k = clientaDe(c), est = textoEstado(c);
    var marcada = c.estado === 'vino' || c.estado === 'no vino';
    return '<li><button class="tarjeta' + (S.cita === c.id ? ' tarjeta--activa' : '') + '" data-cita="' + c.id + '" data-k="cita-' + c.id + '"' + (S.cita === c.id ? ' aria-current="true"' : '') + '>' +
      '<span class="tarjeta__nombre">' + esc(k.nombre) + '</span>' +
      '<span class="tarjeta__meta"><span class="etiqueta ' + claseMotivo(c.motivo) + '">' + c.motivo + '</span>' +
      '<span class="tarjeta__visita">' + etiquetaVisita(c) + '</span>' +
      (c.origen === 'whatsapp' ? '<span class="tarjeta__origen">WhatsApp</span>' : '') +
      (marcada ? '<span class="estado estado--' + est[0] + '">' + est[1] + '</span>' : '') + '</span>' +
    '</button></li>';
  }
  function franjas(f) {
    var cs = citasDe(f);
    var horas = cs.map(function (c) { return c.hora; }).filter(function (h, i, a) { return a.indexOf(h) === i; });
    return horas.map(function (h) {
      var grupo = cs.filter(function (c) { return c.hora === h; }), n = grupo.length, cupo = cupoDe(f, h);
      return '<section class="franja" aria-label="' + h + ', ' + (n >= cupo ? 'lleno' : n + ' de ' + cupo + ' lugares') + '">' +
        '<header class="franja__cabeza"><h3 class="franja__hora">' + h + '</h3>' +
        '<span class="cupo' + (n >= cupo ? ' cupo--lleno' : '') + '">' + (n >= cupo ? 'Lleno' : n + ' de ' + cupo) + '</span></header>' +
        '<ul class="tarjetas">' + grupo.map(tarjeta).join('') + '</ul></section>';
    }).join('');
  }
  function listaCitas() {
    if (S.pestana === 'semana') {
      var html = '';
      for (var i = 0; i < 7; i++) {
        var f = sumaDias(HOY, i);
        if (citasDe(f).length) html += '<h2 class="dia-titulo">' + relativo(f) + (i > 1 ? '' : ' · ' + largo(f).replace(/^\S+ /, '')) + '</h2>' + franjas(f);
      }
      return html || '<p class="vacio">No hay citas en los próximos 7 días.</p>';
    }
    var dia = S.pestana === 'hoy' ? HOY : MANANA;
    if (!horarios(dia).length && !citasDe(dia).length) return '<p class="vacio">' + (dia === HOY ? 'Hoy' : 'Mañana') + ' no abres. Que descanses.</p>';
    return franjas(dia) || '<p class="vacio">Todavía no hay citas para ' + (dia === HOY ? 'hoy' : 'mañana') + '.</p>';
  }
  function detalleCita(c) {
    var k = clientaDe(c), rec = recordatorio(c);
    var nota = c.nota ? '<dd class="cita-nota">“' + esc(c.nota) + '”</dd>' : '<dd>No dejó nota.</dd>';
    var confirmar = S.confirmar
      ? '<div class="confirmar" role="alert"><p><strong>¿Cancelar la cita de ' + esc(k.nombre.split(' ')[0]) + '?</strong> Se libera su lugar de las ' + c.hora + '. Recuerda avisarle por WhatsApp.</p>' +
        '<div class="dos-botones"><button class="boton" data-accion="no-cancelar" data-k="no-cancelar">No, dejarla</button>' +
        '<button class="boton boton--rojo" data-accion="si-cancelar" data-k="si-cancelar">Sí, cancelar</button></div></div>'
      : '';
    return '<button class="volver" data-accion="volver" data-k="volver">' + I.atras + '<span>Volver a mis citas</span></button>' +
      '<article class="ficha">' +
        '<header class="ficha__cabeza"><p class="antetitulo">' + etiquetaVisita(c) + '</p>' +
          '<h2 class="ficha__nombre" id="detalle-titulo" tabindex="-1">' + esc(k.nombre) + '</h2>' +
          '<span class="etiqueta ' + claseMotivo(c.motivo) + '">Viene a: ' + c.motivo + '</span></header>' +
        '<div class="ficha__cuando"><span class="ficha__hora">' + c.hora + '</span><span class="ficha__fecha">' + relativo(c.fecha) + (c.fecha === HOY || c.fecha === MANANA ? ' · ' + largo(c.fecha) : '') + '</span></div>' +
        '<dl class="datos"><div><dt>WhatsApp</dt><dd>' + k.telefono + '</dd></div><div><dt>Cómo se agendó</dt><dd>' + (c.origen === 'whatsapp' ? 'Por WhatsApp (la anotaste tú)' : 'Desde la página') + '</dd></div><div class="datos__largo"><dt>Nota de la clienta</dt>' + nota + '</div></dl>' +
        '<section class="mensajes" aria-label="Avisar por WhatsApp"><h3 class="ficha__sub">Avisar por WhatsApp</h3>' +
          '<div class="dos-botones">' +
            '<a class="boton" href="' + waTexto(k, c, 'confirmar') + '" target="_blank" rel="noopener" data-k="wa-conf">' + I.palomita + 'Confirmación</a>' +
            '<a class="boton" href="' + waTexto(k, c, 'recordar') + '" target="_blank" rel="noopener" data-k="wa-rec">' + I.reloj + 'Recordatorio</a>' +
          '</div><p class="nota">Abre su chat con el mensaje ya escrito; tú solo lo envías.</p></section>' +
        '<div class="asistencia" role="group" aria-labelledby="asistencia-txt"><p id="asistencia-txt" class="ficha__sub">¿Vino a su cita?</p>' +
          '<button class="boton boton--vino" data-asistencia="vino" data-k="vino" aria-pressed="' + (c.estado === 'vino') + '">' + I.palomita + 'Vino</button>' +
          '<button class="boton boton--novino" data-asistencia="no vino" data-k="novino" aria-pressed="' + (c.estado === 'no vino') + '">No vino</button>' +
          (yaPaso(c) ? '' : '<p class="nota">Márcalo cuando pase la hora de la cita.</p>') +
        '</div>' +
        '<a class="boton boton--negro boton--ancho" href="' + waLink(k.telefono) + '" target="_blank" rel="noopener" data-k="wa">' + I.wa + 'Abrir WhatsApp</a>' +
        '<div class="dos-botones"><button class="boton" data-accion="cambiar" data-k="cambiar">Cambiar fecha u hora</button>' +
        '<button class="boton boton--peligro" data-accion="cancelar" data-k="cancelar">Cancelar cita</button></div>' +
        confirmar +
      '</article>';
  }
  // Resumen del día: va en el encabezado, junto al título "Mis citas".
  function resumenCitas() {
    var nHoy = citasDe(HOY).length, nMan = citasDe(MANANA).length, libres = lugaresLibres(HOY);
    var nSem = 0; for (var i = 0; i < 7; i++) nSem += citasDe(sumaDias(HOY, i)).length; // hoy y los 6 días siguientes (igual que la pestaña Semana)
    return '<section class="resumen" aria-label="Resumen">' +
      '<p class="resumen__dato"><span class="resumen__num">' + nHoy + '</span><span class="resumen__txt">' + (nHoy === 1 ? 'cita hoy' : 'citas hoy') + '</span></p>' +
      '<p class="resumen__dato"><span class="resumen__num">' + nMan + '</span><span class="resumen__txt">' + (nMan === 1 ? 'cita mañana' : 'citas mañana') + '</span></p>' +
      '<p class="resumen__dato"><span class="resumen__num">' + nSem + '</span><span class="resumen__txt">' + (nSem === 1 ? 'cita esta semana' : 'citas esta semana') + '</span></p>' +
      '<p class="resumen__dato"><span class="resumen__num">' + libres + '</span><span class="resumen__txt">' + (libres === 1 ? 'lugar libre hoy' : 'lugares libres hoy') + '</span></p>' +
    '</section>';
  }
  function vistaCitas() {
    var nHoy = citasDe(HOY).length, nMan = citasDe(MANANA).length;
    var sel = S.cita && E.citas.find(function (c) { return c.id === S.cita; });
    var nSemana = 0; for (var i = 0; i < 7; i++) nSemana += citasDe(sumaDias(HOY, i)).length;
    var tab = function (id, txt, n) {
      return '<button class="pestana" role="tab" id="tab-' + id + '" aria-controls="lista-citas" aria-selected="' + (S.pestana === id) + '" data-pestana="' + id + '" data-k="tab-' + id + '">' + txt + ' <span class="pestana__n">' + n + '</span></button>';
    };
    return '<div class="vista' + (sel ? ' con-detalle' : '') + '">' +
      '<div class="doble">' +
        '<section class="doble__lista" aria-label="Lista de citas">' +
          '<div class="lista-acciones"><button class="boton boton--negro" data-accion="nueva" data-k="nueva">' + I.mas + 'Nueva cita</button></div>' +
          '<div class="pestanas" role="tablist" aria-label="Qué citas ver">' + tab('hoy', 'Hoy', nHoy) + tab('manana', 'Mañana', nMan) + tab('semana', 'Semana', nSemana) + '</div>' +
          '<div id="lista-citas" role="tabpanel" aria-labelledby="tab-' + S.pestana + '">' + listaCitas() + '</div>' +
        '</section>' +
        '<section class="doble__detalle" aria-label="Detalle de la cita">' +
          (sel ? detalleCita(sel) : '<div class="vacio vacio--detalle"><p class="vacio__titulo">Elige una cita</p><p>Aquí verás sus datos, sus mensajes y los botones para avisar si vino.</p></div>') +
        '</section>' +
      '</div></div>';
  }

  /* ---------- Calendario (lunes a domingo), para Disponibilidad y para cambiar fecha ---------- */
  function calendario(o) {
    var m = fechaDe(o.mes), y = m.getFullYear(), mo = m.getMonth();
    var total = new Date(y, mo + 1, 0).getDate(), lead = (new Date(y, mo, 1).getDay() + 6) % 7;
    var mesMin = HOY.slice(0, 8) + '01', mesMax = sumaMeses(mesMin, 2);
    var celdas = '';
    for (var b = 0; b < lead; b++) celdas += '<span class="cal__vacio" aria-hidden="true"></span>';
    for (var d = 1; d <= total; d++) {
      var f = y + '-' + pad(mo + 1) + '-' + pad(d);
      var cerrado = !horarios(f).length, n = citasDe(f, null, o.sinId).length;
      var bloqueado = f < HOY || (o.modo === 'elegir' && lugaresLibres(f, o.sinId) === 0);
      var etiqueta = largo(f) + (f === HOY ? ', hoy' : '') + (cerrado ? ', cerrado' : '') + (n ? ', ' + plural(n, 'cita', 'citas') : '') + (f < HOY ? ', ya pasó' : '');
      celdas += '<button class="cal__dia' + (f === HOY ? ' es-hoy' : '') + (f === o.sel ? ' es-sel' : '') + (cerrado ? ' es-cerrado' : '') + '"' +
        ' data-dia="' + f + '" data-cal="' + o.id + '" data-k="' + o.id + '-' + f + '" aria-label="' + etiqueta + '"' +
        (f === o.sel ? ' aria-pressed="true"' : ' aria-pressed="false"') + (bloqueado ? ' disabled' : '') + '>' +
        '<span class="cal__num">' + d + '</span>' + (n ? '<span class="cal__punto" aria-hidden="true"></span>' : '') + '</button>';
    }
    return '<div class="cal">' +
      '<div class="cal__cabeza">' +
        '<button class="cal__nav" data-mes="-1" data-cal="' + o.id + '" data-k="' + o.id + '-prev" aria-label="Mes anterior"' + (o.mes <= mesMin ? ' disabled' : '') + '>' + I.atras + '</button>' +
        '<p class="cal__mes" aria-live="polite">' + capital(MESES[mo]) + ' ' + y + '</p>' +
        '<button class="cal__nav" data-mes="1" data-cal="' + o.id + '" data-k="' + o.id + '-next" aria-label="Mes siguiente"' + (o.mes >= mesMax ? ' disabled' : '') + '>' + I.adelante + '</button>' +
      '</div>' +
      '<div class="cal__semana" aria-hidden="true">' + DIAS_CAL.map(function (x) { return '<span>' + x + '</span>'; }).join('') + '</div>' +
      '<div class="cal__dias">' + celdas + '</div>' +
      (o.modo === 'dispo' ? '<p class="leyenda"><span class="leyenda__punto"></span>Con citas<span class="leyenda__tachado">15</span>Cerrado</p>' : '') +
    '</div>';
  }

  /* ---------- Pantalla: Mi disponibilidad ---------- */
  function panelDia() {
    var f = S.dia, hs = horarios(f), pasado = f < HOY;
    var titulo = '<h2 class="dia-panel__titulo">' + capital(largo(f)) + '</h2>';
    if (!hs.length) {
      var porQue = S.cerrados[f] ? 'Cerraste este día. Nadie puede pedir cita.' : 'Este día no abres.';
      return titulo + '<p class="dia-panel__estado">' + porQue + '</p>' + (pasado ? '' :
        '<div class="acciones">' + (S.cerrados[f] ? '<button class="boton boton--negro" data-accion="reabrir" data-k="reabrir">Volver a abrir el día</button>' : '') +
        '<button class="boton" data-accion="extra" data-k="extra">' + I.mas + 'Abrir horario extra</button></div>');
    }
    var abiertos = hs.filter(function (h) { return !apagado(f, h); }).length, n = citasDe(f).length;
    return titulo +
      '<p class="dia-panel__estado">' + plural(abiertos, 'horario abierto', 'horarios abiertos') + ' · ' + plural(n, 'cita', 'citas') + ' · ' + plural(lugaresLibres(f), 'lugar libre', 'lugares libres') + '</p>' +
      (pasado ? '<p class="nota">Este día ya pasó; solo puedes verlo.</p>' :
        '<div class="cupo-normal"><div><p class="cupo-normal__titulo">Cupo normal</p><p class="nota">Personas por horario.</p></div>' +
        contador('normal', '', S.cupoNormal, 1, CUPO_MAX, 'Cupo normal por horario') + '</div>') +
      '<ul class="horarios">' + hs.map(function (h) {
        var off = apagado(f, h), c = citasDe(f, h).length, cu = cupoDe(f, h), especial = !!S.cupos[f + '|' + h];
        var cupo = c >= cu ? 'Lleno · ' + c + ' de ' + cu : c ? plural(c, 'cita', 'citas') + ' · ' + plural(cu - c, 'lugar libre', 'lugares libres') : 'Sin citas · ' + plural(cu, 'lugar', 'lugares');
        var abierta = S.editaCupo === f + '|' + h;
        var info = '<span class="horario__hora">' + h + (esExtra(f, h) ? ' <span class="etiqueta etiqueta--extra">Extra</span>' : '') +
              (pasado ? '' : ' <span class="horario__chip' + (especial ? ' horario__chip--especial' : '') + '">Cupo ' + cu + '<span class="horario__flecha" aria-hidden="true">' + (abierta ? '▴' : '▾') + '</span></span>') + '</span>' +
            '<span class="horario__cupo">' + cupo + '</span>' +
            (off && c ? '<span class="horario__ojo">Apagado con ' + plural(c, 'cita', 'citas') + ': avísales.</span>' : '');
        return '<li class="horario' + (off ? ' horario--apagado' : '') + (abierta ? ' horario--edita' : '') + '">' +
          // Tocar la hora muestra u oculta el control de cupo (en compu siempre está a la vista).
          (pasado ? '<div class="horario__info">' + info + '</div>'
            : '<button class="horario__info horario__toque" data-ver-cupo="' + h + '" data-k="vc-' + h + '" aria-expanded="' + abierta + '" aria-label="' + h + ', ' + cupo + '. Cupo ' + cu + ': toca para cambiarlo">' + info + '</button>') +
          (pasado ? '' : '<div class="horario__ctrl"><span class="horario__ctrl-txt">Cupo' + (especial ? ' <strong>especial</strong>' : '') + '</span>' +
            contador('hora', h, cu, Math.max(1, c), CUPO_MAX, 'Cupo de las ' + h) + '</div>') +
          '<button class="interruptor" role="switch" aria-checked="' + !off + '" data-horario="' + h + '" data-k="sw-' + h + '" aria-label="Horario de las ' + h + '"' + (pasado ? ' disabled' : '') + '>' +
            '<span class="interruptor__riel" aria-hidden="true"><span class="interruptor__bola"></span></span>' +
            '<span class="interruptor__txt" aria-hidden="true">' + (off ? 'Apagado' : 'Abierto') + '</span></button>' +
        '</li>';
      }).join('') + '</ul>' +
      (pasado ? '' : '<div class="acciones"><button class="boton" data-accion="extra" data-k="extra">' + I.mas + 'Abrir horario extra</button>' +
        '<button class="boton boton--peligro" data-accion="cerrar-dia" data-k="cerrar-dia">Cerrar todo el día</button></div>');
  }
  // Control − n + para el cupo (normal o de una hora). No baja de las citas ya apartadas.
  function contador(tipo, h, valor, min, max, etiqueta) {
    var datos = ' data-cupo="' + tipo + '"' + (h ? ' data-hcupo="' + h + '"' : '');
    var base = tipo === 'normal' ? 'cn' : 'ch-' + h;
    return '<div class="paso" role="group" aria-label="' + etiqueta + ': ' + plural(valor, 'persona', 'personas') + '">' +
      '<button class="paso__btn"' + datos + ' data-delta="-1" data-k="' + base + '-menos" aria-label="Quitar un lugar (' + etiqueta.toLowerCase() + ')"' + (valor <= min ? ' disabled' : '') + '>−</button>' +
      '<span class="paso__num" aria-hidden="true">' + valor + '</span>' +
      '<button class="paso__btn"' + datos + ' data-delta="1" data-k="' + base + '-mas" aria-label="Agregar un lugar (' + etiqueta.toLowerCase() + ')"' + (valor >= max ? ' disabled' : '') + '>+</button>' +
    '</div>';
  }
  function vistaDispo() {
    return '<div class="dos">' +
      '<section class="caja caja--cal" aria-label="Calendario">' + calendario({ id: 'd', modo: 'dispo', mes: S.mes, sel: S.dia }) + '</section>' +
      '<section class="caja dia-panel" aria-label="Horarios del día">' + panelDia() + '</section></div>';
  }

  /* ---------- Pantalla: Clientas ---------- */
  var txtVisitas = function (v) { return v === 0 ? 'Nueva' : plural(v, 'visita', 'visitas'); };
  function fichaClienta(k) {
    var v = visitas(k.id), fal = faltas(k.id), prox = proxima(k.id);
    var hist = citasDeClienta(k.id).slice().sort(porFecha).reverse();
    return '<button class="volver" data-accion="volver" data-k="volver">' + I.atras + '<span>Volver a clientas</span></button>' +
      '<article class="ficha">' +
        '<header class="ficha__cabeza"><p class="antetitulo">' + (v >= 3 ? 'Clienta frecuente' : v === 0 ? 'Clienta nueva' : 'Clienta') + '</p>' +
          '<h2 class="ficha__nombre" id="detalle-titulo" tabindex="-1">' + esc(k.nombre) + '</h2><p class="ficha__tel">' + k.telefono + '</p></header>' +
        '<div class="cifras"><p><span class="cifras__num">' + v + '</span><span class="cifras__txt">' + (v === 1 ? 'visita' : 'visitas') + '</span></p>' +
          '<p><span class="cifras__num">' + fal + '</span><span class="cifras__txt">' + (fal === 1 ? 'falta' : 'faltas') + '</span></p>' +
          '<p><span class="cifras__num cifras__num--txt">' + (prox ? corto(prox.fecha) : '—') + '</span><span class="cifras__txt">' + (prox ? 'próxima · ' + prox.hora : 'sin cita') + '</span></p></div>' +
        '<a class="boton boton--negro boton--ancho" href="' + waLink(k.telefono) + '" target="_blank" rel="noopener" data-k="wa-k">' + I.wa + 'Abrir WhatsApp</a>' +
        '<section aria-label="Historial de visitas"><h3 class="ficha__sub">Historial</h3>' +
          (hist.length ? '<ol class="historial">' + hist.map(function (c) {
            var est = textoEstado(c);
            return '<li class="historial__fila"><div><span class="historial__fecha">' + corto(c.fecha) + ' · ' + c.hora + '</span>' +
              '<span class="etiqueta ' + claseMotivo(c.motivo) + '">' + c.motivo + '</span></div>' +
              '<span class="estado estado--' + est[0] + '">' + est[1] + '</span></li>';
          }).join('') + '</ol>' : '<p class="nota">Todavía no tiene visitas.</p>') +
        '</section>' +
      '</article>';
  }
  function vistaClientas() {
    var q = sinAcentos(S.q.trim());
    var lista = E.clientas.map(function (k) { return { k: k, v: visitas(k.id), p: proxima(k.id) }; })
      .filter(function (x) { return !q || sinAcentos(x.k.nombre).indexOf(q) >= 0 || x.k.telefono.replace(/\D/g, '').indexOf(q.replace(/\D/g, '') || '#') >= 0; })
      .filter(function (x) { return !S.frecuentes || x.v >= 3; })
      .sort(function (a, b) { return S.frecuentes ? b.v - a.v || a.k.nombre.localeCompare(b.k.nombre) : a.k.nombre.localeCompare(b.k.nombre); });
    var sel = S.clienta && E.clientas.find(function (k) { return k.id === S.clienta; });
    return '<div class="vista' + (sel ? ' con-detalle' : '') + '"><div class="doble">' +
      '<section class="doble__lista" aria-label="Lista de clientas">' +
        '<div class="buscador"><label class="buscador__label" for="buscar">Buscar clienta</label>' +
          '<input id="buscar" type="search" data-k="buscar" placeholder="Nombre o teléfono" autocomplete="off" value="' + esc(S.q) + '"></div>' +
        '<button class="filtro" data-accion="frecuentes" data-k="frecuentes" aria-pressed="' + S.frecuentes + '">' + I.estrella + 'Más frecuentes</button>' +
        '<p class="conteo" aria-live="polite">' + (lista.length ? plural(lista.length, 'clienta', 'clientas') + (S.frecuentes ? ' con 3 visitas o más' : '') : 'No encontramos a nadie con ese nombre.') + '</p>' +
        '<ul class="personas">' + lista.map(function (x) {
          return '<li><button class="persona' + (S.clienta === x.k.id ? ' persona--activa' : '') + '" data-clienta="' + x.k.id + '" data-k="k-' + x.k.id + '"' + (S.clienta === x.k.id ? ' aria-current="true"' : '') + '>' +
            '<span class="persona__nombre">' + esc(x.k.nombre) + '</span><span class="persona__visitas">' + txtVisitas(x.v) + '</span>' +
            (x.p ? '<span class="persona__prox">Próxima cita: ' + corto(x.p.fecha) + ' · ' + x.p.hora + '</span>' : '') + '</button></li>';
        }).join('') + '</ul>' +
      '</section>' +
      '<section class="doble__detalle" aria-label="Ficha de la clienta">' +
        (sel ? fichaClienta(sel) : '<div class="vacio vacio--detalle"><p class="vacio__titulo">Elige una clienta</p><p>Aquí verás cuántas veces ha venido y su historial.</p></div>') +
      '</section></div></div>';
  }

  /* ---------- Ventana (hoja): cambiar fecha u hora · abrir horario extra ---------- */
  // Botones de hora para un día: solo horarios abiertos, que no hayan pasado, con los lugares que quedan.
  function botonesHora(fecha, sinId) {
    var horas = horarios(fecha).filter(function (h) { return !apagado(fecha, h) && (fecha > HOY || aMin(h) > ahoraMin()); });
    if (!horas.length) return '<p class="nota">Ese día ya no quedan horarios.</p>';
    return '<div class="horas">' + horas.map(function (h) {
      var libres = cupoDe(fecha, h) - citasDe(fecha, h, sinId).length;
      return '<button type="button" class="hora-op" data-hhora="' + h + '" data-k="hh-' + h + '" aria-pressed="' + (H.hora === h) + '"' + (libres <= 0 ? ' disabled' : '') + '>' + h +
        '<small>' + (libres <= 0 ? 'Lleno' : plural(libres, 'libre', 'libres')) + '</small></button>';
    }).join('') + '</div>';
  }
  // Ventana "Nueva cita": para las citas que ella agenda por WhatsApp o en persona.
  function hojaNueva() {
    var q = sinAcentos(H.nombre.trim());
    var elegida = H.clientaId && E.clientas.find(function (k) { return k.id === H.clientaId; });
    var sugeridas = !elegida && q.length >= 2 ? E.clientas.filter(function (k) { return sinAcentos(k.nombre).indexOf(q) >= 0; }).slice(0, 4) : [];
    return '<header class="hoja__cabeza"><h2 class="hoja__titulo" id="hoja-titulo">Nueva cita</h2>' +
        '<button type="button" class="hoja__cerrar" data-hoja="cerrar" data-k="h-x" aria-label="Cerrar sin agendar">×</button></header>' +
      '<p class="hoja__lead">Para las citas que agendas por WhatsApp o en persona.</p>' +
      '<h3 class="hoja__paso">1. Clienta</h3>' +
      (elegida
        ? '<div class="elegida"><div><p class="elegida__nombre">' + esc(elegida.nombre) + '</p><p class="nota">' + elegida.telefono + ' · ' + txtVisitas(visitas(elegida.id)) + '</p></div>' +
          '<button type="button" class="boton" data-nc-quitar="1" data-k="nc-quitar">Cambiar</button></div>'
        : '<label class="campo"><span>Nombre</span><input id="nc-nombre" data-k="nc-nombre" autocomplete="off" value="' + esc(H.nombre) + '" placeholder="Escribe su nombre"></label>' +
          (sugeridas.length ? '<div class="sugerencias" role="group" aria-label="Clientas que ya tienes"><p class="nota">¿Es alguna de ellas?</p>' + sugeridas.map(function (k) {
            return '<button type="button" class="sugerencia" data-nc-clienta="' + k.id + '" data-k="nc-k-' + k.id + '"><strong>' + esc(k.nombre) + '</strong><span>' + k.telefono + ' · ' + txtVisitas(visitas(k.id)) + '</span></button>';
          }).join('') + '</div>' : '') +
          '<label class="campo"><span>WhatsApp (10 dígitos)</span><input id="nc-tel" data-k="nc-tel" type="tel" inputmode="numeric" autocomplete="off" value="' + esc(H.tel) + '" placeholder="55 1234 5678"></label>') +
      '<h3 class="hoja__paso">2. ¿A qué viene?</h3>' +
      '<div class="dos-botones">' + MOTIVOS.map(function (m) {
        return '<button type="button" class="boton opcion" data-nc-motivo="' + m + '" data-k="nc-m-' + m + '" aria-pressed="' + (H.motivo === m) + '">' + m + '</button>';
      }).join('') + '</div>' +
      '<h3 class="hoja__paso">3. Día</h3>' + calendario({ id: 'h', modo: 'elegir', mes: H.mes, sel: H.fecha }) +
      '<h3 class="hoja__paso">4. Hora</h3>' + (H.fecha ? botonesHora(H.fecha) : '<p class="nota">Primero elige un día.</p>') +
      '<label class="campo"><span>Nota (opcional)</span><input id="nc-nota" data-k="nc-nota" autocomplete="off" value="' + esc(H.nota) + '" placeholder="Por ejemplo: trae 10 prendas"></label>' +
      (H.error ? '<p class="error-form" role="alert">' + H.error + '</p>' : '') +
      '<div class="hoja__pie"><button type="button" class="boton" data-hoja="cerrar" data-k="h-no">Cancelar</button>' +
        '<button type="button" class="boton boton--negro" data-hoja="guardar" data-k="h-si">Agendar cita</button></div>';
  }
  function pintarHoja() {
    var act = document.activeElement && hoja.contains(document.activeElement) ? document.activeElement : null;
    var k = act ? act.dataset.k : null;
    var rango = act && act.tagName === 'INPUT' ? [act.selectionStart, act.selectionEnd] : null;
    var html;
    if (H.tipo === 'nueva') {
      html = hojaNueva();
    } else if (H.tipo === 'cambiar') {
      var c = E.citas.find(function (x) { return x.id === H.cita; }), kl = clientaDe(c);
      var horas = H.fecha ? horarios(H.fecha).filter(function (h) { return !apagado(H.fecha, h) && (H.fecha > HOY || aMin(h) > ahoraMin()); }) : [];
      html = '<header class="hoja__cabeza"><h2 class="hoja__titulo" id="hoja-titulo">Cambiar fecha u hora</h2>' +
          '<button type="button" class="hoja__cerrar" data-hoja="cerrar" data-k="h-x" aria-label="Cerrar sin cambiar">×</button></header>' +
        '<p class="hoja__lead">Cita de <strong>' + esc(kl.nombre) + '</strong>. Ahora es el ' + largo(c.fecha) + ' a las ' + c.hora + '.</p>' +
        '<h3 class="hoja__paso">1. Elige el día</h3>' + calendario({ id: 'h', modo: 'elegir', mes: H.mes, sel: H.fecha, sinId: c.id }) +
        '<h3 class="hoja__paso">2. Elige la hora</h3>' +
        (H.fecha ? (horas.length ? '<div class="horas">' + horas.map(function (h) {
            var libres = cupoDe(H.fecha, h) - citasDe(H.fecha, h, c.id).length;
            return '<button type="button" class="hora-op" data-hhora="' + h + '" data-k="hh-' + h + '" aria-pressed="' + (H.hora === h) + '"' + (libres <= 0 ? ' disabled' : '') + '>' + h +
              '<small>' + (libres <= 0 ? 'Lleno' : plural(libres, 'libre', 'libres')) + '</small></button>';
          }).join('') + '</div>' : '<p class="nota">Ese día ya no quedan horarios.</p>')
          : '<p class="nota">Primero elige un día.</p>') +
        '<div class="hoja__pie"><button type="button" class="boton" data-hoja="cerrar" data-k="h-no">No cambiar</button>' +
          '<button type="button" class="boton boton--negro" data-hoja="guardar" data-k="h-si"' + (H.fecha && H.hora ? '' : ' disabled') + '>Guardar cambio</button></div>';
    } else {
      var ocupadas = horarios(H.fecha), libresHoras = [];
      for (var m = 8 * 60; m + PASO <= 21 * 60; m += PASO) {
        var h = aTexto(m);
        if (ocupadas.indexOf(h) < 0 && (H.fecha > HOY || m > ahoraMin())) libresHoras.push(h);
      }
      html = '<header class="hoja__cabeza"><h2 class="hoja__titulo" id="hoja-titulo">Abrir horario extra</h2>' +
          '<button type="button" class="hoja__cerrar" data-hoja="cerrar" data-k="h-x" aria-label="Cerrar sin abrir">×</button></header>' +
        '<p class="hoja__lead">Para el <strong>' + largo(H.fecha) + '</strong>. Elige la hora que quieres abrir; tendrá cupo para ' + plural(S.cupoNormal, 'persona', 'personas') + ' (puedes cambiarlo después).</p>' +
        '<div class="horas">' + libresHoras.map(function (h) {
          return '<button type="button" class="hora-op" data-hhora="' + h + '" data-k="hh-' + h + '" aria-pressed="' + (H.hora === h) + '">' + h + '</button>';
        }).join('') + '</div>' +
        '<div class="hoja__pie"><button type="button" class="boton" data-hoja="cerrar" data-k="h-no">Cancelar</button>' +
          '<button type="button" class="boton boton--negro" data-hoja="guardar" data-k="h-si"' + (H.hora ? '' : ' disabled') + '>Abrir horario</button></div>';
    }
    hoja.innerHTML = '<div class="hoja__caja">' + html + '</div>';
    var el = k && hoja.querySelector('[data-k="' + k + '"]');
    if (el && !el.disabled) { el.focus(); if (rango && el.setSelectionRange) el.setSelectionRange(rango[0], rango[1]); }
  }
  function abrirHoja(tipo, volverA) {
    if (tipo === 'nueva') {
      H = { tipo: tipo, nombre: '', tel: '', clientaId: null, motivo: MOTIVOS[0], fecha: null, hora: null, nota: '', error: '', mes: HOY.slice(0, 8) + '01', volverA: volverA };
    } else if (tipo === 'cambiar') {
      var c = E.citas.find(function (x) { return x.id === S.cita; });
      H = { tipo: tipo, cita: c.id, fecha: null, hora: null, mes: c.fecha.slice(0, 8) + '01', volverA: volverA };
    } else {
      H = { tipo: tipo, fecha: S.dia, hora: null, volverA: volverA };
    }
    pintarHoja();
    hoja.showModal();
    var primero = hoja.querySelector('.hoja__titulo');
    if (primero) { primero.setAttribute('tabindex', '-1'); primero.focus(); }
  }
  function cerrarHoja() { if (hoja.open) hoja.close(); }
  hoja.addEventListener('close', function () {
    if (!H) return;
    S.foco = H.foco || '[data-k="' + H.volverA + '"]';
    H = null;
    hoja.innerHTML = ''; // que no quede un calendario oculto en la página
    render();
  });
  hoja.addEventListener('click', function (e) {
    if (e.target === hoja) { cerrarHoja(); return; } // clic en el fondo oscuro
    var b = e.target.closest('button');
    if (!b || b.disabled) return;
    if (b.dataset.hoja === 'cerrar') { cerrarHoja(); return; }
    if (b.dataset.mes) { H.mes = sumaMeses(H.mes, +b.dataset.mes); }
    else if (b.dataset.dia) { H.fecha = b.dataset.dia; H.hora = null; }
    else if (b.dataset.hhora) { H.hora = b.dataset.hhora; }
    else if (b.dataset.ncClienta) { H.clientaId = b.dataset.ncClienta; H.error = ''; }
    else if (b.dataset.ncQuitar) { H.clientaId = null; H.nombre = ''; H.tel = ''; }
    else if (b.dataset.ncMotivo) { H.motivo = b.dataset.ncMotivo; }
    else if (b.dataset.hoja === 'guardar' && H.tipo === 'nueva') {
      guardarNueva();
      return;
    }
    else if (b.dataset.hoja === 'guardar') {
      var h0 = H;
      if (h0.tipo === 'cambiar') {
        var c = E.citas.find(function (x) { return x.id === h0.cita; });
        guardar(function () { return sb.from('citas').update({ fecha: h0.fecha, hora: conSegundos(h0.hora) }).eq('id', c.id); }, function () {
          c.fecha = h0.fecha; c.hora = h0.hora;
          S.pestana = c.fecha === HOY ? 'hoy' : c.fecha === MANANA ? 'manana' : 'semana';
          avisar('Listo: la cita de ' + clientaDe(c).nombre.split(' ')[0] + ' quedó el ' + largo(c.fecha) + ' a las ' + c.hora + '.');
        }).then(function (ok) { if (ok) cerrarHoja(); });
      } else {
        guardar(function () { return sb.from('horarios_extra').insert({ fecha: h0.fecha, hora: conSegundos(h0.hora) }); }, function () {
          (S.extras[h0.fecha] = S.extras[h0.fecha] || []).push(h0.hora);
          avisar('Abriste un horario extra: ' + largo(h0.fecha) + ' a las ' + h0.hora + '.');
        }).then(function (ok) { if (ok) cerrarHoja(); });
      }
      return;
    }
    pintarHoja();
  });

  // Lo que se escribe en la ventana se guarda en H. Solo el nombre repinta (para sugerir clientas).
  hoja.addEventListener('input', function (e) {
    if (!H) return;
    if (e.target.id === 'nc-nombre') { H.nombre = e.target.value; pintarHoja(); }
    else if (e.target.id === 'nc-tel') H.tel = e.target.value;
    else if (e.target.id === 'nc-nota') H.nota = e.target.value;
  });
  async function guardarNueva() {
    var digitos = H.tel.replace(/\D/g, '').replace(/^52(?=\d{10}$)/, '');
    var faltan = [];
    if (!H.clientaId && !H.nombre.trim()) faltan.push('el nombre');
    if (!H.clientaId && digitos.length !== 10) faltan.push('un WhatsApp de 10 dígitos');
    if (!H.fecha) faltan.push('el día');
    if (!H.hora) faltan.push('la hora');
    var mostrarError = function (t) { H.error = t; pintarHoja(); var err = hoja.querySelector('.error-form'); if (err) err.scrollIntoView({ block: 'nearest' }); };
    if (faltan.length) { mostrarError('Falta ' + faltan.join(', ').replace(/, ([^,]*)$/, ' y $1') + '.'); return; }
    if (ocupado) return;
    var h0 = H, k = h0.clientaId && E.clientas.find(function (x) { return x.id === h0.clientaId; });
    // Si ese teléfono ya existe, es la misma clienta (no se duplica).
    if (!k) k = E.clientas.find(function (x) { return x.telefono.replace(/\D/g, '') === digitos; });
    ocupado = true; document.body.classList.add('guardando');
    try {
      if (!k) {
        var rk = await sb.from('clientas').insert({ nombre: h0.nombre.trim().replace(/\s+/g, ' '), telefono: digitos }).select('id, nombre, telefono').single();
        if (rk.error) throw rk.error;
        k = { id: rk.data.id, nombre: rk.data.nombre, telefono: telVisible(rk.data.telefono) };
        E.clientas.push(k);
      }
      var rc = await sb.from('citas').insert({ clienta_id: k.id, fecha: h0.fecha, hora: conSegundos(h0.hora), motivo: h0.motivo, nota: h0.nota.trim() || null, origen: 'whatsapp' })
        .select('id, clienta_id, fecha, hora, motivo, nota, estado, origen').single();
      if (rc.error) throw rc.error;
      var c = aCita(rc.data);
      E.citas.push(c);
      S.pestana = c.fecha === HOY ? 'hoy' : c.fecha === MANANA ? 'manana' : 'semana';
      S.cita = c.id; S.confirmar = false;
      h0.foco = '#detalle-titulo';
      avisar('Agendaste a ' + k.nombre.split(' ')[0] + ' el ' + largo(c.fecha) + ' a las ' + c.hora + '.');
      ocupado = false; document.body.classList.remove('guardando');
      cerrarHoja();
    } catch (err) {
      console.warn(err);
      ocupado = false; document.body.classList.remove('guardando');
      try { await cargarTodo(); } catch (e2) { /* sin conexión */ }
      mostrarError(mensajeError(err));
    }
  }

  /* ---------- Aviso (mensaje corto abajo) ---------- */
  var tAviso;
  function avisar(t) {
    aviso.textContent = t;
    aviso.classList.add('visible');
    clearTimeout(tAviso);
    tAviso = setTimeout(function () { aviso.classList.remove('visible'); }, 4000);
  }

  /* ---------- Pintar y conservar el foco ---------- */
  function render() {
    pintar();
    acomodaFicha();
  }
  function pintar() {
    var act = document.activeElement;
    var k = act && app.contains(act) && act.dataset ? act.dataset.k : null;
    var rango = k && act.tagName === 'INPUT' ? [act.selectionStart, act.selectionEnd] : null;
    if (S.pantalla === 'cargando') {
      app.innerHTML = '<main class="entrar"><div class="entrar__caja cargando" role="status" aria-live="polite">' +
        '<img class="entrar__logo" src="../img/logo-512.png" alt="" width="96" height="96">' +
        '<p class="cargando__txt"><span class="cargando__punto" aria-hidden="true"></span>Cargando tu agenda…</p></div></main>';
      return;
    }
    if (S.pantalla === 'entrar') {
      app.innerHTML = vistaEntrar();
    } else if (S.pantalla === 'citas') {
      app.innerHTML = marco(capital(largo(HOY)), 'Mis citas', vistaCitas(), resumenCitas());
    } else if (S.pantalla === 'dispo') {
      app.innerHTML = marco('Abre y cierra tus horarios', 'Mi disponibilidad', vistaDispo());
    } else {
      app.innerHTML = marco(plural(E.clientas.length, 'clienta', 'clientas'), 'Clientas', vistaClientas());
    }
    // Si se pidió un destino (cambio de pantalla, abrir detalle) va ahí; si no, regresa al mismo control.
    var pedido = S.foco;
    var destino = pedido ? app.querySelector(pedido) : k ? app.querySelector('[data-k="' + k + '"]') : null;
    S.foco = null;
    if (destino && !destino.disabled) {
      destino.focus({ preventScroll: !pedido });
      if (rango && destino.setSelectionRange) destino.setSelectionRange(rango[0], rango[1]);
    }
  }
  var arriba = function () { if (window.innerWidth < 1100) window.scrollTo(0, 0); };
  // Ficha fija al lado de la lista (compu): si cabe en la pantalla se queda arriba; si es más alta,
  // se queda fija cuando ya se ve su final, para que nunca quede una parte escondida.
  function acomodaFicha() {
    var det = app.querySelector('.doble__detalle');
    if (det) det.style.top = Math.min(24, window.innerHeight - det.offsetHeight - 24) + 'px';
  }
  window.addEventListener('resize', acomodaFicha);

  /* ---------- Eventos ---------- */
  app.addEventListener('submit', async function (e) {
    if (e.target.dataset.form !== 'entrar') return;
    e.preventDefault();
    var correo = e.target.correo.value.trim(), clave = e.target.contrasena.value;
    if (!correo || !clave) { S.errorEntrar = 'Escribe tu correo y tu contraseña.'; render(); return; }
    S.correo = correo; S.entrando = true; S.errorEntrar = ''; render();
    // Si el internet está muy lento, no se queda en "Entrando…" para siempre.
    var limite = new Promise(function (res) { setTimeout(function () { res({ error: { message: 'tiempo' } }); }, 20000); });
    var r = await Promise.race([sb.auth.signInWithPassword({ email: correo, password: clave }), limite]);
    S.entrando = false;
    if (r.error) {
      S.errorEntrar = /Invalid login/i.test(r.error.message) ? 'El correo o la contraseña no coinciden.'
        : r.error.message === 'tiempo' ? 'La conexión está tardando mucho. Revisa tu internet e inténtalo de nuevo.'
        : 'No se pudo entrar. Revisa tu internet e inténtalo de nuevo.';
      S.foco = '[data-k="contrasena"]'; render(); return;
    }
    await abrirSesion(r.data.user);
  });
  // Revisa que la usuaria sea administradora y carga sus datos.
  async function abrirSesion(user) {
    usuario = user;
    S.pantalla = 'cargando'; render();
    // El permiso y los datos se piden al mismo tiempo (las reglas de la base no entregan nada a quien no es administradora).
    var resultado = await Promise.all([
      sb.from('administradoras').select('user_id').eq('user_id', user.id).maybeSingle(),
      cargarTodo().then(function () { return null; }, function (err) { return err; })
    ]);
    var adm = resultado[0], errorCarga = resultado[1];
    if (adm.error || !adm.data) {
      if (adm.error) console.warn('Revisión de permiso:', adm.error);
      await sb.auth.signOut(); usuario = null;
      S.pantalla = 'entrar';
      S.errorEntrar = adm.error
        ? 'No se pudo revisar tu permiso (' + (adm.error.code || '') + ' ' + adm.error.message + ').'
        : 'Tu usuario (' + user.email + ') no tiene permiso para usar el panel. Pídele acceso a Orion Studio.';
      render(); return;
    }
    if (errorCarga) {
      console.warn(errorCarga); S.pantalla = 'entrar'; S.errorEntrar = 'No se pudieron cargar tus citas. Revisa tu internet e inténtalo de nuevo.'; render(); return;
    }
    S.pantalla = 'citas'; S.errorEntrar = ''; S.foco = '#titulo'; render();
  }
  // Al volver a la pestaña (o cada 2 minutos) trae lo más nuevo, sin interrumpir si hay una ventana abierta.
  async function refrescar() {
    if (!usuario || ocupado || (hoja && hoja.open) || document.hidden) return;
    try { await cargarTodo(); render(); } catch (err) { /* se intenta en la siguiente vuelta */ }
  }
  document.addEventListener('visibilitychange', refrescar);
  setInterval(refrescar, 120000);
  app.addEventListener('input', function (e) {
    if (e.target.id === 'buscar') { S.q = e.target.value; render(); }
  });
  app.addEventListener('click', function (e) {
    var b = e.target.closest('button');
    if (!b || b.disabled || b.closest('form[data-form="entrar"]')) return;
    var d = b.dataset, cita = S.cita && E.citas.find(function (c) { return c.id === S.cita; });

    if (d.ir) {
      S.pantalla = d.ir; S.cita = null; S.clienta = null; S.confirmar = false; S.foco = '#titulo'; window.scrollTo(0, 0);
    } else if (d.accion === 'salir') {
      sb.auth.signOut(); usuario = null; E.clientas = []; E.citas = [];
      S.pantalla = 'entrar'; S.cita = null; S.clienta = null; S.foco = '#titulo';
    } else if (d.pestana) {
      S.pestana = d.pestana; S.cita = null; S.confirmar = false;
    } else if (d.cita) {
      S.cita = d.cita; S.confirmar = false; S.foco = '#detalle-titulo'; arriba();
    } else if (d.clienta) {
      S.clienta = d.clienta; S.foco = '#detalle-titulo'; arriba();
    } else if (d.accion === 'volver') {
      S.foco = S.cita ? '[data-k="cita-' + S.cita + '"]' : '[data-k="k-' + S.clienta + '"]';
      S.cita = null; S.clienta = null; S.confirmar = false;
    } else if (d.asistencia && cita) {
      var k = clientaDe(cita), nuevoEstado = cita.estado === d.asistencia ? 'pendiente' : d.asistencia;
      guardar(function () { return sb.from('citas').update({ estado: nuevoEstado }).eq('id', cita.id); }, function () {
        cita.estado = nuevoEstado;
        avisar(cita.estado === 'vino' ? 'Anotado: ' + k.nombre.split(' ')[0] + ' vino. Ya lleva ' + txtVisitas(visitas(k.id)).toLowerCase() + '.'
          : cita.estado === 'no vino' ? 'Anotado: ' + k.nombre.split(' ')[0] + ' no vino.' : 'Quitaste la marca de asistencia.');
      });
      return;
    } else if (d.accion === 'nueva') {
      abrirHoja('nueva', 'nueva'); return;
    } else if (d.accion === 'cambiar') {
      abrirHoja('cambiar', 'cambiar'); return;
    } else if (d.accion === 'cancelar') {
      S.confirmar = true; S.foco = '[data-k="no-cancelar"]';
    } else if (d.accion === 'no-cancelar') {
      S.confirmar = false; S.foco = '[data-k="cancelar"]';
    } else if (d.accion === 'si-cancelar' && cita) {
      guardar(function () { return sb.from('citas').update({ estado: 'cancelada' }).eq('id', cita.id); }, function () {
        cita.estado = 'cancelada';
        avisar('Cancelaste la cita de ' + clientaDe(cita).nombre.split(' ')[0] + '. Su lugar quedó libre.');
        S.cita = null; S.confirmar = false; S.foco = '#titulo';
      });
      return;
    } else if (d.cal === 'd' && d.mes) {
      S.mes = sumaMeses(S.mes, +d.mes);
    } else if (d.cal === 'd' && d.dia) {
      S.dia = d.dia; S.editaCupo = null;
    } else if (d.horario) {
      var key = S.dia + '|' + d.horario, fecha = S.dia, apagar = !S.apagados[key];
      guardar(function () {
        return apagar ? sb.from('horarios_apagados').insert({ fecha: fecha, hora: conSegundos(d.horario) })
          : sb.from('horarios_apagados').delete().eq('fecha', fecha).eq('hora', conSegundos(d.horario));
      }, function () {
        if (apagar) S.apagados[key] = true; else delete S.apagados[key];
        avisar((apagar ? 'Apagaste' : 'Prendiste') + ' el horario de las ' + d.horario + '.');
      });
      return;
    } else if (d.verCupo) {
      var kv = S.dia + '|' + d.verCupo;
      S.editaCupo = S.editaCupo === kv ? null : kv;
    } else if (d.cupo === 'normal') {
      var normal = Math.min(CUPO_MAX, Math.max(1, S.cupoNormal + +d.delta));
      guardar(function () { return sb.from('ajustes').update({ cupo_normal: normal, actualizado: new Date().toISOString() }).eq('id', 1); }, function () {
        S.cupoNormal = normal;
        avisar('Cupo normal: ' + plural(normal, 'persona', 'personas') + ' por horario.');
      });
      return;
    } else if (d.cupo === 'hora') {
      var kc = S.dia + '|' + d.hcupo, fc = S.dia, ocupados = citasDe(S.dia, d.hcupo).length;
      var nuevo = Math.min(CUPO_MAX, Math.max(Math.max(1, ocupados), cupoDe(S.dia, d.hcupo) + +d.delta));
      guardar(function () {
        return nuevo === S.cupoNormal ? sb.from('cupos_especiales').delete().eq('fecha', fc).eq('hora', conSegundos(d.hcupo))
          : sb.from('cupos_especiales').upsert({ fecha: fc, hora: conSegundos(d.hcupo), cupo: nuevo });
      }, function () {
        if (nuevo === S.cupoNormal) delete S.cupos[kc]; else S.cupos[kc] = nuevo;
        avisar('Cupo de las ' + d.hcupo + ': ' + plural(nuevo, 'persona', 'personas') + '.');
      });
      return;
    } else if (d.accion === 'cerrar-dia') {
      var n = citasDe(S.dia).length, fCerrar = S.dia;
      guardar(function () { return sb.from('dias_cerrados').insert({ fecha: fCerrar }); }, function () {
        S.cerrados[fCerrar] = true; S.foco = '[data-k="reabrir"]';
        avisar('Cerraste el ' + largo(fCerrar) + '.' + (n ? ' Tenías ' + plural(n, 'cita', 'citas') + ': avísales por WhatsApp.' : ''));
      });
      return;
    } else if (d.accion === 'reabrir') {
      var fAbrir = S.dia;
      guardar(function () { return sb.from('dias_cerrados').delete().eq('fecha', fAbrir); }, function () {
        delete S.cerrados[fAbrir]; S.foco = '[data-k="cerrar-dia"]';
        avisar('Volviste a abrir el ' + largo(fAbrir) + '.');
      });
      return;
    } else if (d.accion === 'extra') {
      abrirHoja('extra', 'extra'); return;
    } else if (d.accion === 'frecuentes') {
      S.frecuentes = !S.frecuentes;
    } else {
      return;
    }
    render();
  });

  (async function arrancar() {
    render();
    var r = await sb.auth.getSession();
    if (r.data && r.data.session) await abrirSesion(r.data.session.user);
  })();
})();
