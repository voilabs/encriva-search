// Live SpyView: the page runs in the isolated render container (render/), never here and never in
// the user's browser. This module serves the viewer (a canvas) and bridges its WebSocket to the
// renderer: frames go to the user, only whitelisted input events go back.
import { unseal, checkTarget, viewPath, seal } from './spyview.js';
import { SV_TEXT } from './spyview-i18n.js';
import { fontCss, SANS, DISPLAY, MONO } from './fonts.js';
import { wordmark } from './brand.js';
import { SPY } from './spymodes.js';

/** What the bridge needs of Elysia's socket for one viewer. */
export type ViewerSocket = {
    id: string;
    data: { query?: Record<string, string | undefined> };
    raw: { send(d: string | Uint8Array): unknown };
    close(code?: number, reason?: string): unknown;
};
type Bridge = { up: WebSocket; queue: string[]; ctx?: string };
type Input = { t: string; dir?: string; url?: string; [k: string]: unknown };
// Bun's WebSocket client takes headers; the DOM type that tsc also sees does not know that.
const Upstream = WebSocket as unknown as new (
    url: string,
    o: { headers: Record<string, string> },
) => WebSocket;

// Main colours of the ready-made themes (web/src/styles/global.css): base, page, card, text, muted text, link.
export const THEMES: Record<string, string> = {
    black: 'dark #000000 #0d0d0d #f2f2f2 #a6a6a6 #9cc0ff',
    white: 'light #ffffff #ffffff #111111 #595959 #1a44c2',
    tokyo: 'dark #1a1b26 #1f2335 #c0caf5 #9aa5ce #7aa2f7',
    catppuccin: 'dark #1e1e2e #262637 #cdd6f4 #a6adc8 #89b4fa',
    dracula: 'dark #282a36 #313341 #f8f8f2 #b6bbd6 #8be9fd',
    nord: 'dark #2e3440 #353c4a #eceff4 #bcc5d3 #9fd0df',
    gruvbox: 'dark #282828 #32302f #ebdbb2 #bdae93 #8ec0b0',
    rosepine: 'dark #191724 #1f1d2e #e0def4 #a5a1bd #9ccfd8',
    latte: 'light #eff1f5 #ffffff #4c4f69 #565970 #1650c8',
    solarized: 'light #fdf6e3 #fffbf0 #3b5059 #51676e #185d8d',
    synthwave: 'dark #1a1033 #231642 #fbeaff #c9addf #5ee7ff',
    phosphor: 'dark #050f07 #0a1a0e #b6ffc6 #6fcf88 #dfff7a',
    amber: 'dark #120b02 #1b1205 #ffdca8 #d49c52 #ffb000',
    pocket: 'light #c5d0a2 #d3dcb3 #1b2a12 #36482a #123a5c',
};

