// Eén rekenregel voor zowel browser als server. Alle bedragen zijn hele centen.
export const UNITS = { m2: 'm²', m1: 'meter', stuk: 'stuks', uur: 'uur' };
export const unitFor = (unit, qty) => (unit === 'stuk' && qty === 1 ? 'stuk' : UNITS[unit]);
export const MAX_QTY = 100000;

export const cleanQty = (v) => {
  const n = typeof v === 'number' ? v : Number(String(v ?? '').trim().replace(',', '.'));
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(Math.round(n * 100) / 100, MAX_QTY);
};

export function calculate(config, selection = {}) {
  const items = selection.items || {};
  const chosen = new Set(Array.isArray(selection.options) ? selection.options : []);
  const lines = [];
  for (const s of config.services) {
    const qty = cleanQty(Object.hasOwn(items, s.id) ? items[s.id] : 0);
    if (qty) lines.push({ name: s.name, qty, unit: s.unit, amount: Math.round(qty * s.price) });
  }
  if (!lines.length) return { lines: [], total: 0, low: 0, high: 0 };
  const work = lines.reduce((sum, l) => sum + l.amount, 0);
  for (const o of config.options) {
    if (chosen.has(o.id)) lines.push({ name: o.name, pct: o.pct, amount: Math.round((work * o.pct) / 100) });
  }
  if (config.callout) lines.push({ name: 'Voorrijden en opstarten', amount: config.callout });
  let total = lines.reduce((sum, l) => sum + l.amount, 0);
  if (total < config.minimum) {
    lines.push({ name: 'Aanvulling tot minimumbedrag', amount: config.minimum - total });
    total = config.minimum;
  }
  // Afronden op hele euro's: een richtprijs met centen suggereert een precisie die er niet is.
  const euro = (c) => Math.round(c / 100) * 100;
  return { lines, total, low: euro(total * (1 - config.spread / 100)), high: euro(total * (1 + config.spread / 100)) };
}

export const money = (cents, digits = 0) =>
  new Intl.NumberFormat('nl-NL', { style: 'currency', currency: 'EUR', minimumFractionDigits: digits, maximumFractionDigits: digits }).format(cents / 100);
