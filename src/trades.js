import { UNITS } from '../public/pricing.js';

// Voorbeeldprijzen: het vakbedrijf moet ze zelf nalopen en opslaan voordat de widget live gaat.
const base = { callout: 4500, minimum: 25000, spread: 12, priceMode: 'direct' };
const svc = (id, name, unit, price) => ({ id, name, unit, price });
const opt = (id, name, pct) => ({ id, name, pct });
export const TRADES = {
  schilder: { label: 'Schilder', config: { ...base,
    services: [svc('muur', 'Muren binnen schilderen', 'm2', 2000), svc('plafond', 'Plafond schilderen', 'm2', 2400), svc('kozijn', 'Kozijn schilderen', 'stuk', 3500), svc('deur', 'Deur lakken', 'stuk', 9500), svc('gevel', 'Buitenmuur schilderen', 'm2', 3000)],
    options: [opt('slecht', 'Ondergrond is beschadigd', 20), opt('hoog', 'Werk hoger dan 3 meter', 15)] } },
  hovenier: { label: 'Hovenier', config: { ...base,
    services: [svc('bestrating', 'Terras of pad bestraten', 'm2', 6500), svc('gras', 'Graszoden leggen', 'm2', 1500), svc('schutting', 'Schutting plaatsen', 'm1', 13500), svc('heg', 'Heg snoeien', 'm1', 900), svc('onderhoud', 'Tuinonderhoud', 'uur', 5000)],
    options: [opt('afvoer', 'Oude materialen afvoeren', 10), opt('bereik', 'Tuin alleen via het huis bereikbaar', 15)] } },
  glazenwasser: { label: 'Glazenwasser', config: { ...base, callout: 0, minimum: 2000, spread: 10,
    services: [svc('klein', 'Klein raam', 'stuk', 200), svc('groot', 'Groot raam of pui', 'stuk', 400), svc('dakraam', 'Dakraam', 'stuk', 750), svc('zonnepaneel', 'Zonnepaneel reinigen', 'stuk', 600)],
    options: [opt('binnen', 'Ook de binnenkant', 80), opt('eerste', 'Eerste keer of flink vervuild', 50)] } },
};

export class InputError extends Error {}

const text = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
export function cents(v, label) {
  const raw = String(v ?? '').replace(/[€\s]/g, '');
  // "1.250,50" en "1.250" zijn Nederlandse duizendtallen; "12.50" is gewoon een decimaal.
  const s = raw.includes(',') || /^\d{1,3}(\.\d{3})+$/.test(raw) ? raw.replace(/\./g, '').replace(',', '.') : raw;
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(s)) throw new InputError(`Vul bij ${label} een bedrag in, bijvoorbeeld 12,50.`);
  return Math.round(Number(s) * 100);
}
function pct(v, max, label) {
  const n = Number(v);
  if (!Number.isInteger(n) || n < 0 || n > max) throw new InputError(`Vul bij ${label} een heel percentage in van 0 tot en met ${max}.`);
  return n;
}
const cleanId = (v, i, prefix, seen) => {
  let id = /^[a-z0-9]{1,20}$/.test(v || '') ? v : `${prefix}${i}`;
  while (seen.has(id)) id += 'x';
  seen.add(id);
  return id;
};

export function configFromForm(f) {
  const services = [], options = [], seen = new Set();
  const col = (n) => f.getAll(n);
  const [sId, sName, sUnit, sPrice] = ['s_id', 's_name', 's_unit', 's_price'].map(col);
  sName.slice(0, 25).forEach((n, i) => {
    const name = text(n, 80);
    if (!name) return;
    if (!Object.hasOwn(UNITS, sUnit[i])) throw new InputError(`Kies een eenheid bij ${name}.`);
    services.push({ id: cleanId(sId[i], i, 's', seen), name, unit: sUnit[i], price: cents(sPrice[i], name) });
  });
  if (!services.length) throw new InputError('Voeg minstens één klus toe.');
  const [oId, oName, oPct] = ['o_id', 'o_name', 'o_pct'].map(col);
  oName.slice(0, 10).forEach((n, i) => {
    const name = text(n, 80);
    if (name) options.push({ id: cleanId(oId[i], i, 'o', seen), name, pct: pct(oPct[i], 200, name) });
  });
  return { services, options,
    callout: cents(f.get('callout') || '0', 'voorrijkosten'), minimum: cents(f.get('minimum') || '0', 'minimumbedrag'),
    spread: pct(f.get('spread'), 50, 'marge'), priceMode: f.get('priceMode') === 'after' ? 'after' : 'direct' };
}
