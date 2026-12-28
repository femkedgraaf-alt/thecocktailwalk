import { get } from '../src/db.js';
import { PRICE_EX } from '../src/config.js';
const n = (q, ...a) => get(q, ...a).n;
const now = Date.now(), paying = n('SELECT count(*) n FROM companies WHERE mollie_subscription IS NOT NULL');
console.table({
  'accounts': n('SELECT count(*) n FROM companies'),
  'widget ingesteld': n('SELECT count(*) n FROM companies WHERE published=1'),
  'in proefperiode': n('SELECT count(*) n FROM companies WHERE trial_ends>? AND mollie_subscription IS NULL', now),
  'betalende klanten': paying,
  'maandomzet ex btw (€)': (paying * PRICE_EX) / 100,
  'aanvragen afgelopen 30 dagen': n('SELECT count(*) n FROM leads WHERE created_at>?', now - 30 * 86400000),
});
