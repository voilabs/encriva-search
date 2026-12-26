import { test, expect } from 'bun:test';
import { gunzipSync } from 'node:zlib';
import { svTokens, gzipLive, ndjson } from '../src/routes/shared.ts';
import { webRoutes } from '../src/routes/web.ts';

test('a stream gives each address its token once', () => {
    const sent = new Set();
    const a = svTokens({ results: [{ url: 'https://a.example/1' }, { url: 'https://b.example/2' }] }, sent);
    const b = svTokens({ results: [{ url: 'https://a.example/1' }, { url: 'https://c.example/3' }] }, sent);
    expect(Object.keys(a)).toEqual(['https://a.example/1', 'https://b.example/2']);
    expect(Object.keys(b)).toEqual(['https://c.example/3']);
    expect(svTokens({ results: [{ url: 'https://a.example/1' }] }, sent)).toBeUndefined();
    // Without a set every call seals everything, as before.
    expect(Object.keys(svTokens({ u: 'https://a.example/1' }))).toEqual(['https://a.example/1']);
});

test('live gzip sends each line as soon as it is written', async () => {
    let push;
    const src = new ReadableStream({
        start(c) {
            push = c;
        },
    });
    const reader = gzipLive(src).getReader();
    const enc = new TextEncoder(),
        got = [];
    push.enqueue(enc.encode('{"type":"start"}\n'));
    // The first line can be read before the stream ends: it was flushed, not held for more.
    const first = await reader.read();
    got.push(first.value);
    push.enqueue(enc.encode('{"type":"done"}\n'));
    push.close();
    for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        got.push(value);
    }
    const all = Buffer.concat(got.map((x) => Buffer.from(x)));
    expect(gunzipSync(all).toString()).toBe('{"type":"start"}\n{"type":"done"}\n');
});

test('NDJSON is gzipped only for a browser that takes it', () => {
    const plain = ndjson(
        new ReadableStream(),
        new Request('http://x/', { headers: { 'accept-encoding': 'identity' } }),
    );
    const gz = ndjson(
        new ReadableStream(),
        new Request('http://x/', { headers: { 'accept-encoding': 'gzip, deflate, br' } }),
    );
    expect(plain.headers.get('content-encoding')).toBeNull();
    expect(gz.headers.get('content-encoding')).toBe('gzip');
    expect(ndjson(new ReadableStream()).headers.get('content-encoding')).toBeNull();
});

test('pages carry the public config, with "<" escaped', async () => {
    const res = await webRoutes.handle(new Request('http://localhost/'));
    if (res.status !== 200) return; // no web build in this checkout
    const html = await res.text();
    const m = html.match(/<script id="enc-config" type="application\/json">([^<]*)<\/script><\/head>/);
    expect(m).not.toBeNull();
    const c = JSON.parse(m[1]);
    expect(c).toHaveProperty('locks');
    expect(c).toHaveProperty('spy');
});
