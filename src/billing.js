import { get, run, tx, DAY } from './db.js';
import { BASE_URL, MOLLIE_KEY, MOLLIE_URL, PRICE_INC, GRACE_DAYS } from './config.js';

const amount = { currency: 'EUR', value: (PRICE_INC / 100).toFixed(2) };
const webhookUrl = `${BASE_URL}/webhook/mollie`;

async function mollie(method, path, body, idempotencyKey) {
  const r = await fetch(MOLLIE_URL + path, {
    method, signal: AbortSignal.timeout(15000),
    headers: { authorization: `Bearer ${MOLLIE_KEY}`, 'content-type': 'application/json', ...(idempotencyKey ? { 'idempotency-key': idempotencyKey } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (!r.ok) throw Object.assign(new Error(`Mollie ${method} gaf status ${r.status}`), { status: r.status });
  return r.status === 204 ? null : r.json();
}

export function addMonth(ts) {
  const d = new Date(ts), day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + 1);
  d.setUTCDate(Math.min(day, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()));
  return d.getTime();
}
export const isActive = (c, now = Date.now()) =>
  c.trial_ends > now || c.paid_until + (c.mollie_subscription ? GRACE_DAYS * DAY : 0) > now;

export async function startCheckout(c) {
  let customer = c.mollie_customer;
  if (!customer) {
    customer = (await mollie('POST', '/customers', { name: c.name, email: c.email }, `klant-${c.id}`)).id;
    run('UPDATE companies SET mollie_customer=? WHERE id=?', customer, c.id);
  }
  const p = await mollie('POST', '/payments', {
    amount, customerId: customer, sequenceType: 'first', description: 'Klusprijsje, eerste maand',
    redirectUrl: `${BASE_URL}/abonnement?betaald=1`, webhookUrl,
  });
  return p._links.checkout.href;
}

export async function cancelSubscription(c) {
  if (!c.mollie_subscription) return;
  try {
    await mollie('DELETE', `/customers/${c.mollie_customer}/subscriptions/${c.mollie_subscription}`);
  } catch (e) {
    if (e.status !== 404 && e.status !== 410) throw e; // al gestopt bij Mollie
  }
  run('UPDATE companies SET mollie_subscription=NULL WHERE id=?', c.id);
}

// Mollie stuurt alleen een id. De status halen we altijd zelf op, dus een vervalste melding doet niets.
// Meldingen gaan één voor één, zodat twee tegelijk nooit een dubbel abonnement maken.
let queue = Promise.resolve();
export function handleWebhook(id) {
  const job = queue.then(() => process(id));
  queue = job.catch(() => {});
  return job;
}
async function process(id) {
  if (!/^tr_[A-Za-z0-9]{1,40}$/.test(id || '')) return;
  let p;
  try { p = await mollie('GET', `/payments/${id}`); } catch (e) { if (e.status === 404) return; throw e; }
  const c = p.customerId && get('SELECT * FROM companies WHERE mollie_customer=?', p.customerId);
  if (!c) return;
  const known = get('SELECT * FROM payments WHERE mollie_id=?', id);
  if (known) {
    if (Number(p.amountChargedBack?.value || 0) > 0 && !known.charged_back) {
      tx(() => {
        run('UPDATE payments SET charged_back=1 WHERE mollie_id=?', id);
        run('UPDATE companies SET paid_until=? WHERE id=?', Date.now() - GRACE_DAYS * DAY, c.id);
      });
    }
    return;
  }
  if (p.status !== 'paid') return;
  const until = addMonth(Math.max(Date.now(), c.paid_until, c.trial_ends));
  let sub = c.mollie_subscription;
  if (p.sequenceType === 'first' && !sub) {
    sub = (await mollie('POST', `/customers/${p.customerId}/subscriptions`, {
      amount, interval: '1 month', startDate: new Date(until).toISOString().slice(0, 10), description: `Klusprijsje maandabonnement ${id}`, webhookUrl,
    }, `abonnement-${id}`)).id;
  }
  tx(() => {
    run('INSERT INTO payments (mollie_id,company_id,paid_at,amount,bill_to) VALUES (?,?,?,?,?)', id, c.id, Date.now(), Math.round(Number(p.amount.value) * 100), `${c.name}\n${c.email}`);
    run('UPDATE companies SET paid_until=?, mollie_subscription=? WHERE id=?', until, sub, c.id);
  });
}
