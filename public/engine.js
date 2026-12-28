// Rekenkern: gedeeld door browser en server. Geen DOM, geen I/O.

// amount/step in de eenheid van het station. Volgorde = wedstrijdvolgorde.
export const STATIONS = [
  { id: 'ski', name: 'SkiErg', short: 'Ski', amount: 1000, step: 50, unit: 'm' },
  { id: 'push', name: 'Sled push', short: 'Push', amount: 50, step: 12.5, unit: 'm' },
  { id: 'pull', name: 'Sled pull', short: 'Pull', amount: 50, step: 12.5, unit: 'm' },
  { id: 'burpee', name: 'Burpee broad jumps', short: 'Burpee', amount: 80, step: 5, unit: 'm' },
  { id: 'row', name: 'Roeien', short: 'Row', amount: 1000, step: 50, unit: 'm' },
  { id: 'farmers', name: 'Farmers carry', short: 'Farmers', amount: 200, step: 10, unit: 'm' },
  { id: 'lunges', name: 'Sandbag lunges', short: 'Lunges', amount: 100, step: 5, unit: 'm' },
  { id: 'wall', name: 'Wall balls', short: 'Wall', amount: 100, step: 5, unit: '×' },
];

// time = gemiddelde individuele stationstijd (s), midden van gepubliceerde bandbreedtes.
// Alleen de VERHOUDING tussen stations telt: het plan schaalt ze naar de doeltijd.
const men = { time: [272, 184, 300, 330, 291, 130, 317, 417],
  load: { push: '152 kg', pull: '103 kg', farmers: '2 × 24 kg', lunges: '20 kg', wall: '6 kg' } };
const women = { time: [314, 175, 346, 394, 328, 138, 310, 396],
  load: { push: '102 kg', pull: '78 kg', farmers: '2 × 16 kg', lunges: '10 kg', wall: '4 kg' } };
export const DIVISIONS = {
  mixed: { name: 'Mixed', time: men.time.map((t, i) => (t + women.time[i]) / 2), load: men.load },
  women: { name: 'Vrouwen', ...women },
  men: { name: 'Mannen', ...men },
};
export const COLORS = ['roze', 'geel'];
export const LIMITS = { goal: [3000, 9000], pace: [180, 540], rox: [120, 900], turns: [1, 6] };

export const defaultPlan = () => ({
  division: 'mixed', names: ['Sam', 'Noor'], goal: 4800, pace: [285, 300], rox: 300, color: 'roze',
  share: STATIONS.map(s => s.amount / 2), // hoeveel partner 0 doet
  turns: [2, 2, 2, 2, 2, 1, 2, 3],        // beurten per persoon
  first: [0, 0, 0, 0, 0, 0, 0, 0],        // wie begint
});

const int = (v, [lo, hi], what) => {
  if (!Number.isInteger(v) || v < lo || v > hi) throw new Error(`Ongeldige waarde: ${what}`);
  return v;
};
const eight = (v, what) => {
  if (!Array.isArray(v) || v.length !== 8) throw new Error(`Ongeldige waarde: ${what}`);
  return v;
};

// Onvertrouwde invoer -> schoon plan, of een Error.
export function parsePlan(x) {
  if (!x || typeof x !== 'object') throw new Error('Plan ontbreekt');
  if (!Object.hasOwn(DIVISIONS, x.division)) throw new Error('Ongeldige waarde: divisie');
  if (!COLORS.includes(x.color)) throw new Error('Ongeldige waarde: kleur');
  if (!Array.isArray(x.names) || x.names.length !== 2) throw new Error('Ongeldige waarde: namen');
  if (!Array.isArray(x.pace) || x.pace.length !== 2) throw new Error('Ongeldige waarde: looptempo');
  const names = x.names.map((n, i) => {
    if (typeof n !== 'string') throw new Error('Ongeldige waarde: namen');
    return [...n.replace(/\p{C}/gu, '').trim()].slice(0, 12).join('') || `Partner ${i + 1}`;
  });
  return {
    division: x.division, color: x.color, names,
    goal: int(x.goal, LIMITS.goal, 'doeltijd'),
    pace: x.pace.map(p => int(p, LIMITS.pace, 'looptempo')),
    rox: int(x.rox, LIMITS.rox, 'roxzone'),
    share: eight(x.share, 'verdeling').map((v, i) => {
      const s = STATIONS[i];
      if (typeof v !== 'number' || !(v >= 0 && v <= s.amount) || v % s.step) throw new Error('Ongeldige waarde: verdeling');
      return v;
    }),
    turns: eight(x.turns, 'beurten').map(v => int(v, LIMITS.turns, 'beurten')),
    first: eight(x.first, 'volgorde').map(v => int(v, [0, 1], 'volgorde')),
  };
}

