// What every group of routes shares: the privacy headers, the operator's locks and the Tor rules.
import { t } from 'elysia';
import { TOR_PROXY, withTor } from '../http.js';
import { torImg } from '../imgproxy.js';
import { seal } from '../spyview.js';
import { LOCKS, DEFAULTS } from '../config.js';
import { createGzip, constants } from 'node:zlib';

// HTTPS only from now on, for browsers that reached us over HTTPS once (the operator says the server is behind TLS).
export const HSTS = Math.max(0, Math.floor(Number(process.env.HSTS_MAX_AGE) || 0));
// Privacy headers on every response: no referrer, no caching, no third-party scripts. The UI preference is set in web.ts.
export const SEC: Record<string, string> = {
    ...(HSTS > 0 && { 'strict-transport-security': `max-age=${HSTS}` }),
    'referrer-policy': 'no-referrer',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    'x-frame-options': 'DENY',
    'permissions-policy': 'interest-cohort=(), browsing-topics=()',
    'content-security-policy':
        "default-src 'none'; script-src 'self' 'unsafe-inline'; connect-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:; form-action 'self'; base-uri 'none'; frame-ancestors 'none'; frame-src https://www.youtube-nocookie.com https://player.vimeo.com https://geo.dailymotion.com", // players load only after a click (web/src/lib/media.ts)
};

/** A language as the app sends it: "tr" or "tr-TR". */
export const LangCode = () => t.String({ pattern: '^[a-z]{2}(-[A-Z]{2})?$' });
/** The Tor-only flag of a GET request: "1". */
export const TorFlag = () => t.Optional(t.String({ maxLength: 1 }));
/** A point on the map: [lat, lon]. */
export const Point = () => t.Array(t.Number(), { minItems: 2, maxItems: 2 });

/** The operator switched this setting off. */
export const lockedOff = (k: string) => LOCKS[k] === false;
/** The operator's fixed value for a text setting. */
export const lockedText = (k: string) => {
    const v = LOCKS[k];
    return typeof v === 'string' ? v : undefined;
};
/** Where suggestions come from: the operator's choice, else the browser's, else the default. */
export const suggestSource = (asked?: string) =>
    lockedText('suggestFrom') ?? asked ?? (DEFAULTS.suggestFrom as string | undefined) ?? '';

/**
 * Tor-only for an auxiliary request: the operator's lock wins over the browser's flag. Without
 * Tor on this server such a request returns nothing (`blocked`) instead of going direct.
 */
export const torWanted = (flag?: unknown) =>
    typeof LOCKS.torOnly === 'boolean' ? LOCKS.torOnly : flag === true || flag === '1';
export const torBlocked = (flag?: unknown) => torWanted(flag) && !TOR_PROXY;
export const viaTor = <T>(flag: unknown, fn: () => Promise<T>) => withTor(torWanted(flag), fn);
export const torThumb = <T extends { thumb?: unknown } | null>(v: T, flag: unknown): T =>
    v && torWanted(flag) ? { ...v, thumb: torImg(v.thumb, true) } : v;

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]!);

/** Sealed SpyView tokens for every web address in a payload, so the app can link /spyview/<token> directly.
 *  sent: the addresses this stream has already given a token for (the app keeps them), skipped and filled in. */
export function svTokens(o: unknown, sent?: Set<string>): Record<string, string> | undefined {
    const out: Record<string, string> = {};
    let n = 0;
    const walk = (v: unknown, d: number) => {
        if (n > 2000 || d > 8) return;
        if (typeof v === 'string') {
            if (/^https?:\/\//i.test(v) && v.length < 4000 && !out[v] && !sent?.has(v)) {
                out[v] = seal(v);
                sent?.add(v);
                n++;
            }
        } else if (Array.isArray(v)) for (const x of v) walk(x, d + 1);
        else if (v && typeof v === 'object') for (const x of Object.values(v)) walk(x, d + 1);
    };
    walk(o, 0);
    return n ? out : undefined;
}

/** One JSON object per line, each sent as soon as it is written (a proxy in front is told not to buffer).
 *  With the request, and a browser that takes gzip, the lines go out compressed, still one by one: Bun and
 *  proxies like Cloudflare do not compress NDJSON, and the lines of a search repeat each other a lot. */
export const ndjson = (stream: ReadableStream<Uint8Array>, request?: Request) => {
    const gz = !!request && /\bgzip\b/.test(request.headers.get('accept-encoding') || '');
    return new Response(gz ? gzipLive(stream) : stream, {
        headers: {
            ...SEC,
            'content-type': 'application/x-ndjson; charset=utf-8',
            'x-accel-buffering': 'no',
            ...(gz && { 'content-encoding': 'gzip', vary: 'accept-encoding' }),
        },
    });
};
/** Gzip that flushes after every chunk, so each line reaches the browser when it is written. */
export function gzipLive(src: ReadableStream<Uint8Array>): ReadableStream<Uint8Array> {
    const z = createGzip({ level: 6 }),
        reader = src.getReader();
    let open = true;
    return new ReadableStream<Uint8Array>({
        start(ctrl) {
            z.on('data', (c: Buffer) => {
                if (open) ctrl.enqueue(new Uint8Array(c));
            });
            z.on('end', () => {
                if (open) {
                    open = false;
                    ctrl.close();
                }
            });
            z.on('error', (e) => {
                if (open) {
                    open = false;
                    ctrl.error(e);
                }
            });
            (async () => {
                try {
                    for (;;) {
                        const { value, done } = await reader.read();
                        if (done || !open) break;
                        z.write(value);
                        await new Promise<void>((res) => z.flush(constants.Z_SYNC_FLUSH, () => res()));
                    }
                } catch {
                } finally {
                    z.end();
                }
            })();
        },
        cancel(reason) {
            open = false;
            reader.cancel(reason).catch(() => {});
            z.destroy();
        },
    });
}
