/* Conexión del panel con Supabase.
 * La llave "publishable" es PÚBLICA a propósito (va en el navegador). La seguridad la dan las reglas
 * de la base (RLS, ver supabase/01-esquema.sql). NUNCA pongas aquí la llave "secret" ni "service_role".
 */
window.PANEL_CONFIG = {
  url: 'https://cmailgoytnaesgbmyiyv.supabase.co',
  llave: 'sb_publishable_rHF_RwBV9Jh6HxNRTAtjnw_lQf50uAB'
};
