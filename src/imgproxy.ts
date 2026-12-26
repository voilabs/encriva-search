// Same-origin thumbnail proxy: the browser loads images from us, never from the image host,
// so the host sees neither the user's IP nor a referrer. URLs are HMAC-signed with a secret
// that lives only in memory, so the endpoint can't be used as an open proxy, and only
// allowlisted thumbnail hosts are fetched (no SSRF into private networks).
import { createHmac, timingSafeEqual } from 'node:crypto';
import { DEFAULT_PROXY, TOR_PROXY } from './http.js';
import { assertPublicUrl, pinTo } from './netguard.js';
import { secret } from './secret.js';

const ALLOW = [
    /^cdn\.bsky\.app$/,
    /^video\.bsky\.app$/,
    /^imgs\.search\.brave\.com$/,
    /^th\.bing\.com$/,
    /^www\.apkmirror\.com$/,
    /^[a-z0-9-]+\.geizhals\.(de|at|eu)$/,
    /^gzhls\.at$/,
    /^fonts\.gstatic\.com$/,
    /^www\.ebi\.ac\.uk$/,
    /^cdn\.shopify\.com$/,
    /^burst\.shopifycdn\.com$/,
    /^img[0-9]*\.qhimg\.com$/,
    /^p[0-9]*\.ssl\.qhimgs[0-9]*\.com$/,
    /^img[0-9]*\.sogoucdn\.com$/,
    /^www\.ansa\.it$/,
    /^images\.ilpost\.it$/,
    /^www\.ilpost\.it$/,
    /^www\.bpb\.de$/,
    /^neocities\.org$/,
    /^gallery\.1x\.com$/,
    /^cdn\.swisscows\.com$/,
    /^[a-z0-9-]+\.swisscows\.com$/,
    /^tse[0-9]\.mm\.bing\.net$/,
    /^external-content\.duckduckgo\.com$/,
    /^assets\.cdn\.moviepilot\.de$/,
    /^cdn\.podchaser\.com$/,
    /^[a-z0-9-]+\.iqiyipic\.com$/,
    /\.peer\.tube$/,
    /^peer\.tube$/,
    /^sepiasearch\.org$/,
    /^lizhicdn\.search\.qq\.com$/,
    /\.500px\.cloud$/,
    /\.picjumbo\.com$/,
    /^drscdn\.500px\.org$/,
    /^i\.pinimg\.com$/,
    /^picjumbo\.com$/,
    /^cdn-icons-png\.flaticon\.com$/,
    /^[a-z0-9-]+\.imgix\.net$/,
    /^s3\.thehackerblog\.com$/,
    /^frinkiac\.com$/,
    /^cdn\.jsdelivr\.net$/,
    /^uxwing\.com$/,
    /^i\.gr-assets\.com$/,
    /^media\.senscritique\.com$/,
    /^cdn[a-z]\.artstation\.com$/,
    /^img-9gag-fun\.9cache\.com$/,
    /^miscmedia-9gag-fun\.9cache\.com$/,
    /^m\.media-amazon\.com$/,
    /^resizing\.flixster\.com$/,
    /^img\.fyyd\.de$/,
    /^img\.chefkoch-cdn\.de$/,
    /^encrypted-tbn[0-9]\.gstatic\.com$/,
    /^api\.iconify\.design$/,
    /^cdn\.stocksnap\.io$/,
    /^openclipart\.org$/,
    /^media[0-9]*\.giphy\.com$/,
    /^static\.media\.ccc\.de$/,
    /^nicovideo\.cdn\.nimg\.jp$/,
    /\.aixifan\.com$/,
    /^[a-z0-9]+\.rumble\.cloud$/,
    /^static-3\.bitchute\.com$/,
    /\.bitchute\.com$/,
    /^files\.mastodon\.(social|online)$/,
    /\.cdn\.masto\.host$/,
    /^files\.mastodon\.social$/,
    /^images\.unsplash\.com$/,
    /^images\.pexels\.com$/,
    /^live\.staticflickr\.com$/,
    /^www\.artic\.edu$/,
    /^images-wixmp-[a-z0-9]+\.wixmp\.com$/,
    /^cdn\.pixabay\.com$/,
    /^i\.imgur\.com$/,
    /^s\.yimg\.com$/,
    /^www\.reuters\.com$/,
    /^images\.tagesschau\.de$/,
    /\.mm\.bing\.net$/,
    /^(upload|thumb)\.wikimedia\.org$/,
    /^api\.openverse\.org$/,
    // video / music / wallpaper thumbnails of the ported engines
    /^i\d?\.ytimg\.com$/,
    /\.dmcdn\.net$/,
    /\.vimeocdn\.com$/,
    /^thumbnails\.odycdn\.com$/,
    /\.hdslb\.com$/,
    /\.sndcdn\.com$/,
    /\.dzcdn\.net$/,
    /^thumbnailer\.mixcloud\.com$/,
    /^(images|t2)\.genius\.com$/,
    /\.bcbits\.com$/,
    /^th\.wallhaven\.cc$/,
];
const MAX_BYTES = 3 * 1024 * 1024;

