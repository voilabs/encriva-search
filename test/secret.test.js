import { test, expect } from 'bun:test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Two separate processes stand for the server before and after a restart.
const run = (code, env) => {
    const p = Bun.spawnSync([process.execPath, '-e', code], {
        cwd: join(import.meta.dir, '..'),
        env: { ...process.env, SV_SECRET: '', IMG_SECRET: '', ...env },
    });
    return p.stdout.toString().trim();
};

test('private view links still open after a restart', () => {
    const DATA_DIR = mkdtempSync(join(tmpdir(), 'ose-secret-'));
    const tok = run("import { seal } from './src/spyview.js'; console.log(seal('https://example.com/a'))", {
        DATA_DIR,
    });
    const open = `import { unseal } from './src/spyview.js'; console.log(unseal('${tok}'))`;
    expect(run(open, { DATA_DIR })).toBe('https://example.com/a');
    expect(run(open, { DATA_DIR: mkdtempSync(join(tmpdir(), 'ose-secret-')) })).toBe('null'); // another server's key
});

// Through the real server: the route must open the token with the key that sealed it.
test('the server opens its own private view links, and says so when a link is stale', async () => {
    const port = 20000 + Math.floor(Math.random() * 20000);
    const p = Bun.spawn([process.execPath, 'src/server.ts'], {
        cwd: join(import.meta.dir, '..'),
        stdout: 'ignore',
        stderr: 'ignore',
        env: {
            ...process.env,
            PORT: String(port),
            DATA_DIR: mkdtempSync(join(tmpdir(), 'ose-secret-')),
            SV_SECRET: '',
            TOR_PROXY: '',
            TOR_MODE: 'off',
        },
    });
    try {
        const base = `http://127.0.0.1:${port}`;
        let r;
        for (let i = 0; i < 60 && !r; i++) {
            await Bun.sleep(100);
            r = await fetch(`${base}/spyview?u=https://example.com/`, { redirect: 'manual' }).catch(
                () => null,
            );
        }
        expect(r.status).toBe(303);
        // Without Tor nothing is fetched (503), but the address itself was understood: not 400 or 410.
        expect((await fetch(base + r.headers.get('location'))).status).toBe(503);
        expect((await fetch(`${base}/spyview/AAAABBBBCCCC`)).status).toBe(410);
        expect((await fetch(`${base}/spyview?u=http://127.0.0.1/`)).status).toBe(400);
    } finally {
        p.kill();
    }
}, 15000);
