// SpyView: opens a result page inside Encriva so the site never sees the user.
//
// - The page and everything it needs (images, CSS, fonts) are fetched by this server, through
//   Tor only. Without a Tor proxy nothing is fetched (no silent direct fallback).
// - The HTML is rewritten with HTMLRewriter: scripts, frames, plugins, forms, <base>, meta refresh,
//   preload/prefetch hints and every on* handler are dropped; links point back to /spyview, assets
//   to /sv/a (HMAC-signed, so that endpoint is not an open proxy).
// - Defence in depth: the page is served with a CSP that has no script source at all and with
//   `sandbox` (no allow-scripts: no code, forms, popups or plugins), so even markup the rewriter
//   missed can neither run code nor load anything from another origin. allow-same-origin stays on
//   only so the page's own /sv/a loads are ordinary same-origin requests; without scripts nothing
//   can use that origin.
import {
    createHmac,
    createHash,
    createCipheriv,
    createDecipheriv,
    randomBytes,
    timingSafeEqual,
} from 'node:crypto';
import { TOR_PROXY, pickProfile } from './http.js';
import { assertPublicUrl } from './netguard.js';
import { secret } from './secret.js';
import { SV_TEXT } from './spyview-i18n.js';
import { fontCss, SANS, DISPLAY } from './fonts.js';
import { wordmark } from './brand.js';
import { SPY, modePath } from './spymodes.js';
import { load as loadHtml, type AnyNode, type Element, type Nodes, type Query } from './lib/html.js';
import type { SvText } from './spyview-i18n.js';

type Lang = string | undefined;
type Fetched = { url: string; status: number; type: string; buf: Uint8Array };
type Asset = { body: Uint8Array; type: string };
type RwElement = HTMLRewriterTypes.Element;

const sign = (u: string) =>
    createHmac('sha256', secret('spyview', process.env.SV_SECRET)).update(u).digest('base64url').slice(0, 22);
const sameSig = (a: unknown, b: unknown) => {
    const x = Buffer.from(String(a)),
        y = Buffer.from(String(b));
    return x.length === y.length && timingSafeEqual(x, y);
};
const b64 = (u: string) => Buffer.from(u).toString('base64url');
// The target URL never sits in the address bar or history as text: it travels as an AES-GCM
// sealed token (/spyview/<token>) that only this server can open.
let key: Buffer | undefined;
const KEY = () =>
    (key ??= createHash('sha256')
        .update('sv-seal:' + secret('spyview', process.env.SV_SECRET))
        .digest());
export const seal = (u: string) => {
    const iv = randomBytes(12),
        c = createCipheriv('aes-256-gcm', KEY(), iv);
    const e = Buffer.concat([c.update(u, 'utf8'), c.final()]);
    return Buffer.concat([iv, c.getAuthTag(), e]).toString('base64url');
};
export const unseal = (t: unknown): string | null => {
    try {
        const b = Buffer.from(String(t), 'base64url');
        if (b.length < 29) return null;
        const d = createDecipheriv('aes-256-gcm', KEY(), b.subarray(0, 12));
        d.setAuthTag(b.subarray(12, 28));
        return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8');
    } catch {
        return null;
    }
};
/** ?u= from the app (base64url, or plain for hand-typed links) to a URL string. */
export const entryUrl = (u: unknown) => {
    const s = String(u ?? '').trim();
    if (/^[A-Za-z0-9_-]+$/.test(s)) {
        const d = Buffer.from(s, 'base64url').toString('utf8');
        if (/^https?:\/\//i.test(d)) return d;
    }
    return s;
};

const PAGE_MAX = 3 * 1024 * 1024,
    ASSET_MAX = 6 * 1024 * 1024,
    TIMEOUT = 25_000,
    HOPS = 5;
// Tor Browser's language header: the site learns nothing about the user's locale.
const ACCEPT_LANG = 'en-US,en;q=0.5';

/** Response headers of a rewritten page: no scripts, no foreign loads, opaque origin. */
export const PAGE_HEADERS = {
    'content-type': 'text/html; charset=utf-8',
    'cache-control': 'no-store',
    'referrer-policy': 'no-referrer',
    'x-content-type-options': 'nosniff',
    'x-frame-options': 'DENY',
    'content-security-policy':
        "default-src 'none'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; form-action 'none'; base-uri 'none'; frame-ancestors 'none'; sandbox allow-same-origin",
};
const ASSET_HEADERS = {
    'cache-control': 'private, max-age=3600',
    'referrer-policy': 'no-referrer',
    'x-content-type-options': 'nosniff',
    'content-security-policy': "default-src 'none'; sandbox",
    // the page is a sandboxed (opaque-origin) document: web fonts are CORS requests
    'access-control-allow-origin': '*',
};

export const assetPath = (u: string) => `/sv/a?u=${b64(u)}&s=${sign(u)}`;
export const viewPath = (u: string, l: Lang, reader = false) =>
    modePath(seal(u), l, reader ? 'reader' : 'private');

// HTMLRewriter hands attribute values over as written in the source, entities included
// ("/load.php?a=1&amp;b=2"); decode before treating them as URLs or CSS.
const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0' };
const unent = (v: unknown) =>
    String(v ?? '').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) =>
        e[0] === '#'
            ? String.fromCodePoint(
                  e[1]!.toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1)),
              )
            : (NAMED[e.toLowerCase()] ?? m),
    );

