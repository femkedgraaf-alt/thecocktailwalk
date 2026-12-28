// Splitband-server: statische bestanden, bestellingen (SQLite), Mollie-betaling, beheer.
import http from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { randomUUID, timingSafeEqual, createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parsePlan, compute, bandHTML, esc, encodePlan } from './public/engine.js';

const PUBLIC = fileURLToPath(new URL('./public/', import.meta.url));
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8' };
const LEAD_DAYS = 7;
class Bad extends Error { constructor(msg, code = 400) { super(msg); this.code = code; } }

export const earliestRace = (now = new Date()) => new Date(now.getTime() + LEAD_DAYS * 864e5).toISOString().slice(0, 10);

export function parseOrder(b) {
  const text = (k, label, max) => {
    const v = typeof b?.[k] === 'string' ? b[k].replace(/\p{C}/gu, ' ').trim() : '';
    if (!v || v.length > max) throw new Bad(`Vul een geldige waarde in bij ${label}.`);
    return v;
  };
  const o = { name: text('name', 'naam', 80), email: text('email', 'e-mail', 120), street: text('street', 'straat en huisnummer', 100),
    postcode: text('postcode', 'postcode', 7).toUpperCase(), city: text('city', 'plaats', 60), country: b.country, race: text('race', 'racedatum', 10) };
  if (!/^[^\s@,;?&]+@[^\s@,;?&]+\.[^\s@,;?&]+$/.test(o.email)) throw new Bad('Dit e-mailadres klopt niet.');
  if (!['NL', 'BE'].includes(o.country)) throw new Bad('We verzenden alleen naar Nederland en België.');
  if (!(o.country === 'NL' ? /^[1-9]\d{3} ?[A-Z]{2}$/ : /^[1-9]\d{3}$/).test(o.postcode)) throw new Bad('Deze postcode klopt niet voor het gekozen land.');
  const d = new Date(o.race + 'T00:00:00Z');
  if (!/^\d{4}-\d\d-\d\d$/.test(o.race) || isNaN(d) || d.toISOString().slice(0, 10) !== o.race) throw new Bad('Vul een geldige racedatum in.');
  if (o.race < earliestRace()) throw new Bad(`We hebben ${LEAD_DAYS} dagen nodig om te printen en te verzenden. Print het bandje gratis op papier.`);
  if (b.agree !== true) throw new Bad('Bevestig dat je het plan hebt gecontroleerd.');
  let plan;
  try { plan = parsePlan(b.plan); } catch (e) { throw new Bad(e.message); }
  if (compute(plan).status === 'onhaalbaar') throw new Bad('Deze doeltijd past niet bij jullie looptempo. Pas eerst het plan aan.');
  return { ...o, plan };
}

