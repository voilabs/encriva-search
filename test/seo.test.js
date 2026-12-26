import { test, expect } from 'bun:test';
import {
    canonicalPath,
    robotsTxt,
    seoTags,
    siteOrigin,
    sitemapXml,
    PUBLIC_PAGES,
} from '../src/routes/seo.ts';

test('the home page says how to search the site, the others only where they live', () => {
    const home = seoTags('https://search.example', '/');
    expect(home).toContain('<link rel="canonical" href="https://search.example/">');
    expect(home).toContain('<meta property="og:image" content="https://search.example/og/banner.png">');
    const data = JSON.parse(home.match(/<script type="application\/ld\+json">(.*?)<\/script>/)[1]);
    expect(data['@type']).toBe('WebSite');
    expect(data.potentialAction.target.urlTemplate).toBe(
        'https://search.example/search?q={search_term_string}',
    );
    expect(data.potentialAction['query-input']).toBe('required name=search_term_string');
    const privacy = seoTags('https://search.example', '/privacy/');
    expect(privacy).toContain('href="https://search.example/privacy"');
    expect(privacy).not.toContain('ld+json');
});

test('a canonical address has no trailing slash and no query', () => {
    expect(canonicalPath('/')).toBe('/');
    expect(canonicalPath('/maps/')).toBe('/maps');
    expect(canonicalPath('/credits')).toBe('/credits');
});

test('the address is never taken from text that could close a tag', () => {
    expect(seoTags('https://a.example"><script>', '/')).not.toContain('"><script>');
});

test('without APP_URL nothing may be indexed; with it searches stay out and the sitemap is offered', () => {
    // The tests run without APP_URL: a private instance.
    expect(robotsTxt('http://localhost:8888')).toBe('User-agent: *\nDisallow: /\n');
    expect(siteOrigin(new URL('http://localhost:8888/x'), false)).toBe('http://localhost:8888');
    expect(siteOrigin(new URL('http://a.example/x'), true)).toBe('https://a.example');
    const map = sitemapXml('https://search.example');
    for (const p of PUBLIC_PAGES) expect(map).toContain(`<loc>https://search.example${p}</loc>`);
    expect(map).not.toContain('example/search');
});

import { readFileSync } from 'node:fs';
import { localize, langUrl, SEO_LANGS } from '../src/routes/seo.ts';
import { SEO_TEXT } from '../src/seo-text.ts';
import { UI_CODES } from '../src/routes/web.ts';
import { LANGS, LOCALES } from '../src/locales.ts';
import { langFromUrl, langParams } from '../web/src/lib/search.ts';

test('every interface language has its SEO text, with the page names the app uses', () => {
    expect([...SEO_LANGS].sort()).toEqual([...UI_CODES].sort());
    for (const l of SEO_LANGS) {
        expect(SEO_TEXT[l].locale).toBe(LOCALES[l].replace('-', '_'));
        if (l === 'tr') continue;
        const dict = JSON.parse(readFileSync(new URL(`../web/src/i18n/${l}.json`, import.meta.url), 'utf8'));
        expect([dict['AI Modu'], dict['Haritalar'], dict['Gizlilik'], dict['Teşekkürler']]).toEqual(
            Object.values(SEO_TEXT[l].names),
        );
        expect(dict['Anonim meta arama motoru']).toBe(SEO_TEXT[l].tagline); // the tab title once the language changes
    }
});

