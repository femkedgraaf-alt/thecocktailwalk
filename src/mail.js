import { RESEND_KEY, MAIL_FROM, PROD } from './config.js';

// Geeft true terug als de mail is geaccepteerd. Een mailstoring mag een aanvraag nooit laten mislukken.
export async function sendMail({ to, subject, text, replyTo }) {
  if (!RESEND_KEY) {
    if (!PROD) console.log(`[mail niet verstuurd: geen RESEND_API_KEY] ${subject}\n${text}`);
    return false;
  }
  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST', signal: AbortSignal.timeout(10000),
      headers: { authorization: `Bearer ${RESEND_KEY}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from: MAIL_FROM, to: [to], subject, text, ...(replyTo ? { reply_to: replyTo } : {}) }),
    });
    if (!r.ok) console.error(`mail geweigerd: status ${r.status}`);
    return r.ok;
  } catch (e) {
    console.error(`mail mislukt: ${e.name}`);
    return false;
  }
}
