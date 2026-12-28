import * as E from "./engine.js";
import { GELS, RACES } from "./gels.js";
import * as opslag from "./opslag.js";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const zet = (id, html) => { $(id).innerHTML = html; };
const euro = (n) => n.toLocaleString("nl-NL", { style: "currency", currency: "EUR" });
const kommaKm = (n) => n.toLocaleString("nl-NL");
const datum = (iso, opt = { day: "numeric", month: "short" }) => new Date(iso + "T12:00:00").toLocaleDateString("nl-NL", opt);
const vandaag = () => { const d = new Date(); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, "0")).join("-"); };
const meervoud = (n) => (n === 1 ? "1 gel" : n + " gels");

const STANDAARD = {
  race: "cpc", datum: RACES[0].datum, km: 21.1, minuten: 120, ervaring: "soms", dag: 0, looptijd: 90,
  start: vandaag(), gekozen: GELS.filter((g) => !g.cafeine).map((g) => g.id), eigen: [], cafeine: false, cafgel: "maurten-caf",
};
let data = opslag.lees();
let inst = { ...STANDAARD, ...data.instellingen };
// Wie via een racepagina binnenkomt en nog niets heeft bewaard, start met die race.
const viaLink = RACES.find((r) => r.id === new URLSearchParams(location.search).get("race"));
if (viaLink && !data.instellingen && !data.logs.length) inst = { ...inst, race: viaLink.id, datum: viaLink.datum, km: viaLink.km, minuten: viaLink.km > 30 ? 255 : 120 };
let open = null; // week die in het scorevenster staat
let beeld;
// Wat is gewijzigd voordat de synchronisatie er was; dat wint van de oudere stand.
const vroeg = { instellingen: false, weken: new Set() };

const alleGels = () => [...GELS, ...inst.eigen];
const gelVan = (id) => alleGels().find((g) => g.id === id);

function zakje(gel) {
  return `<svg class="zak" viewBox="0 0 80 116" aria-hidden="true"><path d="M4 8l6-6 6 6 6-6 6 6 6-6 6 6 6-6 6 6 6-6 6 6 6-6 6 6v100l-6 6-6-6-6 6-6-6-6 6-6-6-6 6-6-6-6 6-6-6-6 6-6-6z" fill="${esc(gel.kleur)}" stroke="#3b0c2f" stroke-width="3" stroke-linejoin="round"/><path d="M4 20h72M4 98h72" stroke="#3b0c2f" stroke-width="2"/><path d="M76 25l-9 4 9 4" fill="none" stroke="#3b0c2f" stroke-width="3"/><text x="40" y="68" font-size="34">${gel.carbs}</text><text x="40" y="86" font-size="14">gram</text></svg>`;
}

function reken() {
  const minuten = inst.minuten;
  const doel = E.doelPerUur(minuten, inst.ervaring);
  const gekozen = inst.gekozen.map(gelVan).filter(Boolean);
  if (!gekozen.length) gekozen.push(GELS[0]);
  const rang = E.uitslag(data.logs, alleGels());
  const beste = E.winnaar(rang);
  const schema = doel.doel ? E.maakSchema({ start: inst.start, race: inst.datum, lopenOp: inst.dag, doel, gekozen, logs: data.logs, beste }) : [];
  const plan = E.raceplan({
    minuten, km: inst.km, perUur: E.raceHoeveelheid(schema, doel), gel: beste ?? gekozen[0],
    cafGel: inst.cafeine ? gelVan(inst.cafgel) : null,
  });
  return { doel, rang, beste, schema, plan, gekozen, koop: E.boodschappen({ schema, vandaag: vandaag(), looptijd: inst.looptijd, plan }) };
}

const raceNaam = () => RACES.find((r) => r.id === inst.race)?.naam ?? "Jouw race";

