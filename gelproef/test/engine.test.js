import test from "node:test";
import assert from "node:assert/strict";
import * as e from "../app/engine.js";
import { GELS, RACES } from "../app/gels.js";

const [maurten, pf, amacx] = GELS;
const caf = GELS.find((g) => g.cafeine);
const basis = (extra = {}) => ({
  start: "2026-12-28", race: "2027-03-14", lopenOp: 0, gekozen: [maurten, pf, amacx], logs: [], beste: null,
  doel: e.doelPerUur(120, "soms"), ...extra,
});

test("racedata vallen op zondag", () => {
  for (const r of RACES) assert.equal(new Date(r.datum + "T00:00:00Z").getUTCDay(), 0);
});

test("doel blijft binnen de band van de duur", () => {
  for (const min of [40, 74, 75, 150, 151, 330])
    for (const erv of ["nooit", "soms", "vaak"]) {
      const d = e.doelPerUur(min, erv);
      assert.ok(d.doel >= d.min && d.doel <= d.max && d.start <= d.doel);
    }
  assert.throws(() => e.doelPerUur(120, "x"));
});

test("verdeling: genoeg tussenruimte en nooit in het laatste kwartier (hele matrix)", () => {
  for (let min = 30; min <= 420; min += 5)
    for (const u of [20, 40, 60, 80])
      for (const c of [15, 22, 25, 30, 40, 60]) {
        const t = e.verdeel(min, u, c);
        assert.ok(t.length >= 1);
        assert.ok(t.at(-1) <= min - 12, `${min}/${u}/${c}: ${t}`);
        for (let i = 1; i < t.length; i++) assert.ok(t[i] - t[i - 1] >= 10, `${min}/${u}/${c}: ${t}`);
        assert.ok((t.length * c) / (min / 60) <= u + c / (min / 60), "schiet door");
      }
  assert.deepEqual(e.verdeel(50, 0, 25), []);
});

test("schema: wekelijks, stopt 7 dagen voor de race, laatste twee zijn generales", () => {
  const s = e.maakSchema(basis());
  assert.equal(s[0].datum, "2027-01-03");
  assert.equal(s.at(-1).datum, "2027-03-07");
  assert.equal(s.length, 10);
  assert.deepEqual(s.map((x) => x.generale).slice(-3), [false, true, true]);
  assert.equal(s[0].perUur, 30);
  assert.equal(s.at(-1).perUur, 50);
});

test("schema opent hoogstens 16 weken voor de race en kan leeg zijn", () => {
  assert.equal(e.maakSchema(basis({ start: "2026-01-01" })).length, 16);
  assert.deepEqual(e.maakSchema(basis({ start: "2027-03-10" })), []);
});

test("slechte maag houdt de hoeveelheid gelijk, goede maag niet", () => {
  const zonder = e.maakSchema(basis());
  const log = (maag) => [{ week: zonder[2].week, gel: maurten.id, maag, smaak: 4 }];
  const slecht = e.maakSchema(basis({ logs: log(1) }));
  assert.equal(slecht[3].perUur, slecht[2].perUur);
  assert.ok(e.raceHoeveelheid(slecht, basis().doel) <= e.raceHoeveelheid(zonder, basis().doel));
  assert.deepEqual(e.maakSchema(basis({ logs: log(4) })).map((x) => x.perUur), zonder.map((x) => x.perUur));
});

test("gescoorde loop blijft staan als de race verder weg ligt", () => {
  const logs = [{ week: "2026-12-28", gel: maurten.id, maag: 4, smaak: 4 }];
  const s = e.maakSchema(basis({ race: "2027-10-17", logs }));
  assert.equal(s[0].log, logs[0]);
});

test("mislukte laatste generale verlaagt de racehoeveelheid", () => {
  const { week } = e.maakSchema(basis()).at(-1);
  const s = e.maakSchema(basis({ logs: [{ week, gel: maurten.id, maag: 1, smaak: 3 }] }));
  assert.equal(e.raceHoeveelheid(s, basis().doel), 40);
  assert.equal(e.raceHoeveelheid([], basis().doel), basis().doel.start);
});

test("uitslag: maag wint van smaak, cafeïnegel wordt geen hoofdgel", () => {
  const l = (gel, maag, smaak) => ({ gel: gel.id, maag, smaak });
  const r = e.uitslag([l(maurten, 2, 5), l(pf, 4, 3), l(caf, 5, 5)], GELS);
  assert.deepEqual(r.map((x) => x.gel.id), [caf.id, pf.id, maurten.id]);
  assert.equal(r[2].valtAf, true);
  assert.equal(e.winnaar(r), pf);
  assert.equal(e.winnaar(e.uitslag([l(maurten, 1, 5)], GELS)), null);
});

test("raceplan: km volgt tempo, cafeïne alleen in de laatste gel", () => {
  const p = e.raceplan({ minuten: 120, km: 21.1, perUur: 50, gel: maurten, cafGel: caf });
  assert.deepEqual(p.momenten.map((m) => m.minuut), [30, 55, 80, 105]);
  assert.equal(p.momenten[0].km, 5.3);
  assert.equal(p.perUur, 50);
  assert.equal(p.cafeine, 100);
  assert.equal(p.momenten.filter((m) => m.gel.cafeine).length, 1);
});

test("korte race heeft geen gels nodig", () => {
  const d = e.doelPerUur(55, "vaak");
  assert.deepEqual(e.raceplan({ minuten: 55, km: 10, perUur: d.doel, gel: maurten }).momenten, []);
});

test("boodschappen slaan gescoorde en verlopen lopen over", () => {
  const schema = e.maakSchema(basis());
  const plan = e.raceplan({ minuten: 120, km: 21.1, perUur: 50, gel: maurten });
  const tel = (o) => e.boodschappen({ schema, vandaag: "2026-12-28", looptijd: 90, plan, ...o }).regels.reduce((s, r) => s + r.aantal, 0);
  assert.equal(tel({ vandaag: "2027-03-14" }), plan.momenten.length);
  assert.ok(tel({}) > tel({ vandaag: "2027-02-01" }));
});

test("klok", () => {
  assert.equal(e.klok(65), "1:05");
});
