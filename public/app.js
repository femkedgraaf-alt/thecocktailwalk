import { STATIONS, DIVISIONS, defaultPlan, compute, parsePlan, encodePlan, decodePlan, bandHTML, fmt, num, esc } from './engine.js';

const $ = id => document.getElementById(id);
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch { /* privémodus */ } } };
let plan = defaultPlan(), who = 0, undo = [], config = null;

function load() {
  const code = location.hash.startsWith('#plan-') ? location.hash.slice(6) : null;
  for (const c of [code, store.get('splitband')]) {
    if (!c) continue;
    try { plan = decodePlan(c); return; } catch { /* kapotte link: volgende bron */ }
  }
}
const remember = () => { undo.push(structuredClone(plan)); if (undo.length > 50) undo.shift(); };
const name = i => plan.names[i].trim() || `Partner ${i + 1}`;
// Tijdens het typen mag een naam leeg zijn; de rest van de app gebruikt de opgeschoonde versie.
const clean = () => parsePlan(plan);

// Rijen worden één keer opgebouwd; render() werkt alleen waarden bij, zodat focus en slepen blijven werken.
function build() {
  $('division').innerHTML = Object.entries(DIVISIONS).map(([k, d]) => `<option value="${k}">${d.name}</option>`).join('');
  $('stations').innerHTML = STATIONS.map((s, i) => `<div class="st"><div><h3>${s.name}</h3><span id="load${i}"></span></div>
    <div class="mid"><div class="seq" id="seq${i}" role="img"></div>
    <input type="range" id="share${i}" min="0" max="${s.amount}" step="${s.step}"></div>
    <div class="end"><div class="time" id="time${i}"></div><div class="opts"><button id="first${i}" type="button"></button>
    <select id="turns${i}" aria-label="Beurten per persoon bij ${s.name}">${[1, 2, 3, 4, 5, 6].map(n => `<option value="${n}">${n} ${n > 1 ? 'beurten' : 'beurt'}</option>`).join('')}</select></div></div></div>`).join('');
}

function render() {
  const p = clean(), r = compute(p), A = esc(name(0)), B = esc(name(1));
  $('who').innerHTML = [A, B].map((n, i) => `<button type="button" data-who="${i}" aria-pressed="${i === who}">${n}</button>`).join('');
  $('strap').innerHTML = bandHTML(p, who);
  $('print').innerHTML = `<p>Splitband. Print op 100% en knip uit.</p>${bandHTML(p, 0)}${bandHTML(p, 1)}`;
  for (const [id, v] of [['goal', plan.goal], ['rox', plan.rox], ['pace0', plan.pace[0]], ['pace1', plan.pace[1]], ['name0', plan.names[0]], ['name1', plan.names[1]], ['division', plan.division]])
    if ($(id).value !== String(v)) $(id).value = v;
  $('goal-o').textContent = fmt(plan.goal); $('rox-o').textContent = fmt(plan.rox);
  for (const i of [0, 1]) { $(`pace${i}-o`).textContent = `${fmt(plan.pace[i])} /km`; $(`pace${i}-l`).textContent = `Looptempo ${name(i)}`; }
  for (const id of ['goal', 'rox', 'pace0', 'pace1']) $(id).setAttribute('aria-valuetext', $(`${id}-o`).textContent);
  $('p-kracht').textContent = `${name(0)} doet meer krachtwerk`;
  const left = fmt(Math.max(0, r.left));
  $('msg').textContent = {
    onhaalbaar: `Dit past niet: na het lopen en de roxzone blijft er ${left} over voor acht stations. Kies een ruimere doeltijd of een sneller looptempo.`,
    krap: `Ambitieus: er blijft ${left} over voor acht stations. Dat is veel sneller dan gemiddeld.`,
    ruim: `Er blijft ${left} over voor de stations. Dat is ruim, dus jullie kunnen scherper mikken.`,
    ok: `Jullie lopen samen ${fmt(r.pace)} per kilometer en houden ${left} over voor de stations.` }[r.status];
  $('msg').classList.toggle('bad', r.status === 'onhaalbaar');
  const pc = Math.round(r.workShare[0] * 100);
  $('balance').innerHTML = `<div class="pa" style="flex:${pc} 0 0">${A} ${pc}%</div><div class="pb" style="flex:${100 - pc} 0 0">${B} ${100 - pc}%</div>`;
  r.stations.forEach((s, i) => {
    $(`load${i}`).textContent = `${num(s.amount)}${s.unit === 'm' ? ' m' : '×'}${s.load ? `, ${s.load}` : ''}`;
    $(`seq${i}`).innerHTML = s.order.map(o => `<div class="${o.who ? 'pb' : 'pa'}" style="flex:${o.amount} 0 0">${num(o.amount)}</div>`).join('');
    $(`seq${i}`).setAttribute('aria-label', s.order.map(o => `${name(o.who)} ${num(o.amount)}`).join(', '));
    const sh = $(`share${i}`); sh.value = plan.share[i];
    sh.setAttribute('aria-label', `${s.name}: aandeel van ${name(0)}`);
    sh.setAttribute('aria-valuetext', `${name(0)} ${num(s.amounts[0])}, ${name(1)} ${num(s.amounts[1])}`);
    $(`time${i}`).innerHTML = r.status === 'onhaalbaar' ? '' : `<b>${fmt(s.time)}</b> klaar op ${fmt(s.clock)}`;
    $(`turns${i}`).value = plan.turns[i];
    $(`first${i}`).textContent = `${name(plan.first[i])} start`;
  });
  $(`c-${plan.color}`).checked = true;
  $('undo').disabled = !undo.length;
  $('submit').disabled = r.status === 'onhaalbaar';
  store.set('splitband', encodePlan(p));
}

