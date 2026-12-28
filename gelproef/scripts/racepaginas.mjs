// Maakt per race een vindbare pagina. Alle getallen komen uit de rekenkern, dus nooit met de hand aanpassen.
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { GELS, RACES } from "../app/gels.js";
import { doelPerUur, raceplan, klok } from "../app/engine.js";

const TIJDEN = { cpc: [90, 105, 120, 135, 150], rotterdam: [180, 210, 240, 270, 300] };
const gel = GELS[0];
const nl = (n) => n.toLocaleString("nl-NL");
const plan = (r, minuten, ervaring) => raceplan({ minuten, km: r.km, perUur: doelPerUur(minuten, ervaring).doel, gel });

export const bestand = (r) => `gels-${r.id === "cpc" ? "cpc-loop" : "marathon-rotterdam"}.html`;

export function pagina(r) {
  const datum = new Date(r.datum + "T12:00:00Z").toLocaleDateString("nl-NL", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  const tijden = TIJDEN[r.id];
  const midden = tijden[2];
  const m = plan(r, midden, "soms");
  const afstand = r.km > 30 ? "marathon" : "halve marathon";
  const rijen = tijden.map((t) => `<tr><th scope="row">${klok(t)}</th>${["nooit", "soms", "vaak"].map((e) => `<td>${plan(r, t, e).momenten.length}</td>`).join("")}</tr>`).join("\n");
  const band = doelPerUur(midden, "soms");
  return `<!DOCTYPE html>
<html lang="nl">
<head>
<meta charset="utf-8">
<title>Hoeveel gels voor de ${r.naam}? | Gelproef</title>
<meta name="description" content="Voor ${klok(midden)} op de ${r.naam} werk je toe naar ongeveer ${m.momenten.length} gels. Bekijk het aantal per doeltijd en wanneer je ze neemt.">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Anybody:wdth,wght@75..125,500..900&family=Figtree:wght@400;600;700&display=swap">
<link rel="stylesheet" href="style.css">
</head>
<body>
<header class="top"><div class="in">
<nav aria-label="Hoofdmenu"><b class="merk">Gelproef</b><a href="./?race=${r.id}">Naar de app</a></nav>
<h1>Hoeveel gels neem je mee naar de ${r.naam}?</h1>
<p class="intro">Loop je de ${afstand} in ${klok(midden)} en neem je soms gels, dan werk je toe naar ongeveer ${m.momenten.length} gels van ${gel.carbs} gram. De race is op ${datum}.</p>
<a class="knop link" href="./?race=${r.id}">Maak je eigen raceplan</a>
</div></header>
<main>
<section><div class="in">
<h2>Aantal gels per doeltijd</h2>
<p>Gerekend met gels van ${gel.carbs} gram koolhydraten. Hoe vaker je met gels hebt geoefend, hoe meer je maag meestal aankan. Dit is waar je na weken oefenen op uitkomt. Heb je niet geoefend, neem er dan minder.</p>
<table class="tijden"><thead><tr><th scope="col">Doeltijd</th><th scope="col">Nog nooit een gel</th><th scope="col">Soms</th><th scope="col">Bijna elke lange loop</th></tr></thead>
<tbody>
${rijen}
</tbody></table>
</div></section>
<section class="roze"><div class="in">
<h2>Wanneer neem je ze bij ${klok(midden)}?</h2>
<ul>${m.momenten.map((x) => `<li><b>km ${nl(x.km)}</b>, na ${klok(x.minuut)}</li>`).join("")}</ul>
<p>Dat is ${m.perUur} gram koolhydraten per uur. Voor deze duur is ${band.min} tot ${band.max} gram gangbaar (<a href="https://pubmed.ncbi.nlm.nih.gov/24791914/">Jeukendrup, 2014</a>). Stem de momenten af op de waterposten die de organisatie bekendmaakt.</p>
</div></section>
<section><div class="in">
<h2>Oefen vóór ${datum.replace(/ \d{4}$/, "")}</h2>
<p>Neem op racedag alleen een gel die je kent. Test de weken ervoor op je lange duurloop, bouw de hoeveelheid rustig op en stop een week voor de race met nieuwe dingen.</p>
<p>Gelproef maakt daar gratis een schema voor en past je raceplan aan op wat je maag aankan.</p>
<a class="knop link" href="./?race=${r.id}">Begin met testen</a>
</div></section>
</main>
<footer><div class="in"><p>Dit is geen medisch advies. Overleg bij diabetes of een maag- of darmziekte met je arts of een sportdiëtist. Gelproef is niet verbonden aan de organisatie van de ${r.naam}.</p>
<p>${RACES.filter((x) => x !== r).map((x) => `<a href="${bestand(x)}">Gels voor de ${x.naam}</a>`).join(" ")}</p></div></footer>
</body>
</html>
`;
}

if (process.argv[1] === fileURLToPath(import.meta.url))
  for (const r of RACES) writeFileSync(new URL("../app/" + bestand(r), import.meta.url), pagina(r));