/** Absolute http(s) URL for a reference on a page, or null (data:, javascript:, junk). */
function abs(raw: unknown, base: string): string | null {
    const v = String(raw ?? '').trim();
    if (!v || v.startsWith('#')) return null;
    try {
        const u = new URL(v, base);
        return /^https?:$/.test(u.protocol) ? u.href : null;
    } catch {
        return null;
    }
}

/** The address the user asked for, normalised; throws on non-public or non-web URLs. */
export async function checkTarget(raw: unknown): Promise<string> {
    let s = String(raw ?? '').trim();
    if (!s) throw new Error('empty');
    if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) s = 'https://' + s;
    const u = new URL(s);
    u.hash = '';
    // Tor resolves the name at the exit: no local lookup (it would leak the name), and exits refuse private IPs.
    await assertPublicUrl(u, { resolve: false });
    return u.href;
}

// At most SLOTS Tor fetches at once; the rest wait in line (a page can reference 100+ assets).
const SLOTS = 16,
    QUEUE_MAX = 400;
let active = 0;
const waiting: (() => void)[] = [];
const acquire = () => {
    if (active < SLOTS) {
        active++;
        return Promise.resolve();
    }
    if (waiting.length >= QUEUE_MAX) return Promise.reject(new Error('busy'));
    return new Promise<void>((r) => waiting.push(r));
};
const release = () => {
    const next = waiting.shift();
    if (next) next();
    else active--;
};

/** GET through Tor, following redirects by hand so every hop is checked again. */
async function torFetch(url: string, accept: string, max: number): Promise<Fetched> {
    if (!TOR_PROXY) throw Object.assign(new Error('no tor'), { code: 'tor' });
    const p = pickProfile();
    let u = url,
        res: Response;
    for (let hop = 0; ; hop++) {
        res = await fetch(u, {
            redirect: 'manual',
            proxy: TOR_PROXY,
            referrerPolicy: 'no-referrer',
            headers: {
                'user-agent': p.ua,
                accept,
                'accept-language': ACCEPT_LANG,
                'upgrade-insecure-requests': '1',
            },
            signal: AbortSignal.timeout(TIMEOUT),
        });
        if (res.status < 300 || res.status >= 400 || res.status === 304) break;
        const loc = res.headers.get('location');
        res.body?.cancel?.().catch?.(() => {});
        if (!loc || hop >= HOPS) throw new Error('redirects');
        u = await checkTarget(new URL(loc, u).href);
    }
    if (Number(res.headers.get('content-length') || 0) > max) {
        res.body?.cancel?.().catch?.(() => {});
        throw new Error('too large');
    }
    const chunks: Uint8Array[] = [];
    let n = 0;
    if (res.body)
        for await (const c of res.body) {
            n += c.byteLength;
            if (n > max) {
                res.body.cancel?.().catch?.(() => {});
                throw new Error('too large');
            }
            chunks.push(c);
        }
    const buf = new Uint8Array(n);
    let o = 0;
    for (const c of chunks) {
        buf.set(c, o);
        o += c.byteLength;
    }
    return { url: u, status: res.status, type: (res.headers.get('content-type') || '').toLowerCase(), buf };
}

