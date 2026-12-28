import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';

const PORT = 18080 + Math.floor(Math.random() * 2000), URL_ = `http://localhost:${PORT}`;
const m = { payments: {}, subs: 0, deleted: 0, failSub: false, bodies: [] };
const mock = createServer(async (req, res) => {
  let b = ''; for await (const x of req) b += x;
  const body = b ? JSON.parse(b) : null, out = (s, o) => { res.writeHead(s); res.end(o && JSON.stringify(o)); };
  if (body) m.bodies.push([req.url, body]);
  if (req.method === 'POST' && req.url === '/customers') return out(201, { id: 'cst_1' });
  if (req.method === 'POST' && req.url === '/payments') return out(201, { id: 'tr_first', _links: { checkout: { href: 'https://www.mollie.com/checkout/test' } } });
  if (req.method === 'POST' && req.url.endsWith('/subscriptions')) { if (m.failSub) return out(500, {}); m.subs++; return out(201, { id: 'sub_1' }); }
  if (req.method === 'DELETE') { m.deleted++; return out(200, {}); }
  const p = m.payments[req.url.split('/').pop()];
  return p ? out(200, p) : out(404, {});
});
let db, server;
before(async () => {
  await new Promise((r) => mock.listen(0, r));
  Object.assign(process.env, { DB_PATH: ':memory:', BASE_URL: URL_, MOLLIE_API_KEY: 'test_dummy', MOLLIE_API_URL: `http://localhost:${mock.address().port}`, TRUST_PROXY: '1' });
  db = await import('../src/db.js');
  ({ server } = await import('../src/server.js'));
  await new Promise((r) => server.listen(PORT, r));
});
after(() => { server.close(); mock.close(); server.closeAllConnections(); mock.closeAllConnections(); });

let ipN = 0;
const ip = () => `10.0.${ipN >> 8}.${ipN++ & 255}`;
const req = (path, { cookie, form, json, origin = URL_, from = ip() } = {}) => fetch(URL_ + path, {
  redirect: 'manual', method: form || json ? 'POST' : 'GET',
  headers: { ...(cookie ? { cookie } : {}), ...(origin ? { origin } : {}), 'x-forwarded-for': from, 'content-type': json ? 'application/json' : 'application/x-www-form-urlencoded' },
  body: json ? JSON.stringify(json) : form ? new URLSearchParams(form) : undefined,
});
const cookieOf = (r) => r.headers.get('set-cookie').split(';')[0];
const priceForm = (over = {}) => ({ s_id: 'muur', s_name: 'Muren', s_unit: 'm2', s_price: '10', callout: '0', minimum: '0', spread: '10', priceMode: 'direct', ...over });
async function account(email, publish = true) {
  const cookie = cookieOf(await req('/aanmelden', { form: { name: 'Jansen & Zn <b>', trade: 'schilder', email, password: 'geheim-genoeg' } }));
  if (publish) assert.equal((await req('/prijzen', { cookie, form: priceForm() })).status, 303);
  return { cookie, row: () => db.get('SELECT * FROM companies WHERE email=?', email) };
}
const lead = (slug, over = {}) => ({ slug, selection: { items: { muur: 50 }, options: [] }, name: 'Kim de Boer', phone: '06 12345678', email: 'kim@example.nl', postcode: '1234ab', note: '', ...over });

