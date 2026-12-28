# Klusprijsje

Prijsrekenaar voor de website van schilders, hoveniers en glazenwassers. De bezoeker ziet een richtprijs, het vakbedrijf krijgt de aanvraag.

## Lokaal draaien

Je hebt Node 22.13 of nieuwer nodig. Er zijn geen andere pakketten.

```bash
npm start
```

Open daarna http://localhost:8080. `npm test` draait de tests. Zonder mailsleutel verschijnen mails in de terminal en zonder Mollie-sleutel staat betalen uit.

## Opbouw

| Pad | Inhoud |
|---|---|
| `public/pricing.js` | De rekenregels, gebruikt door browser en server |
| `public/widget.js`, `public/embed.js` | De rekenaar en de regel code voor andere websites |
| `src/server.js` | Routes en controle op invoer |
| `src/billing.js` | Mollie: eerste betaling, maandelijkse incasso, opzeggen, storneren |
| `src/trades.js` | Startlijsten per vak |
| `src/views.js` | Pagina's |

## Live zetten

1. Bouw het image met `docker build -t klusprijsje .` en koppel een blijvend volume aan `/app/data`.
2. Vul alle waarden uit `.env.example` in. In productie start de app niet als er iets ontbreekt.
3. Zet er een proxy met https voor (bijvoorbeeld Caddy) en zet `TRUST_PROXY=1`. Zorg dat poort 8080 niet rechtstreeks van buiten bereikbaar is.
4. Verifieer je domein bij Resend. Activeer iDEAL en SEPA-incasso bij Mollie.
5. Test een betaling en de webhook eerst met een `test_`-sleutel van Mollie.
6. Draai dagelijks `npm run backup` en kopieer de map `backups` naar een andere locatie.

De app is gemaakt voor één server. `npm run stats` toont accounts, betalende klanten en maandomzet.

Het lettertype Archivo valt onder de SIL Open Font License, zie `public/archivo-LICENSE.txt`.
