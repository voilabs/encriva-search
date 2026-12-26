// Live renderer: each WebSocket from the Encriva server gets its own Chromium with a fresh profile in
// tmpfs. Site code runs only here; the caller receives JPEG frames and sends back input events.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, mkdirSync } from 'node:fs';
import { timingSafeEqual } from 'node:crypto';

// Audio: one private PulseAudio server; each session gets its own null sink, captured as raw PCM.
const PULSE = '/tmp/pulse/native';
mkdirSync('/tmp/pulse', { recursive: true });
mkdirSync('/tmp/xdg', { recursive: true, mode: 0o700 });
const pa = spawn(
    'pulseaudio',
    [
        '--daemonize=no',
        '--exit-idle-time=-1',
        '--disallow-exit',
        '-n',
        '--use-pid-file=no',
        '--log-target=stderr',
        '--log-level=error',
        `--load=module-native-protocol-unix socket=${PULSE} auth-anonymous=1`,
        '--load=module-null-sink sink_name=idle',
    ],
    { stdio: ['ignore', 'ignore', 'inherit'] },
);
pa.on('exit', (c) => console.log('pulseaudio exited', c));
const pactl = (...a) =>
    new Promise((res) => {
        const p = spawn('pactl', a, { stdio: ['ignore', 'pipe', 'ignore'] });
        let o = '';
        p.stdout.on('data', (d) => (o += d));
        p.on('exit', () => res(o.trim()));
    });
let sinkN = 0;
async function sink() {
    const name = 's' + ++sinkN;
    const mod = await pactl(
        'load-module',
        'module-null-sink',
        `sink_name=${name}`,
        'rate=48000',
        'channels=2',
    );
    return { name, mod };
}

const PROXY = process.env.RENDER_PROXY || 'socks5://tor:9050';
const PROXY_HOST = new URL(PROXY).hostname;
const num = (v, d, a, b) => Math.max(a, Math.min(b, Number(v) || d)); // a bad value falls back to the default
const MAX = num(process.env.RENDER_MAX, 3, 1, 50);
const IDLE_MS = num(process.env.RENDER_IDLE_MIN, 5, 1, 240) * 60_000,
    HARD_MS = Math.round(num(process.env.RENDER_MAX_MIN, 20, 1, 240)) * 60_000;
const QUALITY = Math.round(num(process.env.RENDER_QUALITY, 65, 20, 95));
const SECRET = process.env.RENDER_SECRET || '';
if (!SECRET)
    console.warn('[render] RENDER_SECRET is empty: anyone who can reach port 9300 can open a browser here');
/** Compares in constant time, so the secret cannot be guessed a byte at a time from response times. */
const sameSecret = (got) => {
    const a = Buffer.from(String(got ?? '')),
        b = Buffer.from(SECRET);
    return a.length === b.length && timingSafeEqual(a, b);
};
let live = 0;
const socks = new Set();

