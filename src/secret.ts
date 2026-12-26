// Secrets that sign and seal our own links. They come from the environment, or are made once and
// kept in DATA_DIR: with a new one at every start, the links in every open tab would stop working.
import { randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { say, warn } from './term.js';

const made = new Map<string, string>();

/** The secret called `name`: the operator's own value, or the stored one (made when missing). */
export function secret(name: string, own?: string): string {
    if (own) return own;
    const known = made.get(name);
    if (known) return known;
    const dir = process.env.DATA_DIR || join(import.meta.dir, '../data'),
        file = join(dir, name + '.key');
    let s = '';
    try {
        s = readFileSync(file, 'utf8').trim();
    } catch {}
    if (!/^[0-9a-f]{64}$/.test(s)) {
        s = randomBytes(32).toString('hex');
        try {
            mkdirSync(dir, { recursive: true });
            writeFileSync(file, s, { mode: 0o600 });
        } catch {
            warn(
                say('Veri klasörüne yazılamıyor (DATA_DIR)', 'The data folder is not writable (DATA_DIR)'),
                say(
                    `Açık bağlantılar yeniden başlatınca geçersiz olur (${name})`,
                    `Links made now will not survive a restart (${name})`,
                ),
            );
        }
    }
    made.set(name, s);
    return s;
}