function teken() {
  beeld = reken();
  const { doel, rang, beste, schema, plan, koop } = beeld;
  const geen = !plan.momenten.length;

  $("plan-titel").textContent = geen ? `${raceNaam()}: geen gel nodig` : `${raceNaam()}, ${datum(inst.datum, { day: "numeric", month: "long" })}: ${meervoud(plan.momenten.length)} in ${E.klok(inst.minuten)}`;
  $("plan-uitleg").textContent = geen
    ? "Onder 1 uur en een kwartier heb je genoeg aan wat je vooraf eet. Kies een langere race om een plan te zien."
    : (beste ? `Gebouwd op ${beste.naam}, je beste gel tot nu toe.` : "Voorlopig plan met de eerste gel van je lijst. Na je eerste score rekent het met jouw uitslag.") + " Neem er een paar slokken water bij en stem de momenten af op de waterposten van je race.";
  zet("lijn", plan.momenten.map((m) => `<li>${zakje(m.gel)}<b>km ${kommaKm(m.km)}</b>${E.klok(m.minuut)}<br>${esc(m.gel.kort)}</li>`).join(""));
  $("lijn").hidden = $("kopieer").hidden = geen;
  zet("cijfers", geen ? "" : [["koolhydraten totaal", plan.carbs + " g"], ["per uur", plan.perUur + " g"], ["cafeïne", plan.cafeine + " mg"]].map(([t, d]) => `<div><dt>${t}</dt><dd>${d}</dd></div>`).join(""));
  $("cafeine").closest("label").hidden = geen;
  document.querySelector(".caf-keuze").hidden = geen || !inst.cafeine;

  const dezeWeek = E.weekVan(vandaag());
  const over = E.dagenTussen(vandaag(), inst.datum);
  $("schema-uitleg").textContent = geen ? "Voor deze afstand hoef je niet te oefenen."
    : over < 0 ? "Deze race is geweest. Kies bovenaan een nieuwe race."
    : !schema.length ? "Er is geen lange duurloop meer voor je race. Neem op racedag alleen wat je al kent."
    : `Van ${schema[0].perUur} naar ${schema.at(-1).perUur} gram per uur in ${schema.length} ${schema.length === 1 ? "duurloop" : "duurlopen"}. Slechte maag? Dan blijft de volgende week even hoog. In de laatste week voor de race probeer je niets nieuws.`;
  const volgende = schema.find((s) => !s.log && s.week >= dezeWeek);
  zet("schema", schema.map((s) => {
    const gel = s.log ? gelVan(s.log.gel) ?? s.gel : s.gel;
    const momenten = E.verdeel(inst.looptijd, s.perUur, s.gel.carbs);
    const straks = s.week > dezeWeek;
    const hoe = s.log
      ? `<b>Maag ${s.log.maag}, smaak ${s.log.smaak}</b><small>${esc(s.log.notitie || "Geen notitie")}</small>`
      : `${meervoud(momenten.length)}, op ${momenten.join(", ").replace(/, (\d+)$/, " en $1")} min<span class="balk"><i style="width:${(s.perUur / 90) * 100}%"></i></span><small>${s.perUur} g per uur</small>`;
    return `<li${s === volgende ? ' class="nu"' : ""}><span class="wan">${datum(s.datum, { weekday: "short", day: "numeric", month: "short" })}</span>${zakje(gel)}<span class="wat"><b>${esc(gel.naam)}</b>${s.generale ? `<small>${beste ? "Generale met je beste gel" : "Generale, straks met je beste gel"}</small>` : ""}</span><span class="hoe">${hoe}</span><span class="doen">${straks ? "" : `<button class="knop${s === volgende ? "" : " stil"}" data-week="${s.week}">${s.log ? "Pas score aan" : "Geef score"}</button>`}</span></li>`;
  }).join(""));

  $("uitslag-titel").textContent = beste ? `${beste.naam} staat bovenaan` : rang.length ? "Nog geen gel die je maag vertrouwt" : "Nog geen uitslag";
  $("uitslag-uitleg").textContent = rang.length ? "Je maag telt voor 70 procent mee, smaak voor 30. Een gel met gemiddeld minder dan een 3 voor je maag valt af." : "Geef na je eerste lange duurloop een score. Dan verschijnt hier welke gel het beste bij je past.";
  zet("rang", rang.map((r) => `<li${r.valtAf ? ' class="af"' : ""}>${zakje(r.gel)}<span><b>${esc(r.gel.naam)}</b><br>Maag ${kommaKm(+r.maag.toFixed(1))}, smaak ${kommaKm(+r.smaak.toFixed(1))}, ${r.keer} keer getest${r.valtAf ? ". Valt af." : r.gel.cafeine ? ". Alleen als laatste gel." : ""}</span><span class="g">${kommaKm(+r.score.toFixed(1))}</span></li>`).join(""));

  zet("lijst", koop.regels.map((r) => `<li><b>${r.aantal}×</b><span>${esc(r.gel.naam)}</span><span>${r.gel.prijs == null ? "prijs onbekend" : euro(r.gel.prijs * r.aantal)}</span></li>`).join(""));
  $("totaal").textContent = koop.regels.length ? `Samen ongeveer ${euro(koop.totaal)}${koop.zonderPrijs ? ", zonder de gels waarvan de prijs onbekend is" : ""}. Koop eerst losse gels en pas een doos als je uitslag vaststaat.` : "Je hebt niets nodig.";
  $("fout").hidden = true;
}

