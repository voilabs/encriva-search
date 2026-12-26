// The answer above the results and the AI mode (src/summarize.ts): only on the user's click.
import { Elysia, t } from 'elysia';
import { search } from '../core.js';
import { withTor } from '../http.js';
import { summarize, chat, operatorAi, type AiEvent, type Emit, type Find } from '../summarize.js';
import { sealInfo } from '../seal.js';
import { AiCache, compact } from '../vault.js';
import { lockedText, ndjson, svTokens, torBlocked, torWanted } from './shared.js';
import { resolve, type Params } from './search.js';

// What both AI routes take: the user's own model (key sealed) and the search choices that follow-up searches keep.
const AiSource = t.Object({
    title: t.String({ maxLength: 300 }),
    url: t.String({ maxLength: 2000 }),
    content: t.Optional(t.String({ maxLength: 2000 })),
});
const AiParams = {
    endpoint: t.Optional(t.String({ maxLength: 300, pattern: '^(https?://\\S+)?$' })),
    model: t.Optional(t.String({ maxLength: 80 })),
    key: t.Optional(t.String({ maxLength: 600 })),
    tor: t.Optional(t.Boolean()),
    lang: t.Optional(t.String({ pattern: '^[a-z]{2}(-[A-Z]{2})?$' })),
    exclude: t.Optional(t.String({ maxLength: 600 })),
    safe: t.Optional(t.Union([t.Literal(0), t.Literal(1), t.Literal(2)])),
    block: t.Optional(t.Array(t.String({ maxLength: 120 }), { maxItems: 300 })),
    // The browser's own secret for the encrypted answer cache (src/vault.ts); fresh: skip the cache.
    vault: t.Optional(t.String({ pattern: '^[\\w-]{43}$' })),
    fresh: t.Optional(t.Boolean()),
};
const AiCommon = t.Object(AiParams);
type AiAsk = typeof AiCommon.static;
/** What a job is given: the request without the search choices and the cache's secret. */
type Job<B> = Omit<B, 'block' | 'exclude' | 'safe' | 'tor' | 'vault' | 'fresh'>;
/** The lines a stream may carry besides the model's own events. */
type Line = AiEvent | { type: 'cached' } | { type: 'ping' };

// Finished answers, encrypted under the question and the browser's secret: unreadable to anyone else here.
const aiCache = new AiCache({
    max: Number(process.env.AI_CACHE_MAX) || 400,
    ttl: (Number(process.env.AI_CACHE_HOURS) || 6) * 3600_000,
});
/** What a cached answer must match: the request as asked, without its key and secret, and which model answers. */
const aiMaterial = (route: string, p: AiAsk & Record<string, unknown>, extra: object) => {
    const { key, vault, fresh, results, ...rest } = p;
    return JSON.stringify([
        route,
        rest.endpoint && rest.model ? '' : `${process.env.AI_ENDPOINT || ''} ${process.env.AI_MODEL || ''}`,
        rest,
        extra,
    ]);
};

/** Runs `job` and sends its events as lines of JSON until it ends or the reader leaves. */
function aiStream<B extends AiAsk>(
    request: Request,
    body: B,
    route: string,
    extra: object,
    job: (p: Job<B>, write: Emit, o: { signal: AbortSignal; find: Find }) => Promise<void>,
) {
    const enc = new TextEncoder(),
        stop = new AbortController();
    request.signal.addEventListener('abort', () => stop.abort());
    const { block = [], lang, exclude, safe, tor: t0, vault, fresh, ...p } = body,
        tor = torWanted(t0);
    const material = vault
        ? aiMaterial(route, { ...body, lang: lockedText('lang') ?? lang, tor }, extra)
        : '';
    const blocked = (u: string) => {
        try {
            const h = new URL(u).hostname;
            return block.some((d) => h === d || h.endsWith('.' + d));
        } catch {
            return true;
        }
    };
    // The follow-up searches keep the user's own choices: language, engines, safe search, Tor, blocked sites.
    const find: Find = async (q) => {
        const r = resolve({ q, lang, exclude, safe, tor, bangs: false } as Params);
        return (await search(r.q, r.opts ?? undefined)).results.filter((x) => !blocked(x.url));
    };
    return ndjson(
        new ReadableStream({
            async start(ctrl) {
                const write = (o: Line) => {
                    if (stop.signal.aborted) return;
                    try {
                        const sv = o.type === 'sources' ? svTokens(o.sources.map((s) => s.url)) : undefined;
                        ctrl.enqueue(enc.encode(JSON.stringify(sv ? { ...o, sv } : o) + '\n'));
                    } catch {
                        stop.abort();
                    }
                };
                const hit = vault && !fresh ? aiCache.get(vault, material) : null;
                if (hit) {
                    write({ type: 'cached' });
                    for (const e of hit) write(e as AiEvent);
                } else {
                    const beat = setInterval(() => write({ type: 'ping' }), 10_000); // a thinking model can be silent past idleTimeout
                    const log: AiEvent[] = [];
                    // Inside the user's Tor choice: their own AI endpoint and any page read for the answer go through Tor too.
                    await withTor(tor, () =>
                        job(
                            { ...p, lang: lockedText('lang') ?? lang } as Job<B>,
                            (o) => {
                                if (vault) log.push(o);
                                write(o);
                            },
                            { signal: stop.signal, find },
                        ),
                    ).catch((e) => {
                        if (/egress denied/.test(String((e as Error | null)?.message)))
                            write({ type: 'error', error: 'tor-unavailable' });
                        else throw e;
                    });
                    clearInterval(beat);
                    // Kept only when the answer came through whole.
                    if (
                        vault &&
                        !stop.signal.aborted &&
                        log.at(-1)?.type === 'done' &&
                        !log.some((e) => e.type === 'error')
                    )
                        aiCache.put(vault, material, compact(log));
                }
                try {
                    ctrl.close();
                } catch {}
            },
            cancel() {
                stop.abort();
            },
        }),
    );
}

export const aiRoutes = new Elysia({ name: 'ose-ai' })
    .get('/api/seal-key', () => sealInfo())
    .get('/api/ai', () => ({ operator: operatorAi() }))
    .post(
        '/api/summarize',
        ({ body, request }) =>
            aiStream(
                request,
                body,
                'summarize',
                { deep: !!body.deep && !torBlocked(body.tor) },
                (p, write, o) => summarize({ ...p, deep: body.deep && !torBlocked(body.tor) }, write, o),
            ),
        {
            body: t.Object({
                ...AiParams,
                q: t.String({ maxLength: 400 }),
                results: t.Array(AiSource, { maxItems: 30 }),
                deep: t.Optional(t.Boolean()), // read the pages and search further before answering
            }),
        },
    )
    // One turn of the AI mode. The conversation lives in the browser and comes along with each question.
    .post(
        '/api/chat',
        ({ body, request }) =>
            aiStream(request, body, 'chat', { read: !torBlocked(body.tor) }, (p, write, o) =>
                chat({ ...p, read: !torBlocked(body.tor) }, write, o),
            ),
        {
            body: t.Object({
                ...AiParams,
                messages: t.Array(
                    t.Object({
                        role: t.Union([t.Literal('user'), t.Literal('assistant')]),
                        content: t.String({ minLength: 1, maxLength: 9000 }),
                    }),
                    { minItems: 1, maxItems: 21 },
                ),
                sources: t.Optional(t.Array(AiSource, { maxItems: 12 })),
            }),
        },
    );