function bind() {
  let dragging = null; // één undo-stap per sleepbeweging
  document.addEventListener('input', e => {
    const id = e.target.id, m = id.match(/^(share|turns|pace|name)(\d)$/);
    const known = m || ['goal', 'rox', 'division'].includes(id) || e.target.name === 'color';
    if (!known) return;
    if (dragging !== id) { remember(); dragging = id; }
    if (m) plan[{ share: 'share', turns: 'turns', pace: 'pace', name: 'names' }[m[1]]][m[2]] = m[1] === 'name' ? e.target.value : Number(e.target.value);
    else if (e.target.name === 'color') plan.color = e.target.value;
    else plan[id] = id === 'division' ? e.target.value : Number(e.target.value);
    if (m?.[1] === 'pace' || m?.[1] === 'name') who = Number(m[2]);
    render();
  });
  document.addEventListener('change', () => { dragging = null; });
  document.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    const first = b.id.match(/^first(\d)$/);
    if (b.dataset.who) { who = Number(b.dataset.who); render(); $('who').children[who].focus(); }
    else if (first) { remember(); plan.first[first[1]] ^= 1; render(); }
    else if (b.dataset.p) {
      remember();
      const f = b.dataset.p === 'kracht' ? [0.4, 0.75, 0.75, 0.5, 0.4, 0.6, 0.6, 0.6] : Array(8).fill(0.5);
      plan.share = STATIONS.map((s, i) => Math.round(s.amount * f[i] / s.step) * s.step); render();
    } else if (b.id === 'undo') { plan = undo.pop(); render(); }
    else if (b.id === 'copy') copy();
    else if (b.id === 'printbtn') window.print();
  });
  $('form').addEventListener('submit', order);
  addEventListener('hashchange', () => { if (location.hash.startsWith('#plan-')) { remember(); load(); render(); } });
}

async function copy() {
  const url = `${location.origin}${location.pathname}#plan-${encodePlan(clean())}`;
  try { await navigator.clipboard.writeText(url); $('copied').textContent = 'Link gekopieerd. Je partner ziet precies dit plan.'; }
  catch { $('copied').textContent = url; }
}

async function order(e) {
  e.preventDefault();
  const f = Object.fromEntries(new FormData(e.target)), btn = $('submit'), err = $('err');
  btn.disabled = true; btn.textContent = 'Bezig…'; err.hidden = true;
  try {
    const res = await fetch('/api/orders', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...f, agree: f.agree === 'on', plan: clean() }) });
    const d = await res.json();
    if (!res.ok) throw new Error(d.error);
    location.href = d.url;
  } catch (x) {
    err.textContent = x instanceof TypeError || x instanceof SyntaxError ? 'Geen verbinding met de server. Er is niets besteld, probeer het opnieuw.' : x.message;
    err.hidden = false; btn.disabled = false; btn.textContent = 'Bestellen en betalen';
  }
}

async function shop() {
  try { const r = await fetch('/api/config'); if (r.ok) config = await r.json(); } catch { /* statische voorvertoning */ }
  $('price').textContent = `€ ${((config?.price ?? 995) / 100).toFixed(2).replace('.', ',')}`;
  $('legal').hidden = !config;
  $('form').hidden = !config?.open; $('closed').hidden = !!config?.open;
  $('closed').textContent = config ? 'Bestellen kan nog niet. De planner werkt al wel, en je kunt je bandje gratis op papier printen.' : 'Dit is een voorvertoning. De planner werkt, bestellen staat hier uit.';
  if (!config) $('share-row').hidden = true; // delen en printen werken niet in een ingesloten voorvertoning
  if (config) $('race').min = config.minRace;
}

load(); build(); bind(); render(); shop();
