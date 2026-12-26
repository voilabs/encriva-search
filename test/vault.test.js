import { test, expect } from 'bun:test';
import { AiCache, SealedMap, box, compact, qid, unbox } from '../src/vault.js';

const Q = 'gizli hastalık belirtileri nelerdir';
const ANSWER = 'Bu yanıt operatörün okuyamayacağı bir metindir';
const seen = (bytes) => Buffer.from(bytes).toString('latin1') + Buffer.from(bytes).toString('utf8');
const secret = 'a'.repeat(43),
    other = 'b'.repeat(43);
const material = JSON.stringify(['summarize', '', { q: Q, lang: 'tr-TR' }, { deep: true }]);
const events = [
    {
        type: 'sources',
        sources: [{ title: 'Kaynak', url: 'https://example.org/x', host: 'example.org', content: '' }],
    },
    { type: 'text', d: ANSWER },
    { type: 'done' },
];

test('qid is one-way and stable', () => {
    expect(qid(Q)).toBe(qid(Q));
    expect(qid(Q)).not.toBe(qid(Q + ' '));
    expect(qid(Q)).toMatch(/^[\w-]{43}$/);
    expect(qid(Q)).not.toContain('gizli');
});

test('a box opens only with the material it was made with', () => {
    const b = box(Q, { answer: ANSWER });
    expect(seen(b)).not.toContain('operatör');
    expect(unbox(Q, b)).toEqual({ answer: ANSWER });
    expect(unbox(Q + '!', b)).toBeUndefined();
    const bad = Buffer.from(b);
    bad[bad.length - 1] ^= 1;
    expect(unbox(Q, bad)).toBeUndefined(); // tampered: refused, not garbage
    expect(box(Q, 1).equals(box(Q, 1))).toBe(false); // a new IV each time
});

test('SealedMap keeps neither keys nor values readable', () => {
    const m = new SealedMap();
    m.set('tr|' + Q, { extract: ANSWER });
    m.set('tr|yok', null);
    expect(m.get('tr|' + Q)).toEqual({ extract: ANSWER });
    expect(m.get('tr|yok')).toBeNull();
    expect(m.get('tr|başka')).toBeUndefined();
    expect(m.has('tr|' + Q)).toBe(true);
    for (const [id, b] of m.raw()) {
        expect(id).not.toContain('gizli');
        expect(seen(b)).not.toContain('gizli');
        expect(seen(b)).not.toContain('operatör');
    }
    // capSet-style eviction: the oldest stored name goes.
    m.delete(m.keys().next().value);
    expect(m.has('tr|' + Q)).toBe(false);
    expect(m.size).toBe(1);
});

test('the AI cache answers the same browser asking the same thing', () => {
    const c = new AiCache();
    expect(c.get(secret, material)).toBeNull();
    c.put(secret, material, events);
    expect(c.get(secret, material)).toEqual(events);
});

test('another secret or another question finds nothing', () => {
    const c = new AiCache();
    c.put(secret, material, events);
    expect(c.get(other, material)).toBeNull();
    expect(c.get(secret, material.replace('nelerdir', 'nedir'))).toBeNull();
    expect(c.get('', material)).toBeNull();
    c.put('', material, events); // no secret, no caching
    expect(c.size).toBe(1);
});

test('what the operator can see of the AI cache: no question, no answer, no source', () => {
    const c = new AiCache();
    c.put(secret, material, events);
    const dump =
        JSON.stringify(c.raw().map((e) => ({ id: e.id, box: e.box.toString('latin1') }))) +
        c
            .raw()
            .map((e) => seen(e.box))
            .join('');
    for (const plain of ['gizli', 'hastalık', 'operatör', 'example.org', 'Kaynak', secret])
        expect(dump).not.toContain(plain);
    // The pepper alone does not open an entry: the browser's secret is part of its key.
    const [{ box: b }] = c.raw();
    expect(unbox(material, b, 'ose ai cache v1')).toBeUndefined();
    expect(unbox([other, material], b, 'ose ai cache v1')).toBeUndefined();
});

test('entries expire, and the cache keeps to its limits', () => {
    const c = new AiCache({ max: 3, ttl: 1000 });
    c.put(secret, material, events, 0);
    expect(c.get(secret, material, 500)).toEqual(events);
    expect(c.get(secret, material, 1500)).toBeNull();
    expect(c.size).toBe(0);
    for (let i = 0; i < 5; i++) c.put(secret, material + i, events, 0);
    expect(c.size).toBe(3);
    expect(c.get(secret, material + 0, 1)).toBeNull(); // the oldest went first
    expect(c.get(secret, material + 4, 1)).toEqual(events);

    const small = new AiCache({ maxBytes: 3200 });
    const big = [{ type: 'text', d: 'x'.repeat(250) }, { type: 'done' }];
    for (let i = 0; i < 20; i++) small.put(secret, material + i, big);
    expect(small.bytes).toBeLessThanOrEqual(3200);
    expect(small.size).toBeLessThan(20);
    expect(small.size).toBeGreaterThan(0);
    small.put(secret, 'huge', [{ type: 'text', d: 'y'.repeat(5000) }]); // larger than an eighth: not kept
    expect(small.get(secret, 'huge')).toBeNull();
});