const RENDER_URL = process.env.RENDER_URL || '';
const SECRET = process.env.RENDER_SECRET || '';
export const liveEnabled = () => SPY.live;
const CLOCK = String(SPY.maxMin).padStart(2, '0') + ':00';

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s: unknown) => String(s).replace(/[&<>"']/g, (c) => ESC[c]!);

export const LIVE_HEADERS = {
    'content-type': 'text/html; charset=utf-8',
    'cache-control': 'no-store',
    'referrer-policy': 'no-referrer',
    'x-content-type-options': 'nosniff',
    'x-frame-options': 'DENY',
    'content-security-policy':
        "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src blob:; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
};

const ico = (p: string, s = 16) =>
    `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
const SPK =
    '<path d="M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z"/>';
const I = {
    back: ico('<path d="m15 18-6-6 6-6"/>'),
    fwd: ico('<path d="m9 18 6-6-6-6"/>'),
    reload: ico('<path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/>'),
    lock: ico('<rect width="18" height="11" x="3" y="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>'),
    on: ico(SPK + '<path d="M16 9a5 5 0 0 1 0 6"/><path d="M19.364 18.364a9 9 0 0 0 0-12.728"/>'),
    off: ico(SPK + '<path d="m22 9-6 6"/><path d="m16 9 6 6"/>'),
    text: ico(
        '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M16 13H8"/><path d="M16 17H8"/><path d="M10 9H8"/>',
    ),
    x: ico('<path d="M18 6 6 18"/><path d="m6 6 12 12"/>'),
    shield: ico(
        '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/>',
        14,
    ),
    clock: ico('<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>', 14),
    box: ico(
        '<path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/>',
        14,
    ),
    globe: ico(
        '<circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/>',
        14,
    ),
    monitor: ico('<rect width="20" height="14" x="2" y="3" rx="2"/><path d="M8 21h8"/><path d="M12 17v4"/>'),
    eyeoff: ico(
        '<path d="M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49"/><path d="M14.084 14.158a3 3 0 0 1-4.242-4.242"/><path d="M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143"/><path d="m2 2 20 20"/>',
    ),
    book: ico(
        '<path d="M12 7v14"/><path d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"/>',
    ),
    copy: ico(
        '<rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
    ),
    image: ico(
        '<rect width="18" height="18" x="3" y="3" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/>',
    ),
    here: ico('<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>'),
    kb: ico(
        '<path d="M10 8h.01"/><path d="M12 12h.01"/><path d="M14 8h.01"/><path d="M16 12h.01"/><path d="M18 8h.01"/><path d="M6 8h.01"/><path d="M7 16h10"/><path d="M8 12h.01"/><rect width="20" height="16" x="2" y="4" rx="2"/>',
    ),
    eye: ico(
        '<path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"/><circle cx="12" cy="12" r="3"/>',
        14,
    ),
};

export function livePage(tok: unknown, lang?: string): string | null {
    const t = SV_TEXT(lang);
    const url = unseal(tok);
    if (!url || !liveEnabled()) return null;
    let host = '',
        path = '';
    try {
        const u = new URL(url);
        host = u.hostname.replace(/^www\./, '');
        path = (u.pathname + u.search).replace(/^\/$/, '');
    } catch {}
    const J = JSON.stringify;
    const plain = SPY.private ? viewPath(url, lang) : '';
    const M =
        lang === 'en'
            ? {
                  here: 'Open here',
                  live: 'Open in new isolated tab',
                  priv: 'Open in private view',
                  reader: 'Open in reader',
                  copy: 'Copy link',
                  img: 'Open image in private view',
                  imgCopy: 'Copy image address',
                  sel: 'Copy selected text',
                  copied: 'Copied',
                  kb: 'Keyboard',
                  hint: 'Shift + right click: page menu',
              }
            : {
                  here: 'Burada aç',
                  live: 'Yeni izole sekmede aç',
                  priv: 'Gizli görünümde aç',
                  reader: 'Okuyucuda aç',
                  copy: 'Bağlantıyı kopyala',
                  img: 'Görseli gizli görünümde aç',
                  imgCopy: 'Görsel adresini kopyala',
                  sel: 'Seçili metni kopyala',
                  copied: 'Kopyalandı',
                  kb: 'Klavye',
                  hint: 'Shift + sağ tık: sayfanın menüsü',
              };
    const steps =
        lang === 'en' ? ['Isolated box', 'Tor circuit', 'Page'] : ['İzole kutu', 'Tor devresi', 'Sayfa'];
    return `<!doctype html><html lang="${esc(lang)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>${esc(host)} · ${esc(t.liveTitle)}</title>
<script>(()=>{let s={};try{s={...JSON.parse(localStorage.getItem('encriva.base')||'{}'),...JSON.parse(localStorage.getItem('encriva.settings.v1')||'{}'),...JSON.parse(localStorage.getItem('encriva.look')||'{}')}}catch{}const T=${JSON.stringify(THEMES)},c=s.theme==='custom'&&s.customTheme?.css?s.customTheme:null,v=c?.vars||{},o=c?[c.dark?'dark':'light',v.background,v.card,v.foreground,v['muted-foreground'],v.link]:Object.hasOwn(T,s.theme)?T[s.theme].split(' '):null;const d=o?o[0]==='dark':s.theme==='dark'||(s.theme!=='light'&&matchMedia('(prefers-color-scheme: dark)').matches);const r=document.documentElement;r.dataset.theme=d?'dark':'light';if(o)['--bg','--card','--fg','--mfg','--link'].forEach((k,i)=>o[i+1]&&r.style.setProperty(k,o[i+1]));if(/^#[0-9a-f]{6}$/i.test(s.accent||''))r.style.setProperty('--brand',s.accent);const R={sharp:'6px',medium:'12px',soft:'16px',pill:'20px'};r.style.setProperty('--r',R[s.radius]||R.pill)})()</script>
<style>${fontCss()}
:root{--bg:oklch(98.6% 0 0);--card:#fff;--muted:oklch(95.5% 0 0);--hover:oklch(93% 0 0);--fg:oklch(19% 0 0);--mfg:oklch(47% 0 0);--bd:oklch(19% 0 0/.09);--brand:#12A594;--brand-t:color-mix(in oklab,var(--brand) 78%,black);--link:oklch(45% .19 264);--ok:oklch(62% .17 150);--warn:oklch(74% .16 75);--r:12px;--ease:cubic-bezier(.23,1,.32,1);color-scheme:light}
[data-theme=dark]{--bg:oklch(21% .016 272);--card:oklch(25.5% .02 272);--muted:rgb(255 255 255/.07);--hover:rgb(255 255 255/.1);--fg:oklch(96% .005 272);--mfg:oklch(77% .022 272);--bd:rgb(255 255 255/.1);--brand-t:color-mix(in oklab,var(--brand) 72%,white);--link:oklch(80% .125 258);color-scheme:dark}
*{box-sizing:border-box}
html,body{margin:0;height:100%;height:100dvh;background:var(--bg);color:var(--fg);font:15px/1.45 ${SANS};overflow:hidden;-webkit-font-smoothing:antialiased}
button{font:inherit;color:inherit}
.mono{font-family:${MONO};font-variant-numeric:tabular-nums}
svg{display:block;flex:none}
[hidden]{display:none!important}
:focus-visible{outline:2px solid var(--brand);outline-offset:2px}
.app{display:grid;grid-template-rows:auto auto 1fr;height:100%}

/* header: same rhythm as the results page */
header{display:flex;align-items:center;gap:20px;height:68px;padding:0 20px;background:var(--bg);border-bottom:1px solid var(--bd)}
.wm{display:inline-flex;align-items:center;gap:5px;flex:none;color:var(--fg);text-decoration:none;font:600 22px/1 ${DISPLAY};letter-spacing:-.02em}
.wm>span{font-size:.82em}
.addr{flex:1;max-width:720px;min-width:0;height:44px;display:flex;align-items:center;gap:10px;padding:0 6px 0 16px;border-radius:999px;background:var(--card);border:1px solid var(--bd);box-shadow:0 1px 2px rgba(0,0,0,.04);color:var(--mfg)}
.addr>svg{color:var(--ok)}
.u{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:14.5px}
.u b{color:var(--fg);font-weight:500}
.tag{height:32px;display:inline-flex;align-items:center;gap:6px;padding:0 12px;border-radius:999px;background:var(--muted);color:var(--fg);font-size:12.5px;white-space:nowrap;flex:none}
.tag svg{color:var(--brand)}
.right{display:flex;align-items:center;gap:4px;margin-left:auto}
.ib{height:36px;min-width:36px;padding:0 10px;display:inline-flex;align-items:center;justify-content:center;gap:6px;border:0;border-radius:var(--r);background:transparent;color:var(--mfg);font-size:13.5px;cursor:pointer;text-decoration:none;transition:background-color .15s,color .15s}
.ib:hover{background:var(--muted);color:var(--fg)}
.ib:disabled{opacity:.4;pointer-events:none}
.ib[aria-pressed=true]{background:color-mix(in oklab,var(--brand) 14%,transparent);color:var(--brand-t)}

/* status row: like the results filters row */
.row{display:flex;align-items:center;gap:6px;height:44px;padding:0 14px;color:var(--mfg);font-size:13px;border-bottom:1px solid var(--bd)}
.row .sep{width:1px;height:18px;background:var(--bd);margin:0 8px}
.st{display:inline-flex;align-items:center;gap:7px;white-space:nowrap}
.st svg{color:var(--mfg)}
.dot{width:8px;height:8px;border-radius:50%;background:var(--warn);transition:background-color .3s}
.dot.on{background:var(--ok)}.dot.off{background:var(--mfg)}
.row .lnk{margin-left:auto;display:inline-flex;align-items:center;gap:6px;color:var(--link);text-decoration:none;white-space:nowrap}
.row .lnk:hover{text-decoration:underline}

/* stage: the remote page in a framed panel */
main{position:relative;min-height:0;padding:14px}
.frame{position:relative;width:100%;height:100%;border-radius:calc(var(--r) + 6px);border:1px solid var(--bd);background:var(--card);overflow:hidden}
canvas{position:absolute;inset:0;display:block;width:100%;height:100%;opacity:0;transition:opacity .45s var(--ease);background:#fff}
canvas.ready{opacity:1}
.ov{position:absolute;inset:0;display:grid;place-items:center;padding:24px;background:var(--card);transition:opacity .35s var(--ease)}
.ov.hide{opacity:0;pointer-events:none}
.card{width:min(440px,100%);text-align:center}
.mark{width:64px;height:64px;margin:0 auto 18px;display:grid;place-items:center;border-radius:20px;background:var(--muted);color:var(--fg)}
.mark .ln{stroke-dasharray:30;stroke-dashoffset:30;animation:draw 1.6s var(--ease) infinite}
.mark .ln:nth-child(4){animation-delay:.15s}.mark .ln:nth-child(5){animation-delay:.3s}
@keyframes draw{0%{stroke-dashoffset:30}45%,70%{stroke-dashoffset:0}100%{stroke-dashoffset:-30}}
.card h1{margin:0 0 6px;font:500 20px/1.3 ${DISPLAY};letter-spacing:-.01em}
.card p{margin:0 auto;max-width:380px;color:var(--mfg);font-size:13.5px}
.steps{display:flex;justify-content:center;gap:6px;margin-top:20px;flex-wrap:wrap}
.steps span{height:30px;display:inline-flex;align-items:center;gap:6px;padding:0 11px;border-radius:999px;background:var(--muted);color:var(--mfg);font-size:12.5px}
.steps svg{color:var(--mfg)}
.err .mark .ln{animation:none;stroke-dashoffset:0}
.err .steps{display:none}
.acts{display:none;gap:8px;justify-content:center;margin-top:22px}
.err .acts{display:flex}
.btn{height:36px;padding:0 14px;display:inline-flex;align-items:center;gap:7px;border-radius:var(--r);border:0;font-size:13.5px;cursor:pointer;text-decoration:none;transition:background-color .15s}
.pri{background:var(--brand);color:#fff}
.sec{background:var(--muted);color:var(--fg)}.sec:hover{background:var(--hover)}
.menu{position:fixed;z-index:20;min-width:240px;max-width:320px;padding:6px;border-radius:calc(var(--r) + 4px);background:var(--card);border:1px solid var(--bd);box-shadow:0 16px 40px -16px rgba(0,0,0,.4);opacity:0;transform:translateY(-4px);transition:opacity .15s var(--ease),transform .2s var(--ease);pointer-events:none}
[data-theme=dark] .menu{background:color-mix(in oklab,var(--card) 96%,white)}
.menu.open{opacity:1;transform:none;pointer-events:auto}
.menu .hd{padding:6px 10px 8px;margin-bottom:4px;border-bottom:1px solid var(--bd);font-size:12px;color:var(--mfg);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.menu .hd b{display:block;color:var(--fg);font-weight:500;font-size:13px;overflow:hidden;text-overflow:ellipsis}
.menu button{width:100%;height:36px;display:flex;align-items:center;gap:10px;padding:0 10px;border:0;border-radius:var(--r);background:none;text-align:left;font-size:13.5px;color:var(--fg);cursor:pointer;white-space:nowrap}
.menu button:hover,.menu button:focus-visible{background:var(--muted);outline:none}
.menu button svg{color:var(--mfg)}
.menu .sp{height:1px;background:var(--bd);margin:4px 6px}
.menu .ft{padding:6px 10px 2px;font-size:11.5px;color:var(--mfg)}
.toast{position:fixed;left:50%;bottom:24px;z-index:30;transform:translate(-50%,8px);padding:8px 14px;border-radius:var(--r);background:var(--fg);color:var(--bg);font-size:13px;opacity:0;transition:opacity .2s,transform .2s var(--ease);pointer-events:none}
.toast.on{opacity:1;transform:translate(-50%,0)}
#kb{display:none}#ti{position:fixed;left:-200px;top:0;width:10px;height:10px;opacity:0}
canvas{touch-action:none}
@media (pointer:coarse){#kb{display:inline-flex}.menu .ft{display:none}}
@media (max-width:760px){
header{gap:8px;padding:0 10px;height:56px}.wm>span,.tag .k,.ib .k,.row .hide-s{display:none}
.addr{height:40px;padding:0 4px 0 12px;gap:8px}.u{font-size:14px}.u #p{display:none}.tag{height:28px;padding:0 8px}
.right{gap:0}.ib{min-width:34px;padding:0 8px}
.row{height:40px;padding:0 4px;gap:2px}.row .sep{margin:0 4px}
main{padding:0}.frame{border:0;border-radius:0}
.menu{left:8px!important;right:8px;top:auto!important;bottom:max(8px,env(safe-area-inset-bottom));max-width:none;border-radius:calc(var(--r) + 8px);transform:translateY(12px)}
.menu button{height:44px;font-size:15px}
}
@media (prefers-reduced-motion:reduce){.mark .ln{animation:none;stroke-dashoffset:0}canvas,.ov{transition:none}}
</style></head><body><div class="app">
<header>
<a class="wm" href="/" aria-label="Encriva">${wordmark(30)}</a>
<a class="ib" href="/search?back=1" title="${esc(t.toSearch)}" aria-label="${esc(t.toSearch)}">${ico('<path d="m12 19-7-7 7-7"/><path d="M19 12H5"/>')}<span class="k">${esc(t.toSearch)}</span></a>
<div class="addr" title="${esc(url)}">${I.lock}<span class="u"><b id="h">${esc(host)}</b><span id="p">${esc(path)}</span></span><span class="tag">${I.shield}<span class="k">${esc(t.isoShort)}</span></span></div>
<div class="right">
<button class="ib" id="snd"${SPY.sound ? '' : ' hidden'} aria-pressed="false" title="${esc(t.soundOn)}" aria-label="${esc(t.soundOn)}">${I.off}</button>
${plain ? `<a class="ib" href="${esc(plain)}" title="${esc(t.title)} · ${esc(t.via)}">${I.text}<span class="k">${esc(t.noScript)}</span></a>` : ''}
<button class="ib" id="end" title="${esc(t.closeS)}" aria-label="${esc(t.closeS)}">${I.x}</button>
</div></header>
<div class="row">
<button class="ib" id="back" title="${esc(t.back)}" aria-label="${esc(t.back)}">${I.back}</button><button class="ib" id="fwd" title="${esc(t.fwd)}" aria-label="${esc(t.fwd)}">${I.fwd}</button><button class="ib" id="rl" title="${esc(t.reload)}" aria-label="${esc(t.reload)}">${I.reload}</button>
<button class="ib" id="kb" title="${esc(M.kb)}" aria-label="${esc(M.kb)}">${I.kb}</button>
<span class="sep"></span>
<span class="st"><span class="dot" id="dot"></span><span id="sx">${esc(t.liveStart)}</span></span>
<span class="sep hide-s"></span><span class="st hide-s">${I.globe}${esc(t.liveVia)}</span>
<span class="sep"></span><span class="st">${I.clock}<span class="mono" id="tm">${CLOCK}</span><span class="hide-s">${esc(t.left)}</span></span>
${plain ? `<a class="lnk hide-s" href="${esc(plain)}">${esc(t.title)} · ${esc(t.noScript)}</a>` : ''}
</div>
<main><div class="frame" id="fr"><canvas id="c" tabindex="0" aria-label="${esc(host)}"></canvas>
<div class="ov" id="ov"><div class="card">
<div class="mark"><svg viewBox="0 0 100 100" width="36" height="36" fill="none" aria-hidden="true"><circle cx="44" cy="44" r="31" stroke="currentColor" stroke-width="8.5"/><path d="M66.5 67.5 85 87" stroke="currentColor" stroke-width="11" stroke-linecap="round"/><path class="ln" d="M31 33h27" stroke="var(--brand)" stroke-width="7.5" stroke-linecap="round"/><path class="ln" d="M31 44.5h27" stroke="var(--brand)" stroke-width="7.5" stroke-linecap="round"/><path class="ln" d="M31 56h21" stroke="var(--brand)" stroke-width="7.5" stroke-linecap="round"/></svg></div>
<h1 id="ot">${esc(t.liveStart)}</h1><p id="ox">${esc(t.isoNote)}</p>
<div class="steps"><span>${I.box}${esc(steps[0])}</span><span>${I.globe}${esc(steps[1])}</span><span>${I.eye}${esc(steps[2])} · <b class="mono" style="font-weight:500">${esc(host)}</b></span></div>
<div class="acts"><button class="btn pri" id="again">${I.reload}${esc(t.retry)}</button>${plain ? `<a class="btn sec" href="${esc(plain)}">${I.text}${esc(t.noScript)}</a>` : ''}</div>
</div></div></div></main></div>
<div class="menu" id="mn" role="menu"></div><div class="toast" id="toast" role="status"></div><textarea id="ti" autocapitalize="off" autocomplete="off" spellcheck="false" aria-hidden="true"></textarea>
<script>
(() => {
  const $ = (i) => document.getElementById(i);
  const c = $('c'), g = c.getContext('2d'), ov = $('ov'), dot = $('dot'), tm = $('tm'), snd = $('snd'), sx = $('sx');
  const T = ${J({ fail: t.liveFail, busy: t.liveBusy, failT: t.failTitle, ended: t.ended, endedT: t.endedText, on: t.soundOn, off: t.soundOff, live: t.liveOn, closed: t.liveOff })};
  const IC = ${J({ on: I.on, off: I.off })};
  const fr = $('fr'), W = Math.min(1920, Math.max(320, fr.clientWidth)), H = Math.min(1200, Math.max(240, fr.clientHeight));
  const D = Math.min(2, devicePixelRatio || 1), MOB = W < 700 ? 1 : 0;
  c.width = Math.round(W * D); c.height = Math.round(H * D);
  const ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/live/ws?t=${encodeURIComponent(String(tok))}&w=' + W + '&h=' + H + '&d=' + D + '&m=' + MOB);
  ws.binaryType = 'arraybuffer';
  const send = (o) => ws.readyState === 1 && ws.send(JSON.stringify(o));
  let first = true, mine = false, t0 = 0, tick = 0;
  const show = (title, text) => {
    $('ot').textContent = title; $('ox').textContent = text; ov.classList.add('err'); ov.classList.remove('hide'); c.classList.remove('ready');
    dot.className = 'dot off'; sx.textContent = T.closed; clearInterval(tick);
    for (const b of document.querySelectorAll('.row button, #snd, #end')) b.disabled = true;
  };

  // Sound: raw PCM s16le 48 kHz stereo, scheduled back to back with a short jitter buffer.
  let ac = null, on = false, nt = 0, rest = null;
  const setSound = (v) => {
    on = v;
    if (v && !ac) ac = new AudioContext({ sampleRate: 48000 });
    if (ac) v ? ac.resume() : ac.suspend();
    nt = 0; rest = null; send({ t: 'audio', on: v });
    snd.innerHTML = v ? IC.on : IC.off; snd.setAttribute('aria-pressed', String(v));
    snd.title = v ? T.off : T.on; snd.setAttribute('aria-label', snd.title);
  };
  snd.onclick = () => setSound(!on);
  const play = (buf) => {
    if (!on || !ac) return;
    let b = new Uint8Array(buf, 1);
    if (rest) { const j = new Uint8Array(rest.length + b.length); j.set(rest); j.set(b, rest.length); b = j; rest = null; }
    const n = b.length >> 2; if (b.length % 4) rest = b.slice(n * 4);
    if (!n) return;
    const dv = new DataView(b.buffer, b.byteOffset, n * 4), ab = ac.createBuffer(2, n, 48000), L = ab.getChannelData(0), R = ab.getChannelData(1);
    for (let i = 0; i < n; i++) { L[i] = dv.getInt16(i * 4, true) / 32768; R[i] = dv.getInt16(i * 4 + 2, true) / 32768; }
    const s = ac.createBufferSource(); s.buffer = ab; s.connect(ac.destination);
    const now = ac.currentTime; if (nt < now + 0.03 || nt > now + 0.4) nt = now + 0.08;
    s.start(nt); nt += ab.duration;
  };

  ws.onmessage = async (e) => {
    if (typeof e.data === 'string') {
      const x = JSON.parse(e.data);
      if (x.t === 'url') { try { const u = new URL(x.url); $('h').textContent = u.hostname.replace(/^www[.]/, ''); $('p').textContent = (u.pathname + u.search) === '/' ? '' : u.pathname + u.search; document.title = u.hostname; } catch {} }
      if (x.t === 'err') show(T.failT, T.fail);
      if (x.t === 'ctx') openMenu(x);
      return;
    }
    if (new Uint8Array(e.data, 0, 1)[0] === 1) return play(e.data);
    const bm = await createImageBitmap(new Blob([e.data], { type: 'image/jpeg' })); g.drawImage(bm, 0, 0, c.width, c.height); bm.close();
    if (first) {
      first = false; t0 = Date.now(); ov.classList.add('hide'); c.classList.add('ready'); dot.className = 'dot on'; sx.textContent = T.live; c.focus();
      tick = setInterval(() => { const s = Math.max(0, ${SPY.maxMin * 60} - Math.floor((Date.now() - t0) / 1000)); tm.textContent = String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); }, 1000);
    }
  };
  ws.onclose = (e) => {
    if (ac) ac.close();
    if (first && !mine) show(T.failT, e.code === 1013 ? T.busy : T.fail);
    else show(T.ended, T.endedT);
  };
  $('end').onclick = () => { mine = true; ws.close(); };
  $('again').onclick = () => location.reload();

  const mods = (e) => (e.altKey ? 1 : 0) | (e.ctrlKey ? 2 : 0) | (e.metaKey ? 4 : 0) | (e.shiftKey ? 8 : 0);
  const pos = (e) => { const r = c.getBoundingClientRect(); return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height }; };
  const btn = (b) => ['left', 'middle', 'right'][b] || 'none';
  let lastTouch = 0;
  const fromTouch = () => performance.now() - lastTouch < 800;
  c.addEventListener('mousedown', (e) => { if (fromTouch() || e.button === 2) return; closeMenu(); c.focus(); send({ t: 'mouse', type: 'mousePressed', ...pos(e), button: btn(e.button), clickCount: e.detail || 1, mods: mods(e) }); e.preventDefault(); });
  c.addEventListener('mouseup', (e) => { if (fromTouch() || e.button === 2) return; send({ t: 'mouse', type: 'mouseReleased', ...pos(e), button: btn(e.button), clickCount: e.detail || 1, mods: mods(e) }); });
  let lm = 0; c.addEventListener('mousemove', (e) => { if (fromTouch()) return; const n = performance.now(); if (n - lm < 33) return; lm = n; send({ t: 'mouse', type: 'mouseMoved', ...pos(e), button: 'none', mods: mods(e) }); });
  c.addEventListener('wheel', (e) => { closeMenu(); send({ t: 'wheel', ...pos(e), dx: e.deltaX, dy: e.deltaY }); e.preventDefault(); }, { passive: false });

  // Right click: our own menu for what is under the pointer. Shift + right click gives the page's own.
  let anchor = null;
  c.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    if (fromTouch()) return;
    const p = pos(e);
    if (e.shiftKey) { send({ t: 'mouse', type: 'mousePressed', ...p, button: 'right', clickCount: 1, mods: 8 }); send({ t: 'mouse', type: 'mouseReleased', ...p, button: 'right', clickCount: 1, mods: 8 }); return; }
    anchor = { x: e.clientX, y: e.clientY }; send({ t: 'ctx', ...p });
  });

  // Touch: tap clicks, drag scrolls, long press opens the menu.
  let tp = null, lpT = 0;
  c.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse') return;
    lastTouch = performance.now(); closeMenu();
    tp = { x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, drag: false, long: false };
    clearTimeout(lpT); lpT = setTimeout(() => { if (tp && !tp.drag) { tp.long = true; anchor = { x: tp.x, y: tp.y }; send({ t: 'ctx', ...pos({ clientX: tp.x, clientY: tp.y }) }); } }, 550);
  });
  c.addEventListener('pointermove', (e) => {
    if (!tp || e.pointerType === 'mouse') return;
    lastTouch = performance.now();
    if (!tp.drag && Math.hypot(e.clientX - tp.x, e.clientY - tp.y) > 8) { tp.drag = true; clearTimeout(lpT); }
    if (tp.drag) { const k = W / c.getBoundingClientRect().width * 1.4; send({ t: 'wheel', ...pos(e), dx: (tp.lx - e.clientX) * k, dy: (tp.ly - e.clientY) * k }); tp.lx = e.clientX; tp.ly = e.clientY; }
  });
  const tEnd = (e) => {
    if (!tp || e.pointerType === 'mouse') return;
    lastTouch = performance.now(); clearTimeout(lpT);
    if (!tp.drag && !tp.long && e.type === 'pointerup') { const p = pos(e); send({ t: 'mouse', type: 'mouseMoved', ...p, button: 'none' }); send({ t: 'mouse', type: 'mousePressed', ...p, button: 'left', clickCount: 1 }); send({ t: 'mouse', type: 'mouseReleased', ...p, button: 'left', clickCount: 1 }); }
    tp = null;
  };
  c.addEventListener('pointerup', tEnd); c.addEventListener('pointercancel', tEnd);

  // On-screen keyboard for touch devices: a hidden field forwards what is typed.
  const ti = $('ti');
  $('kb').onclick = () => { ti.value = ' '; ti.focus(); };
  ti.addEventListener('input', (e) => {
    if (e.inputType === 'deleteContentBackward') { send({ t: 'key', type: 'keyDown', key: 'Backspace', code: 'Backspace', vk: 8 }); send({ t: 'key', type: 'keyUp', key: 'Backspace', code: 'Backspace', vk: 8 }); }
    else if (e.data) for (const ch of e.data.slice(0, 50)) send({ t: 'key', type: 'char', key: ch, text: ch });
    ti.value = ' ';
  });
  ti.addEventListener('keydown', (e) => { if (e.key === 'Enter') { send({ t: 'key', type: 'keyDown', key: 'Enter', code: 'Enter', vk: 13 }); send({ t: 'key', type: 'char', key: 'Enter', code: 'Enter', text: '\\r' }); send({ t: 'key', type: 'keyUp', key: 'Enter', code: 'Enter', vk: 13 }); e.preventDefault(); } });

  // Context menu
  const mn = $('mn'), toast = $('toast');
  const ICM = ${J({ here: I.here, live: I.monitor, priv: I.eyeoff, reader: I.book, copy: I.copy, img: I.image, back: I.back, fwd: I.fwd, reload: I.reload })};
  const MT = ${J(M)}, NT = ${J({ back: t.back, fwd: t.fwd, reload: t.reload })}, LQ = ${J(lang && lang !== 'tr' ? '?l=' + lang : '')};
  const say = (m) => { toast.textContent = m; toast.classList.add('on'); clearTimeout(say.t); say.t = setTimeout(() => toast.classList.remove('on'), 1400); };
  const copy = (v) => { navigator.clipboard?.writeText(v).then(() => say(MT.copied), () => {}); };
  const tab = (u) => window.open(u, '_blank', 'noopener,noreferrer');
  function closeMenu() { mn.classList.remove('open'); }
  function openMenu(x) {
    const it = [];
    const add = (ic, label, fn) => it.push({ ic, label, fn });
    const sp = () => it.push(null);
    let host = '';
    if (x.href) {
      try { host = new URL(x.href).hostname.replace(/^www[.]/, ''); } catch {}
      add('here', MT.here, () => send({ t: 'nav', dir: 'ctx' }));
      add('live', MT.live, () => tab('/spyview/live/' + x.hrefTok + LQ));
      if (${SPY.private}) add('priv', MT.priv, () => tab('/spyview/' + x.hrefTok + LQ));
      if (${SPY.reader}) add('reader', MT.reader, () => tab('/spyview/' + x.hrefTok + (LQ ? LQ + '&r=1' : '?r=1')));
      add('copy', MT.copy, () => copy(x.href));
    }
    if (x.img && x.imgTok) { if (it.length) sp(); if (${SPY.private}) add('img', MT.img, () => tab('/spyview/' + x.imgTok + LQ)); add('copy', MT.imgCopy, () => copy(x.img)); }
    if (x.sel) { if (it.length) sp(); add('copy', MT.sel, () => copy(x.sel)); }
    if (it.length) sp();
    add('back', NT.back, () => send({ t: 'nav', dir: 'back' })); add('fwd', NT.fwd, () => send({ t: 'nav', dir: 'fwd' })); add('reload', NT.reload, () => send({ t: 'nav', dir: 'reload' }));
    mn.innerHTML = (x.href ? '<div class="hd"><b></b><span></span></div>' : '') + it.map((o, i) => o ? '<button role="menuitem" data-i="' + i + '">' + ICM[o.ic] + '<span></span></button>' : '<div class="sp"></div>').join('') + '<div class="ft"></div>';
    if (x.href) { mn.querySelector('.hd b').textContent = x.text || host; mn.querySelector('.hd span').textContent = x.href; }
    mn.querySelector('.ft').textContent = MT.hint;
    for (const b of mn.querySelectorAll('button')) { const o = it[+b.dataset.i]; b.querySelector('span').textContent = o.label; b.onclick = () => { closeMenu(); o.fn(); }; }
    const a = anchor || { x: innerWidth / 2, y: innerHeight / 2 };
    mn.style.left = '0px'; mn.style.top = '0px'; mn.classList.add('open');
    const r = mn.getBoundingClientRect();
    mn.style.left = Math.max(8, Math.min(a.x, innerWidth - r.width - 8)) + 'px';
    mn.style.top = Math.max(8, Math.min(a.y, innerHeight - r.height - 8)) + 'px';
    mn.querySelector('button')?.focus({ preventScroll: true });
  }
  addEventListener('pointerdown', (e) => { if (!mn.contains(e.target) && e.target !== c) closeMenu(); }, true);
  addEventListener('blur', closeMenu);
  mn.addEventListener('keydown', (e) => {
    const bs = [...mn.querySelectorAll('button')], i = bs.indexOf(document.activeElement);
    if (e.key === 'Escape') { closeMenu(); c.focus(); }
    else if (e.key === 'ArrowDown') bs[(i + 1) % bs.length].focus();
    else if (e.key === 'ArrowUp') bs[(i - 1 + bs.length) % bs.length].focus();
    else return;
    e.preventDefault();
  });
  c.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && ['r', 'w', 't', 'l'].includes(e.key.toLowerCase())) return;
    send({ t: 'key', type: 'keyDown', key: e.key, code: e.code, vk: e.keyCode, mods: mods(e), text: e.key.length === 1 && !e.ctrlKey && !e.metaKey ? e.key : undefined });
    if (e.key.length === 1 && !e.ctrlKey && !e.metaKey) send({ t: 'key', type: 'char', key: e.key, code: e.code, text: e.key, mods: mods(e) });
    else if (e.key === 'Enter') send({ t: 'key', type: 'char', key: 'Enter', code: 'Enter', text: '\\r', mods: mods(e) });
    e.preventDefault();
  });
  c.addEventListener('keyup', (e) => { send({ t: 'key', type: 'keyUp', key: e.key, code: e.code, vk: e.keyCode, mods: mods(e) }); e.preventDefault(); });
  c.addEventListener('paste', (e) => { const s = (e.clipboardData?.getData('text') || '').slice(0, 500); for (const ch of s) send({ t: 'key', type: 'char', key: ch, text: ch }); });
  $('back').onclick = () => send({ t: 'nav', dir: 'back' });
  $('fwd').onclick = () => send({ t: 'nav', dir: 'fwd' });
  $('rl').onclick = () => send({ t: 'nav', dir: 'reload' });
})();
</script></body></html>`;
}

// ---- WebSocket bridge: user <-> Encriva <-> renderer ----
const ALLOWED = new Set(['mouse', 'wheel', 'key', 'nav', 'audio', 'ctx']);
const okHttp = (u: unknown): u is string =>
    typeof u === 'string' && /^https?:\/\//i.test(u) && u.length < 3000;
const ups = new Map<string, Bridge>();

export const liveWs = {
    async open(ws: ViewerSocket) {
        const q = ws.data.query || {};
        let url = '';
        try {
            url = await checkTarget(unseal(String(q.t || '')) || '');
        } catch {}
        if (!url || !liveEnabled()) return ws.close(1008, 'bad target');
        const up = new Upstream(RENDER_URL, { headers: SECRET ? { 'x-render-secret': SECRET } : {} });
        up.binaryType = 'arraybuffer';
        const s: Bridge = { up, queue: [] };
        ups.set(ws.id, s);
        up.onopen = () => {
            up.send(
                JSON.stringify({
                    t: 'open',
                    url,
                    w: Number(q.w) || 1280,
                    h: Number(q.h) || 800,
                    d: Number(q.d) || 1,
                    mobile: q.m === '1',
                }),
            );
            for (const m of s.queue) up.send(m);
            s.queue = [];
        };
        up.onmessage = (e) => {
            let d = e.data;
            if (typeof d === 'string' && d.startsWith('{"t":"ctx"')) {
                // Seal the link and image so the viewer can open them in new private or live tabs.
                try {
                    const c = JSON.parse(d);
                    s.ctx = okHttp(c.href) ? c.href : '';
                    d = JSON.stringify({
                        ...c,
                        hrefTok: s.ctx ? seal(s.ctx) : '',
                        imgTok: okHttp(c.img) ? seal(c.img) : '',
                    });
                } catch {
                    return;
                }
            }
            try {
                ws.raw.send(typeof d === 'string' ? d : new Uint8Array(d));
            } catch {}
        };
        up.onclose = (e) => {
            ups.delete(ws.id);
            try {
                ws.close(e.code === 1006 ? 1013 : 1000);
            } catch {}
        };
        up.onerror = () => {
            try {
                ws.close(1013, 'busy');
            } catch {}
        };
    },
    message(ws: ViewerSocket, given: unknown) {
        const s = ups.get(ws.id);
        if (!s) return;
        let m = given as Input | null;
        if (typeof given === 'string') {
            try {
                m = JSON.parse(given);
            } catch {
                return;
            }
        }
        if (!m || typeof m !== 'object' || !ALLOWED.has(m.t)) return;
        if (m.t === 'audio' && !SPY.sound) return;
        if (m.t === 'nav' && m.dir === 'go') return; // the client never names a URL
        if (m.t === 'nav' && m.dir === 'ctx') {
            if (!s.ctx) return;
            m = { t: 'nav', dir: 'go', url: s.ctx };
        } // open the link the renderer itself reported
        const raw = JSON.stringify(m);
        if (raw.length > 2000) return;
        s.up.readyState === 1 ? s.up.send(raw) : s.queue.length < 50 && s.queue.push(raw);
    },
    close(ws: ViewerSocket) {
        const s = ups.get(ws.id);
        ups.delete(ws.id);
        try {
            s?.up.close();
        } catch {}
    },
};
