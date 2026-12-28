import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp, earliestRace } from '../server.js';
import { defaultPlan } from '../public/engine.js';

const later = () => new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
const valid = (x = {}) => ({ name: 'Test Persoon', email: 't@example.com', street: 'Straat 1', postcode: '1234 AB', city: 'Utrecht', country: 'NL', race: later(), agree: true, plan: defaultPlan(), ...x });
const seller = { SELLER_NAME: 'X', SELLER_ADDRESS: 'Y', SELLER_KVK: '1', SELLER_EMAIL: 'x@example.com' };
const auth = { authorization: 'Basic ' + Buffer.from('a:geheim').toString('base64') };
async function start(t, env, opt) {
  const { server } = createApp({ ADMIN_TOKEN: 'geheim', ...env }, opt);
  await new Promise(r => server.listen(0, r));
  t.after(() => { server.closeAllConnections(); server.close(); });
  const base = `http://localhost:${server.address().port}`;
  const f = (p, o) => fetch(base + p, { redirect: 'manual', ...o });
  return { f, order: b => f('/api/orders', { method: 'POST', body: JSON.stringify(b) }) };
}

test('zonder betaalsleutel of verkopersgegevens is bestellen dicht', async t => {
  for (const env of [{}, { MOLLIE_API_KEY: 'k' }, { DEMO: '1', ENV: 'production' }]) {
    const { f, order } = await start(t, env);
    assert.equal((await (await f('/api/config')).json()).open, false);
    assert.equal((await order(valid())).status, 503);
  }
});
test('demo: bestellen, betalen, printen, verzenden, wissen', async t => {
  const { f, order } = await start(t, { DEMO: '1' });
  const { url } = await (await order(valid({ name: '<script>x</script>' }))).json(), id = url.split('/').pop();
  assert.match(await (await f(url)).text(), /wachten op je betaling/);
  await f(`/demo/betaal/${id}`, { method: 'POST' });
  assert.match(await (await f(url)).text(), /betaling is binnen/);
  assert.equal((await f('/beheer')).status, 401);
  assert.equal((await f(`/beheer/${id}/print`)).status, 401);
  assert.doesNotMatch(await (await f('/beheer', { headers: auth })).text(), /<script>/);
  const print = await (await f(`/beheer/${id}/print`, { headers: auth })).text();
  assert.equal(print.match(/class="band/g).length, 4);
  assert.equal((await f(`/beheer/${id}/verzonden`, { method: 'POST', headers: { ...auth, origin: 'https://evil.example' } })).status, 403);
  await f(`/beheer/${id}/verzonden`, { method: 'POST', headers: auth });
  assert.match(await (await f(url)).text(), /onderweg/);
  await f(`/beheer/${id}/wis`, { method: 'POST', headers: auth });
  assert.match(await (await f('/beheer', { headers: auth })).text(), /Gewist/);
  assert.equal((await f(url)).status, 200);
});
test('Mollie: status komt van de API, niet uit de webhook', async t => {
  let status = 'open', sent;
  const mock = async (u, o) => { if (o.method === 'POST') sent = JSON.parse(o.body); return Response.json({ id: 'tr_1', status, _links: { checkout: { href: 'https://www.mollie.com/checkout/x' } } }); };
  const { f, order } = await start(t, { MOLLIE_API_KEY: 'test_x', BASE_URL: 'https://splitband.example', ...seller }, { fetch: mock });
  assert.equal((await (await order(valid())).json()).url, 'https://www.mollie.com/checkout/x');
  assert.equal(sent.amount.value, '9.95');
  const page = new URL(sent.redirectUrl).pathname;
  const hook = id => f('/api/mollie', { method: 'POST', body: `id=${id}&status=paid` });
  await hook('tr_1'); assert.match(await (await f(page)).text(), /wachten/);
  assert.equal((await hook('tr_onbekend')).status, 200);
  status = 'expired'; await hook('tr_1'); assert.match(await (await f(page)).text(), /niet gelukt/);
  status = 'paid'; await hook('tr_1'); assert.match(await (await f(page)).text(), /betaling is binnen/);
});
test('Mollie-storing: nette fout en geen bestelling', async t => {
  const { f, order } = await start(t, { MOLLIE_API_KEY: 'k', ...seller }, { fetch: async () => new Response('', { status: 500 }) });
  assert.equal((await order(valid())).status, 502);
  assert.match(await (await f('/beheer', { headers: auth })).text(), /Nog geen/);
});
test('ongeldige bestellingen worden geweigerd', async t => {
  const bad = [{ email: 'x' }, { postcode: '12' }, { country: 'DE' }, { race: '2020-01-01' }, { race: '2099-02-31' }, { agree: false }, { plan: { ...defaultPlan(), goal: 3000 } }, { name: '' }, { plan: null }];
  for (const b of bad) {
    const { order } = await start(t, { DEMO: '1' });
    assert.equal((await order(valid(b))).status, 400, JSON.stringify(b).slice(0, 60));
  }
  const { order } = await start(t, { DEMO: '1' });
  assert.equal((await order(valid({ country: 'BE', postcode: '9000', race: earliestRace() }))).status, 201);
});
test('geen bestanden buiten public, wel robots en health', async t => {
  const { f } = await start(t, {});
  for (const p of ['/..%2fserver.js', '/%2e%2e/package.json', '/..%2f.env', '/bestaat-niet']) assert.equal((await f(p)).status, 404, p);
  assert.equal((await f('/%')).status, 400);
  for (const p of ['/', '/engine.js', '/health', '/robots.txt', '/sitemap.xml', '/privacy', '/voorwaarden']) assert.equal((await f(p)).status, 200, p);
});
test('te veel bestellingen wordt afgeremd', async t => {
  const { order } = await start(t, { DEMO: '1' }); let r;
  for (let i = 0; i < 11; i++) r = await order(valid());
  assert.equal(r.status, 429);
});
