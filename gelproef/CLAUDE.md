# Gelproef

Nederlandse web-app waarmee lopers energiegels testen op hun lange duurlopen en een raceplan per kilometer krijgen. Statische site zonder build, server of dependencies.

- `app/engine.js`: pure rekenkern. Regels voor hoeveelheid, schema, uitslag en raceplan staan alleen hier.
- `app/gels.js`: productwaarden en races. Wijzig je iets, werk dan `BRONNEN.md` bij.
- `app/opslag.js`: browseropslag, plus privé-synchronisatie als de app als Claude-artifact draait.
- `scripts/racepaginas.mjs`: maakt `app/gels-*.html`; draai `npm run racepaginas` na een wijziging in de rekenkern of races.
- `app/app.js`: scherm. Alles wat een gebruiker typt gaat door `esc()` of `textContent`.

Controleren: `npm run lint`, `npm test`, `npm run e2e` (heeft Playwright met Chromium nodig). Lokaal draaien: `npm start`.