async function browser(w, h, sinkName) {
    const dir = mkdtempSync('/tmp/r-');
    const args = [
        '--headless=new',
        `--user-data-dir=${dir}`,
        '--remote-debugging-port=0',
        '--remote-debugging-address=127.0.0.1',
        `--proxy-server=${PROXY}`,
        '--proxy-bypass-list=<-loopback>',
        `--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE ${PROXY_HOST}`, // every name resolves at the Tor exit
        '--force-webrtc-ip-handling-policy=disable_non_proxied_udp',
        '--webrtc-ip-handling-policy=disable_non_proxied_udp',
        '--disable-background-networking',
        '--disable-component-update',
        '--disable-sync',
        '--disable-breakpad',
        '--disable-domain-reliability',
        '--no-first-run',
        '--no-default-browser-check',
        '--disable-features=Translate,MediaRouter,OptimizationHints,InterestFeedContentSuggestions',
        '--disable-dev-shm-usage',
        '--autoplay-policy=no-user-gesture-required',
        '--disable-gpu',
        `--window-size=${w},${h}`,
        '--lang=en-US',
        ...(process.env.RENDER_NO_SANDBOX === '1' ? ['--no-sandbox'] : []),
        'about:blank',
    ];
    const p = spawn('chromium', args, {
        stdio: ['ignore', 'ignore', 'pipe'],
        env: { ...process.env, PULSE_SERVER: 'unix:' + PULSE, PULSE_SINK: sinkName },
    });
    const ws = await new Promise((res, rej) => {
        let buf = '';
        const t = setTimeout(() => rej(new Error('chromium start timeout: ' + buf.slice(-400))), 15000);
        p.stderr.on('data', (d) => {
            buf += d;
            const m = buf.match(/DevTools listening on (ws:\/\/\S+)/);
            if (m) {
                clearTimeout(t);
                res(m[1]);
            }
        });
        p.on('exit', () => {
            clearTimeout(t);
            rej(new Error('chromium exited: ' + buf.slice(-400)));
        });
    });
    const port = new URL(ws).port;
    const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    const page = list.find((x) => x.type === 'page');
    const kill = () => {
        try {
            p.kill('SIGKILL');
        } catch {}
        setTimeout(() => {
            try {
                rmSync(dir, { recursive: true, force: true });
            } catch {}
        }, 500);
    };
    return { pageWs: page.webSocketDebuggerUrl, browserWs: ws, kill };
}

function cdp(url) {
    const ws = new WebSocket(url);
    let id = 0;
    const wait = new Map();
    const on = new Map();
    ws.onmessage = (e) => {
        const m = JSON.parse(e.data);
        if (m.id && wait.has(m.id)) {
            wait.get(m.id)(m);
            wait.delete(m.id);
        } else if (m.method) on.get(m.method)?.(m.params);
    };
    return {
        ready: new Promise((r, j) => {
            ws.onopen = r;
            ws.onerror = j;
        }),
        send: (method, params = {}) =>
            new Promise((r) => {
                const i = ++id;
                wait.set(i, r);
                ws.send(JSON.stringify({ id: i, method, params }));
            }),
        on: (m, f) => on.set(m, f),
        close: () => {
            try {
                ws.close();
            } catch {}
        },
    };
}

const okUrl = (u) => {
    try {
        const x = new URL(u);
        return (
            /^https?:$/.test(x.protocol) &&
            !/^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[?::1|0\.)/i.test(x.hostname) &&
            !/\.(internal|local|onion)$/i.test(x.hostname) &&
            x.hostname !== PROXY_HOST
        );
    } catch {
        return false;
    }
};
const clamp = (v, a, b) => Math.max(a, Math.min(b, Math.round(Number(v) || 0)));
const MODS = (m) => clamp(m, 0, 15);

