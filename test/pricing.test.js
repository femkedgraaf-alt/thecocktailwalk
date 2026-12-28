import test from 'node:test';
import assert from 'node:assert/strict';
import { calculate, cleanQty } from '../public/pricing.js';
import { TRADES, cents, configFromForm } from '../src/trades.js';

const c = TRADES.schilder.config;
test('telt klussen, toeslag en voorrijkosten op', () => {
  const q = calculate(c, { items: { muur: 40, deur: 2 }, options: ['slecht'] });
  assert.equal(q.total, 80000 + 19000 + 19800 + 4500); // (800 + 190) + 20% + 45
  assert.deepEqual([q.low, q.high], [108500, 138100]);
});
test('past het minimumbedrag toe en de regels tellen op tot het totaal', () => {
  const q = calculate(c, { items: { muur: 1 } });
  assert.equal(q.total, 25000);
  assert.equal(q.lines.reduce((s, l) => s + l.amount, 0), q.total);
});
test('zonder klus geen prijs, ook niet met alleen een toeslag', () => assert.equal(calculate(c, { options: ['hoog'] }).high, 0));
test('rare invoer wordt nul of begrensd', () => {
  for (const x of [-5, NaN, Infinity, 'abc', null, {}, []]) assert.equal(cleanQty(x), 0);
  assert.equal(cleanQty('12,5'), 12.5);
  assert.equal(cleanQty(1e12), 100000);
  assert.equal(calculate(c, { items: { __proto__: 5, constructor: 5 }, options: 'x' }).total, 0);
});
test('leest Nederlandse bedragen', () => {
  assert.equal(cents('12,50', 'x'), 1250); assert.equal(cents('€ 1.250,50', 'x'), 125050);
  assert.equal(cents('1.250', 'x'), 125000); assert.equal(cents('12.5', 'x'), 1250); assert.equal(cents('0', 'x'), 0);
  for (const b of ['', '-3', 'abc', '1,234,5', '12,505']) assert.throws(() => cents(b, 'x'));
});
test('dubbele of ongeldige id-waarden worden uniek gemaakt', () => {
  const f = new URLSearchParams([['s_id', 'a'], ['s_name', 'Een'], ['s_unit', 'm2'], ['s_price', '1'], ['s_id', 'a'], ['s_name', 'Twee'], ['s_unit', 'm2'], ['s_price', '2'], ['s_id', '<x>'], ['s_name', 'Drie'], ['s_unit', 'uur'], ['s_price', '3'], ['spread', '10']]);
  const ids = configFromForm(f).services.map((s) => s.id);
  assert.equal(new Set(ids).size, 3);
  assert.ok(ids.every((i) => /^[a-z0-9]+$/.test(i)));
});
