import { test, expect, afterAll } from 'bun:test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'ose-seal-'));
const { sealInfo, unseal, aiUse } = await import('../src/seal.js');
const { summarize } = await import('../src/summarize.js');
const { seal, isSealed, isStale } = await import('../web/src/lib/secret.ts');
const realFetch = globalThis.fetch;
afterAll(() => {
    globalThis.fetch = realFetch;
});
globalThis.fetch = Object.assign(async () => Response.json(sealInfo()), { preconnect() {} });

test('a key sealed in the browser opens only here and only for its use', async () => {
    const use = aiUse('https://api.example.com/v1/');
    const s = await seal('sk-test-' + 'x'.repeat(190), use);
    expect(isSealed(s)).toBe(true);
    expect(s).not.toContain('sk-test');
    expect(unseal(s, aiUse('https://api.example.com/v1'))).toBe('sk-test-' + 'x'.repeat(190));
    expect(unseal(s, aiUse('https://evil.example/v1'))).toBeNull();
    expect(unseal(s, 'gcse')).toBeNull();
    expect(unseal('sk-test-plain', use)).toBeNull();
    expect(await isStale(s)).toBe(false);
    expect(await isStale(s.replace(/^s1\.\w{8}/, 's1.00000000'))).toBe(true);
});

test('the summary refuses a readable key and a key sealed for another address', async () => {
    const p = { q: 'a', results: [], endpoint: 'https://evil.example/v1', model: 'm' };
    const err = async (x) => {
        const ev = [];
        await summarize(x, (e) => ev.push(e));
        return ev.at(-1).error;
    };
    expect(await err({ ...p, key: 'sk-plain' })).toBe('key-expired');
    expect(await err({ ...p, key: await seal('sk-a', aiUse('https://api.example.com/v1')) })).toBe(
        'key-expired',
    );
});

test('SEAL_KEY in the environment is the key, and nothing is written to the data folder', () => {
    const { generateKeyPairSync, createPublicKey, createHash } = require('node:crypto');
    const { readdirSync } = require('node:fs');
    const priv = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey;
    const dir = mkdtempSync(join(tmpdir(), 'ose-sealkey-'));
    const p = Bun.spawnSync(
        [
            process.execPath,
            '-e',
            "const { sealInfo } = await import('./src/seal.ts'); console.log(sealInfo().id)",
        ],
        {
            env: {
                ...process.env,
                DATA_DIR: dir,
                SEAL_KEY: priv.export({ type: 'pkcs8', format: 'der' }).toString('base64'),
            },
        },
    );
    const want = createHash('sha256')
        .update(createPublicKey(priv).export({ type: 'spki', format: 'der' }))
        .digest('hex')
        .slice(0, 8);
    expect(p.stdout.toString().trim()).toBe(want);
    expect(readdirSync(dir)).toEqual([]);
});
