import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

function madridNow() {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(new Date());
  const g = (t: string) => p.find((x) => x.type === t)!.value;
  return { date: `${g('year')}-${g('month')}-${g('day')}`, hour: parseInt(g('hour')) };
}
const dayDiff = (a: string, b: string) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);

type Plan = { kind: string; start_date: string; plan: { days?: string[][]; thaw?: Record<string, string[]> } };

Deno.serve(async (req) => {
  const { data: secrets } = await db.from('app_secrets').select('name,value');
  const S: Record<string, string> = {};
  (secrets ?? []).forEach((s) => (S[s.name] = s.value));
  if (req.headers.get('x-cron-secret') !== S.cron_secret) return new Response('forbidden', { status: 403 });

  webpush.setVapidDetails('mailto:noreply@example.com', S.vapid_public, S.vapid_private);
  const now = madridNow();
  const url = new URL(req.url);
  const force = url.searchParams.get('hour');
  const hour = force !== null ? parseInt(force) : now.hour;
  const dow = new Date(now.date + 'T12:00:00Z').getUTCDay();
  const tomorrowDow = (dow + 1) % 7;

  const { data: subs } = await db.from('push_subscriptions').select('*').eq('remind_hour', hour);
  if (!subs?.length) return Response.json({ sent: 0 });

  const hhIds = [...new Set(subs.map((s) => s.household_id))];
  const { data: hhs } = await db.from('households').select('id,shop_day,shop_summary').in('id', hhIds);
  const HH: Record<string, { shop_day: number | null; shop_summary: { count?: number; names?: string[] } }> = {};
  (hhs ?? []).forEach((h) => (HH[h.id] = h));

  // Último menú de cada tipo (semana primero, luego mes) por hogar.
  const planCache: Record<string, Plan[]> = {};
  async function plansOf(hid: string): Promise<Plan[]> {
    if (hid in planCache) return planCache[hid];
    const { data } = await db.from('meal_plans').select('kind,start_date,plan').eq('household_id', hid);
    const out: Plan[] = [];
    for (const kind of ['week', 'month']) {
      const p = (data ?? []).filter((x) => x.kind === kind).sort((a, b) => b.start_date.localeCompare(a.start_date))[0];
      if (p) out.push(p);
    }
    return (planCache[hid] = out);
  }

  async function todayText(hid: string): Promise<string | null> {
    for (const p of await plansOf(hid)) {
      const i = dayDiff(p.start_date, now.date);
      let day = p.plan?.days?.[i];
      if (i >= 0 && day) {
        if (day.length === 3) day = day.slice(1);
        const [c, ce] = day;
        return `Comida: ${c || '-'} · Cena: ${ce || '-'}`;
      }
    }
    return null;
  }

  // Pollo y carne picada se congelan: la víspera hay que sacarlos.
  async function thawText(hid: string): Promise<string | null> {
    for (const p of await plansOf(hid)) {
      const i = dayDiff(p.start_date, now.date) + 1;
      if (i < 0 || !p.plan?.days?.[i]) continue;
      const items = p.plan.thaw?.[String(i)] ?? [];
      return items.length ? items.join('; ') + '.' : null;
    }
    return null;
  }

  async function push(s: { endpoint: string; p256dh: string; auth: string }, payload: object) {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(payload));
      return true;
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) await db.from('push_subscriptions').delete().eq('endpoint', s.endpoint);
      return false;
    }
  }

  let sent = 0;
  for (const s of subs) {
    const text = await todayText(s.household_id);
    const ok = await push(s, {
      title: text ? '🍽️ Menú de hoy' : '🍽️ ¿Qué comemos?',
      body: text ?? 'Aún no hay menú para hoy. Genera uno en la app.',
      url: '/',
    });
    if (ok) sent++;
    const thaw = await thawText(s.household_id);
    if (thaw && (await push(s, { title: '🧊 Saca del congelador para mañana', body: thaw, url: '/' }))) sent++;
    const h = HH[s.household_id];
    const sum = h?.shop_summary;
    if (h && h.shop_day === tomorrowDow && sum?.count && sum.count > 0) {
      const names = (sum.names ?? []).join(', ');
      const more = sum.count > (sum.names?.length ?? 0) ? ` y ${sum.count - (sum.names?.length ?? 0)} más` : '';
      if (await push(s, { title: '🛒 Mañana toca la compra', body: `Faltan ${sum.count} cosas: ${names}${more}.`, url: '/' })) sent++;
    }
  }
  return Response.json({ sent });
});