test('van aanmelden tot aanvraag; server rekent zelf', async () => {
  const a = await account('a@example.nl');
  const slug = a.row().slug;
  const r = await req('/api/aanvraag', { json: lead(slug, { quote: { low: 1 }, note: '<img src=x onerror=alert(1)>' }) });
  assert.equal(r.status, 200);
  assert.deepEqual([(await r.json()).quote.low], [45000]);
  const page = await (await req('/aanvragen', { cookie: a.cookie })).text();
  assert.match(page, /Kim de Boer/); assert.doesNotMatch(page, /<img src=x/);
  assert.match(await (await req(`/w/${slug}`)).text(), /Jansen & Zn \\u003cb>/);
});
test('rekenaar is pas zichtbaar na opslaan van prijzen', async () => {
  const a = await account('b@example.nl', false);
  assert.equal((await req(`/w/${a.row().slug}`)).status, 404);
});
test('bedrijven kunnen niet bij elkaars aanvragen', async () => {
  const a = await account('c@example.nl'), b = await account('d@example.nl');
  await req('/api/aanvraag', { json: lead(a.row().slug) });
  const id = String(db.get('SELECT id FROM leads WHERE company_id=?', a.row().id).id);
  await req('/aanvragen/verwijderen', { cookie: b.cookie, form: { id } });
  await req('/aanvragen/status', { cookie: b.cookie, form: { id, status: 'verloren' } });
  assert.equal(db.get('SELECT status FROM leads WHERE id=?', Number(id)).status, 'nieuw');
  assert.doesNotMatch(await (await req('/aanvragen', { cookie: b.cookie })).text(), /Kim de Boer/);
});
test('prijs na contactgegevens lekt geen tarieven', async () => {
  const a = await account('e@example.nl');
  await req('/prijzen', { cookie: a.cookie, form: priceForm({ s_price: '77,77', priceMode: 'after' }) });
  const w = await (await req(`/w/${a.row().slug}`)).text();
  assert.doesNotMatch(w, /7777/); assert.doesNotMatch(w, /"price"/);
});
test('weigert ongeldige aanvragen, vreemde herkomst en spam', async () => {
  const a = await account('f@example.nl'), slug = a.row().slug;
  for (const bad of [{ name: '' }, { email: 'x' }, { phone: '12' }, { postcode: 'zzz' }, { selection: null }, { selection: { items: null } }]) assert.equal((await req('/api/aanvraag', { json: lead(slug, bad) })).status, 400, JSON.stringify(bad));
  assert.equal((await req('/api/aanvraag', { json: lead(slug), origin: 'https://evil.example' })).status, 403);
  assert.equal((await req('/prijzen', { cookie: a.cookie, form: priceForm(), origin: null })).status, 403);
  await req('/api/aanvraag', { json: lead(slug, { website: 'spam' }) });
  assert.equal(db.get('SELECT count(*) n FROM leads WHERE company_id=?', a.row().id).n, 0);
  const from = ip(); let last;
  for (let i = 0; i < 9; i++) last = await req('/api/aanvraag', { json: lead(slug), from });
  assert.equal(last.status, 429);
});
test('inloggen: fout wachtwoord geweigerd en geblokkeerd na te veel pogingen', async () => {
  await account('g@example.nl');
  const from = ip(); let r;
  for (let i = 0; i < 9; i++) r = await req('/inloggen', { form: { email: 'g@example.nl', password: 'fout-fout-fout' }, from });
  assert.equal(r.status, 429);
  assert.equal((await req('/inloggen', { form: { email: 'g@example.nl', password: 'geheim-genoeg' } })).status, 303);
});
test('wachtwoordlink werkt één keer en beëindigt oude sessies', async () => {
  const a = await account('h@example.nl'), { createReset } = await import('../src/auth.js');
  const form = { token: createReset(a.row().id), password: 'nieuw-wachtwoord' };
  assert.equal((await req('/nieuw-wachtwoord', { form })).status, 303);
  assert.equal((await req('/nieuw-wachtwoord', { form })).status, 400);
  assert.equal((await req('/aanvragen', { cookie: a.cookie })).headers.get('location'), '/inloggen');
});
test('CSV maakt formules onschadelijk', async () => {
  const a = await account('i@example.nl');
  await req('/api/aanvraag', { json: lead(a.row().slug, { name: '=HYPERLINK("x")' }) });
  assert.match(await (await req('/aanvragen.csv', { cookie: a.cookie })).text(), /"'=HYPERLINK/);
});
test('betaling: hele levensloop van abonnement', async () => {
  const a = await account('j@example.nl'), hook = (id) => req('/webhook/mollie', { form: { id }, origin: null });
  const start = await req('/abonnement/starten', { cookie: a.cookie, form: {} });
  assert.equal(start.headers.get('location'), 'https://www.mollie.com/checkout/test');
  assert.equal(m.bodies.find(([u]) => u === '/payments')[1].amount.value, '95.59');
  const pay = (x) => ({ status: 'paid', customerId: 'cst_1', sequenceType: 'first', amount: { value: '95.59' }, ...x });
  m.payments.tr_first = pay({ status: 'open' });
  await hook('tr_first'); await hook('tr_onbekend'); await hook('../customers');
  assert.equal(a.row().paid_until, 0);
  m.payments.tr_first = pay(); m.failSub = true;
  assert.equal((await hook('tr_first')).status, 500); // Mollie probeert het dan opnieuw
  assert.equal(a.row().paid_until, 0);
  m.failSub = false;
  await Promise.all([hook('tr_first'), hook('tr_first'), hook('tr_first')]);
  assert.equal(m.subs, 1);
  const until = a.row().paid_until;
  assert.ok(until > a.row().trial_ends + 27 * 86400000, 'resterende proefdagen blijven behouden');
  m.payments.tr_tweede = pay({ sequenceType: 'recurring' });
  await hook('tr_tweede');
  assert.ok(a.row().paid_until > until);
  const inv = db.get("SELECT invoice FROM payments WHERE mollie_id='tr_tweede'").invoice;
  assert.match(await (await req(`/factuur/${inv}`, { cookie: a.cookie })).text(), /79,00[\s\S]*16,59[\s\S]*95,59/);
  assert.equal((await req(`/factuur/${inv}`, { cookie: (await account('k@example.nl')).cookie })).status, 404);
  await req('/abonnement/opzeggen', { cookie: a.cookie, form: {} });
  assert.equal(m.deleted, 1); assert.equal(a.row().mollie_subscription, null);
  assert.doesNotMatch(await (await req(`/w/${a.row().slug}`)).text(), /"off":true/);
  db.run('UPDATE companies SET trial_ends=0 WHERE id=?', a.row().id);
  m.payments.tr_tweede.amountChargedBack = { value: '95.59' };
  await hook('tr_tweede');
  assert.match(await (await req(`/w/${a.row().slug}`)).text(), /"off":true/);
  assert.equal((await req('/api/aanvraag', { json: lead(a.row().slug) })).status, 404);
  const id = a.row().id;
  await req('/account-verwijderen', { cookie: a.cookie, form: { password: 'geheim-genoeg' } });
  assert.equal(db.get('SELECT name FROM companies WHERE id=?', id).name, 'Verwijderd');
  assert.equal(db.get('SELECT count(*) n FROM payments WHERE company_id=?', id).n, 2);
});
test('maand erbij klopt op 31 januari', async () => {
  const { addMonth } = await import('../src/billing.js');
  assert.equal(new Date(addMonth(Date.UTC(2027, 0, 31))).toISOString().slice(0, 10), '2027-02-28');
  assert.equal(new Date(addMonth(Date.UTC(2026, 11, 28))).toISOString().slice(0, 10), '2027-01-28');
});
test('alleen de rekenaar mag in een frame op andere sites', async () => {
  assert.match((await req('/inloggen')).headers.get('content-security-policy'), /frame-ancestors 'none'/);
  assert.match((await req('/w/demo')).headers.get('content-security-policy'), /frame-ancestors \*/);
});
