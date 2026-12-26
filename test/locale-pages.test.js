import { expect, test } from 'bun:test';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { DIST, UI_CODES, webRoutes, errorPage } from '../src/routes/web.ts';
import { PAGE_PATHS, PUBLIC_PAGES, SEO_TEXT, seoText } from '../src/seo-text.ts';

const request = (path, lang = 'en') =>
    new Request('http://localhost' + path, {
        headers: { accept: 'text/html', 'accept-language': lang },
    });
const get = (path, lang) => webRoutes.handle(request(path, lang));

// The server can also be tested from a checkout before the Astro build exists.
const built = test.skipIf(!existsSync(join(DIST, 'index.html')));
built('the first response, head and prerendered language match for every page and dictionary', async () => {
    for (const lang of UI_CODES) {
        for (const path of PAGE_PATHS) {
            const res = await get(path + '?uil=' + lang + '&q=never-publish-this');
            const html = await res.text();
            expect(res.status).toBe(200);
            expect(res.headers.get('content-language')).toBe(lang);
            expect(html).toContain(
                '<html lang="' + lang + '" data-render-ui="' + lang + '" data-page="' + path + '"',
            );
            expect(html).toContain('property="og:locale" content="' + SEO_TEXT[lang].locale + '"');
            expect(html).toContain('href="/opensearch.xml"');
            expect(html).toContain('/og/banner.png');
            expect(html).not.toContain('never-publish-this');
            if (PUBLIC_PAGES.includes(path)) {
                const text = seoText(path, lang);
                expect(html).toContain('<title>' + text.title + '</title>');
                expect(html).toContain(
                    'name="description" content="' +
                        text.desc.replaceAll('&', '&amp;').replaceAll('"', '&quot;') +
                        '"',
                );
                expect(html).toContain('property="og:title" content="' + text.title + '"');
                expect(html).toContain('name="twitter:title" content="' + text.title + '"');
            } else expect(html).toContain('content="noindex, follow"');
        }
    }
});
built('automatic language, explicit links, errors and nested settings stay separate', async () => {
    const de = await get('/', 'de-AT');
    expect(de.headers.get('vary')).toBe('cookie, accept-language');
    expect(de.headers.get('set-cookie')).toBeNull();
    expect(await de.text()).toContain('>Datenschutz</a>');
    const ja = await get('/settings/engines/status?uil=ja', 'de');
    expect(await ja.text()).toContain('<title>設定 — Encriva</title>');
    for (const status of [404, 429, 500]) {
        const res = await errorPage(request('/missing', 'fr-CA'), status);
        expect(res.status).toBe(status);
        expect(res.headers.get('content-language')).toBe('fr');
        expect(await res.text()).toContain('property="og:locale" content="fr_FR"');
    }
    const manifest = await get('/manifest.webmanifest?uil=ko');
    expect((await manifest.json()).lang).toBe('ko');
});
test('OpenSearch describes the selected language without adding language codes to searches', async () => {
    const xml = await (await get('/opensearch.xml?uil=fr-CA')).text();
    expect(xml).toContain('<Language>fr</Language>');
    expect(xml).toContain('/search?q={searchTerms}"');
    expect(await (await get('/opensearch.xml', 'de')).text()).not.toContain('uil=');
});

const visit = (path, cookie = '', extra = {}) =>
    webRoutes.handle(
        new Request('https://search.example' + path, {
            headers: { accept: 'text/html', 'accept-language': 'de-AT', cookie, ...extra },
        }),
    );

built('the cookie selects the first HTML and metadata with or without a search query', async () => {
    const chosen = await visit('/?uil=fr_CA', 'encriva_ui=it');
    expect(chosen.headers.get('set-cookie')).toBe(
        'encriva_ui=fr; Path=/; Max-Age=15552000; HttpOnly; SameSite=Lax; Secure',
    );
    expect(chosen.headers.get('content-language')).toBe('fr');
    for (const path of [
        '/',
        '/?q=test',
        '/search?q=test&gl=de',
        '/maps?q=test',
        '/settings/general',
        '/privacy',
        '/missing',
    ]) {
        const response = await visit(path, 'other=1; encriva_ui=fr; x=2');
        expect(response.headers.get('content-language')).toBe('fr');
        expect(response.headers.get('set-cookie')).toBeNull();
        const html = await response.text();
        expect(html).toContain('<html lang="fr" data-ui-cookie');
        expect(html).toContain('property="og:locale" content="fr_FR"');
        expect(html).toContain('/og/banner.png');
        expect(html).not.toContain('?q=test');
        if (path === '/') expect(html).toContain('rel="canonical" href="https://search.example/"');
    }
    expect((await (await visit('/manifest.webmanifest', 'encriva_ui=ja')).json()).lang).toBe('ja');
    expect(await (await visit('/opensearch.xml', 'encriva_ui=ja')).text()).toContain(
        '<Language>ja</Language>',
    );
    expect((await visit('/?uil=xx', 'encriva_ui=fr')).headers.get('content-language')).toBe('fr');
    for (const value of ['encriva_ui=xx', 'encriva_ui=fr-CA', 'fake_encriva_ui=fr', 'encriva_ui=tr%0D']) {
        const r = await visit('/', value);
        expect(r.headers.get('content-language')).toBe('de');
        expect(r.headers.get('set-cookie')).toBeNull();
    }
    for (const path of ['/opensearch.xml', '/manifest.webmanifest', '/missing', '/favicon.svg']) {
        expect((await visit(path + '?uil=ja')).headers.get('set-cookie')).toBeNull();
    }
    expect((await visit('/?uil=ja', '', { 'sec-purpose': 'prefetch' })).headers.get('set-cookie')).toBeNull();
});

test('settings writes and clears only the UI preference, with same-origin validation', async () => {
    const post = (ui, origin = 'https://search.example', site = 'same-origin') =>
        webRoutes.handle(
            new Request('https://search.example/api/ui-language', {
                method: 'POST',
                headers: { origin, 'sec-fetch-site': site, 'content-type': 'application/json' },
                body: JSON.stringify({ ui }),
            }),
        );
    const selected = await post('pt-BR');
    expect(selected.status).toBe(204);
    expect(selected.headers.get('set-cookie')).toBe(
        'encriva_ui=pt; Path=/; Max-Age=15552000; HttpOnly; SameSite=Lax; Secure',
    );
    expect((await post(null)).headers.get('set-cookie')).toBe(
        'encriva_ui=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax; Secure',
    );
    for (const res of [
        await post('fr;', undefined),
        await post('zz'),
        await post('tr', 'https://other.example'),
        await post('ja', undefined, 'cross-site'),
    ]) {
        expect(res.status).toBeGreaterThanOrEqual(400);
        expect(res.headers.get('set-cookie')).toBeNull();
    }
});
