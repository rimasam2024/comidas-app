# Ideas para Comidas (de repos con +1000 ⭐)

Fuentes: [RecipeSage](https://github.com/julianpoy/RecipeSage) (leído el código de importación por URL),
[Mealie](https://github.com/mealie-recipes/mealie), [KitchenOwl](https://github.com/TomBursch/kitchenowl),
[Yuvomi](https://github.com/ulsklyc/yuvomi). De Mealie, KitchenOwl y Yuvomi solo consta la descripción del repo; no se ha leído su código.

## 1. Importar receta por URL (cómo lo hace RecipeSage)
Código: `packages/util/server/src/general/clip/clip.ts` y `fetchClipPage.ts`.

Flujo de `clipUrl(url)`:
1. **Normalizar la URL** (`normalizeClipUrl`) y usar su hash como clave de caché.
2. **Caché** en BD (`clipCache`: url, hash, receta JSON, versión). Solo se sirve si la receta está completa (título + ingredientes + instrucciones).
3. **Descarga** (`fetchClipPage`): timeout directo de 5 s, máx. 25 MB. Si la página es un reto anti-bot (`isBotChallengePage`) o tiene muy poco texto (<500 caracteres), reintenta con un servicio de scraping (Scrapfly).
4. **Por tipo de contenido**: PDF → IA; imagen → OCR + IA; HTML → cascada de extractores.
5. **Cascada HTML** (`clipHtml`), en este orden y parando en el primero válido:
   1. **JSON-LD** (`<script type="application/ld+json">` con `@type: Recipe`), vía `htmlmetaparser`.
   2. **Microdata** (schema.org en atributos HTML).
   3. **LLM** sobre el texto de la página (último recurso).
6. **Validación**: un resultado vale si tiene ingredientes **e** instrucciones y están *fundamentados* en el texto de la página (`isRecipeGrounded`); así se descarta lo que la IA inventa.
7. **Fusión**: si ningún método da algo completo, se combinan los parciales campo a campo (el primero que tenga valor gana).
8. **Limpieza** (`cleanRecipeFields`) y, si falta imagen, se usa `og:image`.

### Cómo aplicarlo a Comidas (PWA + Supabase)
- El navegador no puede descargar páginas de otros dominios (CORS) → hace falta una **Edge Function de Supabase** que haga el fetch y devuelva la receta.
- Versión mínima, sin IA: fetch con timeout → extraer `ld+json` con `@type: Recipe` (también dentro de `@graph` y arrays) → mapear a nuestro formato (nombre, ingredientes, pasos, tiempo, raciones, imagen `og:image`).
- Normalizar parámetros de seguimiento (`utm_*`, `#...`) y **cachear por URL** en una tabla.
- Solo aceptar `http/https` y bloquear IPs privadas/localhost (evita SSRF); límite de tamaño y timeout.
- Fase 2 (opcional): fallback con LLM validando que ingredientes/pasos aparezcan en el texto; importar desde foto (OCR) o PDF.
- Mostrar el resultado en un formulario de **revisión antes de guardar**.

## 2. Otras ideas
- **Compartir en Android/iOS**: `share_target` en `manifest.webmanifest` para importar una receta compartiendo el enlace desde el navegador a la PWA.
- **Lista de la compra desde el plan semanal** (KitchenOwl, Mealie): sumar ingredientes de las recetas elegidas, agrupar por categoría/pasillo, marcar lo que ya hay en casa.
- **Añadir ingredientes de una receta a la lista** con un toque (KitchenOwl).
- **Lista compartida en tiempo real** con la familia, usando Supabase Realtime.
- **Planificador semanal** con arrastrar recetas a días/comidas (Mealie).
- **Etiquetas, categorías y búsqueda** por ingrediente, tiempo o etiqueta (Mealie).
- **Escalar raciones**: recalcular cantidades según personas.
- **Modo cocina**: pantalla que no se apaga (Wake Lock API), pasos grandes, temporizadores.
- **Nutrición** por receta (RecipeSage guarda calorías, grasas, proteínas, etc.).
- **Offline** para usar la lista en el súper (el service worker ya existe; revisar qué se cachea).
- **Todo en una PWA familiar** (Yuvomi): comidas + compras + tareas de casa en una sola app.
- **Exportar/importar** recetas (JSON/ZIP) como copia de seguridad.
