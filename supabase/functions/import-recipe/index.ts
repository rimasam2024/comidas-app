// Edge Function: descarga una página de receta y devuelve sus datos (JSON-LD schema.org).
// Requiere sesión de Supabase (verify_jwt activo): no es un proxy abierto.
import { extractRecipe, isPrivateHost, normalizeUrl } from './extract.js';

const TIMEOUT_MS = 8000;
const MAX_BYTES = 3 * 1024 * 1024;
const MAX_REDIRECTS = 4;
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, x-client-info, apikey, content-type',
  'access-control-allow-methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'content-type': 'application/json; charset=utf-8' } });

// Comprueba host literal y DNS (A/AAAA) antes de cada petición, también en redirecciones.
async function assertPublic(u: URL) {
  if (isPrivateHost(u.hostname)) throw new Error('Dirección no permitida');
  if (/^[\d.]+$/.test(u.hostname) || u.hostname.includes(':')) return;
  for (const type of ['A', 'AAAA'] as const) {
    try {
      const ips = await Deno.resolveDns(u.hostname, type);
      if (ips.some((ip) => isPrivateHost(ip))) throw new Error('Dirección no permitida');
    } catch (e) {
      if (e instanceof Error && e.message === 'Dirección no permitida') throw e;
    }
  }
}

async function fetchHtml(start: string): Promise<{ html: string; url: string }> {
  let url = start;
  for (let i = 0; i <= MAX_REDIRECTS; i++) {
    const u = new URL(url);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error('Solo se admiten enlaces http(s)');
    await assertPublic(u);
    const res = await fetch(u, {
      redirect: 'manual',
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { 'user-agent': 'Mozilla/5.0 (compatible; ComidasBot/1.0)', accept: 'text/html,application/xhtml+xml', 'accept-language': 'es,en;q=0.8' },
    });
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
      url = new URL(res.headers.get('location')!, u).toString();
      continue;
    }
    if (!res.ok) throw new Error('La web respondió ' + res.status);
    const type = res.headers.get('content-type') || '';
    if (!/html|xml/i.test(type)) throw new Error('El enlace no es una página web');
    const reader = res.body!.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > MAX_BYTES) { await reader.cancel(); break; }
      chunks.push(value);
    }
    const buf = new Uint8Array(total > MAX_BYTES ? MAX_BYTES : total);
    let off = 0;
    for (const c of chunks) { buf.set(c.subarray(0, Math.min(c.length, buf.length - off)), off); off += c.length; if (off >= buf.length) break; }
    const charset = /charset=([\w-]+)/i.exec(type)?.[1] || /<meta[^>]+charset=["']?([\w-]+)/i.exec(new TextDecoder().decode(buf.subarray(0, 2048)))?.[1] || 'utf-8';
    let html: string;
    try { html = new TextDecoder(charset).decode(buf); } catch { html = new TextDecoder().decode(buf); }
    return { html, url };
  }
  throw new Error('Demasiadas redirecciones');
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'Método no permitido' }, 405);
  let body: { url?: string };
  try { body = await req.json(); } catch { return json({ error: 'Petición no válida' }, 400); }
  let url: string;
  try { url = normalizeUrl(body.url ?? ''); } catch (e) { return json({ error: e instanceof Error ? e.message : 'Enlace no válido' }, 400); }
  try {
    const page = await fetchHtml(url);
    const recipe = extractRecipe(page.html);
    if (!recipe) return json({ error: 'No encontré una receta en esa página (puede que no use datos estructurados).' }, 422);
    return json({ recipe, url: page.url });
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'Error';
    return json({ error: /timed? ?out|abort/i.test(msg) ? 'La web tardó demasiado en responder' : 'No se pudo descargar la página: ' + msg }, 502);
  }
});