function decode(buf: Uint8Array, type: string) {
    let cs = /charset=["']?([\w-]+)/i.exec(type)?.[1];
    if (!cs)
        cs = /<meta[^>]+charset=["']?([\w-]+)/i.exec(
            new TextDecoder('latin1').decode(buf.subarray(0, 4096)),
        )?.[1];
    try {
        return new TextDecoder(cs || 'utf-8').decode(buf);
    } catch {
        return new TextDecoder('utf-8').decode(buf);
    }
}

/** url(...) and @import inside CSS point at the signed asset proxy; anything else is dropped. */
export function rewriteCss(css: unknown, base: string): string {
    // one pass, so an @import url(...) is not rewritten twice
    return String(css).replace(
        /@import\s+(['"])([^'"]+)\1|url\(\s*(['"]?)(.*?)\3\s*\)/gi,
        (m, _q, imp: string | undefined, _q2, v: string) => {
            if (imp != null) {
                const a = abs(imp, base);
                return a ? `@import url("${assetPath(a)}")` : '';
            }
            if (/^data:(image|font|application\/(font|x-font))/i.test(v.trim())) return m;
            if (v.trim().startsWith('#')) return m; // SVG fragment references
            const a = abs(v, base);
            return a ? `url("${assetPath(a)}")` : 'url("")';
        },
    );
}

const srcset = (v: unknown, base: string) =>
    String(v)
        .split(/,\s+/)
        .map((part) => {
            const [u = '', ...d] = part.trim().split(/\s+/);
            const a = abs(u, base);
            return a ? [assetPath(a), ...d].join(' ') : '';
        })
        .filter(Boolean)
        .join(', ');

const DROP_ATTR = new Set([
    'ping',
    'srcdoc',
    'formaction',
    'action',
    'integrity',
    'nonce',
    'http-equiv',
    'target',
    'autofocus',
    'download',
]);

