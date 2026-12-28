import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { get, all, run, tx, cleanup, DAY } from './db.js';
import * as cfg from './config.js';
import * as auth from './auth.js';
import * as v from './views.js';
import * as billing from './billing.js';
import { sendMail } from './mail.js';
import { TRADES, InputError, configFromForm } from './trades.js';
import { calculate, money, unitFor } from '../public/pricing.js';

const ORIGIN = new URL(cfg.BASE_URL).origin;
const ASSETS = Object.fromEntries([['style.css', 'text/css'], ['widget.js', 'text/javascript'], ['app.js', 'text/javascript'], ['pricing.js', 'text/javascript'], ['embed.js', 'text/javascript'], ['icon.svg', 'image/svg+xml'], ['archivo.woff2', 'font/woff2']]
  .map(([f, t]) => [`/${f}`, { type: t.startsWith('text') ? `${t}; charset=utf-8` : t, body: readFileSync(new URL(`../public/${f}`, import.meta.url)) }]));

class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }

// Teller per sleutel in het geheugen. Genoeg voor één server.
const hits = new Map();
function limit(key, max, ms) {
  const now = Date.now(), h = hits.get(key);
  if (!h || h.until < now) { hits.set(key, { n: 1, until: now + ms }); return; }
  if (++h.n > max) throw new HttpError(429, 'Je hebt dit te vaak geprobeerd. Wacht even en probeer het opnieuw.');
}
const sweep = () => { const now = Date.now(); for (const [k, h] of hits) if (h.until < now) hits.delete(k); };

const clientIp = (req) => (cfg.TRUST_PROXY && (req.headers['x-forwarded-for'] || '').split(',').pop().trim()) || req.socket.remoteAddress;

