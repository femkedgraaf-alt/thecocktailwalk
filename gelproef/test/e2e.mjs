// Loopt de hoofdroute door in een echte browser. Start zelf een server.
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import assert from "node:assert/strict";
const { chromium } = createRequire(import.meta.url)("playwright");
const map = process.env.SCHERMEN;
const poort = 4191;
const server = spawn("python3", ["-m", "http.server", String(poort), "--directory", "app"], { stdio: "ignore" });
await new Promise((r) => setTimeout(r, 700));
const browser = await chromium.launch();
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: "nl-NL" });
  const p = await ctx.newPage();
  p.setDefaultTimeout(5000);
  const fouten = [];
  p.on("pageerror", (e) => fouten.push(e.message));
  await p.clock.setFixedTime(new Date("2026-12-28T10:00:00"));
  await p.route(/fonts\./, (r) => r.abort());
  await p.goto(`http://localhost:${poort}/`);
  const foto = (n) => map && p.screenshot({ path: `${map}/${n}.png`, fullPage: true });
  const tekst = (s) => p.locator(s).innerText();

  assert.equal(await p.locator("#lijn li").count(), 4);
  assert.equal(await p.locator("#schema li").count(), 10);
  assert.equal(await p.locator("#schema button").count(), 1, "alleen deze week is te scoren");
  await foto("desktop");

  await p.click("#schema button");
  await p.click("#score-form .knop");
  assert.match(await tekst("#s-fout"), /allebei/);
  await p.selectOption("#s-gel", "pf-30");
  await p.check("#maag-5"); await p.check("#smaak-4");
  await p.fill("#s-notitie", "<img src=x onerror=alert(1)>");
  await foto("score");
  await p.click("#score-form .knop");
  assert.match(await tekst("#uitslag-titel"), /Precision PF 30/);
  assert.match(await tekst("#plan-uitleg"), /Precision PF 30/);
  assert.equal(await p.locator("#schema img").count(), 0, "notitie is tekst");

  await p.reload();
  assert.match(await tekst("#uitslag-titel"), /Precision PF 30/, "score overleeft herladen");

  await p.selectOption("#race", "rotterdam");
  assert.match(await tekst("#plan-titel"), /Marathon Rotterdam.*4:15/);
  await p.check("#cafeine");
  assert.match(await tekst("#cijfers"), /100 mg/);
  await p.fill("#uur", "1"); await p.locator("#uur").blur();
  assert.match(await tekst("#fout"), /doeltijd/);
  await p.fill("#uur", "4"); await p.locator("#uur").blur();
  assert.equal(await p.locator("#fout").isVisible(), false);

  await p.click("summary");
  await p.fill("#n-naam", "Mijn <b>gel"); await p.fill("#n-carbs", "33"); await p.click("#nieuw button");
  assert.match(await tekst("#keuze"), /Mijn <b>gel, 33 g/);
  await p.click(".weg");
  assert.doesNotMatch(await tekst("#keuze"), /Mijn/);

  await p.selectOption("#race", "eigen");
  await p.selectOption("#km", "10"); 
  await p.fill("#uur", "0"); await p.fill("#minuut", "55"); await p.locator("#minuut").blur();
  assert.match(await tekst("#plan-titel"), /geen gel nodig/);

  await p.selectOption("#race", "rotterdam");
  await p.click("#schema button"); await p.click("#s-wis");
  assert.equal(await tekst("#uitslag-titel"), "Nog geen uitslag");

  for (const [b, naam] of [[360, "mobiel"], [720, "tablet"]]) {
    await p.setViewportSize({ width: b, height: 800 });
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), b + "px loopt uit");
    await foto(naam);
  }
  await p.emulateMedia({ colorScheme: "dark" });
  await foto("donker");

  const w = await (await browser.newContext({ locale: "nl-NL", viewport: { width: 360, height: 800 } })).newPage();
  w.setDefaultTimeout(5000);
  w.on("pageerror", (e) => fouten.push(e.message));
  await w.route(/fonts\./, (x) => x.abort());
  await w.goto(`http://localhost:${poort}/gels-marathon-rotterdam.html`);
  assert.ok(await w.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "racepagina loopt uit");
  if (map) await w.screenshot({ path: `${map}/race-mobiel.png`, fullPage: true });
  await w.setViewportSize({ width: 1280, height: 900 });
  if (map) await w.screenshot({ path: `${map}/race.png`, fullPage: true });
  await w.click("header .knop");
  await w.locator("#plan-titel", { hasText: "Marathon Rotterdam" }).waitFor();

  // Synchronisatie: een score van vóór de verbinding blijft, en die van een ander apparaat komt erbij.
  const q = await (await browser.newContext({ locale: "nl-NL" })).newPage();
  q.setDefaultTimeout(5000);
  q.on("pageerror", (e) => fouten.push(e.message));
  await q.clock.setFixedTime(new Date("2027-01-05T10:00:00"));
  await q.route(/fonts\./, (r) => r.abort());
  await q.addInitScript(() => {
    const kast = { "loop-2026-12-28": { week: "2026-12-28", gel: "sis-go", maag: 4, smaak: 4, notitie: "" }, instellingen: { start: "2026-12-28", race: "rotterdam", datum: "2027-04-11", km: 42.2, minuten: 240 } };
    window.kast = kast;
    const wacht = new Promise((r) => { window.verbind = r; });
    const doc = (id) => ({ set: async (d) => { kast[id] = d; }, delete: async () => { delete kast[id]; } });
    const db = { collection: () => ({ doc, get: async () => ({ metadata: {}, docs: Object.entries(kast).map(([id, d]) => ({ id, data: () => d })) }) }) };
    window.claude = { use: async (n) => { await wacht; return n === "db" ? db : { id: async () => "ik" }; } };
  });
  await q.goto(`http://localhost:${poort}/`);
  await q.locator("#schema button").first().click();
  await q.check("#maag-5"); await q.check("#smaak-5"); await q.click("#score-form .knop");
  await q.evaluate(() => window.verbind());
  await q.waitForFunction(() => document.querySelectorAll("#rang li").length === 2);
  assert.equal(await q.evaluate(() => Object.keys(window.kast).filter((k) => k.startsWith("loop-")).length), 2);
  assert.match(await q.locator("#plan-titel").innerText(), /Marathon Rotterdam.*4:00/, "vroege score overschrijft de race niet");
  assert.deepEqual(fouten, []);
  console.log("e2e: hoofdroute geslaagd");
} finally { await browser.close(); server.kill(); }
