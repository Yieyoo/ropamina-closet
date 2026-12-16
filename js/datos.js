/*
 * Datos del negocio. Es el ÚNICO lugar donde se cambian teléfono, dirección y horarios.
 * Lo usan el calendario de citas, el indicador "Abierto ahora" y la tabla de horario.
 * Los textos visibles de la página están en index.html.
 */
window.ROPAMINA = {
  whatsapp: '525548983349',          // 52 + número a 10 dígitos, sin espacios
  telefonoVisible: '55 4898 3349',
  zonaHoraria: 'America/Mexico_City',

  // Turnos por día de la semana (0 = domingo … 6 = sábado), en formato 24 h.
  // Horario confirmado por Ropamina (dic 2026).
  horario: {
    0: [],
    1: [['11:00', '14:00'], ['16:00', '18:00']],
    2: [['11:00', '14:00'], ['16:00', '18:00']],
    3: [['11:00', '14:00'], ['16:00', '18:00']],
    4: [['11:00', '14:00'], ['16:00', '18:00']],
    5: [['11:00', '14:00'], ['16:00', '18:00']],
    6: [['10:00', '16:00']]
  },
  // Texto que aparece en la tabla de horario en lugar de "Cerrado".
  notasHorario: {
    0: 'Abrimos uno al mes con horario especial'
  },

  citas: {
    intervaloMinutos: 30,   // POR CONFIRMAR: cada cuánto se puede apartar una cita
    anticipacionMinutos: 60, // no se ofrecen horarios para dentro de menos de 1 hora
    diasHaciaAdelante: 60,   // hasta cuántos días adelante se puede pedir cita
    // Días que el showroom no abre aunque sea día hábil (vacaciones, inventario).
    // Formato 'AAAA-MM-DD', por ejemplo '2026-12-25'. Vacío hasta que Ropamina los confirme.
    diasCerrados: [],
    // Días que abren con horario distinto al normal (por ejemplo, el domingo del mes).
    // Formato: '2027-01-17': [['11:00', '15:00']]. Vacío hasta que Ropamina avise.
    diasEspeciales: {},
    motivos: ['De compras', 'A intercambio']
  }
};
