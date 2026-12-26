import { panelFrom, mergePanels, type Panel } from './panel.js';
import { load as loadHtml, type Query } from './lib/html.js';
import { ENGINES, STRICT_CATS } from './engines/index.js';
import { Blocked } from './engines/own/kit.js';
import { fetchText, pickProfile, TOR_PROXY, TOR_MODE, egress, currentProxy } from './http.js';
import { guardedFetchText, assertPublicUrl, pinTo } from './netguard.js';
import { fullImage, proxied } from './imgproxy.js';
import { cleanPlace } from './place.js';
import { rank as rankWeb, trustOf, isSolid, intent } from './rank.js';
import { box, qid, unbox } from './vault.js';
import type { Engine, EngineOptions, ImgFilter, RawResult, RawResults, Request } from './engines/types.js';
import type { PlaceInfo } from './place.js';

type Route = 'direct' | 'tor';
type Health = {
    ok: number;
    fail: number;
    blocks: number;
    latency: number;
    success: number;
    quality: number;
    openUntil: number;
    backoff: number;
    profile: number | null;
};

/** Options of one search. `extra`: the user's own engines; `mix`: a user category across categories. */
export type SearchOptions = EngineOptions & {
    budget: number;
    category: string;
    engines?: string[] | null;
    exclude?: string[];
    tor?: boolean;
    mix?: boolean;
    extra?: Engine[];
    gcse?: { cx?: string; key?: string } | null;
};

/** A result after merging: one page, with every engine that found it. */
export type Hit = {
    url: string;
    title: string;
    content: string;
    engines: string[];
    score: number;
    host?: string;
    thumb?: string;
    img?: string;
    w?: number;
    h?: number;
    full?: string;
    length?: string;
    geo?: [number, number];
    place?: PlaceInfo;
    at?: number;
    src?: string;
    magnet?: string;
    nav?: boolean;
    sitelinks?: { url: string; title: string; content: string }[];
    siteHost?: string;
    votes?: { id: string; rank: number; trust: number }[];
    cg?: number;
    tg?: number;
    intent?: number;
    [k: string]: unknown;
};

/** How one engine did in a search. */
export type EngineStatus = {
    status: string;
    route?: Route;
    ms?: number;
    count?: number;
    strategy?: number | string;
    code?: number;
    error?: string;
    retried?: { from: Route; status: string; code?: number; ms: number };
};

export type SearchEvent = { type: string; [k: string]: unknown };
export type SearchResult = {
    query: string;
    page?: number;
    category?: string;
    results: Hit[];
    engines: Record<string, EngineStatus>;
    ms?: number;
    correction?: string;
    panel?: Panel;
    notice?: string;
    cached?: boolean;
    stale?: boolean;
};

/** What runEngine gives back. */
type Run = {
    status: string;
    ms: number;
    results?: Result[];
    code?: number;
    error?: string;
    strategy?: number | string;
    fix?: string;
    panel?: Panel | null;
    skip?: boolean;
};
/** A result that passed validResults: an http(s) url and a title. */
type Result = RawResult & { url: string; title: string; content?: string; length?: string };

// ---------- Health registry (memory only, no query data) ----------
// EWMA latency + success, circuit breaker with exponential backoff + jitter,
// adaptive per-engine timeout, sticky "working" UA profile per engine.
// Each engine has two independent routes: 'direct' and 'tor' (when TOR_PROXY is set).
// A route blocked by CAPTCHA/429 opens its own circuit; the engine stays usable
// as long as one route is closed, so blocks on our IP fail over to Tor automatically.
const health = new Map<string, Health>();
// TOR_MODE: 'fallback' (default) direct first, Tor when blocked · 'prefer' Tor first, direct
// when Tor is blocked · 'always' Tor only (most private; engines that block Tor get suspended).
const ROUTES: Route[] = !TOR_PROXY
    ? ['direct']
    : TOR_MODE === 'always'
      ? ['tor']
      : TOR_MODE === 'prefer'
        ? ['tor', 'direct']
        : ['direct', 'tor'];
const SLOW_FIRST = ROUTES[0] === 'tor';
const newHealth = (route: Route): Health => ({
    ok: 0,
    fail: 0,
    blocks: 0,
    latency: route === 'tor' ? 2000 : 800,
    success: 1,
    quality: 1,
    openUntil: 0,
    backoff: 0,
    profile: null,
});
for (const e of ENGINES) for (const r of ROUTES) health.set(`${e.id}:${r}`, newHealth(r));
// Users' own engines (u_…) come and go with their settings: at most HEALTH_USER of them are tracked, the oldest go first.
const HEALTH_USER = 2000;
let userHealth = 0;
const H = (id: string, route: Route = ROUTES[0]!): Health => {
    const k = `${id}:${route}`;
    if (!health.has(k)) {
        if (id.startsWith('u_') && ++userHealth > HEALTH_USER)
            for (const key of health.keys())
                if (key.startsWith('u_')) {
                    health.delete(key);
                    userHealth--;
                    break;
                }
        health.set(k, newHealth(route));
    }
    return health.get(k)!;
};
const now = () => Date.now();
const SOFT_MS = 1300;
const SOCIAL_MS = 2000; // every social engine is a platform of its own, none covers for another

export function engineState(id: string, route: Route = ROUTES[0]!) {
    const h = H(id, route);
    if (h.openUntil > now()) return 'open';
    return h.backoff > 0 ? 'half-open' : 'closed';
}

/** Best usable route for an engine, or null when every route's circuit is open. */
function pickRoute(id: string): Route | null {
    for (const r of ROUTES) if (engineState(id, r) !== 'open') return r;
    return null;
}

function record(id: string, route: Route, outcome: 'ok' | 'blocked' | 'error', ms: number) {
    const h = H(id, route);
    h.latency = h.latency * 0.7 + ms * 0.3;
    if (outcome === 'ok') {
        h.ok++;
        h.success = h.success * 0.8 + 0.2;
        h.backoff = 0;
        h.openUntil = 0;
        return;
    }
    h.success *= 0.8;
    if (outcome === 'blocked') {
        h.blocks++;
        h.profile = null;
    } else h.fail++;
    // blocked -> open immediately; errors -> open after success drops
    if (outcome === 'blocked' || h.success < 0.5) {
        h.backoff = Math.min((h.backoff || 15_000) * 2, 30 * 60_000);
        h.openUntil = now() + h.backoff * (0.75 + Math.random() * 0.5);
    }
}

