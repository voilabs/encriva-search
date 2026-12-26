import { test, expect } from 'bun:test';

// site.ts reads APP_URL and SEND_TELEMETRY when it is first imported. Test files share one process and
// another one may have imported it already (anything that loads the routes does): "?fresh" is a copy of
// its own, read with these values whatever ran before.
process.env.APP_URL = 'https://search.example.com';
process.env.SEND_TELEMETRY = 'on';
const { hostAllowed, announce, telemetryOn, TELEMETRY_URL } = await import('../src/site.ts?fresh');
// Test files share one process: servers other tests start must not inherit these.
process.env.APP_URL = '';
process.env.SEND_TELEMETRY = 'false';

test('only the APP_URL host is served', () => {
    const peer = '203.0.113.5';
    expect(hostAllowed('search.example.com', peer)).toBe(true);
    expect(hostAllowed('Search.Example.com:443', peer)).toBe(true);
    expect(hostAllowed('search.example.com.', peer)).toBe(true);
    expect(hostAllowed('203.0.113.9', peer)).toBe(false);
    expect(hostAllowed('other.example.com', peer)).toBe(false);
    expect(hostAllowed('search.example.com.evil.net', peer)).toBe(false);
    expect(hostAllowed('', peer)).toBe(false);
    expect(hostAllowed(null, peer)).toBe(false);
});

test('the onion address, bare or as encriva.<address>.onion, gets in', () => {
    const peer = '172.18.0.3';
    process.env.ONION_ADDRESS = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.onion';
    try {
        expect(hostAllowed('aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.onion', peer)).toBe(
            true,
        );
        expect(
            hostAllowed('encriva.aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.onion', peer),
        ).toBe(true);
        expect(hostAllowed('xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.onion', peer)).toBe(
            false,
        );
        expect(
            hostAllowed('encriva.bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb.onion', peer),
        ).toBe(false);
    } finally {
        delete process.env.ONION_ADDRESS;
    }
});

test('the onion service and local health checks still get in', () => {
    expect(hostAllowed('abc.onion', '172.18.0.3', true)).toBe(true);
    expect(hostAllowed('127.0.0.1:8888', '127.0.0.1')).toBe(true);
    expect(hostAllowed('localhost:8888', '::1')).toBe(true);
    // A local name from elsewhere, or a loopback peer asking for a foreign host, is not let in.
    expect(hostAllowed('localhost:8888', '203.0.113.5')).toBe(false);
    expect(hostAllowed('203.0.113.9', '127.0.0.1')).toBe(false);
});

test('telemetry sends only the address and the version', async () => {
    let seen;
    const ok = await announce(async (url, init) => {
        seen = { url, body: JSON.parse(init.body) };
        return new Response(null, { status: 204 });
    });
    expect(ok).toBe(true);
    expect(seen.url).toBe(TELEMETRY_URL);
    expect(Object.keys(seen.body).sort()).toEqual(['url', 'version']);
    expect(seen.body.url).toBe('https://search.example.com');
    expect(
        await announce(async () => {
            throw new Error('offline');
        }),
    ).toBe(false);
});

test('telemetry is on unless switched off', () => {
    for (const v of [undefined, '', 'true', 'on', '1', 'yes']) expect(telemetryOn(v)).toBe(true);
    for (const v of ['false', 'OFF', ' no ', '0']) expect(telemetryOn(v)).toBe(false);
});