/** Rewrites a page so that it can only load from us and only link back into SpyView. */
export async function sanitize(html: string, base: string, lang: Lang): Promise<string> {
    let sawBody = false;
    const t = SV_TEXT(lang);
    const fixAsset = (e: RwElement, name: string) => {
        const v = e.getAttribute(name) == null ? null : unent(e.getAttribute(name));
        if (v == null) return;
        const a = abs(v, base);
        if (a) e.setAttribute(name, assetPath(a));
        else if (!/^data:image\//i.test(v.trim())) e.removeAttribute(name);
    };
    const fixSet = (e: RwElement, name: string) => {
        const v = e.getAttribute(name);
        if (v != null) e.setAttribute(name, srcset(unent(v), base));
    };
    const lazy = (e: RwElement) => {
        // lazy loaders keep the real address in data-*; without scripts nobody would swap it in
        const src = e.getAttribute('src') || '';
        const real =
            e.getAttribute('data-src') ||
            e.getAttribute('data-lazy-src') ||
            e.getAttribute('data-original') ||
            e.getAttribute('data-url');
        if (real && (!src || src.startsWith('data:'))) e.setAttribute('src', unent(real));
        const set = e.getAttribute('data-srcset') || e.getAttribute('data-lazy-srcset');
        if (set && !e.getAttribute('srcset')) e.setAttribute('srcset', unent(set));
        for (const n of [
            'data-src',
            'data-lazy-src',
            'data-original',
            'data-url',
            'data-srcset',
            'data-lazy-srcset',
        ])
            e.removeAttribute(n);
    };
    let css = '';
    const rw = new HTMLRewriter()
        .on(
            'script, noscript, iframe, frame, frameset, object, embed, applet, base, portal, template, track, dialog[open]',
            {
                element: (e) => {
                    e.remove();
                },
            },
        )
        .on('form', {
            element: (e) => {
                e.removeAndKeepContent();
            },
        })
        .on('meta', {
            element: (e) => {
                if (e.hasAttribute('http-equiv') || e.hasAttribute('charset')) e.remove();
            },
        })
        .on('link', {
            element: (e) => {
                const rel = (e.getAttribute('rel') || '').toLowerCase();
                if (/\bstylesheet\b/.test(rel) && !/\balternate\b/.test(rel)) fixAsset(e, 'href');
                else e.remove(); // preload, prefetch, preconnect, dns-prefetch, manifest, icons…
            },
        })
        .on('*', {
            element: (e) => {
                for (const [name] of [...e.attributes]) {
                    const n = name.toLowerCase();
                    if (n.startsWith('on') || DROP_ATTR.has(n)) e.removeAttribute(name);
                }
                const st = e.getAttribute('style');
                if (st != null) e.setAttribute('style', rewriteCss(unent(st), base));
                if (e.hasAttribute('background')) fixAsset(e, 'background');
            },
        })
        .on('a, area', {
            element: (e) => {
                const v = e.getAttribute('href') == null ? null : unent(e.getAttribute('href'));
                if (v == null) return;
                if (v.trim().startsWith('#') || /^(mailto|tel):/i.test(v.trim())) return;
                const a = abs(v, base);
                if (a) {
                    e.setAttribute('href', viewPath(a, lang));
                    e.setAttribute('rel', 'noreferrer');
                } else e.removeAttribute('href');
            },
        })
        .on('img', {
            element: (e) => {
                lazy(e);
                fixAsset(e, 'src');
                fixSet(e, 'srcset');
            },
        })
        .on('source', {
            element: (e) => {
                lazy(e);
                fixAsset(e, 'src');
                fixSet(e, 'srcset');
            },
        })
        .on('input', { element: (e) => fixAsset(e, 'src') })
        // audio and video are not proxied (too large): keep the poster, drop the stream
        .on('video, audio', {
            element: (e) => {
                fixAsset(e, 'poster');
                e.removeAttribute('src');
            },
        })
        .on('image, use, feImage', {
            element: (e) => {
                for (const n of ['href', 'xlink:href']) {
                    const v = e.getAttribute(n);
                    if (v != null && !v.trim().startsWith('#')) fixAsset(e, n);
                }
            },
        })
        .on('style', {
            text: (c) => {
                css += c.text;
                if (c.lastInTextNode) {
                    c.replace(rewriteCss(css, base), { html: true });
                    css = '';
                } else c.remove();
            },
        })
        .on('head', {
            element: (e) => {
                e.prepend('<meta charset="utf-8"><meta name="referrer" content="no-referrer">', {
                    html: true,
                });
            },
        })
        .on('body', {
            element: (e) => {
                sawBody = true;
                e.append(bar(base, t, lang), { html: true });
            },
        });
    const out = await rw
        .transform(new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } }))
        .text();
    return sawBody ? out : out + bar(base, t, lang);
}

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s: unknown) => String(s).replace(/[&<>"']/g, (c) => ESC[c]!);

// The floating pill that says where the user is. Custom elements + `all: initial` so the page's
// own CSS can't restyle or hide it.
const BAR_CSS = () => `${fontCss()}
ose-bar,ose-bar ose-l,ose-bar ose-i,ose-bar ose-t,ose-bar ose-m,ose-bar ose-h,ose-bar ose-s,ose-bar ose-n,ose-bar b,ose-bar a,ose-bar svg{all:initial;box-sizing:border-box}
ose-bar{--b:#12A594;--brand:#12A594;--bg:#fff;--fg:oklch(19% 0 0);--m:oklch(47% 0 0);--bd:oklch(19% 0 0/.09);--hv:oklch(95.5% 0 0);position:fixed;z-index:2147483647;left:50%;bottom:max(16px,env(safe-area-inset-bottom));transform:translateX(-50%);display:flex;align-items:center;gap:4px;width:max-content;max-width:calc(100vw - 24px);height:48px;padding:0 6px 0 8px;border-radius:16px;background:var(--bg);color:var(--fg);border:1px solid var(--bd);box-shadow:0 8px 24px -12px rgba(0,0,0,.25);font:400 13px/1.2 ${SANS}}
ose-bar ose-l{display:flex;align-items:center;gap:5px;flex:none;padding:0 8px 0 4px;font:600 15px/1 ${DISPLAY};color:var(--fg);letter-spacing:-.01em}
ose-bar ose-s{display:block;flex:none;width:1px;height:20px;background:var(--bd);margin:0 4px}
ose-bar ose-t{display:flex;align-items:center;gap:8px;min-width:0;padding:0 6px;white-space:nowrap;font:inherit;color:inherit}
ose-bar ose-t svg{color:oklch(64% .17 150)}
ose-bar b,ose-bar ose-m,ose-bar ose-h,ose-bar ose-n{white-space:nowrap}
ose-bar b{flex:none;font:500 13px/1.2 ${SANS};color:var(--fg)}
ose-bar ose-m{display:block;flex:none;font:inherit;color:var(--m)}
ose-bar ose-h{display:block;min-width:0;overflow:hidden;text-overflow:ellipsis;font:500 13px/1.2 ${SANS};color:var(--fg)}
ose-bar svg{color:inherit;display:block;flex:none;width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
ose-bar a{flex:none;display:flex;align-items:center;gap:6px;height:36px;padding:0 10px;border-radius:12px;cursor:pointer;color:var(--m)!important;font:500 13px/1 ${SANS};text-decoration:none!important;white-space:nowrap;transition:background-color .15s,color .15s}
ose-bar a *{cursor:pointer}
ose-bar a:hover{background:var(--hv);color:var(--fg)!important}
ose-bar a:focus-visible{outline:2px solid var(--b);outline-offset:2px}
ose-bar a.bk{color:var(--fg)!important}ose-bar a.lg{padding:0 2px;background:none}ose-bar ose-n{font:inherit;color:inherit}
ose-bar a.p{height:32px;margin-left:4px;padding:0 12px;border-radius:10px;background:var(--b);color:#fff!important}
ose-bar a.p:hover{background:var(--b);color:#fff!important;filter:brightness(.95)}
ose-bar a.p svg{width:14px;height:14px}
@media (prefers-color-scheme:dark){ose-bar{--bg:oklch(20.5% 0 0);--fg:oklch(94% 0 0);--m:oklch(70% 0 0);--bd:rgb(255 255 255/.08);--hv:rgb(255 255 255/.07);box-shadow:0 8px 24px -12px rgba(0,0,0,.6)}}
@media (max-width:720px){ose-bar ose-m,ose-bar a.lg,ose-bar ose-s.x,ose-bar a.q ose-n{display:none}}
@media (max-width:420px){ose-bar ose-t b{display:none}}`;

const svg = (p: string) => `<svg viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`;
// The app puts the search back that the page was opened from (web/src/lib/back.ts); the address carries no query.
export const TO_SEARCH = '/search?back=1';
const BI = {
    left: svg('<path d="m12 19-7-7 7-7"/><path d="M19 12H5"/>'),
    shield: svg(
        '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/>',
    ),
    book: svg(
        '<path d="M12 7v14"/><path d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"/>',
    ),
    page: svg(
        '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/>',
    ),
    live: svg(
        '<rect width="20" height="14" x="2" y="3" rx="2"/><path d="M8 21h8"/><path d="M12 17v4"/><path d="m10 8 4 2-4 2z"/>',
    ),
    out: svg('<path d="M7 7h10v10"/><path d="M7 17 17 7"/>'),
};

function bar(url: string, t: SvText, lang: Lang, mode = 'full') {
    let host = '';
    try {
        host = new URL(url).hostname.replace(/^www\./, '');
    } catch {}
    const live = SPY.live
        ? `<a class="q" href="${esc(modePath(seal(url), lang, 'live'))}" title="${esc(t.live)}">${BI.live}<ose-n>${esc(t.live)}</ose-n></a>`
        : '';
    const alt = mode === 'reader' ? t.full : t.reader;
    const altLink = (mode === 'reader' ? SPY.private : SPY.reader)
        ? `<a class="q" href="${esc(viewPath(url, lang, mode !== 'reader'))}" title="${esc(alt)}">${mode === 'reader' ? BI.page : BI.book}<ose-n>${esc(alt)}</ose-n></a>`
        : '';
    const go = SPY.direct
        ? `<a class="p" href="${esc(url)}" rel="noopener noreferrer nofollow">${esc(t.go)}${BI.out}</a>`
        : '';
    return `<style>${BAR_CSS()}</style><ose-bar role="region" aria-label="${esc(t.title)}"><a class="q bk" href="${TO_SEARCH}" title="${esc(t.toSearch)}" aria-label="${esc(t.toSearch)}">${BI.left}<ose-n>${esc(t.toSearch)}</ose-n></a><ose-s></ose-s><a class="lg" href="/" title="Encriva"><ose-l>${wordmark(24, 'ose-n')}</ose-l></a><ose-s class="x"></ose-s><ose-t title="${esc(t.title)} · ${esc(t.via)}">${BI.shield}<b>${esc(t.title)}</b><ose-m>${esc(t.via)}</ose-m><ose-h>${esc(host)}</ose-h></ose-t>${altLink || live || go ? '<ose-s></ose-s>' : ''}${altLink}${live}${go}</ose-bar>`;
}

/** A small page of our own (errors, images, plain text), with the same bar. */
function shell(url: string, lang: Lang, body: string) {
    const t = SV_TEXT(lang);
    return `<!doctype html><html lang="${esc(lang || 'tr')}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>${esc(t.title)} — Encriva</title>
<style>${fontCss()}html{color-scheme:light dark}body{margin:0;min-height:100vh;display:grid;place-items:center;background:oklch(98.6% 0 0);color:oklch(19% 0 0);font:15px/1.55 ${SANS}}main{max-width:560px;padding:32px 24px 96px;text-align:center}h1{font:500 20px/1.3 ${DISPLAY};margin:0 0 8px}p{margin:0;color:oklch(47% 0 0)}main a.bk{display:inline-flex;align-items:center;height:36px;margin-top:20px;padding:0 16px;border-radius:999px;background:#12A594;color:#fff;font-weight:500;font-size:14px;text-decoration:none}main a.bk:focus-visible{outline:2px solid #12A594;outline-offset:2px}img{max-width:min(100vw - 32px,1200px);max-height:80vh;border-radius:12px}pre{text-align:left;white-space:pre-wrap;word-break:break-word;font:13px/1.5 ui-monospace,monospace;max-width:90vw}
@media (prefers-color-scheme:dark){body{background:oklch(21% .016 272);color:oklch(96% .005 272)}p{color:oklch(77% .022 272)}}</style></head><body><main>${body}${url ? '' : `<a class="bk" href="${TO_SEARCH}">${esc(t.toSearch)}</a>`}</main>${url ? bar(url, t, lang) : ''}</body></html>`;
}

// ---------- reader mode: the article text only, rebuilt from scratch (no site markup survives) ----------
const READER_CSS =
    'html{color-scheme:light dark}body{margin:0;background:#fbfaf8;color:#1f1f1f;font:19px/1.7 Charter,"Iowan Old Style",Georgia,serif}main{max-width:680px;margin:0 auto;padding:48px 22px 120px}h1{font:600 34px/1.2 system-ui,-apple-system,"Segoe UI",sans-serif;margin:0 0 10px}.meta{font:14px/1.4 system-ui,sans-serif;color:#777;margin:0 0 32px}h2,h3,h4{font-family:system-ui,-apple-system,"Segoe UI",sans-serif;line-height:1.3;margin:1.6em 0 .5em}img{max-width:100%;height:auto;border-radius:8px}figure{margin:1.5em 0}figcaption{font:14px/1.4 system-ui,sans-serif;color:#777;margin-top:6px}blockquote{margin:1.2em 0;padding-left:18px;border-left:3px solid #ddd;color:#555}pre,code{font:15px/1.5 ui-monospace,monospace}pre{overflow:auto;background:#f0eee9;padding:12px;border-radius:8px}a{color:#2952cc}table{border-collapse:collapse;font-size:16px}td,th{border:1px solid #ddd;padding:4px 8px}@media (prefers-color-scheme:dark){body{background:#161616;color:#e6e6e6}.meta,figcaption{color:#999}blockquote{border-color:#444;color:#bbb}pre{background:#222}a{color:#8fb0ff}td,th{border-color:#333}}';
const KEEP = new Set([
    'p',
    'h2',
    'h3',
    'h4',
    'ul',
    'ol',
    'li',
    'blockquote',
    'pre',
    'code',
    'figure',
    'figcaption',
    'img',
    'a',
    'em',
    'strong',
    'b',
    'i',
    'br',
    'table',
    'thead',
    'tbody',
    'tr',
    'td',
    'th',
    'sup',
    'sub',
    'hr',
]);
const NOISE =
    'script,style,noscript,iframe,form,nav,header,footer,aside,button,input,select,svg,[role=navigation],[role=banner],[role=contentinfo],[aria-hidden=true],.share,.social,.related,.comments,#comments,.newsletter,.advert,.ad,.ads,.cookie,.subscribe,.sidebar,.breadcrumb,.breadcrumbs';

/** The block with the most paragraph text: <article>, a known article body, or the best-scoring container. */
function mainNode($: Query): Nodes | null {
    for (const sel of [
        '[itemprop=articleBody]',
        'article .entry-content',
        'article .post-content',
        '.article-body',
        '.post-body',
        '.entry-content',
        'article',
        'main',
    ]) {
        const n = $(sel).first();
        if (n.length && n.find('p').text().length > 400) return n;
    }
    let best: Nodes | null = null,
        score = 0;
    $('div, section').each((_, el) => {
        const n = $(el),
            ps = n.children('p');
        const s =
            ps.toArray().reduce((a: number, p) => a + Math.min($(p).text().trim().length, 600), 0) -
            n.find('a').text().length * 0.3;
        if (s > score) {
            score = s;
            best = n;
        }
    });
    return best && score > 300 ? best : null;
}

/** Copies only allowed tags, no attributes but href/src: links go back through SpyView, images through /sv/a. */
function cleanNode(node: Nodes, base: string, lang: Lang) {
    const out: string[] = [];
    const walk = (node: AnyNode): void => {
        if (node.type === 'text') {
            out.push(esc(node.data));
            return;
        }
        if (node.type !== 'tag') return;
        const el = node;
        const tag = el.name.toLowerCase();
        if (!KEEP.has(tag)) {
            for (const ch of el.children || []) walk(ch);
            return;
        }
        if (tag === 'img') {
            const a = abs(
                unent(el.attribs['data-src'] || el.attribs['data-lazy-src'] || el.attribs.src),
                base,
            );
            if (a)
                out.push(
                    `<img src="${esc(assetPath(a))}" alt="${esc(el.attribs.alt || '')}" loading="lazy">`,
                );
            return;
        }
        if (tag === 'br' || tag === 'hr') {
            out.push(`<${tag}>`);
            return;
        }
        let attrs = '';
        if (tag === 'a') {
            const a = abs(unent(el.attribs.href), base);
            if (a) attrs = ` href="${esc(viewPath(a, lang, true))}" rel="noreferrer"`;
        }
        out.push(`<${tag}${attrs}>`);
        for (const ch of el.children || []) walk(ch);
        out.push(`</${tag}>`);
    };
    for (const ch of (node.get(0) as Element).children || []) walk(ch);
    return out.join('').replace(/<p>\s*<\/p>/g, '');
}

/** Reader page for an HTML document, or null when no article body can be found. */
export function reader(html: string, base: string, lang: Lang): string | null {
    const $ = loadHtml(html);
    const meta = (p: string) => $(`meta[property="${p}"], meta[name="${p}"]`).attr('content') || '';
    const title = (meta('og:title') || $('h1').first().text() || $('title').text())
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 300);
    const by = (meta('author') || $('[rel=author], .author, .byline').first().text())
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 120);
    const when = (meta('article:published_time') || $('time[datetime]').first().attr('datetime') || '').slice(
        0,
        10,
    );
    $(NOISE).remove();
    const node = mainNode($);
    if (!node) return null;
    node.find('h1').first().remove();
    const body = cleanNode(node, base, lang);
    if (body.replace(/<[^>]+>/g, '').trim().length < 300) return null;
    const t = SV_TEXT(lang);
    let host = '';
    try {
        host = new URL(base).hostname.replace(/^www\./, '');
    } catch {}
    const metaLine = [host, by, when].filter(Boolean).map(esc).join(' · ');
    return `<!doctype html><html lang="${esc(lang || 'tr')}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>${esc(title || t.title)} — Encriva</title><style>${READER_CSS}</style></head><body><main><h1>${esc(title)}</h1><p class="meta">${metaLine}</p>${body}</main>${bar(base, t, lang, 'reader')}</body></html>`;
}