function vulKeuzes() {
  zet("keuze", alleGels().filter((g) => !g.cafeine).map((g) => `<div><label class="vink"><input type="checkbox" data-gel="${esc(g.id)}" ${inst.gekozen.includes(g.id) ? "checked" : ""}> <span>${esc(g.naam)}, ${g.carbs} g</span></label>${g.id.startsWith("eigen-") ? `<button type="button" class="weg" data-weg="${esc(g.id)}">Verwijder</button>` : ""}</div>`).join(""));
}

function vulOpzet() {
  zet("race", RACES.map((r) => `<option value="${r.id}">${r.naam}</option>`).join("") + '<option value="eigen">Andere race</option>');
  zet("cafgel", GELS.filter((g) => g.cafeine).map((g) => `<option value="${g.id}">${g.naam}</option>`).join(""));
  $("race").value = inst.race; $("datum").value = inst.datum; $("km").value = inst.km;
  $("uur").value = Math.floor(inst.minuten / 60); $("minuut").value = inst.minuten % 60;
  $("ervaring").value = inst.ervaring; $("dag").value = inst.dag; $("looptijd").value = inst.looptijd;
  $("cafeine").checked = inst.cafeine; $("cafgel").value = inst.cafgel;
  toonEigen();
  vulKeuzes();
}
const toonEigen = () => document.querySelectorAll(".eigen").forEach((e) => { e.hidden = $("race").value !== "eigen"; });

let klaar;
function meld(tekst) { $("melding").textContent = tekst; clearTimeout(klaar); klaar = setTimeout(() => { $("melding").textContent = ""; }, 3500); }

function bewaar() {
  vroeg.instellingen = true;
  data.instellingen = inst;
  opslag.bewaarInstellingen(data);
  teken();
}

$("opzet").addEventListener("submit", (e) => e.preventDefault());
$("opzet").addEventListener("change", (e) => {
  const bekend = RACES.find((r) => r.id === $("race").value);
  if (e.target.id === "race") {
    toonEigen();
    if (bekend) {
      $("datum").value = bekend.datum; $("km").value = bekend.km;
      if (bekend.km !== inst.km) { $("uur").value = bekend.km > 30 ? 4 : 2; $("minuut").value = bekend.km > 30 ? 15 : 0; }
    }
  }
  const km = +$("km").value, minuten = +$("uur").value * 60 + +$("minuut").value, tempo = minuten / km;
  const fout = !$("datum").value ? "Kies de datum van je race."
    : !Number.isInteger(minuten) || !(tempo >= 2.7 && tempo <= 12) ? `Controleer je doeltijd: ${E.klok(minuten || 0)} past niet bij ${kommaKm(km)} km.` : "";
  $("fout").textContent = fout; $("fout").hidden = !fout;
  if (fout) return;
  const nieuweRace = $("datum").value !== inst.datum;
  inst = { ...inst, race: $("race").value, datum: $("datum").value, km, minuten, ervaring: $("ervaring").value, dag: +$("dag").value, looptijd: +$("looptijd").value };
  if (nieuweRace && !data.logs.length) inst.start = vandaag();
  bewaar();
});

$("cafeine").addEventListener("change", (e) => { inst.cafeine = e.target.checked; bewaar(); });
$("cafgel").addEventListener("change", (e) => { inst.cafgel = e.target.value; bewaar(); });
$("keuze").addEventListener("change", (e) => {
  const id = e.target.dataset.gel;
  const over = e.target.checked ? [...inst.gekozen, id] : inst.gekozen.filter((g) => g !== id);
  if (!over.length) { e.target.checked = true; return meld("Houd minstens één gel over om te testen."); }
  inst.gekozen = over;
  bewaar();
});
$("keuze").addEventListener("click", (e) => {
  const id = e.target.dataset.weg;
  if (!id) return;
  if (data.logs.some((l) => l.gel === id)) return meld("Deze gel heeft een score. Wis eerst die score.");
  inst.eigen = inst.eigen.filter((g) => g.id !== id);
  inst.gekozen = inst.gekozen.filter((g) => g !== id);
  if (!inst.gekozen.length) inst.gekozen = [GELS[0].id];
  bewaar(); vulKeuzes();
});
$("nieuw").addEventListener("submit", (e) => {
  e.preventDefault();
  const naam = $("n-naam").value.trim();
  if (!naam) return meld("Geef de gel een naam.");
  const gel = { id: "eigen-" + Date.now(), naam, kort: naam.slice(0, 12), carbs: +$("n-carbs").value, cafeine: 0, prijs: $("n-prijs").value === "" ? null : +$("n-prijs").value, kleur: "#ffe98a" };
  inst.eigen = [...inst.eigen, gel];
  inst.gekozen = [...inst.gekozen, gel.id];
  e.target.reset(); bewaar(); vulKeuzes(); meld(naam + " toegevoegd");
});

