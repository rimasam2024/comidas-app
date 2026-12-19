// Extracción de recetas schema.org (JSON-LD) desde HTML. Sin dependencias: lo usan la Edge Function (Deno) y los tests (Node).

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ntilde: 'ñ', Ntilde: 'Ñ', aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú', Aacute: 'Á', Eacute: 'É', Iacute: 'Í', Oacute: 'Ó', Uacute: 'Ú', uuml: 'ü', iexcl: '¡', iquest: '¿', deg: '°', frac12: '½' };

export function decodeEntities(s) {
  return String(s ?? '').replace(/&(#x[0-9a-f]+|#\d+|[a-z0-9]+);/gi, (m, g) => {
    try {
      if (g[0] === '#') return String.fromCodePoint(g[1].toLowerCase() === 'x' ? parseInt(g.slice(2), 16) : parseInt(g.slice(1), 10));
    } catch { return m; }
    return ENT[g] ?? m;
  });
}

const clean = (s) => decodeEntities(String(s ?? '').replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();

export function jsonLdBlocks(html) {
  const out = [];
  const re = /<script[^>]+type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(html))) {
    const raw = m[1].replace(/^\s*<!--/, '').replace(/-->\s*$/, '').trim();
    try { out.push(JSON.parse(raw)); } catch { /* bloque inválido: se ignora */ }
  }
  return out;
}

const isRecipe = (n) => n && typeof n === 'object' && [].concat(n['@type'] ?? []).some((t) => String(t).split('/').pop().toLowerCase() === 'recipe');

function findRecipes(node, out = [], depth = 0) {
  if (!node || typeof node !== 'object' || depth > 6) return out;
  if (Array.isArray(node)) { node.forEach((x) => findRecipes(x, out, depth + 1)); return out; }
  if (isRecipe(node)) out.push(node);
  if (node['@graph']) findRecipes(node['@graph'], out, depth + 1);
  return out;
}

// "PT1H30M" -> 90; "P0DT0H20M" -> 20. Devuelve null si no se entiende.
export function parseDuration(v) {
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?)?$/i.exec(String(v ?? '').trim());
  if (!m) return null;
  const min = (+m[1] || 0) * 1440 + (+m[2] || 0) * 60 + (+m[3] || 0) + Math.round((+m[4] || 0) / 60);
  return min > 0 ? min : null;
}

function steps(node, out = []) {
  if (!node) return out;
  if (typeof node === 'string') {
    const t = clean(node.replace(/<\/(p|li|div)>|<br\s*\/?>/gi, '\n'));
    // Un texto con saltos de línea se parte en pasos.
    node.replace(/<\/(p|li|div)>|<br\s*\/?>/gi, '\n').split('\n').map(clean).filter(Boolean).forEach((x) => out.push(x));
    if (!out.length && t) out.push(t);
    return out;
  }
  if (Array.isArray(node)) { node.forEach((x) => steps(x, out)); return out; }
  if (typeof node === 'object') {
    if (node.itemListElement) return steps(node.itemListElement, out); // HowToSection
    const t = clean(node.text ?? node.name ?? '');
    if (t) out.push(t);
  }
  return out;
}

const num = (v) => {
  const m = /(\d+(?:[.,]\d+)?)/.exec(String(v ?? ''));
  return m ? +m[1].replace(',', '.') : null;
};

function firstImage(img) {
  if (!img) return null;
  if (typeof img === 'string') return img;
  if (Array.isArray(img)) return firstImage(img[0]);
  return img.url ?? img.contentUrl ?? null;
}

function toRecipe(r) {
  const ing = [].concat(r.recipeIngredient ?? r.ingredients ?? []).map(clean).filter(Boolean);
  const st = steps(r.recipeInstructions);
  const n = r.nutrition && typeof r.nutrition === 'object' ? r.nutrition : {};
  const time = parseDuration(r.totalTime) ?? ((parseDuration(r.prepTime) ?? 0) + (parseDuration(r.cookTime) ?? 0) || null);
  return {
    name: clean(r.name),
    ingredients: ing,
    steps: st,
    minutes: time,
    servings: num([].concat(r.recipeYield ?? [])[0]),
    kcal: num(n.calories),
    protein: num(n.proteinContent),
    carbs: num(n.carbohydrateContent),
    fat: num(n.fatContent),
    image: firstImage(r.image),
    description: clean(r.description).slice(0, 300),
  };
}

// Devuelve la mejor receta del HTML o null si no hay ninguna con ingredientes y pasos.
export function extractRecipe(html) {
  const cands = jsonLdBlocks(html).flatMap((b) => findRecipes(b)).map(toRecipe);
  const complete = cands.filter((c) => c.ingredients.length && c.steps.length);
  const pool = complete.length ? complete : cands.filter((c) => c.ingredients.length || c.steps.length);
  if (!pool.length) return null;
  pool.sort((a, b) => b.ingredients.length + b.steps.length - (a.ingredients.length + a.steps.length));
  const best = pool[0];
  if (!best.image) {
    const og = /<meta[^>]+property\s*=\s*["']og:image["'][^>]*content\s*=\s*["']([^"']+)["']/i.exec(html);
    if (og) best.image = decodeEntities(og[1]);
  }
  if (!best.name) {
    const t = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
    if (t) best.name = clean(t[1]);
  }
  best.complete = !!(best.ingredients.length && best.steps.length);
  return best;
}

// Quita parámetros de seguimiento y el fragmento. Lanza si no es http(s).
export function normalizeUrl(input) {
  const u = new URL(String(input).trim());
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error('Solo se admiten enlaces http(s)');
  u.hash = '';
  for (const k of [...u.searchParams.keys()]) if (/^(utm_|fbclid$|gclid$|mc_|ref$|igshid$)/i.test(k)) u.searchParams.delete(k);
  return u.toString();
}

// true si el host/IP es privado, local o reservado (evita SSRF).
export function isPrivateHost(host) {
  const h = String(host).toLowerCase().replace(/^\[|\]$/g, '');
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal')) return true;
  const v4 = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(h);
  if (v4) {
    const [a, b] = [+v4[1], +v4[2]];
    return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  if (h.includes(':')) {
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(h);
    if (mapped) return isPrivateHost(mapped[1]);
    return h === '::' || h === '::1' || /^f[cd]/.test(h) || /^fe[89ab]/.test(h);
  }
  return false;
}
