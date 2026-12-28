import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DB_PATH } from './config.js';

if (DB_PATH !== ':memory:') mkdirSync(dirname(DB_PATH), { recursive: true });
export const db = new DatabaseSync(DB_PATH);
db.exec(`
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
PRAGMA busy_timeout = 5000;
CREATE TABLE IF NOT EXISTS companies (
  id INTEGER PRIMARY KEY, slug TEXT UNIQUE NOT NULL, email TEXT UNIQUE NOT NULL, password TEXT NOT NULL,
  name TEXT NOT NULL, trade TEXT NOT NULL, phone TEXT NOT NULL DEFAULT '', color TEXT NOT NULL DEFAULT '#14304f',
  config TEXT NOT NULL, published INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL,
  trial_ends INTEGER NOT NULL, paid_until INTEGER NOT NULL DEFAULT 0,
  mollie_customer TEXT UNIQUE, mollie_subscription TEXT);
CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE, expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS resets (token TEXT PRIMARY KEY, company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE, expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS leads (
  id INTEGER PRIMARY KEY, company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE, created_at INTEGER NOT NULL,
  name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL, postcode TEXT NOT NULL, note TEXT NOT NULL,
  quote TEXT NOT NULL, low INTEGER NOT NULL, high INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'nieuw');
CREATE INDEX IF NOT EXISTS leads_company ON leads(company_id, created_at);
CREATE TABLE IF NOT EXISTS views (company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE, day TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (company_id, day));
CREATE TABLE IF NOT EXISTS payments (
  invoice INTEGER PRIMARY KEY AUTOINCREMENT, mollie_id TEXT UNIQUE NOT NULL, company_id INTEGER NOT NULL REFERENCES companies(id),
  paid_at INTEGER NOT NULL, amount INTEGER NOT NULL, bill_to TEXT NOT NULL, charged_back INTEGER NOT NULL DEFAULT 0);
`);

const cache = new Map();
const prep = (sql) => { if (!cache.has(sql)) cache.set(sql, db.prepare(sql)); return cache.get(sql); };
export const get = (sql, ...a) => prep(sql).get(...a);
export const all = (sql, ...a) => prep(sql).all(...a);
export const run = (sql, ...a) => prep(sql).run(...a);
export function tx(fn) {
  db.exec('BEGIN IMMEDIATE');
  try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
}
export const DAY = 86400000;
export function cleanup(now = Date.now()) {
  run('DELETE FROM sessions WHERE expires < ?', now);
  run('DELETE FROM resets WHERE expires < ?', now);
  run('DELETE FROM leads WHERE created_at < ?', now - 730 * DAY); // bewaartermijn: 24 maanden
}