// Wikimedia and Openverse ask API clients for an identifying app UA (and Openverse
// rejects image-only Accept headers); Bing's thumbnail CDN expects a browser.
const APP_UA = 'Encriva/1.0 (metasearch)';
const BROWSER_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0';
const headersFor = (u: string): Record<string, string> =>
    /(^|\.)(wikimedia\.org|openverse\.org)$/.test(new URL(u).hostname)
        ? { 'user-agent': APP_UA, accept: '*/*' }
        : { 'user-agent': BROWSER_UA, accept: 'image/avif,image/webp,image/*;q=0.8' };

const sign = (u: string) =>
    createHmac('sha256', secret('img', process.env.IMG_SECRET)).update(u).digest('base64url').slice(0, 22);
const allowed = (u: string) => {
    try {
        const x = new URL(u);
        return (
            x.protocol === 'https:' &&
            !x.port &&
            (ALLOW.some((re) => re.test(x.hostname)) ||
                (x.hostname === 'www.bing.com' && x.pathname === '/th'))
        );
    } catch {
        return false;
    }
};

const sameSig = (a: unknown, b: unknown) => {
    const x = Buffer.from(String(a)),
        y = Buffer.from(String(b));
    return x.length === y.length && timingSafeEqual(x, y);
};

/** Proxied path for an upstream thumbnail, or null if the host is not allowlisted. tor: fetch it through Tor. */
export function proxied(u: string | null | undefined, tor = false): string | null {
    if (!u || !allowed(u)) return null;
    return `/img?u=${Buffer.from(u).toString('base64url')}&s=${sign(u)}${tor ? '&t=1' : ''}`;
}

/** Adds the Tor marker to a /img path built earlier (cached answers are shared by both modes). */
export const torImg = <T>(p: T, tor: unknown): T | string =>
    tor && typeof p === 'string' && p.startsWith('/img?') && !p.includes('&t=1') ? p + '&t=1' : p;

// Replays of a valid URL are served from memory; identical in-flight requests share one
// upstream fetch; at most MAX_CONC upstream fetches run at once.
const CACHE_MAX_BYTES = 48 * 1024 * 1024,
    MAX_CONC = 32;
type Got =
    | { buf: Uint8Array | Blob; type: string; status?: undefined; msg?: undefined }
    | { buf?: undefined; status: number; msg: string };
const cache = new Map<string, Got & { buf: Uint8Array }>();
let cacheBytes = 0;
const inflight = new Map<string, Promise<Got>>();
let active = 0;
const fail = (msg: string, status: number): Got => ({ status, msg });
const toResponse = (r: Got) =>
    r.buf
        ? new Response(r.buf as BodyInit, {
              headers: {
                  'content-type': r.type,
                  'cache-control': 'private, max-age=86400',
                  'referrer-policy': 'no-referrer',
                  'x-content-type-options': 'nosniff',
                  'content-security-policy': "default-src 'none'; sandbox",
              },
          })
        : new Response(r.msg, { status: r.status });

/** Handles /img requests. Returns a Response. tor: the user wants Tor only (no Tor here: nothing is fetched). */
export async function serveImage(u64: unknown, s: unknown, tor = false): Promise<Response> {
    let u: string;
    try {
        u = Buffer.from(String(u64), 'base64url').toString('utf8');
    } catch {
        return new Response('bad', { status: 400 });
    }
    if (!u || !sameSig(sign(u), s) || !allowed(u)) return new Response('forbidden', { status: 403 });
    const hit = cache.get(u);
    if (hit) {
        cache.delete(u);
        cache.set(u, hit);
        return toResponse(hit);
    }
    if (tor && !TOR_PROXY) return new Response('tor unavailable', { status: 503 });
    const key = (tor ? 't|' : '') + u; // a direct fetch already in flight must not serve a Tor request
    let p = inflight.get(key);
    if (!p) {
        if (active >= MAX_CONC) return new Response('busy', { status: 503, headers: { 'retry-after': '1' } });
        active++;
        p = upstream(u, tor ? TOR_PROXY : DEFAULT_PROXY).finally(() => {
            active--;
            inflight.delete(key);
        });
        inflight.set(key, p);
    }
    const r = await p;
    if (r.buf instanceof Uint8Array && !cache.has(u)) {
        cache.set(u, r as Got & { buf: Uint8Array });
        cacheBytes += r.buf.byteLength;
        for (const [k, v] of cache) {
            if (cacheBytes <= CACHE_MAX_BYTES) break;
            cache.delete(k);
            cacheBytes -= v.buf.byteLength;
        }
    }
    return toResponse(r);
}

