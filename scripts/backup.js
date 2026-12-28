// Veilige momentopname van de database, ook terwijl de app draait. Bewaart de laatste 14.
import { mkdirSync, readdirSync, unlinkSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { db } from '../src/db.js';
import { DB_PATH } from '../src/config.js';
const dir = join(dirname(DB_PATH), 'backups');
mkdirSync(dir, { recursive: true });
const file = join(dir, `klusprijsje-${new Date().toISOString().replace(/[:.]/g, '-')}.db`);
db.prepare('VACUUM INTO ?').run(file);
for (const old of readdirSync(dir).filter((f) => f.startsWith('klusprijsje-')).sort().slice(0, -14)) unlinkSync(join(dir, old));
console.log(file);