export function healthReport() {
    return ENGINES.map((e) => ({
        id: e.id,
        name: e.name,
        category: e.cat || 'web',
        route: pickRoute(e.id) || 'suspended',
        routes: Object.fromEntries(
            ROUTES.map((r) => {
                const h = H(e.id, r);
                return [
                    r,
                    {
                        state: engineState(e.id, r),
                        latencyMs: Math.round(h.latency),
                        success: +h.success.toFixed(2),
                        ok: h.ok,
                        fail: h.fail,
                        blocked: h.blocks,
                        retryInSec: Math.max(0, Math.round((h.openUntil - now()) / 1000)),
                    },
                ];
            }),
        ),
        quality: +H(e.id).quality.toFixed(2),
    }));
}

// ---------- LRU + TTL cache with request coalescing ----------
// Entries are named by an HMAC of the query and their results are encrypted under the query itself
// (src/vault.ts): looking at the cache shows neither what was searched nor what was found.
const CACHE_MAX = 500,
    CACHE_TTL = 120_000,
    STALE_TTL = 30 * 60_000;
type Running = { log: SearchEvent[]; subs: Set<(ev: SearchEvent) => void>; p: Promise<SearchResult> | null };
const cache = new Map<string, { data: Buffer; exp: number }>();
const inflight = new Map<string, Running>();
// Different searches running at the same time on this process (identical ones share one).
const MAX_SEARCHES = Math.max(1, Number(process.env.MAX_SEARCHES) || 1000);
function cacheGet(raw: string): SearchResult | null {
    const k = qid(raw),
        v = cache.get(k);
    if (!v) return null;
    if (v.exp < now()) {
        if (v.exp + STALE_TTL < now()) cache.delete(k);
        return null;
    }
    cache.delete(k);
    cache.set(k, v); // refresh LRU position
    return unbox<SearchResult>(raw, v.data) ?? null;
}
/** An expired entry still inside the stale window: served only when a fresh search finds nothing. */
function cacheStale(raw: string): SearchResult | null {
    const v = cache.get(qid(raw));
    return v && v.exp + STALE_TTL >= now() ? (unbox<SearchResult>(raw, v.data) ?? null) : null;
}
function cacheSet(raw: string, data: SearchResult) {
    const k = qid(raw);
    cache.delete(k);
    cache.set(k, { data: box(raw, data), exp: now() + CACHE_TTL });
    while (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value!);
}

// ---------- URL normalisation ----------
const TRACKING = /^(utm_\w+|fbclid|gclid|msclkid|yclid|mc_[ce]id|ref_src|_hsenc|_hsmi|igshid)$/i;
export function normalizeUrl(raw: string): string | null {
    try {
        const u = new URL(raw);
        if (!/^https?:$/.test(u.protocol)) return null;
        u.hash = '';
        for (const k of [...u.searchParams.keys()]) if (TRACKING.test(k)) u.searchParams.delete(k);
        // host (not hostname) keeps non-default ports; path and query stay case-sensitive.
        const host = u.host.toLowerCase().replace(/^www\./, '');
        // Profile names are the same in any case.
        if (/^(x|twitter|instagram|facebook|tiktok)\.com$/.test(host) && /^\/[^/]+\/?$/.test(u.pathname))
            u.pathname = u.pathname.toLowerCase();
        // The front page in another language is still the same front page.
        if (u.pathname === '/')
            for (const k of ['hl', 'gl', 'app', 'persist_app', 'themeRefresh']) u.searchParams.delete(k);
        return host + u.pathname.replace(/\/+$/, '') + (u.searchParams.size ? '?' + u.searchParams : '');
    } catch {
        return null;
    }
}
function cleanUrl(raw: string): string | null {
    try {
        const u = new URL(raw);
        for (const k of [...u.searchParams.keys()]) if (TRACKING.test(k)) u.searchParams.delete(k);
        return u.href;
    } catch {
        return null;
    }
}

// ---------- Generic heuristic parser (last resort when selectors drift) ----------
// "Did you mean" on an engine's results page: known spots first, then any line that reads like one.
const SPELL_SEL =
    '#sp_requery a, #sp_recourse a, #did_you_mean a, .did-you-mean a, #altered-query a, .altered-query a, a.gL9Hy, #fprsl, .spell a, .spellcheck a, .sx-spelling a';
const SPELL_TXT =
    /^\s*(did you mean|showing results for|including results for|search instead for|bunu mu demek|şunu mu demek|şunun sonuçları gösteriliyor|meinten sie|essayez avec)/i;
export function spellFix($: Query, q: string): string | undefined {
    try {
        let t = $(SPELL_SEL).first().text();
        if (!t)
            $('p, div, span').each((_, el) => {
                const x = $(el);
                if (x.children().length < 6 && SPELL_TXT.test(x.text()) && x.find('a').length) {
                    t = x.find('a').first().text();
                    return false;
                }
            });
        t = String(t || '')
            .replace(/\s+/g, ' ')
            .trim();
        return t && t.length <= 200 && t.toLocaleLowerCase('tr') !== String(q).toLocaleLowerCase('tr')
            ? t
            : undefined;
    } catch {
        return undefined;
    }
}

function genericParse($: Query, engineHost: string): RawResult[] {
    const out: RawResult[] = [],
        seen = new Set<string>();
    $('h2 a[href^="http"], h3 a[href^="http"], a[href^="http"]:has(h2), a[href^="http"]:has(h3)').each(
        (_, a) => {
            const href = $(a).attr('href')!;
            let host: string;
            try {
                host = new URL(href).hostname;
            } catch {
                return;
            }
            if (host.endsWith(engineHost) || seen.has(href)) return;
            const title = $(a).text().replace(/\s+/g, ' ').trim();
            if (title.length < 4) return;
            seen.add(href);
            const block = $(a).closest('li, article, div');
            const content = block.find('p').first().text().replace(/\s+/g, ' ').trim();
            out.push({ url: href, title, content });
        },
    );
    return out;
}

