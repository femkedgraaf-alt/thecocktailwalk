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

1. Neem een kleine server met Node 22 en een reverse proxy met https (bijvoorbeeld Caddy). Laat de proxy `X-Forwarded-For` zetten en zorg dat poort 8080 niet openbaar is.
2. Kopieer `.env.example` naar `.env` en vul `ENV=production`, `BASE_URL`, `TRUST_PROXY=1` en `ADMIN_TOKEN` in. Zet `DEMO=0`.
3. Start met `npm start` als service en controleer `/health`. De planner werkt nu, bestellen is nog dicht.
4. Vul `MOLLIE_API_KEY` (eerst een testsleutel) en alle `SELLER_`-velden in. Bestellen gaat dan open.
5. Doe een testbestelling, print een bandje en meet het na. Zet daarna pas de livesleutel erin.
6. Maak dagelijks een back-up met `sqlite3 data/splitband.db ".backup backup.db"`.

De app verstuurt geen e-mail. In het beheer staat per bestelling een knop die een bevestigingsmail klaarzet; die verstuur je zelf. Laat de voorwaarden en privacytekst nakijken voor je gaat verkopen.
