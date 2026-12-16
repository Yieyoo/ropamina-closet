# Ropamina · sitio web

Página de presentación de Ropamina Closet, un showroom de ropa preloved en Letrán Valle, CDMX. Hecha por Orion Studio.

Es un sitio estático (HTML, CSS y JavaScript sin framework ni paso de build), listo para GitHub Pages.

## Estructura

```
index.html          Todas las secciones y los textos de la página
css/styles.css      Estilos (tokens de color y tipografía al inicio)
js/datos.js         Teléfono, horarios y reglas de citas: el único lugar para cambiarlos
js/main.js          Menú móvil, tabla de horario y estado "Abierto ahora"
js/citas.js         Calendario y solicitud de cita por WhatsApp
img/fotos/          Fotos del showroom en WebP (480 y 720 px)
img/originales/     Fotos originales en JPG (no se usan en la página; se conservan)
fonts/              Gloock y Zalando Sans autoalojadas (licencia OFL incluida)
robots.txt
```

## Cómo cambiar datos

- **Horario:** `js/datos.js` → `horario`. La tabla de horario, el estado "Abierto ahora" y los horarios del calendario se actualizan solos. Actualiza también `openingHoursSpecification` en el JSON-LD de `index.html`.
- **Días que no abren** (vacaciones, inventario): `js/datos.js` → `citas.diasCerrados`, con fechas `'AAAA-MM-DD'`.
- **Domingo del mes u otro día con horario especial:** `js/datos.js` → `citas.diasEspeciales`, por ejemplo `'2027-01-17': [['11:00', '15:00']]`. Ese día se abre en el calendario solo con esos horarios.
- **Texto del domingo en la tabla de horario:** `js/datos.js` → `notasHorario`.
- **Opciones de "¿Vienes de compras o a intercambio?":** `js/datos.js` → `citas.motivos`.
- **WhatsApp:** `js/datos.js` → `whatsapp`, y los enlaces `wa.me` de `index.html`.
- **Cada cuánto hay citas:** `js/datos.js` → `citas.intervaloMinutos`.

## Cómo funcionan las citas

El formulario no aparta nada ni guarda datos. Arma una **solicitud** con el motivo, el día, la hora y el nombre, y abre WhatsApp con el mensaje listo para el 55 4898 3349. La cita queda confirmada solo cuando Ropamina contesta. El calendario bloquea fechas pasadas, domingos, los días de `diasCerrados`, los horarios fuera de turno y los que empiezan en menos de una hora.

Si después necesitan evitar empalmes (que dos personas pidan la misma hora), hace falta una agenda con base de datos como fase aparte.

## Abrir en local

Abre `index.html` en el navegador o usa Live Server en VS Code. El mapa de Google necesita conexión a internet.

## Publicar en GitHub Pages

1. Sube la carpeta a un repositorio.
2. Settings → Pages → Deploy from a branch → `main` / `(root)`.
3. Publicado en https://yieyoo.github.io/ropamina-closet/ . Con dominio propio: agrega el archivo `CNAME` y cambia esa dirección en `index.html` (canonical, og:url, og:image y JSON-LD), `sitemap.xml` y `robots.txt`.

## Seguridad y rendimiento

- Política de seguridad de contenido (CSP) en `index.html`: solo se cargan archivos propios y el mapa de Google.
- Sin librerías externas, sin cookies y sin formularios que manden datos a un servidor.
- Fuentes y fotos optimizadas; la foto principal se precarga.

## QA (16 dic 2026, después de actualizar textos y horario)

- Lighthouse móvil: rendimiento 100, accesibilidad 100, buenas prácticas 100, SEO 100.
- axe (WCAG 2.2 AA): 0 problemas.
- Sin scroll horizontal a 375, 768 y 1440 px; sin errores de consola.
- Pruebas funcionales: menú, anclas, calendario (ratón y teclado), validación, mensaje de WhatsApp y preguntas frecuentes.
