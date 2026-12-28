// Pure rekenkern: geen DOM, geen klok, geen opslag. Datums zijn "JJJJ-MM-DD".
const DAG = 86400000;
const naarDag = (iso) => Date.parse(iso + "T00:00:00Z") / DAG;
const naarIso = (dag) => new Date(dag * DAG).toISOString().slice(0, 10);
const rond5 = (n) => Math.round(n / 5) * 5;
const MIN_TUSSEN = 15; // minuten tussen twee gels
const MAX_WEKEN = 16;

export const dagenTussen = (a, b) => naarDag(b) - naarDag(a);

/** Maandag van de week waarin deze datum valt; sleutel voor een testloop. */
export function weekVan(iso) {
  const d = naarDag(iso);
  return naarIso(d - ((new Date(d * DAG).getUTCDay() + 6) % 7));
}

/** Doel in gram koolhydraten per uur, binnen de band die bij de duur hoort. */
export function doelPerUur(minuten, ervaring) {
  const i = { nooit: 0, soms: 1, vaak: 2 }[ervaring];
  if (i === undefined) throw new Error("Onbekende ervaring: " + ervaring);
  if (minuten < 75) return { min: 0, max: 30, doel: 0, start: 0 };
  if (minuten <= 150) return { min: 30, max: 60, doel: [40, 50, 60][i], start: [20, 30, 45][i] };
  return { min: 60, max: 90, doel: [60, 70, 80][i], start: [20, 35, 50][i] };
}

/** Verdeel gels over een loop: eerste rond 20-30 min, laatste uiterlijk 15 min voor het einde. */
export function verdeel(minuten, perUur, carbs) {
  if (perUur <= 0 || carbs <= 0 || minuten < 30) return [];
  const eerste = minuten >= 120 ? 30 : 20;
  const laatste = minuten - 15;
  const ruimte = Math.max(0, laatste - eerste);
  const passen = Math.floor(ruimte / MIN_TUSSEN) + 1;
  const n = Math.min(passen, Math.max(1, Math.round((perUur * minuten) / 60 / carbs)));
  if (n === 1) return [Math.min(rond5(minuten / 2), 45)];
  return Array.from({ length: n }, (_, i) => rond5(eerste + (ruimte * i) / (n - 1)));
}

/** Score per gel: maag telt 70%, smaak 30%. Gemiddelde maag onder 3 valt af. */
export function uitslag(logs, gels) {
  return gels
    .map((gel) => {
      const eigen = logs.filter((l) => l.gel === gel.id);
      if (!eigen.length) return null;
      const gem = (k) => eigen.reduce((s, l) => s + l[k], 0) / eigen.length;
      const maag = gem("maag"), smaak = gem("smaak");
      return { gel, keer: eigen.length, maag, smaak, score: maag * 0.7 + smaak * 0.3, valtAf: maag < 3 };
    })
    .filter(Boolean)
    .sort((a, b) => a.valtAf - b.valtAf || b.score - a.score || b.keer - a.keer);
}

/** Beste cafeïnevrije gel uit de uitslag, anders null. */
export const winnaar = (rang) => rang.find((r) => !r.valtAf && r.gel.cafeine === 0)?.gel ?? null;

/**
 * Eén testloop per week, tot de week voor de race. De laatste twee zijn generales
 * met de winnaar. Na een slechte maag (1 of 2) blijft de hoeveelheid gelijk.
 */
export function maakSchema({ start, race, lopenOp, doel, gekozen, logs, beste }) {
  // Een gescoorde loop blijft altijd zichtbaar, ook als het schema voor een nieuwe race later begint.
  const eersteLog = Math.min(...logs.map((l) => naarDag(l.week)));
  const eersteDag = Math.min(eersteLog, Math.max(naarDag(start), naarDag(race) - MAX_WEKEN * 7));
  const dagen = [];
  let d = eersteDag;
  while (new Date(d * DAG).getUTCDay() !== lopenOp) d++;
  for (; d <= naarDag(race) - 7; d += 7) dagen.push(naarIso(d));

  const n = dagen.length;
  const generales = n >= 4 ? 2 : n >= 2 ? 1 : 0;
  const stappen = Math.max(1, n - 1 - Math.max(0, generales - 1));
  let stap = 0;
  return dagen.map((datum, i) => {
    const week = weekVan(datum);
    const log = logs.find((l) => l.week === week) ?? null;
    const generale = i >= n - generales;
    const perUur = Math.min(doel.doel, rond5(doel.start + ((doel.doel - doel.start) * stap) / stappen));
    if (!(log && log.maag <= 2)) stap++;
    const gel = generale ? beste ?? gekozen[0] : gekozen[i % gekozen.length];
    return { datum, week, generale, perUur, gel, log };
  });
}

/** Wat je op racedag aanhoudt: het eindpunt van het schema, of 10 g minder als de laatste generale misging. */
export function raceHoeveelheid(schema, doel) {
  if (!schema.length) return doel.start;
  const laatste = schema.at(-1);
  return laatste.log?.maag <= 2 ? Math.max(doel.start, laatste.perUur - 10) : laatste.perUur;
}

/** Raceplan met tijd en kilometer. Een cafeïnegel vervangt alleen de laatste gel. */
export function raceplan({ minuten, km, perUur, gel, cafGel }) {
  const tijden = verdeel(minuten, perUur, gel.carbs);
  const momenten = tijden.map((minuut, i) => ({
    minuut,
    km: Math.round((minuut / minuten) * km * 10) / 10,
    gel: cafGel && i === tijden.length - 1 ? cafGel : gel,
  }));
  const carbs = momenten.reduce((s, m) => s + m.gel.carbs, 0);
  return {
    momenten,
    carbs,
    perUur: Math.round(carbs / (minuten / 60)),
    cafeine: momenten.reduce((s, m) => s + m.gel.cafeine, 0),
  };
}

/** Nog te kopen gels: openstaande testlopen plus de race. */
export function boodschappen({ schema, vandaag, looptijd, plan }) {
  const tel = new Map();
  const erbij = (gel, n) => n && tel.set(gel.id, { gel, aantal: (tel.get(gel.id)?.aantal ?? 0) + n });
  for (const s of schema) {
    if (s.log || s.week < weekVan(vandaag)) continue;
    erbij(s.gel, verdeel(looptijd, s.perUur, s.gel.carbs).length);
  }
  for (const m of plan.momenten) erbij(m.gel, 1);
  const regels = [...tel.values()];
  return {
    regels,
    totaal: regels.reduce((s, r) => s + (r.gel.prijs ?? 0) * r.aantal, 0),
    zonderPrijs: regels.some((r) => r.gel.prijs == null),
  };
}

export function klok(minuten) {
  return Math.floor(minuten / 60) + ":" + String(Math.round(minuten % 60)).padStart(2, "0");
}
