const env = process.env;
export const PROD = env.ENV === 'production';
export const BASE_URL = (env.BASE_URL || 'http://localhost:8080').replace(/\/$/, '');
export const PORT = Number(env.PORT || 8080);
export const DB_PATH = env.DB_PATH || 'data/klusprijsje.db';
export const TRUST_PROXY = env.TRUST_PROXY === '1';
export const MOLLIE_KEY = env.MOLLIE_API_KEY || '';
export const MOLLIE_URL = env.MOLLIE_API_URL || 'https://api.mollie.com/v2';
export const RESEND_KEY = env.RESEND_API_KEY || '';
export const MAIL_FROM = env.MAIL_FROM || '';
export const SELLER = env.SELLER_DETAILS || '';
export const CONTACT = env.CONTACT_EMAIL || '';
export const TRIAL_DAYS = 14;
export const GRACE_DAYS = 10; // SEPA-incasso's worden pas na enkele dagen definitief
export const PRICE_EX = 7900;
export const VAT_PCT = 21;
export const PRICE_VAT = Math.round((PRICE_EX * VAT_PCT) / 100);
export const PRICE_INC = PRICE_EX + PRICE_VAT;

export function assertProduction() {
  if (!PROD) return;
  const missing = ['BASE_URL', 'SELLER_DETAILS', 'CONTACT_EMAIL', 'RESEND_API_KEY', 'MAIL_FROM', 'MOLLIE_API_KEY'].filter((k) => !env[k]);
  if (missing.length) throw new Error(`Productie-instellingen ontbreken: ${missing.join(', ')}`);
  if (!BASE_URL.startsWith('https://')) throw new Error('BASE_URL moet in productie met https:// beginnen');
}