async function readBody(req) {
  const chunks = []; let size = 0;
  for await (const c of req) { size += c.length; if (size > 64000) throw new HttpError(413, 'Dit formulier is te groot.'); chunks.push(c); }
  return Buffer.concat(chunks).toString('utf8');
}
function send(res, status, body, headers = {}) {
  res.writeHead(status, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', ...headers });
  res.end(body);
}
const redirect = (res, to, headers = {}) => { res.writeHead(303, { location: to, 'cache-control': 'no-store', ...headers }); res.end(); };
const json = (res, status, o) => send(res, status, JSON.stringify(o), { 'content-type': 'application/json; charset=utf-8' });

const text = (s, max) => String(s ?? '').trim().slice(0, max);
const oneLine = (s, max) => text(s, max * 2).replace(/\s+/g, ' ').slice(0, max);
const validEmail = (e) => /^[^\s@<>"',;:]+@[^\s@<>"',;:]+\.[^\s@<>"',;:]{2,}$/.test(e) && e.length <= 200;
const validPhone = (p) => /^[+\d][\d\s()-]{7,19}$/.test(p) && p.replace(/\D/g, '').length >= 9;
const onColor = (hex) => { // kies wit of donker, wat het beste leesbaar is
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.19 ? '#101a24' : '#ffffff';
};

const DEMO = { id: 0, slug: 'demo', name: 'Voorbeeld Schilderwerken', phone: '', color: '#14304f', published: 1, config: JSON.stringify(TRADES.schilder.config) };
const findCompany = (slug) => slug === 'demo' ? DEMO : get('SELECT * FROM companies WHERE slug=? AND published=1', slug);
const live = (c) => c.id === 0 || billing.isActive(c);

function widgetData(c) {
  const conf = JSON.parse(c.config), base = { slug: c.slug, name: c.name, phone: c.phone, color: c.color, onColor: onColor(c.color) };
  if (!live(c)) return { ...base, off: true };
  if (conf.priceMode === 'after') { // geen enkel bedrag naar de browser sturen
    return { ...base, config: { priceMode: 'after', services: conf.services.map(({ id, name, unit }) => ({ id, name, unit })), options: conf.options.map(({ id, name }) => ({ id, name })) } };
  }
  return { ...base, config: conf };
}

async function submitLead(req, res, ip) {
  let b;
  try { b = JSON.parse(await readBody(req)); } catch (e) { if (e instanceof HttpError) throw e; throw new HttpError(400, 'Ongeldige aanvraag.'); }
  if (!b || typeof b !== 'object') throw new HttpError(400, 'Ongeldige aanvraag.');
  const c = findCompany(String(b.slug));
  if (!c || !live(c)) throw new HttpError(404, 'Deze rekenaar staat uit. Neem rechtstreeks contact op met het bedrijf.');
  limit(`lead:${ip}`, 8, 3600000);
  limit(`lead-bedrijf:${c.slug}`, 100, 3600000);
  const quote = calculate(JSON.parse(c.config), b.selection && typeof b.selection === 'object' ? { items: b.selection.items, options: b.selection.options } : {});
  if (!quote.lines.length) throw new HttpError(400, 'Vul eerst bij minstens één klus een aantal in.');
  const result = { ok: true, demo: c.id === 0, quote };
  if (b.website) return json(res, 200, result); // onzichtbaar veld: alleen bots vullen dit in
  const l = { name: oneLine(b.name, 80), email: oneLine(b.email, 200).toLowerCase(), phone: oneLine(b.phone, 20), postcode: oneLine(b.postcode, 10).toUpperCase(), note: text(b.note, 1000) };
  if (!l.name) throw new HttpError(400, 'Vul je naam in.');
  if (!validEmail(l.email)) throw new HttpError(400, 'Vul een geldig e-mailadres in.');
  if (!validPhone(l.phone)) throw new HttpError(400, 'Vul een geldig telefoonnummer in.');
  if (!/^[1-9]\d{3} ?[A-Z]{2}$/.test(l.postcode)) throw new HttpError(400, 'Vul een postcode in, bijvoorbeeld 1234 AB.');
  if (c.id) {
    run('INSERT INTO leads (company_id,created_at,name,email,phone,postcode,note,quote,low,high) VALUES (?,?,?,?,?,?,?,?,?,?)',
      c.id, Date.now(), l.name, l.email, l.phone, l.postcode, l.note, JSON.stringify(quote), quote.low, quote.high);
    const lines = quote.lines.map((x) => `- ${x.name}${x.qty ? `: ${x.qty.toLocaleString('nl-NL')} ${unitFor(x.unit, x.qty)}` : ''}`).join('\n');
    sendMail({ to: c.email, replyTo: l.email, subject: `Nieuwe aanvraag van ${l.name}: ${money(quote.low)} tot ${money(quote.high)}`,
      text: `${l.name} heeft een richtprijs aangevraagd.\n\nTelefoon: ${l.phone}\nE-mail: ${l.email}\nPostcode: ${l.postcode}\n\n${lines}\n\n${l.note ? `Toelichting:\n${l.note}\n\n` : ''}Bekijk de aanvraag: ${cfg.BASE_URL}/aanvragen` });
  }
  json(res, 200, result);
}

const csvCell = (s) => { let t = String(s ?? ''); if (/^[=+\-@\t\r]/.test(t)) t = `'${t}`; return `"${t.replace(/"/g, '""')}"`; };
const slugify = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'bedrijf';

const publicRoutes = {
  'GET /': ({ res }) => send(res, 200, v.landing()),
  'GET /health': ({ res }) => { get('SELECT 1'); json(res, 200, { ok: true }); },
  'GET /robots.txt': ({ res }) => send(res, 200, `User-agent: *\nAllow: /\nSitemap: ${cfg.BASE_URL}/sitemap.xml\n`, { 'content-type': 'text/plain' }),
  'GET /sitemap.xml': ({ res }) => send(res, 200, `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${cfg.BASE_URL}/</loc></url></urlset>`, { 'content-type': 'application/xml' }),
  'GET /privacy': ({ res }) => send(res, 200, v.privacy()),
  'GET /voorwaarden': ({ res }) => send(res, 200, v.terms()),
  'GET /aanmelden': ({ res, c }) => c ? redirect(res, '/aanvragen') : send(res, 200, v.signup()),
  'GET /inloggen': ({ res, c }) => c ? redirect(res, '/aanvragen') : send(res, 200, v.loginPage()),
  'GET /wachtwoord-vergeten': ({ res }) => send(res, 200, v.forgot()),
  'GET /nieuw-wachtwoord': ({ res, url }) => send(res, 200, v.resetPage(url.searchParams.get('token') || '')),
  'POST /aanmelden': async ({ res, f, ip }) => {
    limit(`aanmelden:${ip}`, 10, 3600000);
    const x = { name: oneLine(f.get('name'), 80), email: oneLine(f.get('email'), 201).toLowerCase(), trade: f.get('trade') }, pw = f.get('password') || '';
    const bad = !x.name ? 'Vul je bedrijfsnaam in.' : !Object.hasOwn(TRADES, x.trade) ? 'Kies je vak.' : !validEmail(x.email) ? 'Vul een geldig e-mailadres in.' : pw.length < 10 || pw.length > 200 ? 'Kies een wachtwoord van minimaal 10 tekens.' : null;
    if (bad) return send(res, 400, v.signup(bad, x));
    const hash = await auth.hashPassword(pw);
    if (get('SELECT 1 FROM companies WHERE email=?', x.email)) return send(res, 409, v.signup('Met dit e-mailadres is al een account. Log in of vraag een nieuw wachtwoord aan.', x));
    const now = Date.now(), slug = `${slugify(x.name)}-${randomBytes(3).toString('hex')}`;
    const { lastInsertRowid } = run('INSERT INTO companies (slug,email,password,name,trade,config,created_at,trial_ends) VALUES (?,?,?,?,?,?,?,?)',
      slug, x.email, hash, x.name, x.trade, JSON.stringify(TRADES[x.trade].config), now, now + cfg.TRIAL_DAYS * DAY);
    redirect(res, '/prijzen', { 'set-cookie': auth.login(lastInsertRowid) });
  },
  'POST /inloggen': async ({ res, f, ip }) => {
    const email = oneLine(f.get('email'), 200).toLowerCase();
    limit(`inloggen:${ip}`, 30, 900000);
    limit(`inloggen:${ip}:${email}`, 8, 900000);
    const c = get('SELECT * FROM companies WHERE email=?', email);
    if (!(await auth.checkPassword((f.get('password') || '').slice(0, 200), c?.password))) return send(res, 401, v.loginPage('Dit e-mailadres en wachtwoord horen niet bij elkaar.', { email }));
    redirect(res, '/aanvragen', { 'set-cookie': auth.login(c.id) });
  },
  'POST /wachtwoord-vergeten': ({ res, f, ip }) => {
    limit(`vergeten:${ip}`, 5, 3600000);
    const c = get('SELECT * FROM companies WHERE email=?', oneLine(f.get('email'), 200).toLowerCase());
    if (c) sendMail({ to: c.email, subject: 'Nieuw wachtwoord voor Klusprijsje', text: `Kies een nieuw wachtwoord via deze link. Hij werkt één uur.\n\n${cfg.BASE_URL}/nieuw-wachtwoord?token=${auth.createReset(c.id)}\n\nHeb je dit niet aangevraagd? Dan hoef je niets te doen.` });
    send(res, 200, v.forgot(true));
  },
  'POST /nieuw-wachtwoord': async ({ res, f, ip }) => {
    limit(`reset:${ip}`, 20, 3600000);
    const pw = f.get('password') || '', token = f.get('token') || '';
    if (pw.length < 10 || pw.length > 200) return send(res, 400, v.resetPage(token, 'Kies een wachtwoord van minimaal 10 tekens.'));
    const id = auth.takeReset(token);
    if (!id) return send(res, 400, v.resetPage('', 'Deze link is verlopen of al gebruikt. Vraag een nieuwe aan.'));
    const hash = await auth.hashPassword(pw);
    tx(() => { run('UPDATE companies SET password=? WHERE id=?', hash, id); run('DELETE FROM sessions WHERE company_id=?', id); });
    redirect(res, '/aanvragen', { 'set-cookie': auth.login(id) });
  },
  'POST /uitloggen': ({ req, res }) => redirect(res, '/', { 'set-cookie': auth.logout(req) }),
};

const FLASH = { prijzen: 'Je prijzen zijn opgeslagen en je rekenaar staat aan.', gegevens: 'Je gegevens zijn opgeslagen.', opgezegd: 'Je abonnement is opgezegd.' };
const app = (x, title, content, flash, status = 200) => send(x.res, status, v.appPage(x.c, x.path, title, content, flash || (FLASH[x.url.searchParams.get('ok')] && { type: 'goed', text: FLASH[x.url.searchParams.get('ok')] })));
const billingView = (x, flash, status) => app(x, 'Abonnement', v.billingPage(x.c, billing.isActive(x.c), all('SELECT * FROM payments WHERE company_id=? ORDER BY invoice DESC', x.c.id), Boolean(cfg.MOLLIE_KEY)), flash, status);

const privateRoutes = {
  'GET /aanvragen': (x) => {
    const since = Date.now() - 30 * DAY, one = (q, ...a) => get(q, x.c.id, ...a).n || 0;
    const stats = { views: one('SELECT sum(n) n FROM views WHERE company_id=? AND day>=?', new Date(since).toISOString().slice(0, 10)), leads: one('SELECT count(*) n FROM leads WHERE company_id=? AND created_at>?', since), won: one("SELECT sum((low+high)/2) n FROM leads WHERE company_id=? AND status='gewonnen'") };
    app(x, 'Aanvragen', v.leadsPage(all('SELECT * FROM leads WHERE company_id=? ORDER BY created_at DESC, id DESC LIMIT 200', x.c.id), stats, x.c));
  },
  'GET /aanvragen.csv': ({ res, c }) => {
    const rows = all('SELECT * FROM leads WHERE company_id=? ORDER BY created_at DESC', c.id).map((l) => [new Date(l.created_at).toISOString().slice(0, 10), l.name, l.phone, l.email, l.postcode, JSON.parse(l.quote).lines.filter((q) => q.qty).map((q) => `${q.name} ${q.qty} ${unitFor(q.unit, q.qty)}`).join(', '), l.low / 100, l.high / 100, l.status, l.note]);
    send(res, 200, '\ufeff' + [['Datum', 'Naam', 'Telefoon', 'E-mail', 'Postcode', 'Klussen', 'Vanaf', 'Tot', 'Status', 'Toelichting'], ...rows].map((r) => r.map(csvCell).join(';')).join('\r\n'), { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="aanvragen.csv"' });
  },
  'POST /aanvragen/status': ({ res, c, f }) => {
    if (!v.STATUSES.includes(f.get('status'))) throw new HttpError(400, 'Onbekende status.');
    run('UPDATE leads SET status=? WHERE id=? AND company_id=?', f.get('status'), Number(f.get('id')) || 0, c.id);
    redirect(res, `/aanvragen#a${Number(f.get('id')) || 0}`);
  },
  'POST /aanvragen/verwijderen': ({ res, c, f }) => { run('DELETE FROM leads WHERE id=? AND company_id=?', Number(f.get('id')) || 0, c.id); redirect(res, '/aanvragen'); },
  'GET /prijzen': (x) => app(x, 'Prijzen', v.pricesPage(x.c, JSON.parse(x.c.config))),
  'POST /prijzen': ({ res, c, f }) => {
    const conf = configFromForm(f);
    run('UPDATE companies SET config=?, published=1 WHERE id=?', JSON.stringify(conf), c.id);
    redirect(res, c.published ? '/prijzen?ok=prijzen' : '/plaatsen?ok=prijzen');
  },
  'GET /plaatsen': (x) => app(x, 'Op je website', v.placePage(x.c)),
  'GET /gegevens': (x) => app(x, 'Gegevens', v.settingsPage(x.c)),
  'POST /gegevens': (x) => {
    const { f, c, res } = x, n = { name: oneLine(f.get('name'), 80), phone: oneLine(f.get('phone'), 20), color: (f.get('color') || '').toLowerCase() };
    const bad = !n.name ? 'Vul je bedrijfsnaam in.' : n.phone && !validPhone(n.phone) ? 'Vul een geldig telefoonnummer in.' : !/^#[0-9a-f]{6}$/.test(n.color) ? 'Kies een geldige kleur.' : null;
    if (bad) return app({ ...x, path: '/gegevens' }, 'Gegevens', v.settingsPage({ ...c, ...n, color: c.color }), { type: 'fout', text: bad }, 400);
    run('UPDATE companies SET name=?, phone=?, color=? WHERE id=?', n.name, n.phone, n.color, c.id);
    redirect(res, '/gegevens?ok=gegevens');
  },
  'POST /account-verwijderen': async (x) => {
    limit(`verwijderen:${x.c.id}`, 8, 900000);
    const fail = (t) => app({ ...x, path: '/gegevens' }, 'Gegevens', v.settingsPage(x.c), { type: 'fout', text: t }, 400);
    if (!(await auth.checkPassword((x.f.get('password') || '').slice(0, 200), x.c.password))) return fail('Dit wachtwoord klopt niet.');
    const c = get('SELECT * FROM companies WHERE id=?', x.c.id);
    if (c.mollie_subscription) return fail('Zeg eerst je abonnement op.');
    tx(() => {
      for (const t of ['leads', 'views', 'sessions', 'resets']) run(`DELETE FROM ${t} WHERE company_id=?`, c.id);
      // De rij blijft leeg bestaan als er facturen aan hangen: die moeten wettelijk bewaard blijven.
      if (get('SELECT 1 FROM payments WHERE company_id=?', c.id)) run("UPDATE companies SET slug=?, email=?, password='', name='Verwijderd', phone='', published=0, config='{}', mollie_customer=NULL WHERE id=?", `x-${randomBytes(6).toString('hex')}`, `verwijderd-${c.id}`, c.id);
      else run('DELETE FROM companies WHERE id=?', c.id);
    });
    redirect(x.res, '/', { 'set-cookie': auth.logout(x.req) });
  },
  'GET /abonnement': (x) => billingView(x, x.url.searchParams.has('betaald') && (x.c.mollie_subscription ? { type: 'goed', text: 'Je betaling is binnen en je abonnement loopt.' } : { type: 'let', text: 'We wachten nog op bevestiging van je betaling. Ververs deze pagina over een minuut.' })),
  'POST /abonnement/starten': async (x) => {
    if (!cfg.MOLLIE_KEY || x.c.mollie_subscription) return redirect(x.res, '/abonnement');
    limit(`betalen:${x.c.id}`, 10, 3600000);
    try { redirect(x.res, await billing.startCheckout(x.c)); } catch (e) { console.error(e.message); billingView({ ...x, path: '/abonnement' }, { type: 'fout', text: 'De betaling kon niet worden gestart. Er is niets afgeschreven. Probeer het later opnieuw.' }, 502); }
  },
  'POST /abonnement/opzeggen': async (x) => {
    try { await billing.cancelSubscription(x.c); redirect(x.res, '/abonnement?ok=opgezegd'); } catch (e) { console.error(e.message); billingView({ ...x, path: '/abonnement' }, { type: 'fout', text: 'Opzeggen is niet gelukt. Je abonnement loopt nog. Probeer het later opnieuw.' }, 502); }
  },
};

async function handle(req, res) {
  const url = new URL(req.url, ORIGIN), path = url.pathname, method = req.method === 'HEAD' ? 'GET' : req.method, key = `${method} ${path}`, ip = clientIp(req);
  const nonce = randomBytes(16).toString('base64'), isWidget = path.startsWith('/w/');
  res.setHeader('x-content-type-options', 'nosniff');
  res.setHeader('referrer-policy', 'strict-origin-when-cross-origin');
  res.setHeader('content-security-policy', `default-src 'none'; script-src 'self'; style-src 'self'${isWidget ? ` 'nonce-${nonce}'` : ''}; img-src 'self'; font-src 'self'; connect-src 'self'; frame-src 'self'; form-action 'self' https://*.mollie.com; base-uri 'none'; frame-ancestors ${isWidget ? '*' : "'none'"}`);
  if (cfg.PROD) res.setHeader('strict-transport-security', 'max-age=31536000');

  if (method === 'GET' && Object.hasOwn(ASSETS, path)) return send(res, 200, ASSETS[path].body, { 'content-type': ASSETS[path].type, 'cache-control': path.endsWith('woff2') ? 'public, max-age=31536000' : 'public, max-age=300', 'access-control-allow-origin': '*' });
  if (key === 'POST /webhook/mollie') { limit(`webhook:${ip}`, 300, 60000); await billing.handleWebhook(new URLSearchParams(await readBody(req)).get('id')); return send(res, 200, 'ok'); }
  if (method === 'POST' && req.headers.origin !== ORIGIN) throw new HttpError(403, 'Deze aanvraag kwam niet van onze eigen pagina.');
  if (key === 'POST /api/aanvraag') return submitLead(req, res, ip);
  if (method === 'GET' && isWidget) {
    const c = findCompany(path.slice(3));
    if (!c) return send(res, 404, v.message('Rekenaar niet gevonden', 'Deze rekenaar bestaat niet of staat nog niet aan.'));
    if (c.id && !url.searchParams.has('voorbeeld') && req.method === 'GET') run('INSERT INTO views VALUES (?,?,1) ON CONFLICT DO UPDATE SET n=n+1', c.id, new Date().toISOString().slice(0, 10));
    return send(res, 200, v.widget(widgetData(c), nonce));
  }
  const c = auth.currentCompany(req), x = { req, res, url, path, ip, c };
  const pub = Object.hasOwn(publicRoutes, key) && publicRoutes[key];
  const priv = Object.hasOwn(privateRoutes, key) && privateRoutes[key];
  const invoice = method === 'GET' && path.match(/^\/factuur\/(\d{1,12})$/);
  if ((priv || invoice) && !c) return redirect(res, '/inloggen');
  if (invoice) {
    const p = get('SELECT * FROM payments WHERE invoice=? AND company_id=?', Number(invoice[1]), c.id);
    if (p) return send(res, 200, v.invoicePage(p));
  }
  if (!pub && !priv) throw new HttpError(404, 'Deze pagina bestaat niet.');
  if (method === 'POST') x.f = new URLSearchParams(await readBody(req));
  return (pub || priv)(x);
}

export const server = createServer((req, res) => {
  handle(req, res).catch((e) => {
    const status = e.status && e instanceof HttpError ? e.status : e instanceof InputError ? 400 : e instanceof TypeError && e.code === 'ERR_INVALID_URL' ? 400 : 500;
    if (status === 500) console.error(e);
    if (res.headersSent) return res.end();
    const msg = status === 500 ? 'Er ging iets mis aan onze kant. Probeer het later opnieuw.' : status === 400 && !(e instanceof InputError || e instanceof HttpError) ? 'Ongeldig adres.' : e.message;
    if (req.url.startsWith('/api/')) return json(res, status, { error: msg });
    send(res, status, v.message(status === 404 ? 'Niet gevonden' : 'Dat lukte niet', msg));
  });
});
server.requestTimeout = 30000;

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  cfg.assertProduction();
  cleanup();
  setInterval(cleanup, DAY).unref();
  setInterval(sweep, 600000).unref();
  server.listen(cfg.PORT, () => console.log(`Klusprijsje draait op ${cfg.BASE_URL}`));
  for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { server.close(() => process.exit(0)); server.closeIdleConnections(); setTimeout(() => process.exit(0), 5000).unref(); });
}