function validResults(list: RawResults): Result[] {
    return (list ?? [])
        .filter((r): r is Result => !!r && !!r.url && /^https?:\/\//.test(r.url) && !!r.title)
        .slice(0, 30)
        .map((r) => (r.length == null ? r : { ...r, length: mediaLength(r.length) || undefined }));
}

/**
 * Media durations arrive as seconds (3668), ISO 8601 (PT1H2M), or clock text with odd fields
 * ("3:8", "252:25", "01:08"). All come out as m:ss or h:mm:ss; anything unreadable is dropped.
 */
export function mediaLength(v: unknown): string | null {
    let sec: number | null = null;
    if (typeof v === 'number') sec = v;
    else if (typeof v === 'string') {
        const t = v.trim(),
            iso = t.match(/^P(?:T)?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?$/i);
        if (/^\d+(\.\d+)?$/.test(t)) sec = Number(t);
        else if (iso && /\d/.test(t)) sec = (+iso[1] || 0) * 3600 + (+iso[2] || 0) * 60 + (+iso[3] || 0);
        else if (/^\d{1,4}(:\d{1,2}){1,2}$/.test(t))
            sec = t.split(':').reduce((a, x) => a * 60 + Number(x), 0);
    }
    if (sec == null || !Number.isFinite(sec) || sec <= 0 || sec > 86400 * 7) return null;
    sec = Math.round(sec);
    const h = Math.floor(sec / 3600),
        m = Math.floor((sec % 3600) / 60),
        s2 = String(sec % 60).padStart(2, '0');
    return h ? `${h}:${String(m).padStart(2, '0')}:${s2}` : `${m}:${s2}`;
}

// ---------- Single engine call ----------
async function runEngine(
    e: Engine,
    q: string,
    opts: SearchOptions,
    deadline: number,
    route: Route = 'direct',
): Promise<Run> {
    const h = H(e.id, route);
    const t0 = now();
    const timeout = Math.round(
        Math.max(600, Math.min(deadline - t0, Math.max(e.timeout || 1500, h.latency * 3))),
    );
    const profile = h.profile != null ? pickProfile(h.profile) : pickProfile();
    let req: Request | null | undefined;
    try {
        // Time filter: an engine adds a URL suffix, or (GitHub) a query qualifier.
        const tf = opts.time && e.time ? e.time(opts.time) : null;
        if (e.request) {
            // Catalog engine: request() builds the call, response() parses whatever came back.
            // Preparatory calls inside request() (tokens, cookies) leave the same way as the search.
            const proxy = route === 'tor' ? TOR_PROXY : '';
            const ask = e.request;
            req = await egress.run({ proxy }, () => ask(q, opts));
            if (!req) return { status: 'empty', ms: now() - t0, skip: true }; // engine not meant for this query
            // User-defined engines point at arbitrary URLs: every hop must be a public address.
            const res = await (e.guard ? guardedFetchText : fetchText)(req.url, {
                method: req.method,
                body: req.body,
                ...(req.redirect && { redirect: req.redirect }),
                ...(req.maxBytes && { maxBytes: req.maxBytes }),
                headers: req.headers,
                timeout: Math.max(300, timeout - (now() - t0)),
                profile,
                lang: opts.lang,
                proxy,
            });
            const ms = now() - t0;
            if (
                !e.refusals &&
                (res.status === 429 ||
                    res.status === 403 ||
                    res.status === 401 ||
                    (res.status === 503 && /captcha/i.test(res.text)))
            ) {
                record(e.id, route, 'blocked', ms);
                return { status: 'blocked', code: res.status, ms };
            }
            if (res.status >= 400 && !e.refusals) {
                record(e.id, route, 'error', ms);
                return { status: 'error', code: res.status, ms };
            }
            let $c: Query | undefined;
            const results = validResults(
                e.response({
                    ...res,
                    reqQuery: q,
                    reqLang: (opts.lang || 'en').split('-')[0],
                    json: () => JSON.parse(res.text),
                    $: () => ($c ??= loadHtml(res.text)),
                }) || [],
            );
            h.profile = profile.i;
            record(e.id, route, 'ok', ms);
            const fix =
                (e.cat || 'web') === 'web' && /^\s*</.test(res.text.slice(0, 200))
                    ? spellFix(($c ??= loadHtml(res.text)), q)
                    : undefined;
            const panel =
                opts.page === 1
                    ? panelFrom(e.id, res.text, () => ($c ??= loadHtml(res.text)), opts.tor)
                    : null;
            return {
                status: results.length ? 'ok' : 'empty',
                results,
                ms,
                ...(fix && { fix }),
                ...(panel && { panel }),
            };
        }
        req = e.build(tf && typeof tf === 'object' ? q + tf.q : q, opts);
        if (typeof tf === 'string') req.url += tf;
        const res = await fetchText(req.url, {
            method: req.method,
            body: req.body,
            ...(req.redirect && { redirect: req.redirect }),
            ...(req.maxBytes && { maxBytes: req.maxBytes }),
            headers: req.headers,
            timeout,
            profile,
            lang: opts.lang,
            proxy: route === 'tor' ? TOR_PROXY : '',
        });
        const ms = now() - t0;
        if (e.json) {
            if (res.status !== 200) {
                record(e.id, route, res.status === 429 || res.status === 403 ? 'blocked' : 'error', ms);
                return {
                    status: res.status === 429 || res.status === 403 ? 'blocked' : 'error',
                    code: res.status,
                    ms,
                };
            }
            const results = validResults(e.parseJson(JSON.parse(res.text), req.meta));
            record(e.id, route, 'ok', ms);
            return { status: 'ok', results, ms };
        }
        if (e.blocked(res.text, res.status)) {
            record(e.id, route, 'blocked', ms);
            return { status: 'blocked', code: res.status, ms };
        }
        const $ = loadHtml(res.text, e.xml ? { xml: true } : undefined);
        let results: Result[] = [],
            strategy: number | string = -1;
        for (let i = 0; i < e.parsers.length && !results.length; i++) {
            results = validResults(e.parsers[i]($));
            if (results.length) strategy = i;
        }
        if (!results.length && !e.xml) {
            const host = new URL(req.url).hostname.split('.').slice(-2).join('.');
            results = validResults(genericParse($, host));
            if (results.length) strategy = 'generic';
        }
        const panel = opts.page === 1 ? panelFrom(e.id, res.text, () => $, opts.tor) : null;
        h.profile = profile.i; // this fingerprint works, keep it
        record(
            e.id,
            route,
            results.length || panel || /no results|not match any/i.test(res.text) ? 'ok' : 'error',
            ms,
        );
        const fix = (e.cat || 'web') === 'web' && !e.xml ? spellFix($, q) : undefined;
        return {
            status: results.length ? 'ok' : 'empty',
            results,
            ms,
            strategy,
            ...(fix && { fix }),
            ...(panel && { panel }),
        };
    } catch (caught) {
        const err = caught as Error & { busy?: boolean };
        const ms = now() - t0;
        if (err instanceof Blocked) {
            record(e.id, route, 'blocked', ms);
            return { status: 'blocked', error: err.message, ms };
        }
        // Waited in our own line (src/http.ts) and never left: the engine did nothing wrong, so its
        // health stays as it is. Otherwise a crowd would trip every breaker and empty the searches.
        if (err.busy) return { status: 'timeout', error: err.message, ms };
        record(e.id, route, 'error', ms);
        return { status: err.name === 'TimeoutError' ? 'timeout' : 'error', error: err.message, ms };
    }
}

// Some engines return text with HTML entities still encoded (&quot;, &#39;…).
const ENT: Record<string, string> = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ' };
const decode = (t: string = '') =>
    t.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) =>
        e[0] === '#'
            ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : +e.slice(1))
            : (ENT[e.toLowerCase()] ?? m),
    );

