import { calculate, cleanQty, money, UNITS, unitFor } from './pricing.js';

const d = JSON.parse(document.getElementById('data').textContent);
const root = document.getElementById('w');
const items = {}, options = new Set();
const showPrice = d.config?.priceMode === 'direct';

function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') n.className = v; else if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else if (v === true) n.setAttribute(k, ''); else if (v !== false && v != null) n.setAttribute(k, v);
  }
  n.append(...kids.flat().filter((x) => x != null && x !== false));
  return n;
}
const range = (q) => `${money(q.low)} tot ${money(q.high)}`;
const detail = (l) => l.qty ? `${l.qty.toLocaleString('nl-NL')} ${unitFor(l.unit, l.qty)}` : l.pct != null ? `+${l.pct}%` : '';
const slipLines = (q) => el('ul', { class: 'lines' }, q.lines.map((l) => el('li', {}, el('span', { class: 'what' }, l.name, detail(l) && el('small', {}, detail(l))), el('span', {}, money(l.amount)))));

if (d.off) {
  root.append(el('div', { class: 'w-off' }, el('h1', {}, d.name), el('p', {}, 'De online richtprijs is nu niet beschikbaar.'), d.phone && el('p', {}, el('a', { class: 'btn', href: `tel:${d.phone.replace(/[^+\d]/g, '')}` }, `Bel ${d.phone}`))));
} else build();