// ---- The original picture behind an image result ----
// It can be on any site, so there is no host list. What protects this route: only addresses that
// we signed ourselves (from an engine's results) are fetched, with a signature of their own kind;
// every hop must be https and resolve to a public address, which the connection is pinned to.
const FULL_MAX = 15 * 1024 * 1024,
    FULL_CONC = 8;
let fullActive = 0;
const signFull = (u: string) => sign('full\n' + u);
/** Path of the original picture on our server, or undefined when it is no web address. */
export function fullImage(u: string, tor = false): string | undefined {
    let x: URL;
    try {
        x = new URL(u);
    } catch {
        return;
    }
    if (!/^https?:$/.test(x.protocol) || x.port || x.username || x.password) return;
    x.protocol = 'https:';
    x.hash = '';
    return x.href.length > 2500
        ? undefined
        : `/img/full?u=${Buffer.from(x.href).toString('base64url')}&s=${signFull(x.href)}${tor ? '&t=1' : ''}`;
}
export async function serveFullImage(u64: unknown, s: unknown, tor = false): Promise<Response> {
    const u = Buffer.from(String(u64), 'base64url').toString('utf8');
    if (!u || !sameSig(signFull(u), s)) return new Response('forbidden', { status: 403 });
    if (tor && !TOR_PROXY) return new Response('tor unavailable', { status: 503 });
    if (fullActive >= FULL_CONC)
        return new Response('busy', { status: 503, headers: { 'retry-after': '1' } });
    fullActive++;
    try {
        const proxy = tor ? TOR_PROXY : DEFAULT_PROXY,
            signal = AbortSignal.timeout(tor ? 20_000 : 10_000);
        let at = new URL(u),
            res!: Response;
        for (let hop = 0; hop < 4; hop++) {
            if (at.protocol !== 'https:' || at.port) return new Response('forbidden', { status: 502 });
            const p = pinTo(at, await assertPublicUrl(at, { httpsOnly: true, resolve: !proxy }));
            res = await fetch(p.url, {
                redirect: 'manual',
                signal,
                ...(proxy && { proxy }),
                ...(p.tls && { tls: p.tls }),
                headers: { ...headersFor(at.href), ...p.headers },
            });
            if (res.status < 300 || res.status >= 400) break;
            at = new URL(res.headers.get('location') || '', at);
        }
        const type = (res.headers.get('content-type') || '').split(';')[0]!.trim().toLowerCase();
        if (
            !res.ok ||
            !/^image\/(jpeg|jpg|png|gif|webp|avif)$/.test(type) ||
            Number(res.headers.get('content-length') || 0) > FULL_MAX
        ) {
            res.body?.cancel().catch(() => {});
            return new Response('bad upstream', { status: 502 });
        }
        const chunks: Uint8Array[] = [];
        let n = 0;
        for await (const c of res.body!) {
            n += c.byteLength;
            if (n > FULL_MAX) return new Response('too large', { status: 502 });
            chunks.push(c);
        }
        return toResponse({ buf: new Blob(chunks as BlobPart[]), type });
    } catch {
        return new Response('upstream error', { status: 502 });
    } finally {
        fullActive--;
    }
}

async function upstream(u: string, proxy = DEFAULT_PROXY): Promise<Got> {
    try {
        // Follow at most 2 redirects, re-checking the allowlist on every hop.
        let res!: Response;
        for (let hop = 0; hop < 3; hop++) {
            res = await fetch(u, {
                redirect: 'manual',
                ...(proxy && { proxy }),
                referrerPolicy: 'no-referrer',
                headers: headersFor(u),
                signal: AbortSignal.timeout(5000),
            });
            if (res.status < 300 || res.status >= 400) break;
            const next = new URL(res.headers.get('location') || '', u).href;
            if (!allowed(next)) return fail('forbidden', 403);
            u = next;
        }
        const type = res.headers.get('content-type') || '';
        if (!res.ok || !/^image\/(jpeg|png|gif|webp|avif|svg\+xml)/.test(type))
            return fail('bad upstream', 502);
        if (Number(res.headers.get('content-length') || 0) > MAX_BYTES) return fail('too large', 502);
        // Count bytes while streaming and stop as soon as the cap is crossed.
        const chunks: Uint8Array[] = [];
        let n = 0;
        for await (const c of res.body!) {
            n += c.byteLength;
            if (n > MAX_BYTES) {
                res.body!.cancel().catch(() => {});
                return fail('too large', 502);
            }
            chunks.push(c);
        }
        const buf = new Uint8Array(n);
        let o = 0;
        for (const c of chunks) {
            buf.set(c, o);
            o += c.byteLength;
        }
        return { buf, type };
    } catch {
        return fail('upstream error', 504);
    }
}