Bun.serve({
    port: 9300,
    hostname: '0.0.0.0',
    fetch(req, srv) {
        if (SECRET && !sameSecret(req.headers.get('x-render-secret')))
            return new Response('no', { status: 403 });
        if (new URL(req.url).pathname === '/health') return new Response(JSON.stringify({ live, max: MAX }));
        if (live >= MAX) return new Response('busy', { status: 503 });
        return srv.upgrade(req) ? undefined : new Response('ws only', { status: 400 });
    },
    websocket: {
        maxPayloadLength: 64 * 1024,
        open(ws) {
            live++;
            socks.add(ws);
            ws.data = { started: Date.now(), last: Date.now() };
        },
        async message(ws, raw) {
            const s = ws.data;
            s.last = Date.now();
            let m;
            try {
                m = JSON.parse(String(raw));
            } catch {
                return;
            }
            if (m.t === 'open' && !s.b) {
                if (!okUrl(m.url)) return ws.close(1008, 'bad url');
                const w = clamp(m.w, 280, 1920),
                    h = clamp(m.h, 240, 1200),
                    d = Math.max(1, Math.min(2, Number(m.d) || 1)),
                    mob = !!m.mobile;
                try {
                    s.sink = await sink();
                    s.b = await browser(w, h, s.sink.name);
                    const c = (s.c = cdp(s.b.pageWs));
                    await c.ready;
                    await c.send('Page.enable');
                    await c.send('Browser.setDownloadBehavior', { behavior: 'deny' }).catch(() => {});
                    await c.send('Emulation.setDeviceMetricsOverride', {
                        width: w,
                        height: h,
                        deviceScaleFactor: d,
                        mobile: mob,
                    });
                    if (mob)
                        await c.send('Emulation.setTouchEmulationEnabled', {
                            enabled: true,
                            maxTouchPoints: 5,
                        });
                    await c.send('Network.enable');
                    await c.send(
                        'Network.setUserAgentOverride',
                        mob
                            ? {
                                  userAgent:
                                      'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36',
                                  acceptLanguage: 'en-US,en;q=0.9',
                                  platform: 'Linux armv8l',
                              }
                            : {
                                  userAgent:
                                      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
                                  acceptLanguage: 'en-US,en;q=0.9',
                                  platform: 'Win32',
                              },
                    );
                    c.on('Page.screencastFrame', (p) => {
                        c.send('Page.screencastFrameAck', { sessionId: p.sessionId });
                        if (ws.readyState === 1 && ws.getBufferedAmount() < 2_000_000)
                            ws.send(Buffer.from(p.data, 'base64'));
                    });
                    c.on('Page.frameNavigated', (p) => {
                        if (!p.frame.parentId) ws.send(JSON.stringify({ t: 'url', url: p.frame.url }));
                    });
                    c.on('Page.javascriptDialogOpening', () =>
                        c.send('Page.handleJavaScriptDialog', { accept: false }),
                    );
                    c.on('Page.windowOpen', (p) => {
                        if (okUrl(p.url)) c.send('Page.navigate', { url: p.url });
                    });
                    c.on('Inspector.detached', () => ws.close());
                    await c.send('Page.startScreencast', {
                        format: 'jpeg',
                        quality: QUALITY,
                        maxWidth: Math.round(w * d),
                        maxHeight: Math.round(h * d),
                        everyNthFrame: 1,
                    });
                    await c.send('Page.navigate', { url: m.url });
                } catch (e) {
                    ws.send(JSON.stringify({ t: 'err', msg: String(e.message || e).slice(0, 300) }));
                    ws.close(1011);
                }
                return;
            }
            const c = s.c;
            if (!c) return;
            if (m.t === 'mouse' && ['mousePressed', 'mouseReleased', 'mouseMoved'].includes(m.type))
                c.send('Input.dispatchMouseEvent', {
                    type: m.type,
                    x: clamp(m.x, 0, 4000),
                    y: clamp(m.y, 0, 4000),
                    button: ['left', 'middle', 'right', 'none'].includes(m.button) ? m.button : 'none',
                    clickCount: clamp(m.clickCount, 0, 3),
                    modifiers: MODS(m.mods),
                });
            else if (m.t === 'wheel')
                c.send('Input.dispatchMouseEvent', {
                    type: 'mouseWheel',
                    x: clamp(m.x, 0, 4000),
                    y: clamp(m.y, 0, 4000),
                    deltaX: clamp(m.dx, -3000, 3000),
                    deltaY: clamp(m.dy, -3000, 3000),
                });
            else if (
                m.t === 'key' &&
                ['keyDown', 'keyUp', 'char'].includes(m.type) &&
                typeof m.key === 'string' &&
                m.key.length <= 20
            )
                c.send('Input.dispatchKeyEvent', {
                    type: m.type,
                    key: m.key,
                    code: String(m.code || '').slice(0, 20),
                    text: typeof m.text === 'string' ? m.text.slice(0, 4) : undefined,
                    windowsVirtualKeyCode: clamp(m.vk, 0, 255),
                    modifiers: MODS(m.mods),
                });
            else if (m.t === 'ctx') {
                // What is under the pointer, read in an isolated world so the page's own JS can't fake it.
                const x = clamp(m.x, 0, 4000),
                    y = clamp(m.y, 0, 4000);
                const tree = await c.send('Page.getFrameTree');
                const w = await c.send('Page.createIsolatedWorld', {
                    frameId: tree.result.frameTree.frame.id,
                    worldName: 'ose',
                });
                const r = await c.send('Runtime.evaluate', {
                    contextId: w.result.executionContextId,
                    returnByValue: true,
                    expression: `(() => { const e = document.elementFromPoint(${x}, ${y}); const a = e && e.closest('a[href]'); const i = e && e.closest('img');
            return { href: a ? a.href : '', text: a ? (a.innerText || a.title || '').trim().slice(0, 120) : '', img: i ? (i.currentSrc || i.src) : '', sel: String(getSelection() || '').slice(0, 300) }; })()`,
                });
                const v = r.result?.result?.value || {};
                const u = (x) => (typeof x === 'string' && okUrl(x) ? x.slice(0, 3000) : '');
                ws.send(
                    JSON.stringify({
                        t: 'ctx',
                        x,
                        y,
                        href: u(v.href),
                        text: String(v.text || '').slice(0, 120),
                        img: u(v.img),
                        sel: String(v.sel || '').slice(0, 300),
                    }),
                );
            } else if (m.t === 'audio') {
                // PCM s16le 48 kHz stereo, each chunk prefixed with 0x01 so the viewer can tell it from JPEG frames.
                if (m.on && !s.rec && s.sink) {
                    const r = (s.rec = spawn(
                        'parec',
                        [
                            '-d',
                            s.sink.name + '.monitor',
                            '--raw',
                            '--format=s16le',
                            '--rate=48000',
                            '--channels=2',
                            '--latency-msec=40',
                        ],
                        {
                            stdio: ['ignore', 'pipe', 'ignore'],
                            env: { ...process.env, PULSE_SERVER: 'unix:' + PULSE },
                        },
                    ));
                    r.stdout.on('data', (d) => {
                        if (ws.readyState === 1 && ws.getBufferedAmount() < 1_000_000)
                            ws.send(Buffer.concat([Buffer.from([1]), d]));
                    });
                    r.on('exit', () => {
                        if (s.rec === r) s.rec = null;
                    });
                } else if (!m.on && s.rec) {
                    try {
                        s.rec.kill('SIGKILL');
                    } catch {}
                    s.rec = null;
                }
            } else if (m.t === 'nav') {
                if (m.dir === 'reload') c.send('Page.reload');
                else if (m.dir === 'back' || m.dir === 'fwd') {
                    const h = await c.send('Page.getNavigationHistory');
                    const e = h.result?.entries?.[h.result.currentIndex + (m.dir === 'back' ? -1 : 1)];
                    if (e) c.send('Page.navigateToHistoryEntry', { entryId: e.id });
                } else if (m.dir === 'go' && okUrl(m.url)) c.send('Page.navigate', { url: m.url });
            }
        },
        close(ws) {
            live--;
            socks.delete(ws);
            const s = ws.data;
            s.c?.close();
            s.b?.kill();
            try {
                s.rec?.kill('SIGKILL');
            } catch {}
            if (s.sink) pactl('unload-module', s.sink.mod);
        },
    },
});

// Idle and hard limits: a forgotten tab never keeps a browser alive.
setInterval(() => {
    const n = Date.now();
    for (const ws of socks)
        if (n - ws.data.last > IDLE_MS || n - ws.data.started > HARD_MS) ws.close(1000, 'timeout');
}, 15000);
console.log(`\n  ● Encriva render\n\n  ✓ ready on :9300, up to ${MAX} sessions\n`);