// Verdeel een hoeveelheid in beurten van hele stappen, grootste eerst.
export function chunks(amount, turns, step) {
  const steps = Math.round(amount / step);
  const n = Math.min(turns, steps);
  return Array.from({ length: n }, (_, i) => (Math.floor(steps / n) + (i < steps % n ? 1 : 0)) * step);
}

export function compute(plan) {
  const div = DIVISIONS[plan.division];
  const base = div.time.reduce((a, b) => a + b, 0);
  const pace = Math.max(...plan.pace); // samen lopen: de langzaamste bepaalt
  const left = plan.goal - 8 * pace - plan.rox;
  const ratio = left / base;
  const status = ratio < 0.45 ? 'onhaalbaar' : ratio < 0.7 ? 'krap' : ratio > 1.4 ? 'ruim' : 'ok';
  let clock = 0;
  const work = [0, 0];
  const stations = STATIONS.map((s, i) => {
    const time = div.time[i] * ratio;
    const amounts = [plan.share[i], s.amount - plan.share[i]];
    const parts = amounts.map(a => chunks(a, plan.turns[i], s.step));
    amounts.forEach((a, w) => { work[w] += time * a / s.amount; });
    clock += pace + plan.rox / 8 + time;
    const order = [];
    for (let k = 0; k < Math.max(parts[0].length, parts[1].length); k++)
      for (const w of [plan.first[i], 1 - plan.first[i]])
        if (parts[w][k]) order.push({ who: w, amount: parts[w][k] });
    return { ...s, load: div.load[s.id] ?? '', time, amounts, parts, order, clock };
  });
  return { stations, pace, left, ratio, status, workShare: left > 0 ? work.map(w => w / left) : [0.5, 0.5] };
}

export const fmt = sec => {
  const t = Math.round(sec), h = Math.floor(t / 3600), m = Math.floor(t % 3600 / 60), s = String(t % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
};
export const num = n => String(n).replace('.', ',');
export const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

// Deelbare link: plan <-> base64url
export const encodePlan = p => btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(
  [p.division, p.names, p.goal, p.pace, p.rox, p.color, p.share, p.turns, p.first]))))
  .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export function decodePlan(code) {
  const raw = Uint8Array.from(atob(code.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  const [division, names, goal, pace, rox, color, share, turns, first] = JSON.parse(new TextDecoder().decode(raw));
  return parsePlan({ division, names, goal, pace, rox, color, share, turns, first });
}

// Het bandje zelf. Maten in band.css via --u (1 u = 1 mm op papier).
export function bandHTML(plan, who) {
  const r = compute(plan), ok = r.status !== 'onhaalbaar';
  return `<div class="band ${plan.color}"><div class="b-head"><b>${esc(plan.names[who])}</b><span>${fmt(r.pace)} /km</span><span>Doel ${fmt(plan.goal)}</span></div>${
    r.stations.map(s => `<div class="b-cell${s.amounts[who] ? '' : ' rust'}"><span>${s.short}</span><b>${
      s.amounts[who] ? num(s.amounts[who]) + s.unit : 'Rust'}</b><i>${s.parts[who].length > 1 ? s.parts[who].map(num).join('·') : '&nbsp;'}</i><em>${
      ok ? fmt(s.clock) : '–:––'}</em></div>`).join('')}<div class="b-tail"></div></div>`;
}
