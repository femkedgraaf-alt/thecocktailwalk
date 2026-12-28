// Controle na livegang: node deploy/smoke.js https://splitband.nl
const base = (process.argv[2] || '').replace(/\/$/, ''); let fout = 0;
if (!base) { console.error('Gebruik: node deploy/smoke.js https://jouwdomein.nl'); process.exit(2); }
const check = async (naam, f) => { try { const r = await f(); if (r === false) throw new Error('onverwacht antwoord'); console.log('ok  ', naam); } catch (e) { fout++; console.log('FOUT', naam, '-', e.cause?.code || e.message); } };
const get = (p, o) => fetch(base + p, { redirect: 'manual', signal: AbortSignal.timeout(10000), ...o });
await check('app en database', async () => (await (await get('/health')).json()).ok === true);
await check('planner', async () => (await (await get('/')).text()).includes('Verdeel de acht stations'));
await check('rekenkern', async () => (await get('/engine.js')).status === 200);
await check('robots en sitemap', async () => (await (await get('/robots.txt')).text()).includes(`${base}/sitemap.xml`) && (await (await get('/sitemap.xml')).text()).includes(`${base}/`));
await check('beheer is afgeschermd', async () => (await get('/beheer')).status === 401);
await check('demo staat uit', async () => (await (await get('/api/config')).json()).demo === false);
await check('beveiligingsheaders', async () => { const h = (await get('/')).headers; return h.has('content-security-policy') && h.has('strict-transport-security'); });
await check('lege bestelling wordt geweigerd', async () => [400, 503].includes((await get('/api/orders', { method: 'POST', body: '{}' })).status));
if (base.startsWith('https://')) {
  const host = new URL(base).host;
  await check('http gaat naar https', async () => (await fetch(`http://${host}/`, { redirect: 'manual' })).headers.get('location')?.startsWith('https://') === true);
  await check('www gaat naar hoofddomein', async () => (await fetch(`https://www.${host}/`, { redirect: 'manual' })).headers.get('location')?.startsWith(base) === true);
  await check('voorwaarden zijn ingevuld als bestellen open is', async () => !(await (await get('/api/config')).json()).open || !(await (await get('/voorwaarden')).text()).includes('nog in te vullen'));
}
process.exit(fout ? 1 : 0);
