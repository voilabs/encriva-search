// Searching: the JSON and streamed results, the page without JavaScript, and the engines' state.
import { Elysia, t } from 'elysia';
import { search, healthReport, ENGINES, type Hit, type SearchEvent, type SearchOptions } from '../core.js';
import { TOR_PROXY, TOR_MODE, withTor } from '../http.js';
import { parseBang, type Parsed } from '../bangs.js';
import { answer, wikiPage } from '../answers.js';
import { buildCustom } from '../custom.js';
import { suggestions } from '../suggest.js';
import { unseal as openKey } from '../seal.js';
import { LOCKS, DEFAULTS } from '../config.js';
import { esc, lockedOff, ndjson, suggestSource, svTokens, torThumb } from './shared.js';

const CATS = [
    'web',
    'news',
    'code',
    'science',
    'images',
    'videos',
    'music',
    'files',
    'maps',
    'social',
] as const;
const ENGINE_IDS = new Set(ENGINES.map((e) => e.id));

// One schema shared by every search route; Elysia validates and coerces it.
export const SearchParams = t.Object({
    q: t.String({ maxLength: 400 }),
    page: t.Optional(t.Numeric({ minimum: 1, maximum: 10 })),
    cat: t.Optional(t.Union(CATS.map((c) => t.Literal(c)))),
    lang: t.Optional(t.String({ pattern: '^[a-z]{2}(-[A-Z]{2})?$' })),
    engines: t.Optional(t.String({ maxLength: 3000 })),
    custom: t.Optional(t.Array(t.Any(), { maxItems: 30 })),
    mix: t.Optional(t.Boolean()),
    gcse: t.Optional(
        t.Object({
            cx: t.String({ pattern: '^[\\w:-]{5,80}$' }),
            key: t.Optional(t.String({ maxLength: 600 })),
        }),
    ),
    exclude: t.Optional(t.String({ maxLength: 600 })),
    tor: t.Optional(t.Boolean()),
    bangs: t.Optional(t.Boolean()),
    instant: t.Optional(t.Boolean()),
    // Asked for in the same stream, so one search is one request: the news and clip strips of the
    // web tab, related searches (src: the suggestion source) and the Wikipedia articles found.
    feeds: t.Optional(t.Array(t.Union([t.Literal('news'), t.Literal('social')]), { maxItems: 2 })),
    related: t.Optional(t.Boolean()),
    src: t.Optional(t.String({ pattern: '^[a-z0-9]{0,20}$' })),
    time: t.Optional(
        t.Union([
            t.Literal('d'),
            t.Literal('w'),
            t.Literal('m'),
            t.Literal('y'),
            t.Literal(''),
            t.String({ pattern: '^\\d{4}-\\d{2}-\\d{2}\\.\\.\\d{4}-\\d{2}-\\d{2}$' }),
        ]),
    ),
    safe: t.Optional(t.Union([t.Literal(0), t.Literal(1), t.Literal(2)])), // 0 off, 1 moderate, 2 strict
    // image filters (images tab): engines that cannot apply one sit out, as with time filters
    img: t.Optional(
        t.Object(
            {
                size: t.Optional(t.Union((['s', 'm', 'l'] as const).map((v) => t.Literal(v)))),
                color: t.Optional(
                    t.Union(
                        (
                            [
                                'mono',
                                'red',
                                'orange',
                                'yellow',
                                'green',
                                'teal',
                                'blue',
                                'purple',
                                'pink',
                                'brown',
                                'black',
                                'gray',
                                'white',
                            ] as const
                        ).map((v) => t.Literal(v)),
                    ),
                ),
                type: t.Optional(
                    t.Union(
                        (['photo', 'clipart', 'line', 'gif', 'transparent'] as const).map((v) =>
                            t.Literal(v),
                        ),
                    ),
                ),
            },
            { additionalProperties: false },
        ),
    ),
});
export type Params = typeof SearchParams.static;

/** Core options of one search, as resolve() builds them. */
export type Opts = Partial<SearchOptions> &
    Pick<SearchOptions, 'page' | 'lang' | 'category'> & { tor: boolean };