$("kopieer").addEventListener("click", async () => {
  const regels = beeld.plan.momenten.map((m) => `km ${kommaKm(m.km)} (${E.klok(m.minuut)}): ${m.gel.naam}`);
  try {
    await navigator.clipboard.writeText([`${raceNaam()}, ${datum(inst.datum)}, doel ${E.klok(inst.minuten)}`, ...regels, `Totaal ${beeld.plan.carbs} g koolhydraten`].join("\n"));
    meld("Raceplan gekopieerd");
  } catch { meld("Kopiëren lukte niet. Maak een schermafbeelding."); }
});

const cijfers = (naam) => [1, 2, 3, 4, 5].map((n) => `<label><input type="radio" name="${naam}" id="${naam}-${n}" value="${n}" aria-label="${n} van 5"><span>${n}</span></label>`).join("");
zet("s-maag", cijfers("maag")); zet("s-smaak", cijfers("smaak"));

function openScore(week, concept) {
  const s = beeld.schema.find((x) => x.week === week);
  if (!s) return;
  open = week;
  const v = concept ?? s.log ?? { gel: s.gel.id };
  $("score-titel").textContent = "Duurloop van " + datum(s.datum, { day: "numeric", month: "long" });
  zet("s-gel", alleGels().map((g) => `<option value="${esc(g.id)}">${esc(g.naam)}</option>`).join(""));
  $("s-gel").value = v.gel;
  $("score-form").querySelectorAll("[type=radio]").forEach((r) => { r.checked = +r.value === v[r.name]; });
  $("s-notitie").value = v.notitie ?? "";
  $("s-wis").hidden = !s.log; $("s-fout").hidden = true;
  $("score").showModal();
}
const concept = () => {
  const f = new FormData($("score-form"));
  return { week: open, gel: $("s-gel").value, maag: +f.get("maag"), smaak: +f.get("smaak"), notitie: $("s-notitie").value.trim() };
};
async function legVast(logs, tekst) {
  const week = open;
  data = { instellingen: inst, logs };
  $("score").close();
  vroeg.weken.add(week);
  teken();
  meld((await opslag.bewaarLog(data, week)) ? tekst : "Bewaren lukte niet. Deze score verdwijnt als je de pagina sluit.");
}
$("schema").addEventListener("click", (e) => e.target.dataset.week && openScore(e.target.dataset.week));
$("score-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const log = concept();
  if (!log.maag || !log.smaak) { $("s-fout").textContent = "Geef je maag en de smaak allebei een cijfer."; $("s-fout").hidden = false; return; }
  legVast([...data.logs.filter((l) => l.week !== open), log], "Score bewaard");
});
$("s-wis").addEventListener("click", () => legVast(data.logs.filter((l) => l.week !== open), "Score gewist"));
$("s-dicht").addEventListener("click", () => $("score").close());
$("score").addEventListener("close", () => { open = null; });

vulOpzet();
teken();
$("opslag").textContent = "Je scores staan alleen in deze browser.";

const hot = globalThis.claude?.hot;
hot?.snapshot?.(() => (open ? { week: open, concept: concept() } : {}));
const herstel = (d) => d?.week && openScore(d.week, d.concept);
if (hot?.ready) hot.ready(herstel); else herstel(hot?.data);

opslag.verbind().then((wolk) => {
  if (!wolk) return;
  $("opslag").textContent = "Je scores staan in je eigen, afgeschermde opslag en zijn op al je apparaten hetzelfde.";
  const lokaal = data;
  const nieuw = !wolk.instellingen && !wolk.logs.length;
  const eigenWeek = (l) => nieuw || vroeg.weken.has(l.week);
  if (!nieuw && !vroeg.instellingen) inst = { ...STANDAARD, ...wolk.instellingen };
  data = { instellingen: inst, logs: [...wolk.logs.filter((l) => !eigenWeek(l)), ...lokaal.logs.filter(eigenWeek)] };
  if (vroeg.instellingen || (nieuw && lokaal.instellingen)) opslag.bewaarInstellingen(data);
  for (const week of new Set([...vroeg.weken, ...(nieuw ? lokaal.logs.map((l) => l.week) : [])])) opslag.bewaarLog(data, week);
  if (!open) vulOpzet();
  teken();
});
