// What the app sends to its server: the query travels in POST bodies, never in a request address;
// the page address is /search?q=… and links from before, with #q=…, still open.
import { test, expect, afterAll, mock } from 'bun:test';
import { join } from 'node:path';

const Q = 'gizli arama kelimesi';
const seen = [];
const realFetch = globalThis.fetch;
afterAll(() => {
    globalThis.fetch = realFetch;
});
globalThis.fetch = Object.assign(
    async (url, init = {}) => {
        seen.push({ url: String(url), method: init.method ?? 'GET', body: String(init.body ?? '') });
        if (String(url).startsWith('/api/stream'))
            return new Response(JSON.stringify({ type: 'done', query: Q, results: [], engines: {} }) + '\n');
        if (String(url).startsWith('/api/suggest/card')) return Response.json({ none: true });
        if (String(url).startsWith('/api/suggest')) return Response.json([]);
        return Response.json({});
    },
    { preconnect() {} },
);
// i18n.ts loads its strings through Vite's import.meta.glob, which bun has not: a stand-in.
// It re-exports src/locales, and bun's mock reaches those bindings in every later test file:
// keep the real language data, stub only what needs Vite.
const locales = await import('../src/locales.ts');
mock.module(join(import.meta.dir, '../web/src/lib/i18n.ts'), () => ({
    UI_LANGS: locales.UI_LANGS,
    UI_CODES: locales.UI_CODES,
    LOCALES: locales.LOCALES,
    pickUiLang: locales.pickUiLang,
    T: (k) => k,
    TX: (k) => k,
    locale: () => 'tr-TR',
    uiLang: () => 'tr',
    num: String,
    setUiLang: async () => {},
    useUiLang: () => {},
    TN: (k) => k,
}));
const s = await import('../web/src/lib/search.ts');

test('search, suggestions and the suggestion card carry the query in the body only', async () => {
    seen.length = 0; // the settings module asks /api/config on load
    const ac = new AbortController();
    for await (const _ of s.streamSearch(Q, 1, 'web', ac.signal)) {
    }
    await s.suggest(Q, 'tr-TR', ac.signal);
    await s.suggestCard(Q, 'tr-TR', ac.signal);
    const reqs = seen.filter((r) => r.url.startsWith('/'));
    expect(reqs.length).toBe(3);
    for (const r of reqs) {
        expect(decodeURIComponent(r.url)).not.toContain('gizli');
        expect(r.method).toBe('POST');
        expect(r.body).toContain(Q);
        expect(r.body).not.toContain('seal');
    }
});

test('the page address is /search?q=…, and an old #q= link still gives its query', () => {
    expect(
        s.pageUrl(Q, [
            ['c', 'news'],
            ['p', 2],
        ]),
    ).toBe('/search?q=' + encodeURIComponent(Q) + '&c=news&p=2');
    expect(
        s.pageUrl('', [
            ['c', 'ai'],
            ['id', 7],
        ]),
    ).toBe('/search?c=ai&id=7');
    expect(s.pageUrl('')).toBe('/search');
    globalThis.location = new URL('http://x/search?q=' + encodeURIComponent(Q));
    expect(s.urlQuery()).toBe(Q);
    globalThis.location = new URL('http://x/search?c=news#q=' + encodeURIComponent(Q));
    expect(s.urlQuery()).toBe(Q);
});
