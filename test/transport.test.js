// What leaves the server: the browser search bar's address, HSTS behind TLS, no engine over plain http.
import { test, expect } from 'bun:test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

async function server(env) {
    const port = 20000 + Math.floor(Math.random() * 20000);
    const p = Bun.spawn([process.execPath, 'src/server.ts'], {
        cwd: join(import.meta.dir, '..'),
        stdout: 'ignore',
        stderr: 'ignore',
        env: {
            ...process.env,
            PORT: String(port),
            DATA_DIR: mkdtempSync(join(tmpdir(), 'ose-tr-')),
            TOR_PROXY: '',
            TOR_MODE: 'off',
            ENC_DISABLED_SETTINGS: '',
            HSTS_MAX_AGE: '',
            ...env,
        },
    });
    const base = `http://127.0.0.1:${port}`;
    for (let i = 0; i < 60; i++) {
        await Bun.sleep(100);
        if (
            await fetch(base + '/api/ai').then(
                (r) => r.ok,
                () => false,
            )
        )
            break;
    }
    return { base, stop: () => p.kill() };
}

test('the browser search bar uses /search?q=, over https behind TLS, with HSTS', async () => {
    let s = await server({});
    try {
        const r = await fetch(s.base + '/opensearch.xml'),
            xml = await r.text();
        expect(xml).toContain(`template="${s.base}/search?q={searchTerms}"`);
        expect(r.headers.get('strict-transport-security')).toBeNull();
    } finally {
        s.stop();
    }
    s = await server({ HSTS_MAX_AGE: '31536000' });
    try {
        const r = await fetch(s.base + '/opensearch.xml'),
            xml = await r.text();
        expect(xml).toContain('template="https://');
        expect(xml).toContain('/search?q={searchTerms}');
        expect(r.headers.get('strict-transport-security')).toBe('max-age=31536000');
    } finally {
        s.stop();
    }
}, 20000);

test('no built-in engine is asked over plain http', async () => {
    // Read the source rather than call request(): some engines fetch a token first.
    const { readdirSync, readFileSync } = await import('node:fs');
    const dir = join(import.meta.dir, '../src/engines'),
        plain = [];
    const files = readdirSync(dir, { recursive: true })
        .map(String)
        .filter((x) => /\.(js|ts)$/.test(x) && !x.endsWith('types.ts'));
    expect(files.length).toBeGreaterThan(2); // the check must read the engines, whatever they are written in
    for (const f of files) {
        // Leaves out the upgrades themselves: .replace('http://', 'https://').
        const src = readFileSync(join(dir, f), 'utf8').replace(
            /\.replace\(\s*['"`]http:\/\/['"`]\s*,\s*['"`]https:\/\/['"`]\s*\)/g,
            '',
        );
        for (const m of src.matchAll(/['"`]http:\/\/[^'"`\s]*/g))
            if (!/\/announce$/.test(m[0])) plain.push(`${f}: ${m[0]}`); // a tracker in a magnet link is never fetched here
    }
    expect(plain).toEqual([]);
});