export function createApp(env = process.env, { fetch: request = fetch } = {}) {
  const prod = env.ENV === 'production';
  const demo = env.DEMO === '1' && !prod;
  const base = (env.BASE_URL || 'http://localhost:8080').replace(/\/$/, '');
  const price = Number(env.PRICE_CENTS || 995);
  if (!Number.isInteger(price) || price < 100) throw new Error('PRICE_CENTS is ongeldig');
  const seller = { name: env.SELLER_NAME, address: env.SELLER_ADDRESS, kvk: env.SELLER_KVK, email: env.SELLER_EMAIL };
  // Verkopen mag pas als betaling én wettelijk verplichte verkopersgegevens er zijn.
  const open = demo || !!(env.MOLLIE_API_KEY && Object.values(seller).every(Boolean));
  const db = new DatabaseSync(env.DB_PATH || ':memory:');
  db.exec(`PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY, nr INTEGER UNIQUE, created TEXT NOT NULL, status TEXT NOT NULL,
    cents INTEGER NOT NULL, race TEXT NOT NULL, contact TEXT, plan TEXT NOT NULL, payment TEXT)`);
  const get = id => db.prepare('SELECT * FROM orders WHERE id=?').get(id);

  const mollie = async (p, body) => {
    const r = await request(`https://api.mollie.com/v2/${p}`, { method: body ? 'POST' : 'GET', signal: AbortSignal.timeout(10000),
      headers: { authorization: `Bearer ${env.MOLLIE_API_KEY}`, 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
    if (!r.ok) throw new Bad('De betaling kon niet worden gestart. Er is niets afgeschreven, probeer het opnieuw.', 502);
    return r.json();
  };
  // De status komt altijd van Mollie zelf, nooit uit de webhook-inhoud.
  const sync = async o => {
    const p = await mollie(`payments/${o.payment}`);
    if (p.id !== o.payment) return;
    if (p.status === 'paid') db.prepare("UPDATE orders SET status='betaald' WHERE id=? AND status IN ('open','mislukt')").run(o.id);
    else if (['failed', 'canceled', 'expired'].includes(p.status)) db.prepare("UPDATE orders SET status='mislukt' WHERE id=? AND status='open'").run(o.id);
  };

  const hits = new Map();
  const limit = (req, max, name) => {
    const ip = (env.TRUST_PROXY === '1' && req.headers['x-forwarded-for']?.split(',').pop().trim()) || req.socket.remoteAddress;
    const now = Date.now(), k = `${name}|${ip}`;
    if (hits.size > 5000) for (const [i, h] of hits) if (h.t < now - 6e5) hits.delete(i);
    const h = hits.get(k);
    if (!h || h.t < now - 6e5) hits.set(k, { t: now, n: 1 });
    else if (++h.n > max) throw new Bad('Te veel pogingen. Wacht tien minuten.', 429);
  };
  const body = async req => {
    let s = '', n = 0; req.setEncoding('utf8');
    for await (const c of req) { n += c.length; if (n > 10000) throw new Bad('Te veel gegevens.', 413); s += c; }
    return s;
  };
  const hash = s => createHash('sha256').update(s).digest();
  const admin = req => {
    const got = Buffer.from((req.headers.authorization || '').replace(/^Basic /, ''), 'base64').toString().split(':').slice(1).join(':');
    if (env.ADMIN_TOKEN && timingSafeEqual(hash(got), hash(env.ADMIN_TOKEN))) return true;
    if (got) limit(req, 20, 'admin'); // alleen mislukte pogingen tellen
    return false;
  };

  const page = (title, main, cls = '') => `<!DOCTYPE html><html lang="nl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${title}</title><link rel="preload" href="/archivo.woff2" as="font" type="font/woff2" crossorigin><link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/band.css"><style>
    table{width:100%;border-collapse:collapse;font-size:.95rem}td,th{text-align:left;vertical-align:top;padding:12px 10px 12px 0;border-top:1px solid var(--line)}form{display:inline}.lbl{page-break-after:always}
    @media print{@page{size:254mm 25mm;margin:0}.np{display:none!important}body{background:#fff}.band{background:none!important;border-radius:0;break-after:page}}</style></head><body class="${cls}">${main}</body></html>`;
  const doc = (title, html) => page(title, `<main class="wrap page"><a class="logo" href="/">Splitband</a><h1>${title}</h1>${html}</main>`);
  const S = k => esc(seller[k] || '(nog in te vullen)');
  const euro = c => `€ ${(c / 100).toFixed(2).replace('.', ',')}`;

  const legal = {
    '/voorwaarden': () => doc('Voorwaarden', `<p>Verkoper: ${S('name')}, ${S('address')}. KvK ${S('kvk')}. E-mail: ${S('email')}.</p>
      <h2>Bestelling</h2><p>Je koopt vier polsbandjes met het plan dat je zelf hebt ingesteld, voor ${euro(price)} inclusief verzending. De koop is rond zodra je betaling is geslaagd.</p>
      <h2>Levering</h2><p>We nemen alleen bestellingen aan voor races die minstens ${LEAD_DAYS} dagen weg zijn. Komen de bandjes niet op tijd voor je opgegeven racedatum, dan krijg je je geld terug.</p>
      <h2>Bedenktijd</h2><p>De bandjes worden volgens jouw specificaties gemaakt. Daarom geldt de wettelijke bedenktijd van 14 dagen niet.</p>
      <h2>Klopt er iets niet?</h2><p>Bij een drukfout of beschadiging sturen we nieuwe bandjes of betalen we je terug. Je wettelijke rechten blijven gelden. Mail ${S('email')}.</p>
      <h2>Het plan</h2><p>De tijden zijn een hulpmiddel, geen voorspelling of trainingsadvies. Het reglement van de organisatie gaat altijd voor.</p>`),
    '/privacy': () => doc('Privacy', `<p>Verantwoordelijke: ${S('name')}, ${S('email')}.</p>
      <h2>De planner</h2><p>Je plan blijft in je eigen browser. We plaatsen geen trackingcookies en gebruiken geen analytics. De inhoud van een deellink wordt niet naar onze server gestuurd.</p>
      <h2>Een bestelling</h2><p>We bewaren je naam, adres, e-mailadres, racedatum en plan om de bestelling uit te voeren. Mollie verwerkt je betaling en de postbezorger krijgt je adres. Gegevens die de Belastingdienst vereist bewaren we zeven jaar. Overige contactgegevens wissen we zodra ze niet meer nodig zijn. Uit onze back-ups verdwijnen ze na 30 dagen.</p>
      <h2>Je rechten</h2><p>Mail ons om je gegevens in te zien, te verbeteren of te laten wissen. Je kunt ook een klacht indienen bij de Autoriteit Persoonsgegevens.</p>`),
  };

  function statusPage(o) {
    const c = JSON.parse(o.contact || '{}'), paid = ['betaald', 'verzonden'].includes(o.status);
    const text = { open: 'We wachten op je betaling. Heb je al betaald? Ververs deze pagina over een minuut.', betaald: 'Je betaling is binnen. We gaan je bandjes printen.', verzonden: 'Je bandjes zijn onderweg.', mislukt: 'De betaling is niet gelukt. Er is niets besteld.' }[o.status];
    return doc(paid ? 'Bedankt voor je bestelling' : o.status === 'open' ? 'Betaling in behandeling' : 'Betaling niet gelukt',
      `<p role="status">${text}</p><p>Bestelling ${o.nr}, ${euro(o.cents)}. Race op ${esc(o.race)}.${c.city ? ` Verzending naar ${esc(c.city)}.` : ''}</p>
      ${demo && o.status === 'open' ? `<p>Demo: er wordt geen echt geld betaald.</p><form method="post" action="/demo/betaal/${o.id}"><button class="cta">Simuleer geslaagde betaling</button></form>` : ''}
      <p><a href="/#plan-${encodePlan(JSON.parse(o.plan))}">Bekijk je plan</a></p>`);
  }

  function adminPage() {
    const rows = db.prepare("SELECT * FROM orders ORDER BY CASE status WHEN 'betaald' THEN 0 ELSE 1 END, race, nr LIMIT 500").all();
    const act = (o, a, t) => `<form method="post" action="/beheer/${o.id}/${a}"><button class="ghost">${t}</button></form> `;
    return page('Beheer', `<main class="wrap page" style="max-width:none"><a class="logo" href="/">Splitband</a><h1>Bestellingen</h1>
      <p>${rows.filter(o => o.status === 'betaald').length} te printen, op racedatum gesorteerd.</p>${rows.length ? `<table><tr><th>Nr</th><th>Race</th><th>Status</th><th>Adres</th><th>Acties</th></tr>${rows.map(o => {
      const c = o.contact ? JSON.parse(o.contact) : null;
      const mail = c && `mailto:${encodeURIComponent(c.email)}?subject=${encodeURIComponent(`Splitband-bestelling ${o.nr}`)}&body=${encodeURIComponent(`Hoi ${c.name},\n\nBedankt! We hebben je bestelling ${o.nr} ontvangen: vier bandjes op maat voor ${euro(o.cents)}.\n\nVoorwaarden: ${base}/voorwaarden\nStatus: ${base}/bestelling/${o.id}\n`)}`;
      return `<tr><td>${o.nr}</td><td>${esc(o.race)}</td><td>${o.status}</td><td>${c ? `${esc(c.name)}<br>${esc(c.street)}<br>${esc(c.postcode)} ${esc(c.city)} ${c.country}` : 'Gewist'}</td><td>${
        ['betaald', 'verzonden'].includes(o.status) ? `<a href="/beheer/${o.id}/print">Print (${JSON.parse(o.plan).color})</a> ` : ''}${c ? `<a href="${esc(mail)}">Mail bevestiging</a> ` : ''}${
        o.status === 'betaald' ? act(o, 'verzonden', 'Markeer verzonden') : ''}${c && ['verzonden', 'mislukt'].includes(o.status) ? act(o, 'wis', 'Wis adres') : ''}</td></tr>`; }).join('')}</table>` : '<p>Nog geen bestellingen.</p>'}</main>`);
  }

  async function route(req, res) {
    const url = new URL(req.url, 'http://x'), p = decodeURIComponent(url.pathname), m = req.method;
    const send = (code, data, type = 'text/html; charset=utf-8', extra = {}) => { res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store', ...extra }); res.end(m === 'HEAD' ? undefined : data); };
    const json = (code, d) => send(code, JSON.stringify(d), 'application/json');
    const go = to => send(303, '', 'text/plain', { location: to });

    if (m === 'POST' && p !== '/api/mollie' && req.headers.origin && new URL(req.headers.origin).host !== req.headers.host) throw new Bad('Verzoek geweigerd.', 403);
    if (p === '/health') { db.prepare('SELECT 1').get(); return json(200, { ok: true }); }
    if (p === '/api/config') return json(200, { open, price, demo, minRace: earliestRace() });

    if (p === '/api/orders' && m === 'POST') {
      if (!open) throw new Bad('Bestellen kan nog niet.', 503);
      limit(req, 10, 'order');
      let b; const raw = await body(req);
      try { b = JSON.parse(raw); } catch { throw new Bad('Ongeldig verzoek.'); }
      const { plan, race, ...contact } = parseOrder(b), id = randomUUID();
      db.prepare("INSERT INTO orders(id,nr,created,status,cents,race,contact,plan) VALUES(?,(SELECT COALESCE(MAX(nr),1000)+1 FROM orders),?,'open',?,?,?,?)")
        .run(id, new Date().toISOString(), price, race, JSON.stringify(contact), JSON.stringify(plan));
      if (demo) return json(201, { url: `/bestelling/${id}` });
      try {
        const pay = await mollie('payments', { amount: { currency: 'EUR', value: (price / 100).toFixed(2) }, description: `Splitband ${get(id).nr}`,
          redirectUrl: `${base}/bestelling/${id}`, webhookUrl: `${base}/api/mollie`, metadata: { order: id } });
        const to = new URL(pay._links.checkout.href);
        if (to.protocol !== 'https:') throw new Error('Onverwachte betaallink');
        db.prepare('UPDATE orders SET payment=? WHERE id=?').run(pay.id, id);
        return json(201, { url: to.href });
      } catch (e) { db.prepare('DELETE FROM orders WHERE id=?').run(id); throw e instanceof Bad ? e : new Bad('De betaling kon niet worden gestart. Er is niets afgeschreven, probeer het opnieuw.', 502); }
    }
    if (p === '/api/mollie' && m === 'POST') {
      const o = db.prepare('SELECT * FROM orders WHERE payment=?').get(new URLSearchParams(await body(req)).get('id') || '');
      if (o) await sync(o); // een fout hier geeft geen 200, zodat Mollie het opnieuw probeert
      return send(200, 'ok', 'text/plain');
    }
    let x;
    if ((x = p.match(/^\/bestelling\/([\w-]{36})$/)) && m === 'GET') {
      let o = get(x[1]); if (!o) throw new Bad('Deze bestelling bestaat niet.', 404);
      if (o.status === 'open' && o.payment) { await sync(o).catch(() => {}); o = get(o.id); }
      return send(200, statusPage(o));
    }
    if (demo && m === 'POST' && (x = p.match(/^\/demo\/betaal\/([\w-]{36})$/))) {
      db.prepare("UPDATE orders SET status='betaald' WHERE id=? AND status='open'").run(x[1]); return go(`/bestelling/${x[1]}`);
    }
    if (p === '/beheer' || p.startsWith('/beheer/')) {
      if (!admin(req)) return send(401, 'Inloggen vereist', 'text/plain; charset=utf-8', { 'www-authenticate': 'Basic realm="Splitband beheer", charset="UTF-8"' });
      if (p === '/beheer') return send(200, adminPage());
      x = p.match(/^\/beheer\/([\w-]{36})\/(print|verzonden|wis)$/); const o = x && get(x[1]);
      if (!o) throw new Bad('Niet gevonden.', 404);
      if (x[2] === 'print' && m === 'GET') {
        const plan = JSON.parse(o.plan);
        return send(200, page(`Print ${o.nr}`, `<div class="np wrap page"><a href="/beheer">Terug</a><h1>Bestelling ${o.nr}: rol ${plan.color}</h1><p>Vier bandjes. Print via het browsermenu op 100%, 254 × 25 mm, zonder marges.</p></div>${[0, 0, 1, 1].map(w => bandHTML(plan, w)).join('')}`));
      }
      if (m === 'POST' && x[2] === 'verzonden') db.prepare("UPDATE orders SET status='verzonden' WHERE id=? AND status='betaald'").run(o.id);
      else if (m === 'POST' && x[2] === 'wis') db.prepare("UPDATE orders SET contact=NULL WHERE id=? AND status IN ('verzonden','mislukt')").run(o.id);
      else throw new Bad('Niet toegestaan.', 405);
      return go('/beheer');
    }
    if (m !== 'GET' && m !== 'HEAD') throw new Bad('Niet toegestaan.', 405);
    if (legal[p]) return send(200, legal[p]());
    if (p === '/robots.txt') return send(200, `User-agent: *\nDisallow: /beheer\nDisallow: /bestelling/\nSitemap: ${base}/sitemap.xml\n`, 'text/plain');
    if (p === '/sitemap.xml') return send(200, `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${esc(base)}/</loc></url></urlset>`, 'application/xml');
    const file = path.join(PUBLIC, p === '/' ? 'index.html' : p), type = TYPES[path.extname(file)];
    if (!file.startsWith(PUBLIC) || !type) throw new Bad('Deze pagina bestaat niet.', 404);
    const data = await readFile(file).catch(() => { throw new Bad('Deze pagina bestaat niet.', 404); });
    return send(200, data, type, { 'cache-control': type === 'font/woff2' ? 'public, max-age=604800' : 'no-cache' });
  }

  const server = http.createServer((req, res) => {
    res.setHeader('content-security-policy', "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'");
    res.setHeader('x-content-type-options', 'nosniff');
    // same-origin: ordernummers in de url lekken niet naar buiten, Origin blijft bruikbaar voor formulieren
    res.setHeader('referrer-policy', 'same-origin');
    if (prod) res.setHeader('strict-transport-security', 'max-age=31536000');
    route(req, res).catch(e => {
      const known = e instanceof Bad || e instanceof URIError || e.code === 'ERR_INVALID_URL';
      const code = e instanceof Bad ? e.code : known ? 400 : 500;
      if (code >= 500) console.error(new Date().toISOString(), req.method, e.message);
      if (res.headersSent) return res.destroy();
      const msg = e instanceof Bad ? e.message : code === 400 ? 'Ongeldig verzoek.' : 'Er ging iets mis bij ons. Probeer het later opnieuw.';
      const api = req.url.startsWith('/api/');
      res.writeHead(code, { 'content-type': api ? 'application/json' : TYPES['.html'], 'cache-control': 'no-store' });
      res.end(api ? JSON.stringify({ error: msg }) : doc('Dat lukt niet', `<p>${esc(msg)}</p><p><a href="/">Naar de planner</a></p>`));
    });
  });
  server.on('close', () => db.close());
  return { server, open, demo };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const env = { ...process.env, DB_PATH: process.env.DB_PATH || './data/splitband.db' };
  if (env.ENV === 'production' && (env.ADMIN_TOKEN || '').length < 20) throw new Error('ADMIN_TOKEN moet in productie minstens 20 tekens hebben');
  await mkdir(path.dirname(env.DB_PATH), { recursive: true });
  const app = createApp(env), port = Number(env.PORT || 8080);
  app.server.listen(port, process.env.HOST, () => console.log(`Splitband op poort ${port}; bestellen ${app.open ? (app.demo ? 'open (demo)' : 'open') : 'dicht'}`));
  process.on('SIGTERM', () => app.server.close(() => process.exit(0)));
}