type Bang = { name?: string; label?: string; category?: string; external: boolean };
type Resolved =
    | { q: string; redirect: string; bang: Bang; opts: null }
    | { q: string; redirect: null; bang?: Bang; opts: Opts };
type Line = SearchEvent;

// DuckDuckGo-style region code (country-language), e.g. tr-TR -> tr-tr, en-US -> us-en.
const toRegion = (lang?: string) => {
    const [l, c] = (lang || '').toLowerCase().split('-');
    return l && c ? `${c}-${l}` : undefined;
};

/** Settings the operator disabled win over what the browser sent. */
function enforce(p: Params): Params {
    const L = LOCKS,
        out: Params = {
            ...p,
            lang: p.lang ?? (DEFAULTS.lang as string | undefined),
            safe: p.safe ?? (DEFAULTS.safe as Params['safe']),
        };
    if (typeof L.torOnly === 'boolean') out.tor = L.torOnly;
    if (L.bangs === false) out.bangs = false;
    if (typeof L.lang === 'string') out.lang = L.lang;
    if (L.safe === 0 || L.safe === 1 || L.safe === 2) out.safe = L.safe;
    if (L.instant === false) out.instant = false;
    if (L.customEngines === false) out.custom = undefined;
    if (L.gcse === false) out.gcse = undefined;
    // API keys arrive sealed; one that does not open is dropped and the engine runs without a key.
    if (out.gcse?.key) out.gcse = { ...out.gcse, key: openKey(out.gcse.key, 'gcse') ?? '' };
    out.custom = out.custom?.map((e) =>
        e?.type === 'gcse' && e.key ? { ...e, key: openKey(e.key, 'gcse') ?? '' } : e,
    );
    if (L.customCats === false) out.mix = undefined;
    if (Array.isArray(L.disabled)) out.exclude = L.disabled.join(',');
    return out;
}

/** Applies bangs, then builds core options. External bangs return a redirect instead. */
export function resolve(given: Params): Resolved {
    const p = enforce(given);
    const b: Parsed = p.bangs === false ? { query: p.q } : parseBang(p.q);
    if (b.redirect)
        return {
            q: b.query,
            redirect: b.redirect,
            bang: { name: b.bang, label: b.label, external: true },
            opts: null,
        };
    const extra = buildCustom(p.custom);
    const known = (id: string) => ENGINE_IDS.has(id) || extra.some((e) => e.id === id);
    let engines = p.engines?.split(',').filter(known);
    let category: string = p.cat ?? 'web';
    if (b.internal) {
        if (b.internal.category) category = b.internal.category;
        if (b.internal.engines) engines = b.internal.engines;
    }
    // Engines the user switched off in settings (a bang that names engines still wins).
    const exclude = b.internal?.engines ? [] : (p.exclude?.split(',').filter(known) ?? []).sort();
    return {
        q: b.query,
        redirect: null,
        bang: b.internal ? { name: b.bang, label: b.internal.label, category, external: false } : undefined,
        opts: {
            page: p.page ?? 1,
            lang: p.lang ?? 'en-US',
            region: toRegion(p.lang),
            time: p.time || undefined,
            safesearch: p.safe ?? 1,
            img: p.img && Object.keys(p.img).length ? p.img : undefined,
            category,
            engines: engines?.length ? engines : undefined,
            exclude: exclude.length ? exclude : undefined,
            tor: p.tor === true,
            extra,
            gcse: p.gcse,
            mix: p.mix === true && !b.internal && !!engines?.length,
        },
    };
}

// The strips of the web tab run beside the search in the same stream. Whatever has arrived after
// FEED_WAIT is sent: a later strip would push down what is already being read.
const FEED_ENGINES = {
    news: ['ddg_news', 'bingnews'],
    social: ['instagram_reels', 'social_clips', 'youtube_social'],
} as const;
const FEED_WAIT = 1900;
const INTERIM = 24; // results in an engine line of the stream (more than the first screen)
async function feed(kind: keyof typeof FEED_ENGINES, q: string, opts: Opts, write: (o: Line) => void) {
    const engines = FEED_ENGINES[kind].filter((e) => !opts.exclude?.includes(e));
    if (!engines.length) return;
    let got: Hit[] = [];
    const run = search(
        q,
        { ...opts, category: kind, engines, exclude: undefined, page: 1, budget: FEED_WAIT },
        (ev) => {
            if (ev.type === 'engine') got = ev.results as Hit[];
        },
    )
        .then((res) => {
            got = res.results ?? got;
        })
        .catch(() => {});
    await Promise.race([run, new Promise((res) => setTimeout(res, opts.tor ? FEED_WAIT * 2 : FEED_WAIT))]);
    if (got.length) write({ type: 'feed', kind, results: got });
}