function build() {
  const slip = el('div', { class: 'slip-body' });
  const sum = el('p', { class: 'slip-sum', 'aria-live': 'polite' });
  const next = el('button', { class: 'btn', type: 'button', onclick: () => step(2) }, showPrice ? 'Vraag een offerte aan' : 'Bekijk mijn richtprijs');

  const field = (s) => {
    const id = `q-${s.id}`;
    const input = el('input', { id, inputmode: 'decimal', autocomplete: 'off', placeholder: '0', oninput: () => set(input.value) });
    const set = (v) => { items[s.id] = cleanQty(v); update(); };
    const bump = (by) => { input.value = String(Math.max(0, cleanQty(input.value) + by)).replace('.', ','); if (input.value === '0') input.value = ''; set(input.value); };
    const by = s.unit === 'm2' || s.unit === 'm1' ? 5 : 1;
    return el('div', { class: 'job' }, el('label', { for: id }, s.name), el('div', { class: 'qty' },
      el('button', { type: 'button', 'aria-label': `${s.name}: ${by} minder`, onclick: () => bump(-by) }, '−'), input,
      el('button', { type: 'button', 'aria-label': `${s.name}: ${by} meer`, onclick: () => bump(by) }, '+'), el('span', { class: 'unit' }, UNITS[s.unit])));
  };
  const jobs = el('section', { class: 'w-jobs' }, el('h1', { tabindex: '-1' }, 'Wat moet er gebeuren?'), d.config.services.map(field),
    d.config.options.length > 0 && el('fieldset', {}, el('legend', {}, 'Kruis aan wat van toepassing is'), d.config.options.map((o) => {
      const cb = el('input', { type: 'checkbox', onchange: () => { cb.checked ? options.add(o.id) : options.delete(o.id); update(); } });
      return el('label', { class: 'check' }, cb, ' ', o.name);
    })));

  const error = el('p', { class: 'flash fout', role: 'alert', hidden: true });
  const submit = el('button', { class: 'btn' }, showPrice ? 'Verstuur aanvraag' : 'Toon mijn richtprijs');
  const inp = (label, props) => el('label', {}, label, el('input', { required: true, ...props }));
  const form = el('form', { class: 'stack', novalidate: true, onsubmit: send },
    inp('Naam', { name: 'name', autocomplete: 'name', maxlength: 80 }), inp('Telefoonnummer', { name: 'phone', type: 'tel', autocomplete: 'tel', maxlength: 20 }),
    inp('E-mailadres', { name: 'email', type: 'email', autocomplete: 'email', maxlength: 200 }), inp('Postcode', { name: 'postcode', autocomplete: 'postal-code', maxlength: 7 }),
    el('label', {}, 'Toelichting (mag leeg blijven)', el('textarea', { name: 'note', rows: 3, maxlength: 1000 })),
    el('div', { class: 'hp', 'aria-hidden': 'true' }, el('label', {}, 'Laat dit leeg', el('input', { name: 'website', tabindex: '-1', autocomplete: 'off' }))),
    error, submit, el('p', { class: 'fine' }, `Je gegevens gaan alleen naar ${d.name}. `, el('a', { href: '/privacy', target: '_blank', rel: 'noopener' }, 'Privacy')));
  const contact = el('section', { class: 'w-contact', hidden: true }, el('button', { type: 'button', class: 'link', onclick: () => step(1) }, 'Terug naar de klussen'), el('h1', { tabindex: '-1' }, 'Waar kunnen we je bereiken?'), form);

  const bon = el('aside', { class: 'slip', 'aria-label': 'Jouw richtprijs' }, el('p', { class: 'slip-name' }, d.name), slip, sum, next);
  root.append(el('div', { class: 'w-grid' }, el('div', {}, jobs, contact), bon));
  update();

  const sel = () => ({ items, options: [...options] });
  function update() {
    const picked = d.config.services.filter((s) => items[s.id]);
    next.disabled = !picked.length;
    if (!picked.length) { slip.replaceChildren(el('p', { class: 'slip-empty' }, 'Vul bij een klus een aantal in. De klus verschijnt dan op deze bon.')); sum.replaceChildren(); return; }
    if (showPrice) {
      const q = calculate(d.config, sel());
      slip.replaceChildren(slipLines(q));
      sum.replaceChildren(el('small', {}, 'Richtprijs inclusief btw'), el('strong', {}, range(q)), el('small', {}, 'Je krijgt nog een offerte op maat.'));
    } else {
      slip.replaceChildren(el('ul', { class: 'lines' }, picked.map((s) => el('li', {}, s.name, el('span', {}, detail({ qty: items[s.id], unit: s.unit }))))));
    }
  }
  function step(n) {
    jobs.hidden = n !== 1; contact.hidden = n !== 2; next.hidden = n === 2;
    (n === 1 ? jobs : contact).querySelector('h1').focus();
  }
  async function send(e) {
    e.preventDefault();
    error.hidden = true; submit.disabled = true;
    let msg = 'Er is geen verbinding. Controleer je internet en probeer het opnieuw.';
    try {
      const r = await fetch('/api/aanvraag', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...Object.fromEntries(new FormData(form)), slug: d.slug, selection: sel() }) });
      const out = await r.json();
      if (r.ok) return done(out);
      msg = out.error;
    } catch { /* melding staat al klaar */ }
    error.textContent = msg; error.hidden = false; submit.disabled = false;
  }
  function done(out) {
    const h = el('h1', { tabindex: '-1' }, out.demo ? 'Zo ziet je klant het' : 'Je aanvraag is verstuurd');
    root.replaceChildren(el('div', { class: 'w-done' }, h, el('p', {}, out.demo ? 'Dit was een voorbeeld. Er is niets opgeslagen of verstuurd.' : `${d.name} neemt contact met je op.`),
      el('div', { class: 'slip' }, el('p', { class: 'slip-name' }, d.name), slipLines(out.quote), el('p', { class: 'slip-sum' }, el('small', {}, 'Richtprijs inclusief btw'), el('strong', {}, range(out.quote)), el('small', {}, 'Je krijgt nog een offerte op maat.')))));
    h.focus();
  }
}

if (window.parent !== window) new ResizeObserver(() => window.parent.postMessage({ klusprijsje: Math.ceil(root.getBoundingClientRect().height) }, '*')).observe(root);
