// The server's own public address (APP_URL): requests for any other host are turned away, and with
// SEND_TELEMETRY (on unless switched off), api.encriva.com is told once a day that an Encriva runs there.
import { BUILD, onionAddress } from './onion.js';
import { say, warn } from './term.js';

/** APP_URL as given, or null when it is empty or not an http(s) address. */
export const APP: URL | null = (() => {
    const raw = (process.env.APP_URL || '').trim();
    if (!raw) return null;
    try {
        const u = new URL(raw);
        if (u.protocol === 'http:' || u.protocol === 'https:') return u;
    } catch {
        /* told below */
    }
    warn(
        say(`APP_URL geçersiz, yok sayıldı: ${raw}`, `APP_URL is not valid and was ignored: ${raw}`),
        'APP_URL=https://search.example.com',
    );
    return null;
})();

// "host:port" without the default ports, so example.com, example.com:443 and example.com:80 all match example.com.
const bare = (host: string) =>
    host
        .trim()
        .toLowerCase()
        .replace(/\.$/, '')
        .replace(/:(80|443)$/, '');
const LOOPBACK = /^(127\.\d+\.\d+\.\d+|::1|::ffff:127\.\d+\.\d+\.\d+)$/;
const LOCAL_NAME = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;

/**
 * Whether a request may be served under APP_URL. `host` is the Host header (or a trusted proxy's
 * X-Forwarded-Host). Always allowed: the onion address, and this machine asking itself by a local
 * name (the container's health check); a reverse proxy on the same machine sends the real host, so it is checked.
 */
export function hostAllowed(host: string | null | undefined, peer: string, onion = false): boolean {
    if (!APP) return true;
    const h = bare(host || '');
    if (h && h === bare(APP.host)) return true;
    const o = onionAddress();
    // The bare address and any name under it (encriva.<address>.onion) reach the same onion service.
    if (onion || (o && (h === o || h.endsWith('.' + o)))) return true;
    return LOOPBACK.test(peer) && LOCAL_NAME.test(h);
}

// ---------- telemetry: on unless SEND_TELEMETRY is false, off, no or 0 ----------
export const TELEMETRY_URL = 'https://api.encriva.com/spaces';
/** Whether a SEND_TELEMETRY value leaves telemetry on: anything but an explicit "off" does. */
export const telemetryOn = (raw: string | undefined) => !/^(false|off|no|0)$/i.test((raw || '').trim());
export const TELEMETRY = telemetryOn(process.env.SEND_TELEMETRY);

/**
 * Tells the Encriva directory that an Encriva runs at APP_URL. Only the address and the version are
 * sent, nothing about visitors or searches. Returns whether it was taken.
 */
export async function announce(send: typeof fetch = fetch): Promise<boolean> {
    if (!TELEMETRY || !APP) return false;
    try {
        const r = await send(TELEMETRY_URL, {
            method: 'POST',
            headers: { 'content-type': 'application/json', 'user-agent': `Encriva/${BUILD.version}` },
            body: JSON.stringify({ url: APP.origin, version: BUILD.version }),
            signal: AbortSignal.timeout(10_000),
        });
        return r.ok;
    } catch {
        return false;
    }
}

/**
 * On start, then once a day. Without APP_URL there is no address to give, and outside production
 * (bun run dev, with the live site's .env) the address is not where this copy runs: nothing is sent.
 */
export const TELEMETRY_LIVE = TELEMETRY && !!APP && process.env.NODE_ENV === 'production';
export function startTelemetry() {
    if (!TELEMETRY_LIVE) return;
    void announce();
    setInterval(() => void announce(), 24 * 3_600_000).unref();
}
