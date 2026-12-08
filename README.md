# ¿Qué como hoy?

PWA para planificar comidas y compras en pareja/familia: despensa compartida, ideas de recetas, menú semanal o mensual, lista de la compra y avisos diarios.

- Frontend estático (HTML + JS), sin build. Datos compartidos en Supabase (auth, Postgres, Realtime).
- Avisos push: Edge Function `send-reminders` + pg_cron.
- Las claves incluidas en `config.js` son públicas (publishable key y clave pública VAPID).
