// The server: every group of routes is a plugin of its own (src/routes/), put together here.
import './legacy-env.js'; // first: old OSE_* names become ENC_* before anything reads them
import { Elysia } from 'elysia';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { networkInterfaces } from 'node:os';
import { ENGINES } from './core.js';
import { TOR_PROXY, TOR_MODE } from './http.js';
import { operatorAi } from './summarize.js';
import { LOCKS } from './config.js';
import { SPY } from './spymodes.js';
import { banner, paint, say, step, warn } from './term.js';
import { guard } from './routes/guard.js';
import { searchRoutes } from './routes/search.js';
import { infoRoutes } from './routes/info.js';
import { mapRoutes } from './routes/maps.js';
import { spyRoutes } from './routes/spy.js';
import { aiRoutes } from './routes/ai.js';
import { webRoutes, DIST } from './routes/web.js';
import { APP, TELEMETRY_LIVE, startTelemetry } from './site.js';

const PORT = Number(process.env.PORT) || 8888;
const HOST = process.env.HOST || '127.0.0.1';

const app = new Elysia()
    .use(guard) // first: headers, rate limits and error replies apply to every route below
    .use(searchRoutes)
    .use(infoRoutes)
    .use(mapRoutes)
    .use(spyRoutes)
    .use(aiRoutes)
    .use(webRoutes); // last: its /* serves the app for any other address

// WORKERS=n (or auto: one per CPU core) runs n copies on the same port; the Linux kernel spreads
// connections between them. Each copy keeps its own caches and rate limits. Elsewhere one copy runs.
const WORKER = process.env['ENC_WORKER']; // set only on the copies this process starts, never by hand
const WANT =
    process.env.WORKERS === 'auto'
        ? navigator.hardwareConcurrency
        : Math.floor(Number(process.env.WORKERS) || 1);
const WORKERS = process.platform === 'linux' ? Math.max(1, Math.min(WANT, 64)) : 1;
if (WORKERS > 1 && !WORKER) {
    const kids = Array.from({ length: WORKERS - 1 }, (_, i) =>
        Bun.spawn(['bun', import.meta.path], {
            env: { ...process.env, ENC_WORKER: String(i + 1) },
            stdio: ['ignore', 'inherit', 'inherit'],
        }),
    );
    const stop = () => {
        for (const k of kids) k.kill();
    };
    process.on('exit', stop);
    for (const sig of ['SIGINT', 'SIGTERM'] as const)
        process.on(sig, () => {
            stop();
            process.exit(0);
        });
}

try {
    app.listen({ port: PORT, hostname: HOST, idleTimeout: 30, reusePort: WORKERS > 1 });
} catch (e) {
    const busy = (e as { code?: string }).code === 'EADDRINUSE';
    console.log();
    step.fail(
        busy
            ? say(`${PORT} portu dolu`, `Port ${PORT} is in use`)
            : say('Sunucu başlatılamadı', 'The server could not start'),
        busy
            ? say(
                  `Başka bir kopya (belki Docker'daki) açık olabilir. Başka bir port için .env dosyasına PORT=${PORT + 1} yaz`,
                  `Another copy may be running, maybe in Docker. For another port set PORT=${PORT + 1} in .env`,
              )
            : (e as Error).message,
    );
    console.log();
    process.exit(1);
}

if (!WORKER) {
    const docker = existsSync('/.dockerenv'),
        open = HOST === '0.0.0.0' || HOST === '::';
    const at = (h: string) => paint.link(`http://${h}:${PORT}`);
    // Inside a container its own addresses are of no use to anyone.
    const lan =
        open && !docker
            ? Object.values(networkInterfaces())
                  .flat()
                  .filter((n) => n && n.family === 'IPv4' && !n.internal)
                  .map((n) => at(n!.address))
            : [];
    const on = (ok: unknown) => (ok ? say('açık', 'on') : say('kapalı', 'off'));
    const modes = [
        SPY.private && say('gizli', 'private'),
        SPY.reader && say('okuyucu', 'reader'),
        SPY.live && say('canlı', 'live'),
    ]
        .filter(Boolean)
        .join(', ');
    const tor = {
        fallback: say(
            'yedekte, bir motor engellenince devreye girer',
            'standby, used when an engine blocks us',
        ),
        prefer: say('önce Tor', 'Tor first'),
        always: say('yalnızca Tor', 'Tor only'),
    } as Record<string, string>;
    const locked = Object.keys(LOCKS).length;
    if (!existsSync(join(DIST, 'index.html')))
        warn(
            say('Arayüz derlenmemiş, sayfalar açılmaz', 'The web app is not built, pages will not open'),
            'bun run build:web',
        );
    banner(
        [
            [
                say('Adres', 'Address'),
                at(open || HOST === '127.0.0.1' ? 'localhost' : HOST),
                docker ? 'Docker' : open ? '' : say('yalnızca bu bilgisayar', 'this computer only'),
            ],
            lan.length > 0 && [say('Ağ', 'Network'), lan.join('  ')],
            [say('Motorlar', 'Engines'), String(ENGINES.length)],
            ['Tor', on(TOR_PROXY), TOR_PROXY ? tor[TOR_MODE] : ''],
            [say('İzole görünüm', 'Private view'), on(modes), modes],
            [say('Yapay zekâ', 'AI'), on(operatorAi()), operatorAi() ? process.env.AI_MODEL : ''],
            locked > 0 && [say('Kilitli ayar', 'Locked settings'), String(locked)],
            WORKERS > 1 && [say('Çekirdek', 'Workers'), String(WORKERS)],
            APP && [
                say('Genel adres', 'Public address'),
                paint.link(APP.origin),
                say('yalnızca bu adresten', 'served only here'),
            ],
            TELEMETRY_LIVE && [
                say('Bildirim', 'Telemetry'),
                say('açık', 'on'),
                say(
                    'adres ve sürüm, günde bir · kapatmak için SEND_TELEMETRY=false',
                    'address and version, daily · SEND_TELEMETRY=false turns it off',
                ),
            ],
        ],
        performance.now(),
    );
    startTelemetry();
}

export type App = typeof app;
