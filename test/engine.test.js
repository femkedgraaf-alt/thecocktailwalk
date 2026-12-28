import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultPlan, compute, chunks, parsePlan, encodePlan, decodePlan, fmt, bandHTML, STATIONS, DIVISIONS } from '../public/engine.js';

test('laatste klokstand is exact de doeltijd, in elke divisie', () => {
  for (const division of Object.keys(DIVISIONS)) for (const goal of [4200, 4800, 6000]) {
    const r = compute({ ...defaultPlan(), division, goal });
    assert.equal(Math.round(r.stations[7].clock), goal);
    r.stations.reduce((prev, s) => (assert.ok(s.clock > prev), s.clock), 0);
  }
});
test('langzaamste loper bepaalt het tempo', () => {
  assert.equal(compute({ ...defaultPlan(), pace: [250, 330] }).pace, 330);
});
test('beurten tellen altijd op tot het totaal', () => {
  for (const s of STATIONS) for (let a = 0; a <= s.amount; a += s.step) for (let t = 1; t <= 6; t++) {
    const c = chunks(a, t, s.step);
    assert.equal(c.reduce((x, y) => x + y, 0), a);
    assert.ok(c.length <= t && c.every(v => v > 0 && v % s.step === 0));
  }
});
test('station helemaal bij één partner: ander rust', () => {
  const p = defaultPlan(); p.share[7] = 100;
  const s = compute(p).stations[7];
  assert.deepEqual(s.parts[1], []);
  assert.equal(s.order.reduce((x, o) => x + o.amount, 0), 100);
  assert.match(bandHTML(p, 1), /Rust/);
});
test('onhaalbaar doel wordt gemeld en geeft geen onzintijden', () => {
  const p = { ...defaultPlan(), goal: 3000, pace: [400, 400] };
  assert.equal(compute(p).status, 'onhaalbaar');
  assert.doesNotMatch(bandHTML(p, 0), /NaN|-\d/);
});
test('gewoon plan krijgt geen waarschuwing', () => assert.equal(compute(defaultPlan()).status, 'ok'));
test('deellink gaat heen en terug, ook met accenten', () => {
  const p = { ...defaultPlan(), names: ['Zoë', 'Jürgen'] };
  assert.deepEqual(decodePlan(encodePlan(p)), p);
});
test('ongeldige plannen worden geweigerd', () => {
  const bad = [null, {}, { goal: '4800' }, { goal: 1 }, { division: '__proto__' }, { division: 'constructor' }, { share: [1] }, { turns: Array(8).fill(99) }, { color: 'x' }, { names: [1, 2] }, { share: Array(8).fill(3) }, { pace: [NaN, 300] }];
  for (const b of bad) assert.throws(() => parsePlan(b && { ...(Object.keys(b).length ? defaultPlan() : {}), ...b }));
});
test('namen: html wordt ontsnapt, lengte begrensd', () => {
  const p = parsePlan({ ...defaultPlan(), names: ['<b>x</b>', 'a'.repeat(50)] });
  assert.equal(p.names[1].length, 12);
  assert.doesNotMatch(bandHTML(p, 0), /<b><b>/);
});
test('fmt', () => { assert.equal(fmt(4800), '1:20:00'); assert.equal(fmt(299.6), '5:00'); });