test('compact keeps what the answer needs, in one text event', () => {
    expect(
        compact([
            { type: 'step', step: 'read' },
            { type: 'sources', sources: [] },
            { type: 'ping' },
            { type: 'text', d: 'Mer' },
            { type: 'text', d: 'haba' },
            { type: 'done' },
        ]),
    ).toEqual([{ type: 'sources', sources: [] }, { type: 'text', d: 'Merhaba' }, { type: 'done' }]);
});

// Through the real server, with a stand-in for the operator's model that counts its calls.
test('the server answers a repeated question from the encrypted cache, for the same browser only', async () => {
    const { mkdtempSync } = await import('node:fs'),
        { tmpdir } = await import('node:os'),
        { join } = await import('node:path');
    let calls = 0;
    const model = Bun.serve({
        port: 0,
        hostname: '127.0.0.1',
        fetch: () => {
            calls++;
            return new Response(
                `data: ${JSON.stringify({ choices: [{ delta: { content: ANSWER + ' [1]' } }] })}\n\ndata: [DONE]\n\n`,
                { headers: { 'content-type': 'text/event-stream' } },
            );
        },
    });
    const port = 20000 + Math.floor(Math.random() * 20000);
    const p = Bun.spawn([process.execPath, 'src/server.ts'], {
        cwd: join(import.meta.dir, '..'),
        stdout: 'ignore',
        stderr: 'ignore',
        env: {
            ...process.env,
            PORT: String(port),
            DATA_DIR: mkdtempSync(join(tmpdir(), 'ose-vault-')),
            AI_ENDPOINT: `http://127.0.0.1:${model.port}`,
            AI_MODEL: 'm',
            AI_KEY: '',
            TOR_PROXY: '',
            TOR_MODE: 'off',
        },
    });
    const ask = async (extra) => {
        const r = await fetch(`http://127.0.0.1:${port}/api/summarize`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
                q: Q,
                deep: false,
                results: [
                    { title: 'Kaynak', url: 'https://example.org/x' },
                    { title: 'İki', url: 'https://example.net/y' },
                ],
                ...extra,
            }),
        });
        return (await r.text())
            .trim()
            .split('\n')
            .map((l) => JSON.parse(l));
    };
    const text = (ev) =>
        ev
            .filter((e) => e.type === 'text')
            .map((e) => e.d)
            .join('');
    try {
        for (let i = 0; i < 60; i++) {
            await Bun.sleep(100);
            if (
                await fetch(`http://127.0.0.1:${port}/api/ai`).then(
                    (r) => r.ok,
                    () => false,
                )
            )
                break;
        }
        const first = await ask({ vault: secret });
        expect(text(first)).toBe(ANSWER + ' [1]');
        expect(calls).toBe(1);
        const again = await ask({ vault: secret });
        expect(again[0].type).toBe('cached');
        expect(text(again)).toBe(ANSWER + ' [1]');
        expect(again.find((e) => e.type === 'sources').sources[0].url).toBe('https://example.org/x');
        expect(again.at(-1).type).toBe('done');
        expect(calls).toBe(1); // the model was not asked again
        expect((await ask({ vault: other }))[0].type).not.toBe('cached'); // another browser: no hit
        expect(calls).toBe(2);
        await ask({ vault: secret, fresh: true }); // "write again" goes to the model
        expect(calls).toBe(3);
        await ask({});
        await ask({}); // without a secret nothing is cached
        expect(calls).toBe(5);
        // The suggestion card also takes POST, so the app can keep the query out of the address.
        expect(
            (
                await fetch(`http://127.0.0.1:${port}/api/suggest/card`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json' },
                    body: JSON.stringify({ q: Q, lang: 'bad' }),
                })
            ).status,
        ).toBe(400);
        expect(
            (
                await fetch(`http://127.0.0.1:${port}/api/summarize`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json' },
                    body: JSON.stringify({ q: Q, results: [], vault: 'short' }),
                })
            ).status,
        ).toBe(400);
    } finally {
        p.kill();
        model.stop(true);
    }
}, 20000);
