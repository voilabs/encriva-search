// What the browser loads: the app's own files (the Astro build, kept in memory), the proxied
// pictures and site icons, and the description for the browser's search bar.
import { Elysia, t } from 'elysia';
import { join, normalize, relative, isAbsolute, sep } from 'node:path';
import { serveFullImage, serveImage } from '../imgproxy.js';
import { serveFavicon } from '../favicon.js';
import { SEC, TorFlag, torWanted } from './shared.js';
import { publicConfig, DEFAULTS as OP_DEFAULTS, LOCKS as OP_LOCKS } from '../config.js';
import { UI_CODES, pickUiLang as uiParam } from '../locales.js';
import { PAGE_PATHS, SEO_TEXT } from '../seo-text.js';
import { INDEXABLE, SEO_DEFAULT, localize, robotsTxt, seoTags, siteOrigin, sitemapXml } from './seo.js';

export const DIST = normalize(process.env.WEB_DIST || join(import.meta.dir, '../../web/dist'));

type StaticFile = { body: Uint8Array<ArrayBuffer>; type: string; immutable: boolean; at: number };
const staticCache = new Map<string, StaticFile>();
async function staticFile(pathname: string): Promise<StaticFile | null> {
    if (pathname.endsWith('/')) pathname += 'index.html';
    let decoded: string;
    try {
        decoded = decodeURIComponent(pathname);
    } catch {
        return null;
    } // bad %-escape: 404, not 500
    const file = normalize(join(DIST, decoded));
    const rel = relative(DIST, file);
    if (!rel || isAbsolute(rel) || rel === '..' || rel.startsWith('..' + sep) || rel.startsWith('../'))
        return null;
    // Files under /_astro/ have their content in the name; the others are read again once they change, so a
    // rebuild never leaves an old page pointing at parts that are gone.
    const f = Bun.file(file),
        hit = staticCache.get(file);
    if (hit && (hit.immutable || hit.at === f.lastModified)) return hit;
    const entry = (await f.exists())
        ? {
              body: new Uint8Array(await f.arrayBuffer()),
              type: f.type || 'application/octet-stream',
              immutable: pathname.startsWith('/_astro/'),
              at: f.lastModified,
          }
        : null;
    // Only what exists is kept: a file asked for while the web app is being rebuilt would stay missing for good
    // (the map then fell back to its plain raster tiles).
    if (entry) staticCache.set(file, entry);
    return entry;
}

/** A browser asking for a page gets our own 404/429/500 page; API calls, pictures and scripts keep the short text reply. */
const wantsPage = (request: Request, path: string) =>
    !path.startsWith('/api/') && (request.headers.get('accept') || '').includes('text/html');

export async function errorPage(
    request: Request,
    status: 404 | 429 | 500,
    headers: Record<string, string> = {},
): Promise<Response | null> {
    const u = new URL(request.url);
    if (!wantsPage(request, u.pathname)) return null;
    const pl = requestLang(request, u);
    const f = await pageFile('/' + status, pl.lang);
    if (!f) return null;
    return new Response(page(f.body, pl, siteOrigin(u), '/' + status), {
        status,
        headers: {
            ...SEC,
            ...headers,
            ...languageHeaders(pl),
            'content-type': 'text/html; charset=utf-8',
            'cache-control': 'no-store',
        },
    });
}

/** The browser's own search bar. Behind TLS (HSTS_MAX_AGE) it is given the https:// address. */
function openSearch(u: URL, { lang }: ReturnType<typeof pageLang>) {
    const origin = siteOrigin(u),
        desc = SEO_TEXT[lang]!.tagline.replaceAll('&', '&amp;').replaceAll('<', '&lt;');
    return `<?xml version="1.0"?><OpenSearchDescription xmlns="http://a9.com/-/spec/opensearch/1.1/"><ShortName>Encriva</ShortName><Description>${desc}</Description><Language>${lang}</Language><Url type="text/html" method="get" template="${origin}/search?q={searchTerms}"/></OpenSearchDescription>`;
}

export { UI_CODES, uiParam };
const SITE_UI = uiParam(OP_DEFAULTS.ui);
const LOCKED = Object.hasOwn(OP_LOCKS, 'ui');

/** Highest quality supported language. Equal weights preserve the browser's order. */
export function acceptLang(header: string | null): string | null {
    let selected: string | null = null,
        best = 0;
    for (const entry of (header ?? '').split(',')) {
        const [tag, ...params] = entry.split(';');
        const code = uiParam(tag);
        if (!code) continue;
        const weight = params.find((p) => /^\s*q\s*=/i.test(p));
        const raw = weight?.slice(weight.indexOf('=') + 1).trim();
        if (weight && !/^(?:0(?:\.\d{0,3})?|1(?:\.0{0,3})?|\.\d{1,3})$/.test(raw ?? '')) continue;
        const quality = Number(raw ?? 1);
        if (quality > best) {
            selected = code;
            best = quality;
        }
    }
    return selected;
}

