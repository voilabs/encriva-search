// Outbound guard for URLs a user (or a third-party site) controls: custom engines, favicons,
// homepage sitelinks. Every hop must resolve only to public addresses, and redirects are
// followed by hand so a public URL can't bounce the server into its own network.
//
// DNS rebinding: the connection goes to the very address that was checked (pinTo), so a hostile
// DNS server answering differently a second time gains nothing. Through Tor the exit resolves,
// and Tor exits refuse private targets.
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { fetchText, currentProxy, type FetchOptions, type TextResponse } from './http.js';

const v4num = (a: string) => a.split('.').reduce((n, x) => n * 256 + Number(x), 0);
const V4_PRIVATE = [
    ['0.0.0.0', 8],
    ['10.0.0.0', 8],
    ['100.64.0.0', 10],
    ['127.0.0.0', 8],
    ['169.254.0.0', 16],
    ['172.16.0.0', 12],
    ['192.0.0.0', 24],
    ['192.0.2.0', 24],
    ['192.88.99.0', 24],
    ['192.168.0.0', 16],
    ['198.18.0.0', 15],
    ['198.51.100.0', 24],
    ['203.0.113.0', 24],
    ['224.0.0.0', 4],
    ['240.0.0.0', 4],
].map(([base, bits]) => [v4num(base as string), bits as number] as const);

function privateV4(a: string) {
    const n = v4num(a);
    return V4_PRIVATE.some(
        ([base, bits]) => Math.floor(n / 2 ** (32 - bits)) === Math.floor(base / 2 ** (32 - bits)),
    );
}

/** Expands an IPv6 address to 8 numbers (handles ::, an embedded IPv4 tail and a %zone). */
function v6groups(a: string): number[] {
    a = a.toLowerCase().replace(/%.*$/, '');
    const tail = a.match(/(\d+\.\d+\.\d+\.\d+)$/);
    if (tail) {
        const n = v4num(tail[1]!);
        a =
            a.slice(0, -tail[1]!.length) +
            ((n >>> 16) & 0xffff).toString(16) +
            ':' +
            (n & 0xffff).toString(16);
    }
    const [head, rest] = a.split('::');
    const h = head ? head.split(':') : [],
        r = rest !== undefined && rest ? rest.split(':') : [];
    const fill = a.includes('::') ? Array(8 - h.length - r.length).fill('0') : [];
    return [...h, ...fill, ...r].map((x) => parseInt(x, 16) || 0);
}

/** True for loopback, private, link-local, CGNAT, multicast, reserved and documentation ranges. */
export function isPrivateAddr(addr: string): boolean {
    const kind = isIP(String(addr).replace(/%.*$/, ''));
    if (kind === 4) return privateV4(addr);
    if (kind !== 6) return true; // not an address at all: refuse
    const g = v6groups(addr) as [number, number, number, number, number, number, number, number];
    const v4 = (hi: number, lo: number) => `${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`;
    if (g.slice(0, 6).every((x) => x === 0))
        return g[6] === 0 && g[7] <= 1 ? true : privateV4(v4(g[6], g[7])); // ::, ::1, ::a.b.c.d
    if (g.slice(0, 5).every((x) => x === 0) && g[5] === 0xffff) return privateV4(v4(g[6], g[7])); // ::ffff:a.b.c.d
    if (g[0] === 0x64 && g[1] === 0xff9b) return privateV4(v4(g[6], g[7])); // NAT64
    if (g[0] === 0x2002) return privateV4(v4(g[1], g[2])); // 6to4
    return (
        (g[0] & 0xfe00) === 0xfc00 || // fc00::/7 unique local
        (g[0] & 0xffc0) === 0xfe80 || // fe80::/10 link-local
        (g[0] & 0xffc0) === 0xfec0 || // fec0::/10 site-local (deprecated)
        (g[0] & 0xff00) === 0xff00 || // multicast
        (g[0] === 0x2001 && g[1] === 0xdb8) || // documentation
        (g[0] === 0x100 && g.slice(1, 4).every((x) => x === 0))
    ); // 100::/64 discard
}

const LOCAL_NAME = /(^|\.)(localhost|local|internal|lan|home|corp|intranet|localdomain)$/i;

/**
 * Throws unless the URL is http(s) to a public host. With `resolve` (the default) the hostname
 * is looked up and every address must be public; pass false when the request goes through Tor,
 * which resolves at the exit (a local lookup would leak the name, and exits refuse private IPs).
 */
export async function assertPublicUrl(
    url: string | URL,
    { resolve = true, httpsOnly = false } = {},
): Promise<string | undefined> {
    const u = url instanceof URL ? url : new URL(url);
    if (!(httpsOnly ? /^https:$/ : /^https?:$/).test(u.protocol) || u.username || u.password)
        throw new Error('blocked host');
    const host = u.hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '');
    if (!host || LOCAL_NAME.test(host)) throw new Error('blocked host');
    if (isIP(host)) {
        if (isPrivateAddr(host)) throw new Error('blocked host');
        return;
    }
    if (!host.includes('.')) throw new Error('blocked host');
    if (!resolve) return;
    const addrs = (await lookup(host, { all: true, verbatim: true })).map((a) => a.address);
    if (!addrs.length || addrs.some(isPrivateAddr)) throw new Error('blocked host');
    return addrs.find((a) => !a.includes(':')) ?? addrs[0]; // the address checked: connect to this one
}

/**
 * DNS rebinding guard: connect to the address assertPublicUrl checked instead of looking the
 * name up again (a second lookup could answer 10.0.0.1). Host header and TLS server name keep
 * the real name, so the certificate is still verified against it. Without an address (Tor, or a
 * literal IP) the URL is used as it is.
 */
export function pinTo(
    u: URL,
    ip?: string,
): { url: string; headers: Record<string, string>; tls?: { serverName: string } } {
    if (!ip) return { url: u.href, headers: {}, tls: undefined };
    const p = new URL(u.href);
    p.hostname = ip.includes(':') ? `[${ip}]` : ip;
    return {
        url: p.href,
        headers: { host: u.host },
        tls: u.protocol === 'https:' ? { serverName: u.hostname } : undefined,
    };
}

/**
 * fetchText for untrusted URLs: checks the target before each hop and follows at most
 * `maxHops` redirects by hand, re-checking each one. Returns the last response.
 */
export async function guardedFetchText(
    url: string,
    opts: FetchOptions = {},
    { maxHops = 3, httpsOnly = false } = {},
): Promise<TextResponse> {
    // Through a proxy (Tor) the name is never looked up here: that lookup would leave directly.
    const resolve = !(opts.proxy ?? currentProxy());
    let u = new URL(url);
    for (let hop = 0; ; hop++) {
        const p = pinTo(u, await assertPublicUrl(u, { resolve, httpsOnly }));
        const res = await fetchText(p.url, {
            ...opts,
            headers: { ...opts.headers, ...p.headers },
            tls: p.tls,
            redirect: 'manual',
        });
        if (res.status < 300 || res.status >= 400 || !res.location) return { ...res, url: u.href };
        if (hop >= maxHops) throw new Error('too many redirects');
        u = new URL(res.location, u);
        // A redirect turns POST into GET for 301/302/303, as browsers do.
        if (res.status !== 307 && res.status !== 308) opts = { ...opts, method: 'GET', body: undefined };
    }
}
