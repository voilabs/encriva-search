import test from 'node:test';
import assert from 'node:assert/strict';
import { isPrivateAddr, assertPublicUrl, guardedFetchText, pinTo } from '../src/netguard.js';
import { fetchText, withTor, currentProxy } from '../src/http.js';

test('isPrivateAddr covers loopback, private, mapped and special ranges', () => {
    for (const a of [
        '127.0.0.1',
        '10.1.2.3',
        '172.16.0.1',
        '172.31.255.255',
        '192.168.1.1',
        '169.254.169.254',
        '100.64.0.1',
        '0.0.0.0',
        '224.0.0.1',
        '255.255.255.255',
        '::',
        '::1',
        'fc00::1',
        'fd12:3456::1',
        'fe80::1',
        'ff02::1',
        '::ffff:127.0.0.1',
        '::ffff:7f00:1',
        '::ffff:169.254.169.254',
        '::ffff:a9fe:a9fe',
        '::ffff:172.16.0.1',
        '64:ff9b::a00:1',
        '2002:7f00:1::',
        'not-an-ip',
    ])
        assert.equal(isPrivateAddr(a), true, a);
    for (const a of [
        '8.8.8.8',
        '93.184.216.34',
        '172.32.0.1',
        '100.128.0.1',
        '2606:4700::1111',
        '::ffff:8.8.8.8',
        '2001:4860:4860::8888',
    ])
        assert.equal(isPrivateAddr(a), false, a);
});

test('assertPublicUrl refuses local names, private literals, credentials and other schemes', async () => {
    for (const u of [
        'http://127.0.0.1/',
        'http://[::1]/',
        'http://[::ffff:7f00:1]/',
        'http://localhost:8080/',
        'http://tor/',
        'http://router.lan/',
        'file:///etc/passwd',
        'http://user:pw@93.184.216.34/',
        'http://169.254.169.254/latest/meta-data/',
    ])
        await assert.rejects(assertPublicUrl(u), /blocked host/, u);
    await assertPublicUrl('https://93.184.216.34/x');
    await assert.rejects(assertPublicUrl('http://93.184.216.34/', { httpsOnly: true }), /blocked host/);
});

test('guardedFetchText re-checks every redirect hop', async () => {
    const real = globalThis.fetch;
    const seen = [];
    globalThis.fetch = async (url) => {
        seen.push(String(url));
        if (String(url).startsWith('https://93.184.216.34/'))
            return new Response('', {
                status: 302,
                headers: { location: 'http://127.0.0.1:8888/api/health' },
            });
        return new Response('secret');
    };
    try {
        await assert.rejects(guardedFetchText('https://93.184.216.34/start'), /blocked host/);
        assert.deepEqual(seen, ['https://93.184.216.34/start']); // the private hop was never requested
    } finally {
        globalThis.fetch = real;
    }
});

test('guardedFetchText follows public redirects and stops after maxHops', async () => {
    const real = globalThis.fetch;
    let n = 0;
    globalThis.fetch = async () =>
        ++n < 10
            ? new Response('', { status: 301, headers: { location: `https://93.184.216.34/${n}` } })
            : new Response('ok');
    try {
        await assert.rejects(
            guardedFetchText('https://93.184.216.34/0', {}, { maxHops: 3 }),
            /too many redirects/,
        );
        n = 8;
        const r = await guardedFetchText('https://93.184.216.34/0');
        assert.equal(r.text, 'ok');
        assert.equal(r.url, 'https://93.184.216.34/9');
    } finally {
        globalThis.fetch = real;
    }
});

test('withTor: without a Tor proxy nothing leaves, and the context reaches nested calls', async () => {
    // TOR_PROXY is unset in tests, so a Tor-only context must refuse instead of going direct.
    const real = globalThis.fetch;
    let called = false;
    globalThis.fetch = async () => {
        called = true;
        return new Response('x');
    };
    try {
        await assert.rejects(
            withTor(true, async () => {
                await Promise.resolve();
                return fetchText('https://example.com/');
            }),
            /egress denied/,
        );
        assert.equal(called, false);
        assert.equal(await withTor(false, () => fetchText('https://example.com/')).then((r) => r.text), 'x');
        assert.equal(currentProxy(), undefined);
    } finally {
        globalThis.fetch = real;
    }
});

test('pinTo connects to the checked address and keeps the real name for Host and TLS', () => {
    const p = pinTo(new URL('https://example.com:8443/a?b=1'), '93.184.216.34');
    assert.equal(p.url, 'https://93.184.216.34:8443/a?b=1');
    assert.equal(p.headers.host, 'example.com:8443');
    assert.deepEqual(p.tls, { serverName: 'example.com' });
    assert.equal(
        pinTo(new URL('http://example.com/'), '2606:2800:220:1::1').url,
        'http://[2606:2800:220:1::1]/',
    );
    assert.equal(pinTo(new URL('http://example.com/'), '93.184.216.34').tls, undefined);
    // no address (Tor, literal IP): unchanged
    assert.equal(pinTo(new URL('https://example.com/x'), undefined).url, 'https://example.com/x');
});
