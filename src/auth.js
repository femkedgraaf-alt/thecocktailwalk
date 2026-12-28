import { randomBytes, scrypt as _scrypt, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { get, run, DAY } from './db.js';
import { PROD } from './config.js';

const scrypt = promisify(_scrypt);
const sha = (t) => createHash('sha256').update(t).digest('hex');
export async function hashPassword(pw) {
  const salt = randomBytes(16);
  return `${salt.toString('hex')}:${(await scrypt(pw, salt, 64)).toString('hex')}`;
}
const DUMMY = `${'0'.repeat(32)}:${'0'.repeat(128)}`;
export async function checkPassword(pw, stored) {
  const [salt, hash] = (stored || DUMMY).split(':'); // ook rekenen bij onbekend adres, anders lekt de reactietijd dat
  const ok = timingSafeEqual(await scrypt(pw, Buffer.from(salt, 'hex'), 64), Buffer.from(hash, 'hex'));
  return ok && Boolean(stored);
}
const COOKIE = PROD ? '__Host-sessie' : 'sessie';
const cookie = (v, age) => `${COOKIE}=${v}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${PROD ? '; Secure' : ''}`;
const readToken = (req) => (req.headers.cookie || '').split(/;\s*/).find((c) => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
export function login(companyId) {
  const token = randomBytes(32).toString('base64url');
  run('INSERT INTO sessions VALUES (?,?,?)', sha(token), companyId, Date.now() + 30 * DAY);
  return cookie(token, 30 * 86400);
}
export function logout(req) {
  const t = readToken(req);
  if (t) run('DELETE FROM sessions WHERE token=?', sha(t));
  return cookie('', 0);
}
export function currentCompany(req) {
  const t = readToken(req);
  return t ? get('SELECT c.* FROM sessions s JOIN companies c ON c.id=s.company_id WHERE s.token=? AND s.expires>?', sha(t), Date.now()) : undefined;
}
export function createReset(companyId) {
  const token = randomBytes(32).toString('base64url');
  run('DELETE FROM resets WHERE company_id=?', companyId);
  run('INSERT INTO resets VALUES (?,?,?)', sha(token), companyId, Date.now() + 3600000);
  return token;
}
export function takeReset(token) {
  const r = get('SELECT * FROM resets WHERE token=? AND expires>?', sha(token), Date.now());
  if (r) run('DELETE FROM resets WHERE company_id=?', r.company_id);
  return r?.company_id;
}