// ---------- Rank fusion (weighted RRF + consensus bonus) ----------
// tor: thumbnails of a Tor-only search are fetched by /img through Tor as well.
// ask: { q, lang } ranks web results by the query too (rank.js); without it only the engines' votes count.
export function merge(
    perEngine: Map<string, Result[]>,
    pool: Engine[] = ENGINES,
    tor = false,
    ask: { q: string; lang: string } | null = null,
): Hit[] {
    const map = new Map<string, Hit>();
    for (const [id, results] of perEngine) {
        const e: Partial<Engine> & { weight: number } = (pool.find((x) => x.id === id) as Engine & {
            weight: number;
        }) || { id, weight: 0.5 };
        const h = H(id);
        const w = e.weight * (0.5 + 0.5 * h.quality);
        const trust = ask ? trustOf(e as Engine, ask.lang) * (0.7 + 0.3 * h.quality) : 0;
        results.forEach((r, rank) => {
            r = { ...r, title: decode(r.title), content: decode(r.content ?? undefined) };
            const key = normalizeUrl(r.url);
            if (!key) return;
            let m = map.get(key);
            if (!m) {
                m = {
                    url: cleanUrl(r.url)!,
                    title: r.title,
                    content: r.content || '',
                    engines: [],
                    score: 0,
                };
                // Image results: only a signed same-origin thumbnail URL ever reaches the browser.
                // Videos / music keep their row even when the thumbnail host isn't allowlisted.
                if (r.thumb) {
                    const t = proxied(r.thumb as string, tor);
                    if (t)
                        Object.assign(m, {
                            thumb: t,
                            img: r.img,
                            w: r.w,
                            h: r.h,
                            ...(!!r.img && e.cat === 'images' && { full: fullImage(r.img as string, tor) }),
                        });
                    else if (r.img) return;
                }
                if (r.length) m.length = r.length;
                // Map results: [lat, lon], only when both are real coordinates.
                if (
                    Array.isArray(r.geo) &&
                    Math.abs(r.geo[0]) <= 90 &&
                    Math.abs(r.geo[1]) <= 180 &&
                    r.geo.every(Number.isFinite)
                )
                    m.geo = [+r.geo[0].toFixed(6), +r.geo[1].toFixed(6)];
                map.set(key, m);
            }
            // Another engine may have the picture or the duration of the same page.
            else if (!r.img) {
                if (!m.thumb && r.thumb) {
                    const t = proxied(r.thumb as string, tor);
                    if (t) m.thumb = t;
                }
                if (!m.length && r.length) m.length = r.length;
            }
            // Place details (phone, website, hours, photo…): fields one engine lacks come from another.
            if (r.place && m.geo) {
                const p = cleanPlace(r.place, tor);
                if (p) m.place = { ...p, ...m.place };
            }
            // News: exact time and publisher, from whichever engine has them.
            if (!m.at && Number.isFinite(r.at)) m.at = r.at as number;
            if (!m.src && r.src) m.src = r.src as string;
            // Torrent results: keep the magnet link (only a real BitTorrent one), from whichever engine has it.
            if (
                !m.magnet &&
                typeof r.magnet === 'string' &&
                /^magnet:\?xt=urn:bt[im]h:[a-z0-9]{32,64}/i.test(r.magnet) &&
                r.magnet.length < 4000
            )
                m.magnet = r.magnet;
            if (m.engines.includes(id)) return;
            m.engines.push(id);
            m.score += (w / (60 + rank + 1)) * 60;
            if (ask) {
                (m.votes ??= []).push({ id, rank, trust });
                // Title and text from the most reliable engine that has them in the user's language.
                const good = (t: string | null | undefined) =>
                    t
                        ? trust * (foreignLink('', t, ask.lang, false) ? 0.2 : 1) * (t.length < 40 ? 0.6 : 1)
                        : 0;
                const g = good(r.content),
                    t = r.title ? trust * (foreignLink('', r.title, ask.lang, false) ? 0.2 : 1) : 0;
                if (g > (m.cg || 0)) {
                    m.content = r.content!;
                    m.cg = g;
                }
                if (t > (m.tg || 0)) {
                    m.title = r.title;
                    m.tg = t;
                }
                const u = cleanUrl(r.url)!; // the plainest address of the same page
                if (u.length < m.url.length) m.url = u;
                return;
            }
            if ((r.content || '').length > m.content.length) m.content = r.content!;
            if (r.title.length > m.title.length && r.title.length < 120) m.title = r.title;
        });
    }
    let list = [...map.values()];
    if (ask) {
        for (const m of list) m.host = new URL(m.url).hostname;
        list = rankWeb(ask.q, list as (Hit & { votes: NonNullable<Hit['votes']>; intent: number })[], {
            lang: ask.lang,
        });
        for (const m of list) {
            delete m.votes;
            delete m.cg;
            delete m.tg;
            delete m.intent;
        }
    } else {
        for (const m of list) m.score *= 1 + 0.15 * (m.engines.length - 1);
        list.sort((a, b) => b.score - a.score);
    }
    // soften domain crowding: max 3 per host in the top results
    const perHost = new Map<string, number>(),
        top: Hit[] = [],
        rest: Hit[] = [];
    for (const m of list) {
        const host = new URL(m.url).hostname;
        const n = perHost.get(host) || 0;
        (n < 3 ? top : rest).push(m);
        perHost.set(host, n + 1);
    }
    return [...top, ...rest].map((m) => ({
        ...m,
        score: +m.score.toFixed(3),
        host: new URL(m.url).hostname,
    }));
}

