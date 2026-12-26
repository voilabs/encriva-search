// Anonymous outbound HTTP: rotating realistic browser fingerprints, no cookies kept,
// no referrer, hard timeouts. Node's global fetch (undici) keeps connections alive.
import { AsyncLocalStorage } from 'node:async_hooks';
const PROFILES = [
    {
        ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0',
        accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    },
    {
        ua: 'Mozilla/5.0 (X11; Linux x86_64; rv:132.0) Gecko/20100101 Firefox/132.0',
        accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    },
    {
        ua: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14.6; rv:133.0) Gecko/20100101 Firefox/133.0',
        accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    },
    {
        ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
    },
];

export type Profile = { i: number; ua: string; accept: string };

export function pickProfile(preferIndex?: number | null): Profile {
    if (preferIndex != null && PROFILES[preferIndex]) return { i: preferIndex, ...PROFILES[preferIndex] };
    const i = Math.floor(Math.random() * PROFILES.length);
    return { i, ...PROFILES[i]! };
}
export const PROFILE_COUNT = PROFILES.length;

// Optional Tor egress, e.g. http://tor:8118 (Tor's HTTPTunnelPort). Used as a fallback route.
export const TOR_PROXY = process.env.TOR_PROXY || '';
const TOR_MODES = ['fallback', 'prefer', 'always'] as const;
export type TorMode = (typeof TOR_MODES)[number];
export const TOR_MODE: TorMode = TOR_MODES.find((m) => m === process.env.TOR_MODE) ?? 'fallback';

// Egress policy: with TOR_MODE=always, auxiliary requests (suggest, answers, thumbnails)
// also leave through Tor. Engine requests pass their route's proxy explicitly.
export const DEFAULT_PROXY = TOR_MODE === 'always' ? TOR_PROXY : undefined;

// Route for everything started inside egress.run(): an engine's preparatory calls (tokens,
// cookies, ids) leave the same way as its search request, and a Tor-only search keeps its
// auxiliary calls (answers, suggestions, Wikipedia) on Tor too.
export type Egress = { proxy: string } | { deny: true };
export const egress = new AsyncLocalStorage<Egress>();

/** The proxy for the current context: '' direct, a URL for Tor. Throws when egress is denied. */
export function currentProxy(): string | undefined {
    const s = egress.getStore();
    if (s && 'deny' in s) throw new Error('egress denied: Tor required but not available');
    return s ? s.proxy : DEFAULT_PROXY;
}

/**
 * Runs fn with every outbound request going through Tor when `tor` is true. Without a Tor proxy
 * on this server nothing leaves at all (requests throw), never silently direct.
 */
export const withTor = <T>(tor: unknown, fn: () => T): T =>
    tor ? egress.run(TOR_PROXY ? { proxy: TOR_PROXY } : { deny: true }, fn) : fn();

// ---------- outbound limits ----------
// However many people search at once, at most MAX_UPSTREAM requests leave this server together and
// at most MAX_UPSTREAM_PER_HOST go to one site. The rest wait in line inside their own time budget:
// under a crowd a search gets fewer engines in time instead of the server running out of sockets
// and memory, and no engine sees a flood from us (which would get us blocked).
const MAX_OUT = Math.max(1, Number(process.env.MAX_UPSTREAM) || 1024);
const MAX_HOST = Math.max(1, Number(process.env.MAX_UPSTREAM_PER_HOST) || 48);
const MAX_WAITING = MAX_OUT * 8;
type Waiter = { host: string; go: () => void; timer: ReturnType<typeof setTimeout> };
let outOpen = 0;
const hostOpen = new Map<string, number>(),
    waiting: Waiter[] = [];
