# Progress

> Dated changelog — newest entries on top. When it disagrees with the code, trust the code and
> update this file. Add a `## YYYY-MM-DD` section per meaningful change (what changed, why, result,
> pipeline phase).

## 2026-12-28
- Idee gekozen op basis van Google Trends (zie docs/ondernemingsplan.md), planner + bestelserver gebouwd.
- Getest: `npm test` en een volledige klantreis in Chromium. Niet getest: echte Mollie-betaling, echte bandjesprinter.
- Fase 8 (live) staat open: hosting, domein, KvK en Mollie zijn aan de eigenaar.

- Livegang voorbereid: deploy/install.sh, deploy/splitband, smoke-test en production_runbook.md.
- Getest op Ubuntu 24.04 met nagebootste systemd en firewall: installatie, https, update, mislukte update, terugzetten, back-up maken. Niet getest: echte VPS, publiek certificaat.

## Pending
### Urgent

### Backlog

## Deploy log
| Date | What shipped | Result | Rollback point |
|---|---|---|---|