async function runSearch(p: Params, onEvent?: (e: SearchEvent) => void) {
    const r = resolve(p);
    if (r.opts === null) return { type: 'redirect' as const, redirect: r.redirect, bang: r.bang, query: r.q };
    const res = await search(r.q, r.opts, onEvent);
    return { ...res, bang: r.bang };
}

/** The streamed search: one line per engine as it lands, the side cards as they are ready, then the merged set. */
function stream(body: Params, request: Request) {
    const enc = new TextEncoder();
    return ndjson(
        new ReadableStream({
            async start(ctrl) {
                let closed = false;
                request.signal.addEventListener('abort', () => {
                    closed = true;
                });
                const sealed = new Set<string>(); // each address gets its token once per stream: the app keeps them
                const write = (o: Line) => {
                    if (!closed) {
                        try {
                            const sv = o && o.type !== 'redirect' ? svTokens(o, sealed) : undefined;
                            ctrl.enqueue(enc.encode(JSON.stringify(sv ? { ...o, sv } : o) + '\n'));
                        } catch {
                            closed = true;
                        }
                    }
                };
                try {
                    const r = resolve(body);
                    if (r.opts === null) {
                        write({ type: 'redirect', redirect: r.redirect, bang: r.bang });
                        return;
                    }
                    const o = r.opts;
                    if (r.bang) write({ type: 'bang', bang: r.bang });
                    // Instant answer runs alongside the search and is sent as soon as it is ready.
                    const ans =
                        o.page === 1 &&
                        body.instant !== false &&
                        !lockedOff('instant') &&
                        !(o.tor && !TOR_PROXY)
                            ? withTor(o.tor, () => answer(r.q, o.lang))
                                  .then((a) => {
                                      if (a) write({ type: 'answer', answer: torThumb(a, o.tor) });
                                  })
                                  .catch(() => {})
                            : null;
                    // A Wikipedia article among the first results is fetched now, so the side panel finds it
                    // ready instead of asking only after the last engine. A few per search, the same Tor rule.
                    // Each one is sent as a line of its own when it is ready.
                    const side: Promise<unknown>[] = [];
                    const torOk = !(o.tor && !TOR_PROXY),
                        first = o.page === 1 && torOk;
                    const warmed = new Set<string>();
                    // The page picks the article whose name is the query, in the reader's language if it can
                    // (web/src/lib/wiki.ts), so those go first; a few others in case the list changes.
                    const lang = (o.lang || 'tr').split('-')[0];
                    const key = (u: string) =>
                        decodeURIComponent(u.split('/wiki/')[1] || '')
                            .replace(/_/g, ' ')
                            .toLocaleLowerCase('tr')
                            .replace(/\s*\([^)]*\)\s*$/, '')
                            .trim();
                    const want = r.q.toLocaleLowerCase('tr').trim();
                    const warm = (ev: Line) => {
                        if (ev?.type !== 'engine' || warmed.size >= 6 || !first) return;
                        const wikis = ((ev.results ?? []) as { url?: unknown }[])
                            .map((x) => x?.url)
                            .filter(
                                (u): u is string =>
                                    typeof u === 'string' && /\.wikipedia\.org\/wiki\//.test(u),
                            )
                            .map((u, i) => ({
                                u,
                                rank:
                                    (key(u) === want ? 0 : 2) + (u.includes(`//${lang}.`) ? 0 : 1) + i / 1000,
                            }))
                            .sort((a, b) => a.rank - b.rank)
                            .map((x) => x.u);
                        for (const u of wikis) {
                            if (warmed.has(u) || warmed.size >= 6) continue;
                            warmed.add(u);
                            side.push(
                                withTor(o.tor, () => wikiPage(u))
                                    .then((w) => {
                                        if (w) write({ type: 'wiki', url: u, wiki: torThumb(w, o.tor) });
                                    })
                                    .catch(() => {}),
                            );
                        }
                    };
                    if (first && body.related && !lockedOff('related')) {
                        side.push(
                            withTor(o.tor, () =>
                                suggestions(
                                    r.q.slice(0, 118) + ' ',
                                    o.lang,
                                    !!o.tor,
                                    suggestSource(body.src),
                                ),
                            )
                                .then((items) => write({ type: 'related', items: items ?? [] }))
                                .catch(() => {}),
                        );
                    }
                    if (first && o.category === 'web' && body.feeds?.length)
                        for (const kind of new Set(body.feeds)) side.push(feed(kind, r.q, o, write));
                    // An engine line carries the merged list so far, only its top: that is what the page paints while
                    // the others answer. The whole list comes once, in "done". Sending all of it on every line made a
                    // search about 700 KB.
                    const res = await search(r.q, o, (ev) => {
                        write(
                            ev.type === 'engine' && Array.isArray(ev.results) && ev.results.length > INTERIM
                                ? { ...ev, results: ev.results.slice(0, INTERIM) }
                                : ev,
                        );
                        warm(ev);
                    });
                    warm({ type: 'engine', results: res.results }); // a cached answer sends no engine lines
                    // The results do not wait for the instant answer (weather, dictionaries… can take seconds): it is a
                    // line of its own, and the page takes it after "done" too.
                    write({ type: 'done', ...res, bang: r.bang });
                    await Promise.all([ans, ...side]);
                } finally {
                    if (!closed) ctrl.close();
                }
            },
        }),
        request,
    );
}