const free = (host: string) => outOpen < MAX_OUT && (hostOpen.get(host) || 0) < MAX_HOST;
function hold(host: string) {
    outOpen++;
    hostOpen.set(host, (hostOpen.get(host) || 0) + 1);
}
function release(host: string) {
    outOpen--;
    const n = (hostOpen.get(host) || 1) - 1;
    if (n) hostOpen.set(host, n);
    else hostOpen.delete(host);
    for (let i = 0; i < waiting.length && outOpen < MAX_OUT;) {
        const w = waiting[i]!;
        if (free(w.host)) {
            waiting.splice(i, 1);
            clearTimeout(w.timer);
            hold(w.host);
            w.go();
        } else i++;
    }
}
const busy = () => Object.assign(new Error('upstream busy'), { name: 'TimeoutError', busy: true });
/** Waits for a free place to `host`, at most `ms`; the caller must call release(host) after. */
function take(host: string, ms: number): Promise<void> {
    if (free(host)) {
        hold(host);
        return Promise.resolve();
    }
    if (waiting.length >= MAX_WAITING) return Promise.reject(busy());
    return new Promise((go, fail) => {
        const w: Waiter = {
            host,
            go,
            timer: setTimeout(() => {
                const i = waiting.indexOf(w);
                if (i >= 0) waiting.splice(i, 1);
                fail(busy());
            }, ms),
        };
        waiting.push(w);
    });
}
/** Runs fn inside the outbound limits; fn gets the time that is left of `ms`. */
export async function upstreamSlot<T>(url: string, ms: number, fn: (left: number) => Promise<T>): Promise<T> {
    let host: string;
    try {
        host = new URL(url).host;
    } catch {
        host = '';
    }
    const t0 = Date.now();
    await take(host, ms);
    try {
        return await fn(Math.max(1, ms - (Date.now() - t0)));
    } finally {
        release(host);
    }
}
export const upstreamLoad = () => ({
    open: outOpen,
    waiting: waiting.length,
    max: MAX_OUT,
    perHost: MAX_HOST,
});

/** Reads a response body, giving up as soon as it passes `max` bytes (a bad upstream cannot fill our memory). */
export async function readBytesCapped(r: Response, max: number): Promise<Uint8Array> {
    const len = Number(r.headers.get('content-length'));
    if (len > max) {
        r.body?.cancel().catch(() => {});
        throw new Error('too large');
    }
    if (!r.body) return new Uint8Array(0);
    const parts: Uint8Array[] = [];
    let n = 0;
    for await (const c of r.body) {
        n += c.byteLength;
        if (n > max) throw new Error('too large');
        parts.push(c);
    }
    const out = new Uint8Array(n);
    let o = 0;
    for (const c of parts) {
        out.set(c, o);
        o += c.byteLength;
    }
    return out;
}

export type FetchOptions = {
    method?: string;
    body?: BodyInit | null;
    headers?: Record<string, string>;
    timeout?: number;
    profile?: Profile;
    lang?: string;
    proxy?: string;
    redirect?: RequestRedirect;
    maxBytes?: number;
    tls?: { serverName?: string; [k: string]: unknown };
};
export type TextResponse = {
    status: number;
    text: string;
    url: string;
    location: string | null;
    headers: Headers;
};

export function fetchText(url: string, opts: FetchOptions = {}): Promise<TextResponse> {
    return upstreamSlot(url, opts.timeout ?? 3000, (left) => fetchTextNow(url, { ...opts, timeout: left }));
}
async function fetchTextNow(
    url: string,
    {
        method = 'GET',
        body,
        headers = {},
        timeout = 3000,
        profile,
        lang = 'en-US',
        proxy = currentProxy(),
        redirect = 'follow',
        maxBytes = MAX_BYTES,
        tls,
    }: FetchOptions = {},
): Promise<TextResponse> {
    const p = profile || pickProfile();
    const res = await fetch(url, {
        method,
        body,
        redirect,
        referrerPolicy: 'no-referrer',
        headers: {
            'user-agent': p.ua,
            accept: p.accept,
            'accept-language': `${lang},${lang.split('-')[0]};q=0.8,en;q=0.5`,
            'upgrade-insecure-requests': '1',
            dnt: '1',
            ...Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v])), // one value per header, whatever case the engine wrote
        },
        signal: AbortSignal.timeout(timeout),
        ...(proxy && { proxy }), // Bun fetch: route through HTTP CONNECT proxy (Tor)
        ...(tls && { tls }), // netguard pinTo: TLS server name when connecting to a checked IP
    });
    return {
        status: res.status,
        text: await readCapped(res, maxBytes),
        url: res.url,
        location: res.headers.get('location'),
        headers: res.headers,
    };
}

// Read at most MAX_BYTES of the body, then cancel: a huge upstream page can't exhaust memory
// or stall the event loop in the parser.
const MAX_BYTES = 2 * 1024 * 1024;
async function readCapped(res: Response, max = MAX_BYTES): Promise<string> {
    if (!res.body) return '';
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > max) {
            reader.cancel().catch(() => {});
            break;
        }
        chunks.push(value);
    }
    return new TextDecoder().decode(Buffer.concat(chunks));
}