test('a public page in another language says so, and links its other languages', () => {
    const built =
        '<title>Encriva — Anonim meta arama motoru</title><meta name="description" content="tr"><meta property="og:title" content="x"><meta property="og:description" content="tr"><meta name="twitter:description" content="tr"><meta property="og:locale" content="tr_TR"><link rel="search" type="application/opensearchdescription+xml" href="/opensearch.xml" title="Encriva">';
    const en = localize(built, '/', 'en');
    expect(en).toContain('<title>Encriva — Anonymous metasearch engine</title>');
    expect(en).toContain('<meta property="og:locale" content="en_US">');
    expect(en).toContain('href="/opensearch.xml"');
    expect(en).not.toContain('content="tr"');
    expect(localize(built, '/search', 'en')).toBe(built); // not a public page
    // Without ?uil= the tags are English; ?uil=tr keeps the Turkish the page was built with.
    const bare = localize(built, '/', null);
    expect(bare).toContain('<title>Encriva — Anonymous metasearch engine</title>');
    expect(bare).toContain('<meta property="og:locale" content="en_US">');
    expect(bare).toContain('href="/opensearch.xml"');
    expect(localize(built, '/', 'tr')).toBe(built);
    expect(localize(built, '/', 'xx')).toBe(bare);
    const tags = seoTags('https://s.example', '/maps', 'de');
    expect(tags).toContain('<link rel="canonical" href="https://s.example/maps?uil=de">');
    expect(tags).toContain('<link rel="alternate" hreflang="en" href="https://s.example/maps?uil=en">');
    expect(tags).toContain('<link rel="alternate" hreflang="x-default" href="https://s.example/maps">');
    const home = JSON.parse(seoTags('https://s.example', '/', 'ja').match(/ld\+json">(.*?)<\/script>/)[1]);
    expect(home.potentialAction.target.urlTemplate).toBe('https://s.example/search?q={search_term_string}');
    expect(home.inLanguage).toBe('ja');
    expect(langUrl('https://s.example', '/', 'tr')).toBe('https://s.example/?uil=tr');
    expect(langUrl('https://s.example', '/', null)).toBe('https://s.example/');
    const def = JSON.parse(seoTags('https://s.example', '/').match(/ld\+json">(.*?)<\/script>/)[1]);
    expect(def.inLanguage).toBe('en');
    expect(seoTags('https://s.example', '/maps', 'tr')).toContain(
        '<link rel="canonical" href="https://s.example/maps?uil=tr">',
    );
});

test('the sitemap lists every page in every language', () => {
    const map = sitemapXml('https://s.example');
    expect(map).toContain('<loc>https://s.example/privacy?uil=fr</loc>');
    expect(map).toContain('hreflang="zh" href="https://s.example/credits?uil=zh"');
    expect(map).toContain('<loc>https://s.example/privacy?uil=tr</loc>');
    expect(map.match(/<url>/g).length).toBe(PUBLIC_PAGES.length * (SEO_LANGS.length + 1)); // + the default
});

test('gl and hl pick the region and language of the results', () => {
    const q = (s) => new URLSearchParams(s);
    expect(langFromUrl(q('q=a&gl=de'), 'tr-TR')).toBe('de-DE');
    expect(langFromUrl(q('q=a&gl=us&uil=en'), 'tr-TR')).toBe('en-US');
    expect(langFromUrl(q('q=a&gl=gb'), 'en-US')).toBe('en-GB');
    expect(langFromUrl(q('q=a&gl=ch&hl=fr'), 'tr-TR')).toBe('fr-CH');
    expect(langFromUrl(q('q=a&gl=in&hl=hi'), 'tr-TR')).toBe('hi-IN');
    expect(langFromUrl(q('q=a&uil=en'), 'tr-TR')).toBe(''); // the interface only
    expect(langFromUrl(q('q=a&gl=zz'), 'tr-TR')).toBe('');
    expect(langFromUrl(q('q=a&gl=../x'), 'tr-TR')).toBe('');
    // Written back so that reading the link gives the same language.
    expect(langFromUrl(q('hl=fr_CA'), 'en-US')).toBe('fr-CA');
    expect(langFromUrl(q('gl=in&uil=hi'), 'en-US')).toBe('en-IN');
    for (const [code] of LANGS) {
        const back = langFromUrl(new URLSearchParams(langParams(code, 'tr-TR')), 'tr-TR');
        expect(back || 'tr-TR').toBe(code);
    }
    expect(langParams('tr-TR', 'tr-TR')).toEqual([]);
});

import { acceptLang, pageLang } from '../src/routes/web.ts';

test('the browser language picks the page language when the address and the operator name none', () => {
    expect(acceptLang('de-DE,de;q=0.9,en;q=0.8')).toBe('de');
    expect(acceptLang('fr-CH, fr;q=0.9, en;q=0.8, de;q=0.7, *;q=0.5')).toBe('fr');
    expect(acceptLang('en;q=0.5, tr-TR')).toBe('tr'); // by q, not by order
    expect(acceptLang('xx-YY, sv;q=0.9, ja;q=0.1')).toBe('ja'); // the first we have
    expect(acceptLang('*')).toBe(null);
    expect(acceptLang(null)).toBe(null);
    const u = (s) => new URL('http://a.example/' + s);
    expect(pageLang(u(''), 'de-DE,de;q=0.9', null)).toEqual({ asked: null, lang: 'de', auto: true });
    expect(pageLang(u(''), null, null)).toEqual({ asked: null, lang: 'en', auto: true }); // a crawler
    expect(pageLang(u('?uil=ja'), 'de', null)).toEqual({ asked: 'ja', lang: 'ja', auto: false });
    expect(pageLang(u(''), 'de', 'tr')).toEqual({ asked: null, lang: 'tr', auto: false }); // ENC_UI=tr
    // The address without ?uil= stays the canonical one, whatever language it was sent in.
    const tags = seoTags('https://s.example', '/', null, 'de');
    expect(tags).toContain('<link rel="canonical" href="https://s.example/">');
    expect(JSON.parse(tags.match(/ld\+json">(.*?)<\/script>/)[1]).inLanguage).toBe('de');
    expect(tags).not.toContain('og:locale:alternate" content="de_DE"');
});

test('one share picture without words serves every language', () => {
    expect(seoTags('https://s.example', '/', null, 'de')).toContain(
        '<meta property="og:image" content="https://s.example/og/banner.png">',
    );
    expect(seoTags('https://s.example', '/maps', 'ja')).toContain(
        '<meta name="twitter:image" content="https://s.example/og/banner.png">',
    );
    const built = '<meta property="og:image:alt" content="Encriva">';
    expect(localize(built, '/', 'fr')).toBe(built);
    for (const f of ['og/banner.png', 'og.png'])
        expect(
            readFileSync(new URL(`../web/public/${f}`, import.meta.url))
                .subarray(1, 4)
                .toString(),
        ).toBe('PNG');
});

test('invalid weights, rejected languages and operator locks cannot override detection', () => {
    expect(acceptLang('fr;Q=0,de;q=2,tr;q=.7,fr-CA;q=0.7')).toBe('tr');
    expect(acceptLang('en;q=bad, zh-Hant-TW;Q=0.8')).toBe('zh');
    expect(acceptLang('de-<x>,en;q=0')).toBeNull();
    const u = new URL('https://s.example/?uil=ja');
    expect(pageLang(u, 'en', 'de', true)).toEqual({ asked: null, lang: 'de', auto: false });
    expect(pageLang(u, 'en', null, true)).toEqual({ asked: null, lang: 'en', auto: true });
    expect(pageLang(u, 'en', 'de', false, 'fr').lang).toBe('ja');
    expect(pageLang(u, 'en', 'de', true, 'fr').lang).toBe('de');
    expect(pageLang(new URL(u.origin), 'en', 'de', false, 'fr').lang).toBe('fr');
    expect(seoTags(u.origin, '/', null, 'de', true)).not.toContain('hreflang');
    expect(sitemapXml(u.origin, true)).not.toContain('uil=');
});
