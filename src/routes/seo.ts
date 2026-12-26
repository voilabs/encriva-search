// What search engines read besides the pages: robots.txt, sitemap.xml, and the tags of a page that need
// this server's address (web/src/components/Seo.astro writes the rest when the app is built).
// Every public page exists in each interface language at ?uil=xx: the server writes its title and description
// in that language (src/seo-text.ts) and links the versions to each other (hreflang). Without ?uil= the address
// uses the saved language or negotiates one (src/routes/web.ts), English for one that asks for none, such
// as most crawlers; it is the x-default of the set.
// Only a server with APP_URL is a public site: any other (a dev machine, a private instance) asks to be left
// out of every index.
import { APP } from '../site.js';
import { HSTS } from './shared.js';
import { PUBLIC_PAGES, SEO_TEXT, seoText, type SeoPage } from '../seo-text.js';

/** The pages worth finding through a search engine. Searches, settings and the API never are. */
export { PUBLIC_PAGES };
export const INDEXABLE = !!APP;
export const SEO_LANGS = Object.keys(SEO_TEXT);
/** The fallback when no supported language can be negotiated. */
export const SEO_DEFAULT = 'en';
const BUILT = 'tr';
const known = (lang: string | null | undefined) => (lang && Object.hasOwn(SEO_TEXT, lang) ? lang : null);

/** The address this site is known by: APP_URL, or the one asked for (an onion keeps its own). */
export function siteOrigin(u: URL, https = HSTS > 0 && !u.hostname.endsWith('.onion')): string {
    if (APP && !u.hostname.endsWith('.onion')) return APP.origin;
    return https ? 'https://' + u.host : u.origin;
}

const attr = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
/** A page's own address without its query: what an index should list it as. */
/** The share picture: the README banner without words, one for every language (scripts/og.ts draws it). */
export const OG_IMAGE = '/og/banner.png';
export const canonicalPath = (path: string) => (path.length > 1 ? path.replace(/\/+$/, '') : '/') || '/';
const publicPage = (p: string): SeoPage | null =>
    (PUBLIC_PAGES as readonly string[]).includes(p) ? (p as SeoPage) : null;
/** The address of a public page in a language (?uil=xx), or without one: the English default. */
export const langUrl = (origin: string, p: string, lang: string | null) =>
    origin + p + (lang ? `?uil=${lang}` : '');

/** The tags of a page that need the site's address: where it lives, its picture, its other languages. The home
 *  page also says how to search the site (WebSite with a SearchAction), in its language. `lang` is the ?uil= of
 *  the address (null without one), `shown` the language the page is sent in. */
export function seoTags(
    origin: string,
    path: string,
    lang: string | null = null,
    shown: string | null = lang,
    locked = false,
): string {
    const p = canonicalPath(path),
        pub = publicPage(p),
        l = locked ? null : known(lang),
        cur = known(shown) ?? l ?? SEO_DEFAULT;
    const url = pub ? langUrl(origin, p, l) : origin + p,
        img = origin + OG_IMAGE;
    let out =
        `<link rel="canonical" href="${attr(url)}"><meta property="og:url" content="${attr(url)}">` +
        `<meta property="og:image" content="${attr(img)}"><meta name="twitter:image" content="${attr(img)}">`;
    if (pub && !locked) {
        for (const x of SEO_LANGS)
            out += `<link rel="alternate" hreflang="${x}" href="${attr(langUrl(origin, p, x))}">`;
        out += `<link rel="alternate" hreflang="x-default" href="${attr(langUrl(origin, p, null))}">`;
        for (const x of SEO_LANGS)
            if (x !== cur) out += `<meta property="og:locale:alternate" content="${SEO_TEXT[x]!.locale}">`;
    }
    if (p === '/') {
        const data = {
            '@context': 'https://schema.org',
            '@type': 'WebSite',
            name: 'Encriva',
            alternateName: 'Encriva Search',
            url: langUrl(origin, '/', l),
            inLanguage: cur,
            // Search navigation uses the site's language cookie.
            potentialAction: {
                '@type': 'SearchAction',
                target: { '@type': 'EntryPoint', urlTemplate: origin + '/search?q={search_term_string}' },
                'query-input': 'required name=search_term_string',
            },
        };
        out += `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`;
    }
    return out;
}

/** Compatibility with older, Turkish-only builds. Other pages are
 *  left as built. */
export function localize(html: string, path: string, lang: string | null): string {
    const p = publicPage(canonicalPath(path)),
        l = known(lang),
        want = l ?? SEO_DEFAULT;
    if (!p) return html;
    if (want === BUILT) return html;
    const { title, desc, locale, alt } = seoText(p, want),
        t = attr(title),
        d = attr(desc);
    return html
        .replace(/<title>[^<]*<\/title>/, `<title>${t}</title>`)
        .replace(
            /(<meta (?:name|property)="(?:description|og:description|twitter:description)" content=")[^"]*"/g,
            `$1${d}"`,
        )
        .replace(/(<meta (?:name|property)="(?:og:title|twitter:title)" content=")[^"]*"/g, `$1${t}"`)
        .replace(/(<meta property="og:locale" content=")[^"]*"/, `$1${locale}"`)
        .replace(/(<meta property="og:image:alt" content=")[^"]*"/, `$1${attr(alt)}"`);
}

export function robotsTxt(origin: string): string {
    if (!INDEXABLE) return 'User-agent: *\nDisallow: /\n';
    return [
        'User-agent: *',
        // Every address with a query is a search, a picture or a tile: none of them belongs in an index, and a
        // crawler following them would make this server search for it. The language versions of the public
        // pages (?uil=xx) are the exception, as long as nothing follows (…?uil=en&q=… stays out).
        'Disallow: /*?',
        ...PUBLIC_PAGES.flatMap((p) => [`Allow: ${p}?uil=`, `Disallow: ${p}?uil=*&`]),
        'Disallow: /search',
        'Disallow: /api/',
        'Disallow: /spyview/',
        'Disallow: /settings',
        'Disallow: /vt/',
        'Disallow: /vp/',
        'Disallow: /tile/',
        'Disallow: /glyphs/',
        '',
        `Sitemap: ${origin}/sitemap.xml`,
        '',
    ].join('\n');
}

/** Every public page, without ?uil= and in every language, each listing its other languages. */
export function sitemapXml(origin: string, locked = false): string {
    const urls = PUBLIC_PAGES.flatMap((p) => {
        if (locked) return [`<url><loc>${attr(origin + p)}</loc></url>`];
        const alt =
            SEO_LANGS.map(
                (x) => `<xhtml:link rel="alternate" hreflang="${x}" href="${attr(langUrl(origin, p, x))}"/>`,
            ).join('') +
            `<xhtml:link rel="alternate" hreflang="x-default" href="${attr(langUrl(origin, p, null))}"/>`;
        return [null, ...SEO_LANGS].map(
            (x) =>
                `<url><loc>${attr(langUrl(origin, p, x))}</loc>${alt}${p === '/' && !x ? '<priority>1.0</priority>' : ''}</url>`,
        );
    }).join('');
    return `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">${urls}</urlset>`;
}