/** The page without JavaScript: no browser settings come along, so the operator's defaults apply. */
async function plainPage(
    body: Params,
    set: { status?: number | string; headers: Record<string, string | number> },
) {
    const D = DEFAULTS;
    const r = await runSearch({
        ...body,
        tor: body.tor ?? (D.torOnly as boolean | undefined),
        exclude: body.exclude ?? (D.disabled as string[] | undefined)?.join(','),
        bangs: body.bangs ?? (D.bangs as boolean | undefined),
    });
    if ('redirect' in r && typeof r.redirect === 'string') {
        set.status = 303;
        set.headers.location = r.redirect;
        return '';
    }
    set.headers['content-type'] = 'text/html; charset=utf-8';
    const items = r.results
        .map(
            (x) =>
                `<div class="r"><div class="u">${esc(x.host)}</div><h3><a href="${esc(x.url)}" rel="noopener noreferrer nofollow">${esc(x.title)}</a></h3><p>${esc(x.content)}</p><small>${x.engines.map(esc).join(' · ')}</small></div>`,
        )
        .join('');
    return `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>${esc(body.q)} — Encriva</title><style>body{font:16px/1.5 system-ui;max-width:720px;margin:0 auto;padding:20px}.r{margin:18px 0}.u{color:#2b7a4b;font-size:13px}h3{margin:2px 0;font-weight:500}small{color:#888}</style><form method="post" action="/search"><input name="q" value="${esc(body.q)}" style="width:70%;padding:8px"> <button>Ara</button></form>${items}`;
}

export const searchRoutes = new Elysia({ name: 'ose-search' })
    // Full merged result set as JSON. POST keeps the query out of URLs and logs; GET kept for convenience.
    .post('/api/search', ({ body }) => runSearch(body), { body: SearchParams })
    .get('/api/search', ({ query }) => runSearch(query), { query: SearchParams })
    // Progressive NDJSON: one line per engine as it lands, then the final merged set.
    .post('/api/stream', ({ body, request }) => stream(body, request), { body: SearchParams })
    // No-JS fallback: minimal server-rendered results page (form POST).
    .post('/search', ({ body, set }) => plainPage(body, set), { body: SearchParams })
    .get('/api/health', () => ({
        tor: Boolean(TOR_PROXY),
        torMode: TOR_PROXY ? TOR_MODE : 'off',
        engines: healthReport(),
    }))
    .get('/api/engines', () =>
        ENGINES.map((e) => ({ id: e.id, name: e.name, category: e.cat || 'web', weight: e.weight })),
    );
