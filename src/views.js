import { UNITS, money, unitFor } from '../public/pricing.js';
import { TRADES } from './trades.js';
import { BASE_URL, PRICE_EX, PRICE_VAT, PRICE_INC, VAT_PCT, SELLER, CONTACT, TRIAL_DAYS } from './config.js';

class Safe { constructor(s) { this.s = s; } toString() { return this.s; } }
export const raw = (s) => new Safe(String(s));
const esc = (v) => v instanceof Safe ? v.s : Array.isArray(v) ? v.map(esc).join('') : v === false || v == null ? '' :
  String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const html = (s, ...v) => new Safe(s.reduce((a, p, i) => a + p + (i < v.length ? esc(v[i]) : ''), ''));
const date = (t) => new Date(t).toLocaleDateString('nl-NL', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Amsterdam' });
const plain = (c) => (c / 100).toFixed(2).replace('.', ',');

const doc = (title, body, { desc = '', index = false, head = '' } = {}) => '<!doctype html>' + html`<html lang="nl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>
${desc && html`<meta name="description" content="${desc}">`}${!index && raw('<meta name="robots" content="noindex">')}
<link rel="icon" href="/icon.svg" type="image/svg+xml"><link rel="stylesheet" href="/style.css">${head}</head>${body}</html>`;

const footer = html`<footer class="foot"><div class="wrap"><span>Klusprijsje</span><nav aria-label="Voettekst"><a href="/voorwaarden">Voorwaarden</a><a href="/privacy">Privacy</a>${CONTACT && html`<a href="mailto:${CONTACT}">Contact</a>`}</nav></div></footer>`;
const logo = html`<a class="logo" href="/">klus<b>prijsje</b></a>`;
export const page = (title, content, opts = {}) => doc(`${title} | Klusprijsje`, html`<body><header class="top"><div class="wrap">${logo}<nav aria-label="Hoofdmenu"><a href="/inloggen">Inloggen</a><a class="btn small" href="/aanmelden">Gratis proberen</a></nav></div></header><main>${content}</main>${footer}</body>`, opts);

const NAV = [['/aanvragen', 'Aanvragen'], ['/prijzen', 'Prijzen'], ['/plaatsen', 'Op je website'], ['/gegevens', 'Gegevens'], ['/abonnement', 'Abonnement']];
export const appPage = (c, path, title, content, flash) => doc(`${title} | Klusprijsje`, html`<body class="app"><header class="top"><div class="wrap">${logo}<form method="post" action="/uitloggen"><button class="link">Uitloggen</button></form></div>
<nav class="tabs" aria-label="Menu"><div class="wrap">${NAV.map(([h, t]) => html`<a href="${h}"${h === path && raw(' aria-current="page"')}>${t}</a>`)}</div></nav></header>
<main class="wrap">${flash && html`<p class="flash ${flash.type}" role="${flash.type === 'fout' ? 'alert' : 'status'}">${flash.text}</p>`}<h1>${title}</h1>${content}</main><script type="module" src="/app.js"></script></body>`);

export const landing = () => page('Directe richtprijs op je eigen website', html`
<section class="hero"><div class="wrap hero-grid"><div><h1>Laat klanten zelf hun klus&shy;prijs uitrekenen.</h1>
<p class="lead">Een prijsrekenaar voor de website van schilders, hoveniers en glazenwassers. De klant ziet meteen een richtprijs. Jij krijgt een aanvraag met de klus, het aantal meters en een telefoonnummer.</p>
<p><a class="btn" href="/aanmelden">Probeer ${TRIAL_DAYS} dagen gratis</a></p><p class="fine">Je hebt geen betaalgegevens nodig om te beginnen.</p></div>
<div><p class="try">Probeer hem hier, dit is de echte rekenaar</p><script src="/embed.js" data-bedrijf="demo" async></script></div></div></section>
<section class="wrap band"><h2>Minder ritten voor klussen die niet doorgaan</h2><div class="cols">
<div><h3>Je werkt met je eigen tarieven</h3><p>Je begint met een lijst klussen voor jouw vak en past de prijzen aan. Ook toeslagen, voorrijkosten en een minimumbedrag tellen mee.</p></div>
<div><h3>De klant ziet een bandbreedte</h3><p>De rekenaar toont een richtprijs van en tot, en zegt erbij dat het geen offerte is. De definitieve prijs bepaal jij.</p></div>
<div><h3>De aanvraag is alleen voor jou</h3><p>Hij komt van je eigen website en gaat niet naar andere bedrijven. Je betaalt niets per aanvraag.</p></div></div></section>
<section class="blue"><div class="wrap split"><div><h2>In drie stappen op je website</h2></div><ol class="steps"><li><b>Kies je vak.</b> De klussen staan dan al klaar.</li><li><b>Loop je prijzen na.</b> De rekenaar gaat pas aan als jij ze hebt opgeslagen.</li><li><b>Plak één regel code.</b> Dat werkt op elke website waar je zelf HTML kunt toevoegen. Heb je geen website, dan deel je de link.</li></ol></div></section>
<section class="wrap band price" id="prijs"><div><h2>Eén abonnement, alles erin</h2><p class="big">${money(PRICE_EX)} <small>per maand, exclusief btw</small></p><a class="btn" href="/aanmelden">Probeer ${TRIAL_DAYS} dagen gratis</a></div>
<ul class="ticks"><li>Onbeperkt aantal aanvragen</li><li>Rekenaar in je eigen kleur</li><li>Nieuwe aanvragen in je mail en in je overzicht</li><li>Aanvragen downloaden voor Excel</li><li>Maandelijks opzegbaar</li></ul></section>
<section class="wrap band faq"><h2>Veelgestelde vragen</h2>
<details><summary>Zit ik vast aan de prijs die de klant ziet?</summary><p>De rekenaar noemt het bedrag een richtprijs en meldt dat er een offerte op maat volgt. Jij stelt zelf in hoe breed de marge is.</p></details>
<details><summary>Mijn concurrent kan dan toch mijn prijzen zien?</summary><p>Je kunt instellen dat de prijs pas verschijnt nadat iemand contactgegevens heeft ingevuld.</p></details>
<details><summary>Wat gebeurt er na de proefperiode?</summary><p>Zonder abonnement toont de rekenaar geen prijzen meer, alleen je naam en telefoonnummer. Er wordt niets automatisch afgeschreven. Je instellingen en aanvragen blijven staan.</p></details></section>`,
{ index: true, desc: 'Prijsrekenaar voor de website van schilders, hoveniers en glazenwassers. Klanten zien direct een richtprijs, jij krijgt de aanvraag.', head: html`<link rel="canonical" href="${BASE_URL}/">` });

const err = (m) => m && html`<p class="flash fout" role="alert">${m}</p>`;
const card = (title, body) => page(title, html`<div class="wrap narrow"><h1>${title}</h1>${body}</div>`);
export const signup = (m, v = {}) => card('Account maken', html`${err(m)}<form method="post" class="stack">
<label>Bedrijfsnaam<input name="name" required maxlength="80" autocomplete="organization" value="${v.name}"></label>
<label>Vak<select name="trade">${Object.entries(TRADES).map(([k, t]) => html`<option value="${k}"${v.trade === k && raw(' selected')}>${t.label}</option>`)}</select></label>
<label>E-mailadres<input name="email" type="email" required maxlength="200" autocomplete="email" value="${v.email}"><small>Hier komen je aanvragen binnen.</small></label>
<label>Wachtwoord<input name="password" type="password" required minlength="10" maxlength="200" autocomplete="new-password"><small>Minimaal 10 tekens.</small></label>
<button class="btn">Account maken</button><p class="fine">Je gaat akkoord met de <a href="/voorwaarden">voorwaarden</a>. Al een account? <a href="/inloggen">Inloggen</a></p></form>`);
export const loginPage = (m, v = {}) => card('Inloggen', html`${err(m)}<form method="post" class="stack"><label>E-mailadres<input name="email" type="email" required autocomplete="email" value="${v.email}"></label>
<label>Wachtwoord<input name="password" type="password" required maxlength="200" autocomplete="current-password"></label><button class="btn">Inloggen</button><p class="fine"><a href="/wachtwoord-vergeten">Wachtwoord vergeten</a></p></form>`);
export const forgot = (sent) => card('Wachtwoord vergeten', sent ? html`<p>Als dit adres bij ons bekend is, krijg je een mail met een link. De link werkt één uur.</p>` :
  html`<form method="post" class="stack"><label>E-mailadres<input name="email" type="email" required autocomplete="email"></label><button class="btn">Stuur een link</button></form>`);
export const resetPage = (token, m) => card('Nieuw wachtwoord', html`${err(m)}<form method="post" class="stack"><input type="hidden" name="token" value="${token}"><label>Nieuw wachtwoord<input name="password" type="password" required minlength="10" maxlength="200" autocomplete="new-password"><small>Minimaal 10 tekens.</small></label><button class="btn">Wachtwoord opslaan</button></form>`);
export const message = (title, text) => card(title, html`<p>${text}</p><p><a href="/">Naar de startpagina</a></p>`);

const STATUS = { nieuw: 'Nieuw', gebeld: 'Gebeld', gewonnen: 'Gewonnen', verloren: 'Verloren' };
export const STATUSES = Object.keys(STATUS);
const qty = (n) => n.toLocaleString('nl-NL');
export const leadsPage = (leads, stats, c) => html`
<dl class="stats"><div><dt>Rekenaar geopend, 30 dagen</dt><dd>${qty(stats.views)}</dd></div><div><dt>Aanvragen, 30 dagen</dt><dd>${qty(stats.leads)}</dd></div><div><dt>Waarde gewonnen klussen, totaal</dt><dd>${money(stats.won)}</dd></div></dl>
${leads.length ? html`<p class="right"><a href="/aanvragen.csv">Download voor Excel</a></p><ul class="leads">${leads.map((l) => { const q = JSON.parse(l.quote); return html`<li class="lead-card" id="a${l.id}"><div class="lead-head"><div><h2>${l.name}</h2><p class="fine">${date(l.created_at)}, ${l.postcode}</p></div><p class="amount">${money(l.low)} tot ${money(l.high)}</p></div>
<ul class="lines">${q.lines.map((x) => html`<li>${x.name}<span>${x.qty ? `${qty(x.qty)} ${unitFor(x.unit, x.qty)}` : x.pct != null ? `+${x.pct}%` : money(x.amount)}</span></li>`)}</ul>
${l.note && html`<blockquote>${l.note}</blockquote>`}<div class="actions"><a class="btn small" href="tel:${l.phone.replace(/[^+\d]/g, '')}">Bel ${l.phone}</a><a href="mailto:${l.email}">${l.email}</a>
<form method="post" action="/aanvragen/status"><input type="hidden" name="id" value="${l.id}"><label>Status<select name="status" data-autosubmit>${STATUSES.map((s) => html`<option value="${s}"${s === l.status && raw(' selected')}>${STATUS[s]}</option>`)}</select></label><noscript><button>Opslaan</button></noscript></form>
<form method="post" action="/aanvragen/verwijderen" data-confirm="Deze aanvraag definitief verwijderen?"><input type="hidden" name="id" value="${l.id}"><button class="link danger">Verwijderen</button></form></div></li>`; })}</ul>`
: html`<div class="empty"><h2>Nog geen aanvragen</h2><p>${c.published ? html`Je rekenaar staat aan. Zet hem op je website of deel de link.</p><p><a class="btn" href="/plaatsen">Rekenaar plaatsen</a>` : html`Loop eerst je prijzen na. Daarna kan je rekenaar aan.</p><p><a class="btn" href="/prijzen">Prijzen nalopen</a>`}</p></div>`}`;

const unitSelect = (u) => html`<select name="s_unit" aria-label="Eenheid">${Object.entries(UNITS).map(([k, t]) => html`<option value="${k}"${k === u && raw(' selected')}>per ${k === 'stuk' ? 'stuk' : t}</option>`)}</select>`;
const row = (s = {}) => html`<div class="row"><input type="hidden" name="s_id" value="${s.id}"><input name="s_name" aria-label="Klus" maxlength="80" value="${s.name}"><span class="euro"><input name="s_price" aria-label="Prijs in euro" inputmode="decimal" value="${s.price != null && plain(s.price)}"></span>${unitSelect(s.unit)}<button type="button" class="link danger" data-remove>Verwijder</button></div>`;
const orow = (o = {}) => html`<div class="row opt"><input type="hidden" name="o_id" value="${o.id}"><input name="o_name" aria-label="Toeslag" maxlength="80" value="${o.name}"><span class="pct"><input name="o_pct" aria-label="Toeslag in procenten" type="number" min="0" max="200" value="${o.pct}"></span><button type="button" class="link danger" data-remove>Verwijder</button></div>`;
export const pricesPage = (c, cfg) => html`${!c.published && html`<p class="flash let">Dit zijn voorbeeldprijzen. Vul je eigen tarieven in en sla op. Daarna gaat je rekenaar aan.</p>`}
<form method="post" class="prices"><fieldset><legend>Klussen</legend><p class="fine">Vul prijzen in inclusief btw, zoals je klant ze ziet.</p><div data-rows>${cfg.services.map(row)}</div><template>${row()}</template><button type="button" class="btn ghost small" data-add>Klus toevoegen</button></fieldset>
<fieldset><legend>Toeslagen</legend><p class="fine">De klant kan deze aanvinken. Het percentage komt boven op de prijs van het werk.</p><div data-rows>${cfg.options.map(orow)}</div><template>${orow()}</template><button type="button" class="btn ghost small" data-add>Toeslag toevoegen</button></fieldset>
<fieldset class="grid3"><legend>Rekenregels</legend><label>Voorrijden en opstarten<span class="euro"><input name="callout" inputmode="decimal" value="${plain(cfg.callout)}"></span></label><label>Minimumbedrag<span class="euro"><input name="minimum" inputmode="decimal" value="${plain(cfg.minimum)}"></span></label><label>Marge naar boven en beneden<span class="pct"><input name="spread" type="number" min="0" max="50" value="${cfg.spread}"></span></label></fieldset>
<fieldset><legend>Wanneer ziet de klant de prijs?</legend><label class="check"><input type="radio" name="priceMode" value="direct"${cfg.priceMode === 'direct' && raw(' checked')}> Meteen tijdens het invullen</label><label class="check"><input type="radio" name="priceMode" value="after"${cfg.priceMode === 'after' && raw(' checked')}> Pas na het invullen van contactgegevens</label></fieldset>
<button class="btn">${c.published ? 'Prijzen opslaan' : 'Opslaan en rekenaar aanzetten'}</button></form>`;

export const placePage = (c) => c.published ? html`<h2>Plak deze regel op je website</h2><p>Zet hem in een HTML-blok op de pagina waar de rekenaar moet komen.</p>
<div class="code"><code id="code">${`<script src="${BASE_URL}/embed.js" data-bedrijf="${c.slug}" async></script>`}</code><button class="btn small" data-copy="code">Kopieer code</button></div>
<h2>Of deel de link</h2><p>Handig voor WhatsApp, je Google-bedrijfsprofiel of als je geen website hebt.</p><div class="code"><code id="link">${BASE_URL}/w/${c.slug}</code><button class="btn small" data-copy="link">Kopieer link</button></div>
<h2>Voorbeeld</h2><div class="preview"><script src="/embed.js" data-bedrijf="${c.slug}" data-voorbeeld="1" async></script></div>` : html`<div class="empty"><p>Sla eerst je prijzen op. Daarna krijg je hier de code.</p><p><a class="btn" href="/prijzen">Prijzen nalopen</a></p></div>`;

export const settingsPage = (c) => html`<form method="post" class="stack narrow-form"><label>Bedrijfsnaam<input name="name" required maxlength="80" value="${c.name}"></label><label>Telefoonnummer<input name="phone" type="tel" maxlength="20" value="${c.phone}"><small>Klanten zien dit in de rekenaar.</small></label><label>Kleur van de rekenaar<input name="color" type="color" value="${c.color}"></label><button class="btn">Gegevens opslaan</button></form>
<section class="danger-zone"><h2>Account verwijderen</h2><p>Je instellingen en alle aanvragen worden gewist. ${c.mollie_subscription ? 'Zeg eerst je abonnement op.' : ''} Facturen bewaren we zolang de wet dat vraagt.</p><form method="post" action="/account-verwijderen" class="stack narrow-form"><label>Wachtwoord ter bevestiging<input name="password" type="password" required autocomplete="current-password"></label><button class="btn ghost danger">Account verwijderen</button></form></section>`;

export const billingPage = (c, active, payments, ready) => { const now = Date.now(); return html`<div class="plan"><p class="big">${money(PRICE_EX)} <small>per maand, exclusief btw</small></p><p class="fine">${money(PRICE_INC, 2)} inclusief ${VAT_PCT}% btw.</p>
${c.mollie_subscription ? html`<p>Je abonnement loopt. De huidige periode is betaald tot ${date(c.paid_until)}.</p><form method="post" action="/abonnement/opzeggen" data-confirm="Abonnement opzeggen? Je rekenaar blijft werken tot het einde van de betaalde periode."><button class="btn ghost">Abonnement opzeggen</button></form>`
: html`<p>${c.paid_until > now ? `Je abonnement is opgezegd. Je rekenaar werkt nog tot ${date(c.paid_until)}.` : active ? `Je proefperiode loopt tot ${date(c.trial_ends)}. Als je nu een abonnement neemt, houd je de resterende dagen.` : 'Je proefperiode is voorbij. Je rekenaar toont nu alleen je naam en telefoonnummer.'}</p>
${ready ? html`<form method="post" action="/abonnement/starten"><button class="btn">Abonnement nemen</button></form><p class="fine">Je betaalt de eerste maand nu. Met die betaling machtig je ons voor een maandelijkse incasso. Je kunt elke maand opzeggen.</p>` : html`<p class="flash let">Betalen is nog niet ingesteld.</p>`}`}</div>
${payments.length > 0 && html`<h2>Facturen</h2><ul class="lines invoices">${payments.map((p) => html`<li><a href="/factuur/${p.invoice}">Factuur ${p.invoice}</a><span>${date(p.paid_at)}, ${money(p.amount, 2)}</span></li>`)}</ul>`}`; };

export const invoicePage = (p) => { const vat = Math.round((p.amount * VAT_PCT) / (100 + VAT_PCT)); return doc(`Factuur ${p.invoice}`, html`<body class="invoice"><main class="wrap"><h1>Factuur ${p.invoice}</h1><div class="cols two"><p class="pre"><b>Van</b>
${SELLER || 'Bedrijfsgegevens nog niet ingesteld'}</p><p class="pre"><b>Aan</b>
${p.bill_to}</p></div><p>Factuurdatum: ${date(p.paid_at)}<br>Betaald via Mollie, kenmerk ${p.mollie_id}</p><ul class="lines"><li>Klusprijsje, abonnement voor 1 maand<span>${money(p.amount - vat, 2)}</span></li><li>Btw ${VAT_PCT}%<span>${money(vat, 2)}</span></li><li><b>Totaal</b><span><b>${money(p.amount, 2)}</b></span></li></ul></main></body>`); };

export const widget = (data, nonce) => doc(`Richtprijs van ${data.name}`, html`<body class="widget"><main id="w"><noscript>Zet JavaScript aan om je richtprijs te berekenen.</noscript></main><script type="application/json" id="data">${raw(JSON.stringify(data).replace(/</g, '\\u003c'))}</script><script type="module" src="/widget.js"></script></body>`,
  { head: raw(`<style nonce="${nonce}">:root{--merk:${data.color};--opmerk:${data.onColor}}</style>`) });

export const privacy = () => card('Privacy', html`<p>Klusprijsje levert een prijsrekenaar aan vakbedrijven. ${SELLER && html`<span class="pre">${SELLER}</span>`}</p>
<h2>Als je een richtprijs aanvraagt</h2><p>We slaan je naam, e-mailadres, telefoonnummer, postcode, toelichting en gekozen klussen op. Die gegevens zijn bedoeld voor het vakbedrijf waar je de aanvraag doet. Dat bedrijf is verantwoordelijk voor het gebruik ervan. Wij verwerken ze in opdracht van dat bedrijf en geven ze niet aan andere vakbedrijven.</p><p>Aanvragen worden na 24 maanden verwijderd, of eerder als het vakbedrijf ze wist.</p>
<h2>Als je een account hebt</h2><p>We gebruiken je accountgegevens om de dienst te leveren, je aanvragen te mailen en te factureren. Mollie verwerkt de betalingen en Resend verstuurt de e-mail. Facturen bewaren we zeven jaar.</p>
<h2>Cookies</h2><p>We plaatsen één cookie, om je ingelogd te houden. De rekenaar plaatst geen cookies en volgt bezoekers niet. We tellen alleen hoe vaak hij wordt geopend.</p><h2>Je rechten</h2><p>Je kunt je gegevens opvragen, laten aanpassen of laten verwijderen. ${CONTACT && html`Mail naar <a href="mailto:${CONTACT}">${CONTACT}</a>.`} Je kunt ook een klacht indienen bij de Autoriteit Persoonsgegevens.</p>`);
export const terms = () => card('Voorwaarden', html`<h2>De dienst</h2><p>Klusprijsje toont op je website een richtprijs op basis van tarieven die je zelf invult. Je bent zelf verantwoordelijk voor die tarieven en voor de offertes die je uitbrengt.</p>
<h2>Proefperiode en abonnement</h2><p>Je probeert de dienst ${TRIAL_DAYS} dagen gratis. De proefperiode stopt vanzelf. Een abonnement kost ${money(PRICE_EX)} per maand exclusief btw en wordt maandelijks vooraf geïncasseerd. Je kunt op elk moment opzeggen in je account. De rekenaar werkt dan tot het einde van de betaalde periode.</p>
<h2>Gegevens van je klanten</h2><p>Voor de aanvragen van je klanten ben jij de verwerkingsverantwoordelijke en zijn wij de verwerker. We gebruiken deze gegevens alleen om ze aan jou te leveren, beveiligen ze, melden je een datalek zonder onnodige vertraging en wissen ze als je je account verwijdert. Mollie, Resend en onze hostingpartij werken als subverwerker of zelfstandige dienstverlener.</p>
<h2>Aansprakelijkheid</h2><p>We doen ons best om de dienst bereikbaar te houden, maar garanderen niet dat hij altijd werkt. Onze aansprakelijkheid is beperkt tot het bedrag dat je in de laatste twaalf maanden hebt betaald, behalve bij opzet of grove schuld.</p><p>Op deze voorwaarden is Nederlands recht van toepassing.</p>`);
