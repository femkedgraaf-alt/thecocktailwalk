# Splitband

Gratis planner voor HYROX doubles, met het plan als waterbestendig polsbandje op maat. Het waarom staat in [docs/ondernemingsplan.md](docs/ondernemingsplan.md).

## Draaien

Node 22.13 of nieuwer, geen installatie nodig.

```bash
npm run demo
```

Open http://localhost:8080. Bestellen werkt met een nepbetaling. Beheer staat op `/beheer`, met een willekeurige gebruikersnaam en wachtwoord `demo`.

```bash
npm test
```

## Opbouw

- `public/engine.js`: rekenkern, gedeeld door browser en server
- `public/app.js`, `style.css`, `band.css`: planner en bandje
- `server.js`: bestellingen in SQLite, Mollie, voorwaarden, beheer en printen

## Live zetten

Volg [production_runbook.md](production_runbook.md). Installatie, updates en beheer staan in `deploy/`.

De app verstuurt geen e-mail. In het beheer staat per bestelling een knop die een bevestigingsmail klaarzet; die verstuur je zelf.