/** Our own page saying that the operator switched this mode off. */
export const modeOff = (lang: Lang) => {
    const t = SV_TEXT(lang);
    return shell('', lang, `<h1>${esc(t.modeOffTitle)}</h1><p>${esc(t.modeOffText)}</p>`);
};

/** Our own page for a token this server cannot open: made with another key, or cut short. */
export const staleLink = (lang: Lang) => {
    const t = SV_TEXT(lang);
    return shell('', lang, `<h1>${esc(t.staleTitle)}</h1><p>${esc(t.staleText)}</p>`);
};

/** Handles /spyview/<token> : { status, html }. mode 'reader' gives the article text only when one is found. */
export async function servePage(
    raw: unknown,
    lang: Lang,
    mode = 'full',
): Promise<{ status: number; html: string }> {
    const t = SV_TEXT(lang);
    const err = (status: number, title: string, text: string, url = '') => ({
        status,
        html: shell(url, lang, `<h1>${esc(title)}</h1><p>${esc(text)}</p>`),
    });
    let url: string;
    try {
        url = await checkTarget(raw);
    } catch {
        return err(400, t.badTitle, t.badText);
    }
    if (!TOR_PROXY) return err(503, t.torTitle, t.torText, url);
    let r: Fetched;
    try {
        await acquire();
        try {
            r = await torFetch(
                url,
                'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
                PAGE_MAX,
            );
        } finally {
            release();
        }
    } catch (e) {
        return err(
            502,
            t.failTitle,
            String((e as Error | null)?.message) === 'too large' ? t.bigText : t.failText,
            url,
        );
    }
    const type = r.type;
    if (
        /^text\/html|application\/xhtml\+xml/.test(type) ||
        (!type && /^\s*</.test(decode(r.buf.subarray(0, 512), '')))
    ) {
        const doc = decode(r.buf, type);
        if (mode === 'reader') {
            const rd = reader(doc, r.url, lang);
            if (rd) return { status: 200, html: rd };
            if (!SPY.private) return err(415, t.noArtTitle, t.noArtText, r.url);
        }
        return { status: 200, html: await sanitize(doc, r.url, lang) };
    }
    if (/^image\/(jpeg|png|gif|webp|avif|svg\+xml)/.test(type))
        return { status: 200, html: shell(r.url, lang, `<img src="${assetPath(r.url)}" alt="">`) };
    if (/^text\/plain|application\/json|text\/csv|text\/markdown/.test(type))
        return {
            status: 200,
            html: shell(r.url, lang, `<pre>${esc(decode(r.buf, type).slice(0, 200_000))}</pre>`),
        };
    return err(415, t.typeTitle, t.typeText, r.url);
}