/** A lock also disables URL overrides when the operator left detection automatic. */
export function pageLang(
    u: URL,
    accept: string | null,
    site = SITE_UI,
    locked = LOCKED,
    saved: string | null = null,
) {
    const asked = locked ? null : uiParam(u.searchParams.get('uil'));
    const choice = asked ?? (locked ? null : uiParam(saved));
    return { asked, lang: choice ?? site ?? acceptLang(accept) ?? SEO_DEFAULT, auto: !choice && !site };
}

// No session or identifier. Only accept the canonical two-letter values we issue.
function readUiCookie(request: Request) {
    const code = /(?:^|;)\s*encriva_ui=([a-z]{2})(?:;|$)/.exec(request.headers.get('cookie') ?? '')?.[1];
    return uiParam(code);
}

function uiCookie(u: URL, lang: string | null) {
    // Allow HTTP for local development only. A public TLS proxy may connect to Bun over HTTP.
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname) && u.protocol === 'http:';
    return `encriva_ui=${lang ?? ''}; Path=/; Max-Age=${lang ? 180 * 86400 : 0}; HttpOnly; SameSite=Lax${local ? '' : '; Secure'}`;
}

function requestLang(request: Request, u: URL) {
    const saved = LOCKED ? null : readUiCookie(request);
    const selected = pageLang(u, request.headers.get('accept-language'), SITE_UI, LOCKED, saved);
    return { ...selected, saved };
}
type Selection = ReturnType<typeof requestLang>;

function languageHeaders(pl: Selection) {
    const vary = [!pl.asked && !LOCKED && 'cookie', !pl.asked && !SITE_UI && 'accept-language']
        .filter(Boolean)
        .join(', ');
    return { 'content-language': pl.lang, ...(vary && { vary }) };
}

// Settings writes only its UI code. JSON and a same-origin request prevent cross-site form submissions.
function changeLanguage(request: Request, body: { ui: string | null }) {
    const u = new URL(request.url),
        origin = request.headers.get('origin');
    const source = request.headers.get('sec-fetch-site');
    if (
        (source && source !== 'same-origin') ||
        (origin !== u.origin && origin !== siteOrigin(u)) ||
        request.headers.get('content-type')?.split(';')[0]?.trim() !== 'application/json'
    )
        return new Response(null, { status: 403, headers: SEC });
    const lang = uiParam(body.ui);
    if (body.ui !== null && !lang) return new Response(null, { status: 400, headers: SEC });
    if (LOCKED && lang) return new Response(null, { status: 403, headers: SEC });
    return new Response(null, { status: 204, headers: { ...SEC, 'set-cookie': uiCookie(u, lang) } });
}

async function pageFile(path: string, lang: string) {
    const slug = path.slice(1) || 'index';
    if (lang !== 'tr') {
        const variant = await staticFile('/localized/' + lang + '/' + slug + '/');
        if (variant) return variant;
    }
    return staticFile(path === '/404' || path === '/500' ? path + '.html' : path === '/' ? '/' : path + '/');
}

const decoder = new TextDecoder(),
    encoder = new TextEncoder();
// The operator's defaults and locks (/api/config) go into every page, so the app has them at once and a
// search does not wait for one more request first (web/src/lib/settings.ts reads #enc-config).
// They are fixed at startup; "<" is escaped so nothing in them can close the tag.
const CONFIG_TAG = `<script id="enc-config" type="application/json">${JSON.stringify(publicConfig()).replace(/</g, '\\u003c')}</script>`;
const pages = new WeakMap<Uint8Array, Map<string, Uint8Array<ArrayBuffer>>>();
/** A page as sent: the config and the tags that need this site's address (src/routes/seo.ts) in its head,
 *  its title and description in its language, and that language in <html lang> before any script runs. */
