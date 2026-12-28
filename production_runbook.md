# Draaiboek livegang

De planner kan als eerste live. Bestellen gaat pas open als jij in stap 5 de winkel instelt.

## 1. Code op `main`
De server installeert vanaf `main`. Voeg daarom eerst de branch met Splitband samen met `main`.

## 2. Domein kopen
Koop `splitband.nl` bij een registrar naar keuze.

## 3. Server aanmaken
Kies bij een Europese hostingpartij een kleine VPS met **Ubuntu 24.04** (1 à 2 GB geheugen is genoeg) en zet snapshots of back-ups van de server aan. Voeg bij voorkeur een SSH-sleutel toe. Plak dit in het veld "User data" of "Cloud-init":

```bash
#!/bin/bash
export DOMAIN=splitband.nl
curl -fsSL https://raw.githubusercontent.com/femkedgraaf-alt/thecocktailwalk/main/deploy/install.sh -o /root/install.sh && bash /root/install.sh > /root/install.log 2>&1
```

Heeft je hostingpartij dat veld niet, log dan in op de server en voer dezelfde regels daar uit. De installatie zet Node, Caddy (https), firewall, automatische beveiligingsupdates en dagelijkse back-ups klaar.

## 4. Domein koppelen
Maak bij je registrar twee DNS-records naar het IP-adres van de server:

| Type | Naam | Waarde |
|---|---|---|
| A | @ | IPv4-adres van de server |
| A | www | IPv4-adres van de server |

Verwijder andere A- en AAAA-records voor deze namen. Het https-certificaat komt daarna vanzelf. Controle vanaf een computer met Node en deze code:

```bash
node deploy/smoke.js https://splitband.nl
```

## 5. Winkel openen
Pas doen als je bent ingeschreven bij de KvK, Mollie je account heeft goedgekeurd, je proefbandjes hebt nagemeten en de voorwaarden zijn nagekeken.

```bash
sudo splitband winkel
```

1. Vul je gegevens en een **testsleutel** (`test_...`) in.
2. Plaats een testbestelling en controleer of die in `/beheer` op "betaald" komt.
3. Test ook een geannuleerde betaling.
4. Print de bandjes en meet ze na.
5. Voer de opdracht opnieuw uit met je livesleutel (`live_...`).
6. Koop zelf één set met echt geld en betaal die terug via Mollie.

Wis testbestellingen niet uit de database; bij afgeronde bestellingen kun je in het beheer het adres wissen.

## Dagelijks gebruik

Beheer staat op `https://splitband.nl/beheer`. Gebruikersnaam mag alles zijn; het wachtwoord krijg je met `sudo splitband wachtwoord`.

| Opdracht op de server | Doet |
|---|---|
| `sudo splitband status` | Versie, werking, winkel open of dicht |
| `sudo splitband update` | Nieuwste `main` testen en live zetten; zet zichzelf terug bij een startfout |
| `sudo splitband terug` | Terug naar de vorige versie |
| `sudo splitband winkel-dicht` | Bestellen direct uitzetten |
| `sudo splitband backup` | Nu een back-up maken |
| `sudo splitband log` | Laatste meldingen |

Kijk tijdens de verkoop elke dag in het beheer: er komt geen melding bij een nieuwe bestelling. Verstuur daar ook de bevestigingsmail.

## Als het misgaat

- **Site onbereikbaar**: `sudo splitband status`, daarna `sudo splitband log`. Net een update gedaan? `sudo splitband terug`.
- **Geen https**: controleer de DNS-records en of poort 80 en 443 open staan.
- **Installatie mislukt**: lees `/root/install.log`. `install.sh` opnieuw uitvoeren kan geen kwaad.
- **Betaald maar niet zichtbaar**: open de statuspagina van de bestelling; die vraagt de betaling opnieuw op bij Mollie.
- **Back-up terugzetten** (vervang BESTAND):

```bash
sudo systemctl stop splitband && sudo rm -f /var/lib/splitband/splitband.db-wal /var/lib/splitband/splitband.db-shm && sudo install -o splitband -g splitband -m 600 /var/backups/splitband/BESTAND /var/lib/splitband/splitband.db && sudo systemctl start splitband
```

Lokale back-ups staan op dezelfde server en blijven 30 dagen bewaard. De snapshots uit stap 3 beschermen tegen verlies van de hele server. Stel ook een gratis uptime-dienst in op `https://splitband.nl/health`.
