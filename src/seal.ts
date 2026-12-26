// API keys typed in the settings are encrypted in the browser with this server's public key, so
// localStorage, backups and every request carry only the sealed text. The server opens it for the
// moment of the call and keeps nothing but its own private key: SEAL_KEY, or DATA_DIR/seal.pem.
// Each sealed key names its use ("gcse", or "ai " + the model address): copied elsewhere it opens
// for that use only, so it can't be sent to another address to read it.
import {
    type KeyObject,
    constants,
    createHash,
    createPrivateKey,
    createPublicKey,
    generateKeyPairSync,
    privateDecrypt,
} from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { say, warn } from './term.js';

const DIR = process.env.DATA_DIR || join(import.meta.dir, '../data');
let cur: { priv: KeyObject; id: string; spki: string } | undefined;

/** The operator's own private key: SEAL_KEY, its PKCS#8 DER in base64 (one line, fits in .env). */
function ownKey(): KeyObject | undefined {
    const v = process.env.SEAL_KEY?.trim();
    if (!v) return;
    try {
        return createPrivateKey({ key: Buffer.from(v, 'base64'), format: 'der', type: 'pkcs8' });
    } catch {
        warn(
            say('SEAL_KEY okunamadı', 'SEAL_KEY could not be read'),
            say(
                'Veri klasöründeki anahtar kullanılıyor (DATA_DIR)',
                'Using the key in the data folder (DATA_DIR)',
            ),
        );
    }
}

function pair() {
    if (cur) return cur;
    const file = join(DIR, 'seal.pem');
    let priv: KeyObject | undefined = ownKey();
    if (!priv)
        try {
            priv = createPrivateKey(readFileSync(file));
        } catch {
            priv = generateKeyPairSync('rsa', { modulusLength: 3072 }).privateKey;
            try {
                mkdirSync(DIR, { recursive: true });
                writeFileSync(file, priv.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 });
            } catch {
                warn(
                    say(
                        'Veri klasörüne yazılamıyor (DATA_DIR)',
                        'The data folder is not writable (DATA_DIR)',
                    ),
                    say(
                        'Kayıtlı API anahtarları yeniden başlatınca geçersiz olur',
                        'Saved API keys will not survive a restart',
                    ),
                );
            }
        }
    const der = createPublicKey(priv).export({ type: 'spki', format: 'der' });
    return (cur = {
        priv,
        id: createHash('sha256').update(der).digest('hex').slice(0, 8),
        spki: der.toString('base64'),
    });
}

export const sealInfo = () => {
    const { id, spki } = pair();
    return { id, spki };
};
export const aiUse = (endpoint: string) => 'ai ' + endpoint.replace(/\/+$/, '');

/** The key inside a sealed text, or null: plain text, another server's seal, or sealed for another use. */
export function unseal(text: unknown, use: string): string | null {
    const m = /^s1\.([0-9a-f]{8})\.([\w-]{512})$/.exec(typeof text === 'string' ? text : '');
    if (!m || m[1] !== pair().id) return null;
    try {
        const raw = privateDecrypt(
            { key: pair().priv, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' },
            Buffer.from(m[2], 'base64url'),
        ).toString('utf8');
        const want = createHash('sha256').update(use).digest('hex');
        return raw.startsWith(want) && /^[\x21-\x7e]{1,200}$/.test(raw.slice(64)) ? raw.slice(64) : null;
    } catch {
        return null;
    }
}