function page(
    body: Uint8Array,
    { asked, lang, auto, saved }: Selection,
    origin: string,
    path: string,
): Uint8Array<ArrayBuffer> {
    let made = pages.get(body);
    if (!made) pages.set(body, (made = new Map()));
    const key = `${asked ?? ''}|${lang}|${auto}|${!!saved}|${origin}|${path}`,
        hit = made.get(key);
    if (hit) return hit;
    let html = decoder.decode(body);
    html = html.replace(
        /<html lang="[^"]*"/,
        `<html lang="${lang}"${auto ? ` data-ui-auto="${lang}"` : ''}${LOCKED ? ' data-ui-locked' : saved ? ' data-ui-cookie' : ''}`,
    );
    if (!html.includes('data-render-ui="' + lang + '"')) html = localize(html, path, lang);
    html = html.includes('</head>')
        ? html.replace('</head>', () => seoTags(origin, path, asked, lang, LOCKED) + CONFIG_TAG + '</head>')
        : html;
    const out = encoder.encode(html);
    if (made.size >= 64) made.clear(); // the settings page answers many paths; a few dozen is plenty to keep
    made.set(key, out);
    return out;
}

const Signed = () =>
    t.Object({ u: t.String({ maxLength: 4000 }), s: t.String({ maxLength: 64 }), t: TorFlag() });

export const webRoutes = new Elysia({ name: 'ose-web' })
    // t=1: the user's Tor-only mode; these fetches then go through Tor too (or not at all).
    .get('/img', ({ query }) => serveImage(query.u, query.s, torWanted(query.t)), { query: Signed() })
    .get('/img/full', ({ query }) => serveFullImage(query.u, query.s, torWanted(query.t)), {
        query: Signed(),
    })
    .get('/favicon', ({ query }) => serveFavicon(query.h, torWanted(query.t)), {
        query: t.Object({ h: t.String({ maxLength: 253 }), t: TorFlag() }),
    })

    .post('/api/ui-language', ({ request, body }) => changeLanguage(request, body), {
        body: t.Object(
            { ui: t.Union([t.String({ maxLength: 20 }), t.Null()]) },
            { additionalProperties: false },
        ),
    })

    .get('/robots.txt', ({ request, set }) => {
        set.headers['content-type'] = 'text/plain; charset=utf-8';
        return robotsTxt(siteOrigin(new URL(request.url)));
    })
    .get('/sitemap.xml', ({ request, set }) => {
        set.headers['content-type'] = 'application/xml; charset=utf-8';
        return sitemapXml(siteOrigin(new URL(request.url)), LOCKED);
    })

    .get('/opensearch.xml', ({ request, set }) => {
        set.headers['content-type'] = 'application/opensearchdescription+xml';
        const u = new URL(request.url),
            pl = requestLang(request, u);
        Object.assign(set.headers, languageHeaders(pl));
        return openSearch(u, pl);
    })

    .get('/*', async ({ request, set }) => {
        const u = new URL(request.url),
            path = u.pathname;
        const route = path.replace(/\/index\.html$|\/$/, '') || '/';
        const name = /^\/settings(?:\/[a-z-]+){1,2}$/.test(route)
            ? '/settings'
            : route.replace(/^\/(404|500)\.html$/, '/$1');
        const isPage = PAGE_PATHS.includes(name);
        const pl = isPage || path === '/manifest.webmanifest' ? requestLang(request, u) : null;
        const f = isPage
            ? await pageFile(name, pl!.lang)
            : path.startsWith('/localized/')
              ? null
              : await staticFile(path);
        if (!f || (!isPage && f.type.startsWith('text/html')))
            return (await errorPage(request, 404)) ?? ((set.status = 404), 'not found');
        if (!isPage && pl) {
            const manifest = JSON.parse(decoder.decode(f.body));
            return Response.json(
                { ...manifest, lang: pl.lang, description: SEO_TEXT[pl.lang]!.tagline },
                {
                    headers: {
                        ...SEC,
                        ...languageHeaders(pl),
                        'content-type': 'application/manifest+json',
                        'cache-control': 'no-store',
                    },
                },
            );
        }
        return new Response(
            pl ? page(f.body, pl, siteOrigin(u), name) : (f.body as Uint8Array<ArrayBuffer>),
            {
                // Without APP_URL this is not a public site: no index may list it, whatever the page says.
                headers: {
                    ...SEC,
                    'content-type': f.type,
                    'cache-control': f.immutable ? 'public, max-age=31536000, immutable' : 'no-store',
                    ...(isPage && !INDEXABLE && { 'x-robots-tag': 'noindex, nofollow' }),
                    ...(pl && languageHeaders(pl)),
                    // Never persist a preview, preload, error or asset request as a user's choice.
                    ...(pl?.asked &&
                        pl.asked !== pl.saved &&
                        request.method === 'GET' &&
                        !request.headers.has('sec-purpose') &&
                        !request.headers.has('purpose') &&
                        (!request.headers.has('sec-fetch-dest') ||
                            request.headers.get('sec-fetch-dest') === 'document') && {
                            'set-cookie': uiCookie(u, pl.asked),
                        }),
                },
            },
        );
    });