// Replays from memory: the same stylesheet or logo is often used on every page of a site.
const CACHE_MAX = 48 * 1024 * 1024;
const cache = new Map<string, Asset>();
let cacheBytes = 0;
const inflight = new Map<string, Promise<Fetched>>();
const FONT = /\.(woff2?|ttf|otf|eot)(\?|$)/i;

/** Handles /sv/a?u=…&s=… */
export async function serveAsset(u64: unknown, s: unknown): Promise<Response> {
    let u: string;
    try {
        u = Buffer.from(String(u64), 'base64url').toString('utf8');
    } catch {
        return new Response('bad', { status: 400 });
    }
    if (!u || !sameSig(sign(u), s)) return new Response('forbidden', { status: 403 });
    const hit = cache.get(u);
    if (hit) {
        cache.delete(u);
        cache.set(u, hit);
        return assetResponse(hit);
    }
    if (!TOR_PROXY) return new Response('tor unavailable', { status: 503 });
    let p = inflight.get(u);
    if (!p) {
        p = (async () => {
            await checkTarget(u);
            await acquire();
            try {
                return await torFetch(u, '*/*', ASSET_MAX);
            } finally {
                release();
            }
        })().finally(() => inflight.delete(u));
        inflight.set(u, p);
    }
    let r: Fetched;
    try {
        r = await p;
    } catch {
        return new Response('upstream error', { status: 502 });
    }
    if (r.status >= 400) return new Response('upstream error', { status: 502 });
    let type = r.type.split(';')[0]!.trim(),
        body = r.buf;
    if (type === 'text/css') {
        body = new TextEncoder().encode(rewriteCss(decode(r.buf, r.type), r.url));
        type = 'text/css; charset=utf-8';
    } else if (
        /^image\/(jpeg|png|gif|webp|avif|svg\+xml|x-icon|vnd\.microsoft\.icon)$/.test(type) ||
        /^font\//.test(type) ||
        /^application\/(font-woff2?|x-font-\w+|vnd\.ms-fontobject|font-sfnt)$/.test(type)
    ) {
        /* as is */
    } else if (
        FONT.test(new URL(r.url).pathname) &&
        /^(application\/octet-stream|binary\/octet-stream|)$/.test(type)
    )
        type = 'font/' + FONT.exec(new URL(r.url).pathname)![1]!.toLowerCase().replace('eot', 'otf');
    else return new Response('unsupported type', { status: 415 });
    const entry = { body, type };
    if (!cache.has(u)) {
        cache.set(u, entry);
        cacheBytes += body.byteLength;
        for (const [k, v] of cache) {
            if (cacheBytes <= CACHE_MAX) break;
            cache.delete(k);
            cacheBytes -= v.body.byteLength;
        }
    }
    return assetResponse(entry);
}

const assetResponse = (e: Asset) =>
    new Response(e.body as Uint8Array<ArrayBuffer>, {
        headers: { ...ASSET_HEADERS, 'content-type': e.type },
    });