// Adaptive quality: engines whose results agree with consensus gain weight.
function updateQuality(perEngine: Map<string, Result[]>, merged: Hit[]) {
    const topKeys = new Set(merged.slice(0, 10).map((m) => normalizeUrl(m.url)));
    for (const [id, results] of perEngine) {
        if (perEngine.size < 2 || !results.length) continue;
        const hits = results.slice(0, 10).filter((r) => topKeys.has(normalizeUrl(r.url))).length;
        const h = H(id);
        h.quality = Math.min(
            1.5,
            Math.max(0.3, h.quality * 0.9 + (hits / Math.min(10, results.length)) * 0.15 + 0.03),
        );
    }
}

// ---------- Navigational queries + sitelinks ----------
// "voilabs" / "voilabs.com" / "voi labs" names a site: rank its homepage first and show
// its other pages underneath it, like a classic sitelinks block.
const compact = (s: string) =>
    s
        .toLocaleLowerCase('tr')
        .replace(/^https?:\/\//, '')
        .replace(/^www\./, '')
        .replace(/[\s._\-\/]+/g, '');
const siteLabel = (host: string) =>
    host
        .replace(/^www\./, '')
        .split('.')
        .slice(0, -1)
        .join('')
        .replace(/-/g, '');
const isHome = (u: string) => {
    try {
        const x = new URL(u);
        return x.pathname.replace(/\/(index\.\w+)?$/, '') === '' && !x.search;
    } catch {
        return false;
    }
};

// The homepage's own navigation is the most reliable sitelink source. Only public https
// hostnames (never IP literals or ports) are fetched; the request carries no user data.
type Link = { url: string; title: string; content: string };
const navCache = new Map<string, { at: number; links: Link[] }>();
async function homepageLinks(host: string): Promise<Link[]> {
    const c = navCache.get(host);
    if (c && Date.now() - c.at < 6 * 3600_000) return c.links;
    if (
        !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(host) ||
        /^\d+\.\d+\.\d+\.\d+$/.test(host) ||
        /(^|\.)(localhost|local|internal|lan)$/i.test(host)
    )
        return [];
    let links: Link[] = [];
    try {
        // Redirects are followed by hand, only to https on the same site (e.g. www.), so a
        // result host can't bounce us into a private network.
        // Each hop must also resolve to a public address (a public name can point at 10.x).
        const proxy = currentProxy(),
            resolve = !proxy; // through Tor the exit resolves, never us
        const home = new URL(`https://${host}/`),
            p0 = pinTo(home, await assertPublicUrl(home, { httpsOnly: true, resolve }));
        let res = await fetchText(p0.url, {
            timeout: 1500,
            redirect: 'manual',
            proxy,
            headers: p0.headers,
            tls: p0.tls,
        });
        for (let hop = 0; hop < 2 && res.status >= 300 && res.status < 400 && res.location; hop++) {
            const next = new URL(res.location, `https://${host}/`);
            if (next.protocol !== 'https:' || next.port || next.hostname.replace(/^www\./, '') !== host)
                break;
            const p = pinTo(next, await assertPublicUrl(next, { httpsOnly: true, resolve }));
            res = await fetchText(p.url, {
                timeout: 1500,
                redirect: 'manual',
                proxy,
                headers: p.headers,
                tls: p.tls,
            });
        }
        if (res.status === 200) {
            const $ = loadHtml(res.text);
            const seen = new Set<string>();
            const pick = (sel: string) =>
                $(sel).each((_, a) => {
                    const text = $(a).text().replace(/\s+/g, ' ').trim();
                    const href = $(a).attr('href');
                    if (!href || !text || text.length < 2 || text.length > 40) return;
                    let u: URL;
                    try {
                        u = new URL(href, `https://${host}/`);
                    } catch {
                        return;
                    }
                    if (
                        u.hostname.replace(/^www\./, '') !== host ||
                        isHome(u.href) ||
                        (u.hash && u.pathname === '/')
                    )
                        return;
                    u.hash = '';
                    if (
                        seen.has(u.href) ||
                        /login|signin|sign-in|register|signup|cart|privacy|terms|cookie|legal|impressum|cdn-cgi|email-protection|\.(pdf|zip|png|jpe?g|svg)$/i.test(
                            u.pathname,
                        )
                    )
                        return;
                    seen.add(u.href);
                    links.push({ url: u.href, title: text, content: '' });
                });
            pick('header a, nav a');
            if (links.length < 3) pick('main a, body a');
            links = links.slice(0, 8);
        }
    } catch {}
    if (navCache.size > 500) navCache.delete(navCache.keys().next().value!);
    navCache.set(host, { at: Date.now(), links });
    return links;
}

export function navTarget(q: string, results: Hit[]): (Hit & { host: string }) | null {
    const cq = compact(q);
    if (cq.length < 3 || /\s.*\s.*\s/.test(q.trim())) return null; // at most 3 words
    // query may carry the TLD ("voilabs.com") or not ("voilabs")
    const named = results.filter(
        (r): r is Hit & { host: string } =>
            !!r.host &&
            isHome(r.url) &&
            (siteLabel(r.host) === cq ||
                compact(r.host) === cq ||
                intent(q, { url: r.url, host: r.host }) === 1),
    );
    // Results come ranked. A namesake far below the top ("spotify.link" from one engine) is not the site that was meant.
    return named.find((r) => !r.score || r.score >= (results[0]!.score || 0) * 0.7) || null;
}

// Sitelinks must be in the user's language: big sites mix in pages for other locales
// ("Obrázky Google" for a Turkish search). Judge by the URL's locale markers and by letters
// that the user's language doesn't use.
const LETTERS: Record<string, string> = {
    tr: 'çğıöşüâîû',
    en: '',
    de: 'äöüß',
    fr: 'àâæçéèêëîïôœùûüÿ',
    es: 'áéíñóúü',
    it: 'àèéìíîòóùú',
    pt: 'áâãàçéêíóôõú',
    nl: 'éëïóöü',
    pl: 'ąćęłńóśźż',
    cs: 'áčďéěíňóřšťúůýž',
    sv: 'åäö',
    da: 'æøå',
    nb: 'æøå',
    fi: 'äöå',
    ro: 'ăâîșț',
    hu: 'áéíóöőúüű',
};
const LOCALE_SEG = /^(?:intl\/)?([a-z]{2})(?:[-_][a-z]{2})?$/i;
const LANG_CODES = new Set(
    'af ar az be bg bn bs ca cs cy da de el en es et eu fa fi fr ga gl gu he hi hr hu hy id is it ja ka kk km kn ko lt lv mk ml mn mr ms mt my nb ne nl no pa pl pt ro ru si sk sl sq sr sv sw ta te th tl tr uk ur uz vi zh'.split(
        ' ',
    ),
);
export function foreignLink(
    url: string,
    text: string | null | undefined,
    lang = 'en',
    english = true,
): boolean {
    const want = (lang || 'en').split('-')[0].toLowerCase();
    try {
        const u = new URL(url);
        for (const k of ['hl', 'lang', 'language', 'locale', 'lr']) {
            const v = u.searchParams.get(k);
            if (
                v &&
                LANG_CODES.has(
                    v
                        .replace(/^lang_/, '')
                        .slice(0, 2)
                        .toLowerCase(),
                ) &&
                v
                    .replace(/^lang_/, '')
                    .slice(0, 2)
                    .toLowerCase() !== want
            )
                return true;
        }
        const segs = u.pathname.split('/').filter(Boolean);
        const seg = segs[0] === 'intl' ? segs[1] : segs[0];
        const m = seg && seg.match(LOCALE_SEG);
        if (m && LANG_CODES.has(m[1]!.toLowerCase()) && m[1]!.toLowerCase() !== want) return true;
        const sub = u.hostname.split('.')[0]!;
        if (sub.length === 2 && LANG_CODES.has(sub) && sub !== want && u.hostname.split('.').length > 2)
            return true;
    } catch {}
    if (!(want in LETTERS)) return false;
    const allowed = LETTERS[want]!;
    const t = (text || '').toLowerCase();
    if (
        /[\u0400-\u04ff\u0370-\u03ff\u0590-\u06ff\u0e00-\u0e7f\u3040-\u30ff\u4e00-\u9fff\uac00-\ud7af]/.test(
            t,
        )
    )
        return true; // other scripts
    for (const ch of t.match(/[\u00c0-\u024f]/g) || []) if (!allowed.includes(ch)) return true;
    // Plain-ASCII English on a non-English search: two or more common English words and none of the language's own letters.
    if (english && want !== 'en' && !(allowed && [...allowed].some((ch) => t.includes(ch)))) {
        const hits = (
            t.match(
                /\b(the|your|you|and|with|for|of|to|in|is|are|sign|more|about|help|find|search|get|our|this|what|from)\b/g,
            ) || []
        ).length;
        if (hits >= 2) return true;
    }
    return false;
}

/** Moves the navigational homepage to the top and folds its same-site pages into sitelinks. */
export function applySitelinks(q: string, results: Hit[], extra: Hit[] = [], lang?: string): Hit[] {
    const home = navTarget(q, results);
    if (!home) return results;
    const host = home.host.replace(/^www\./, '');
    const same = (r: Hit) => r !== home && r.host?.replace(/^www\./, '') === host && !isHome(r.url);
    const seen = new Set([normalizeUrl(home.url)]);
    const links: Link[] = [];
    for (const r of [...results.filter(same), ...extra.filter(same)]) {
        const k = normalizeUrl(r.url);
        if (seen.has(k) || links.length >= 6) continue;
        // judged by address and title; a foreign-language description is dropped, the link stays
        if (lang && foreignLink(r.url, r.title, lang)) continue;
        seen.add(k);
        links.push({
            url: r.url,
            title: r.title.replace(/\s*[·|—–-]\s*[^·|—–-]+$/, '') || r.title,
            content: lang && r.content && foreignLink('', r.content, lang, false) ? '' : r.content,
        });
    }
    const used = new Set(links.map((l) => normalizeUrl(l.url)));
    const rest = results.filter((r) => r !== home && !used.has(normalizeUrl(r.url)));
    return [{ ...home, sitelinks: links, siteHost: host }, ...rest];
}

// ---------- Coordinator ----------
// onEvent receives {type:'engine', ...} as each engine finishes, then {type:'done'}.
export async function search(
    text: unknown,
    given: Partial<SearchOptions> = {},
    onEvent: (ev: SearchEvent) => void = () => {},
): Promise<SearchResult> {
    const opts: SearchOptions = {
        page: 1,
        lang: 'en-US',
        budget: 2500,
        category: 'web',
        safesearch: 1,
        ...given,
    };
    // toWellFormed repairs lone surrogates that would make encodeURIComponent throw.
    const q = String(text || '')
        .toWellFormed()
        .trim()
        .slice(0, 400);
    if (!q) return { query: q, results: [], engines: {} };
    // Tor-only search was asked for but this instance has no Tor: refuse rather than go direct.
    if (opts.tor && !TOR_PROXY)
        return {
            query: q,
            page: opts.page,
            category: opts.category,
            results: [],
            engines: {},
            notice: 'tor-unavailable',
            ms: 0,
        };
    // Exact query in the key: upstream search can be case-sensitive.
    // opts.extra: user-defined engines sent with the search; opts.mix: a user category that picks engines across categories.
    const pool = opts.extra?.length ? [...ENGINES, ...opts.extra] : ENGINES;
    const raw = JSON.stringify([
            q,
            opts.page,
            opts.lang,
            opts.region,
            opts.time || '',
            opts.safesearch ?? 1,
            opts.img || null,
            opts.category,
            opts.engines || null,
            opts.exclude || null,
            !!opts.tor,
            !!opts.mix,
            opts.extra?.map((e) => e.sig) || null,
            opts.gcse?.cx || null,
        ]),
        key = qid(raw);
    const hit = cacheGet(raw);
    if (hit) {
        onEvent({ type: 'cached' });
        return { ...hit, cached: true, ms: 0 };
    }

    // Coalesce identical concurrent searches; every caller gets the full event stream (replayed).
    const running = inflight.get(key);
    if (running) {
        for (const ev of running.log) onEvent(ev);
        running.subs.add(onEvent);
        return running.p!;
    }
    // Too many different searches at once: an older answer to the same query if there is one,
    // otherwise a quick "busy" the page can show, rather than every search getting slow.
    if (inflight.size >= MAX_SEARCHES) {
        const old = cacheStale(raw);
        if (old) return { ...old, stale: true, ms: 0 };
        return {
            query: q,
            page: opts.page,
            category: opts.category,
            results: [],
            engines: {},
            notice: 'busy',
            ms: 0,
        };
    }
    const entry: Running = { log: [], subs: new Set([onEvent]), p: null };
    const emit = (ev: SearchEvent) => {
        entry.log.push(ev);
        for (const f of entry.subs) {
            try {
                f(ev);
            } catch {}
        }
    };
    inflight.set(key, entry);

    entry.p = (async () => {
        const t0 = now();
        const deadline = t0 + opts.budget;
        const ownIds = new Set((opts.extra || []).map((e) => e.id));
        const candidates = pool.filter(
            (e) =>
                (opts.mix || (e.cat || 'web') === opts.category) &&
                (!opts.time || (e.time && e.time(opts.time) !== null)) &&
                (!opts.engines || opts.engines.includes(e.id)) &&
                !opts.exclude?.includes(e.id) &&
                opts.page <= (e.maxPage || 99) &&
                // single-language engines (upstream `language = ...`) only join searches in that language
                (!e.langs ||
                    opts.engines?.includes(e.id) ||
                    e.langs.includes((opts.lang || 'en').split('-')[0])) &&
                // strict safe search: image and video engines without a filter sit out (the user's own engines stay)
                (!opts.img || (!!e.imgf && Object.keys(opts.img).every((k) => e.imgf!.includes(k)))) &&
                (opts.safesearch !== 2 || !STRICT_CATS.has(e.cat || 'web') || e.safe || ownIds.has(e.id)),
        );
        // Skip engines whose every route is open; if all are open, probe the two that recover soonest.
        // opts.tor: every engine goes through Tor only, no direct fallback.
        const routeOf = (id: string): Route | null =>
            opts.tor ? (engineState(id, 'tor') !== 'open' ? 'tor' : null) : pickRoute(id);
        let active = candidates.filter((e) => routeOf(e.id));
        if (!active.length)
            active = [...candidates].sort((x, y) => H(x.id).openUntil - H(y.id).openUntil).slice(0, 2);
        const torDeadline = t0 + opts.budget + 3500; // Tor is slower
        // Tor-first modes get a bigger budget since every request pays Tor's latency.
        const hardCap = opts.budget + (SLOW_FIRST || opts.tor ? 3500 : TOR_PROXY ? 1500 : 150);
        // An engine picked by name (a bang) may use its own longer timeout; in mixed searches the budget rules.
        const ownDeadline = (e: Engine) =>
            opts.engines?.includes(e.id) && (e.timeout ?? 0) > opts.budget ? t0 + e.timeout! : deadline;
        const slowest = Math.max(
            0,
            ...active.filter((e) => opts.engines?.includes(e.id)).map((e) => (e.timeout || 0) - opts.budget),
        );
        const cap = hardCap + slowest;
        let finished = false;

        // Pages of the web tab are ranked by the query as well (a user's own mix of engines is not).
        const ask = opts.category === 'web' && !opts.mix ? { q, lang: opts.lang } : null;
        const perEngine = new Map<string, Result[]>(),
            engines: Record<string, EngineStatus> = {},
            routes: Record<string, Route> = {},
            fixes = new Map<string, number>(),
            panels: Record<string, Panel> = {};
        for (const e of active) routes[e.id] = opts.tor ? 'tor' : pickRoute(e.id) || ROUTES[0];
        emit({ type: 'start', engines: active.map((e) => e.id) });

        // Once every engine that started on the direct route is done, Tor stragglers get a short
        // grace period. If nothing started direct, there is no grace: wait for results or hardCap.
        let pendingDirect = active.filter((e) => routes[e.id] === 'direct').length;
        let graceTimer: ReturnType<typeof setTimeout> | undefined,
            releaseGrace: () => void = () => {};
        const grace = pendingDirect
            ? new Promise<void>((res) => {
                  releaseGrace = res;
              })
            : new Promise<void>(() => {});
        const directDone = () => {
            if (--pendingDirect === 0) graceTimer = setTimeout(releaseGrace, 400);
        };

        // Sitelinks for a navigational query start as soon as any engine surfaces the homepage,
        // in parallel with the slower engines, instead of after the whole search.
        const navOk = opts.category === 'web' && opts.page === 1 && !opts.engines && !/\bsite:/i.test(q);
        let siteJob: Promise<{ host: string; nav: Link[]; site: Hit[] }> | null = null;
        const startSite = (merged: Hit[]) => {
            if (siteJob || !navOk) return;
            const h = navTarget(q, merged);
            if (!h) return;
            const host = h.host.replace(/^www\./, '');
            siteJob = Promise.all([
                opts.tor ? [] : homepageLinks(host), // Tor-only searches never fetch the site directly
                // not Google's index: it limits how often we may ask, and the search itself needs it more
                search('site:' + host, {
                    ...opts,
                    budget: 1100,
                    exclude: [...(opts.exclude || []), 'google', 'google_cse', 'startpage', 'brave'],
                })
                    .then((x) => x.results || [])
                    .catch(() => []),
            ]).then(([nav, site]) => ({ host, nav, site }));
        };

        // Enough is enough: with five engines answered and a full page of results, only engines that
        // usually answer within SOFT_MS are still waited for. The rest would hold every search back to
        // the cap and hardly change the top. An engine picked by name is always waited for.
        let softTimer: ReturnType<typeof setTimeout> | undefined,
            releaseSoft: () => void = () => {};
        const soft = new Promise<void>((res) => {
            releaseSoft = res;
        });
        const settle = (count: number) => {
            if (
                (opts.engines && opts.engines.length < 7) ||
                finished ||
                count < 20 ||
                Object.values(engines).filter((x) => x.count).length < 5
            )
                return;
            const due = active
                .filter((e) => !engines[e.id])
                .map((e) => H(e.id, routes[e.id]).latency * 1.3)
                .filter((ms) => ms <= SOFT_MS);
            clearTimeout(softTimer);
            softTimer = setTimeout(
                releaseSoft,
                Math.max(
                    0,
                    (opts.category === 'social' ? SOCIAL_MS : Math.min(SOFT_MS, Math.max(0, ...due))) -
                        (now() - t0),
                ),
            );
        };

        const all = Promise.all(
            active.map(async (e) => {
                let route = routes[e.id]!;
                let r = await runEngine(
                    e,
                    q,
                    opts,
                    route === 'tor' ? Math.max(torDeadline, ownDeadline(e)) : ownDeadline(e),
                    route,
                );
                if (route === 'direct') directDone();
                // Transient failure (network error or 5xx) with time to spare: one more try on the same route.
                const left = (route === 'tor' ? torDeadline : deadline) - now();
                if (r.status === 'error' && (!r.code || r.code >= 500) && left > 1200) {
                    const r2 = await runEngine(
                        e,
                        q,
                        opts,
                        route === 'tor' ? Math.max(torDeadline, ownDeadline(e)) : ownDeadline(e),
                        route,
                    );
                    r = {
                        ...r2,
                        ms: r.ms + r2.ms,
                        ...(r2.status === 'ok' && { strategy: r2.strategy ?? 'retry' }),
                    };
                }
                // Blocked mid-search: retry right away on the other route (if this mode has one).
                const alt = opts.tor ? null : ROUTES.find((x) => x !== route);
                let retried: EngineStatus['retried'] | null = null;
                if (alt && r.status === 'blocked' && engineState(e.id, alt) !== 'open') {
                    retried = { from: route, status: r.status, code: r.code, ms: r.ms };
                    route = routes[e.id] = alt;
                    const r2 = await runEngine(
                        e,
                        q,
                        opts,
                        alt === 'tor' ? Math.max(torDeadline, ownDeadline(e)) : ownDeadline(e),
                        alt,
                    );
                    r = { ...r2, ms: r.ms + r2.ms };
                }
                if (finished) return; // late answer: health already updated by runEngine, result dropped
                engines[e.id] = {
                    status: r.status,
                    route,
                    ms: r.ms,
                    count: r.results?.length || 0,
                    strategy: r.strategy,
                    ...(r.code && { code: r.code }),
                    ...(retried && { retried }),
                    ...(r.error && { error: r.error }),
                };
                if (r.results?.length) perEngine.set(e.id, r.results);
                if (r.fix) fixes.set(r.fix, (fixes.get(r.fix) || 0) + 1);
                // Brave's panel is in the user's language: while it is still on its way, Yahoo's waits, so the box does not change in front of the user.
                if (r.panel) panels[e.id] = r.panel;
                if (
                    (r.panel || e.id === 'brave') &&
                    Object.keys(panels).length &&
                    (engines.brave || !active.some((x) => x.id === 'brave'))
                )
                    emit({ type: 'panel', panel: mergePanels(panels) });
                const merged = merge(perEngine, pool, opts.tor, ask);
                emit({
                    type: 'engine',
                    engine: e.id,
                    ...engines[e.id],
                    results: merged,
                    solid: !ask || isSolid([...perEngine.keys()], pool, opts.lang),
                });
                startSite(merged);
                settle(merged.length);
            }),
        );
        let timer: ReturnType<typeof setTimeout> | undefined;
        await Promise.race([
            all,
            grace,
            soft,
            new Promise((res) => {
                timer = setTimeout(res, cap);
            }),
        ]);
        clearTimeout(timer);
        clearTimeout(graceTimer);
        clearTimeout(softTimer);
        finished = true;
        for (const e of active)
            if (!engines[e.id])
                engines[e.id] = { status: 'timeout', route: routes[e.id], ms: now() - t0, count: 0 };
        for (const e of candidates) if (!engines[e.id]) engines[e.id] = { status: 'suspended' };
        let results = merge(perEngine, pool, opts.tor, ask);
        updateQuality(perEngine, results);
        // Navigational query on the first web page: fetch a few more pages of that site.
        startSite(results);
        const home = siteJob ? navTarget(q, results) : null;
        if (home) {
            const host = home.host.replace(/^www\./, '');
            emit({ type: 'merged', results, siteHost: host });
            // Homepage navigation first (titles as the site names them), then site: search hits.
            const { nav, site } = await siteJob!;
            const desc = new Map([...results, ...site].map((r) => [normalizeUrl(r.url), r.content]));
            const extra: Hit[] = [
                ...nav.map((l) => ({
                    ...l,
                    host,
                    engines: [],
                    score: 0,
                    content: desc.get(normalizeUrl(l.url)) || '',
                })),
                ...site.map((r) => ({ ...r })),
            ];
            results = applySitelinks(q, results, extra, opts.lang);
        }
        // The correction most engines agree on (page 1 only, never for operator queries).
        const fix =
            opts.page === 1 && !/(^|\s)(site:|filetype:|"|-\w)/.test(q)
                ? [...fixes].sort((a, b) => b[1] - a[1])[0]?.[0]
                : undefined;
        const panel = mergePanels(panels);
        const out: SearchResult = {
            query: q,
            page: opts.page,
            category: opts.category,
            results,
            engines,
            ms: now() - t0,
            ...(fix && { correction: fix }),
            ...(panel && { panel }),
        };
        if (results.length) cacheSet(raw, out);
        else {
            // Every engine failed: an answer from the last half hour beats an empty page.
            const old = cacheStale(raw);
            if (old) return { ...old, engines, stale: true, ms: now() - t0 };
        }
        return out;
    })();
    try {
        return await entry.p;
    } finally {
        inflight.delete(key);
    }
}

export { ENGINES };
