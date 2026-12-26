import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeUrl, merge, mediaLength } from '../src/core.js';

test('normalizeUrl strips tracking, www, fragment, trailing slash', () => {
    assert.equal(normalizeUrl('https://www.Example.com/a/?utm_source=x#top'), 'example.com/a');
    assert.equal(normalizeUrl('http://example.com/a?id=2&fbclid=1'), 'example.com/a?id=2');
    assert.equal(normalizeUrl('javascript:alert(1)'), null);
});

test('merge dedups across engines and rewards consensus', () => {
    const r = merge(
        new Map([
            [
                'bing',
                [
                    { url: 'https://a.com/', title: 'A', content: 'x' },
                    { url: 'https://b.com', title: 'B', content: '' },
                ],
            ],
            ['duckduckgo', [{ url: 'https://b.com/?utm_medium=z', title: 'B', content: 'longer snippet' }]],
        ]),
    );
    assert.equal(r.length, 2);
    assert.equal(r[0].host, 'b.com');
    assert.deepEqual(r[0].engines, ['bing', 'duckduckgo']);
    assert.equal(r[0].content, 'longer snippet');
});

test('repeated searches keep engines alive (integer timeouts)', async () => {
    const { search } = await import('../src/core.js');
    await search('node.js', { engines: ['wikipedia'] });
    const r = await search('deno', { engines: ['wikipedia'] });
    assert.notEqual(r.engines.wikipedia.status, 'error', r.engines.wikipedia.error);
});

test('normalizeUrl keeps path/query case and non-default ports', () => {
    assert.notEqual(normalizeUrl('https://x.com/A?id=X'), normalizeUrl('https://x.com/a?id=x'));
    assert.notEqual(normalizeUrl('https://x.com:8443/a'), normalizeUrl('https://x.com/a'));
});

test('lone surrogate in query does not reject the whole search', async () => {
    const { search } = await import('../src/core.js');
    const r = await search('abc\ud800', { engines: ['wikipedia'] });
    assert.ok(r.engines.wikipedia);
});

test('coalesced concurrent searches both receive engine events', async () => {
    const { search } = await import('../src/core.js');
    const a = [],
        b = [];
    await Promise.all([
        search('coalesce check', { engines: ['wikipedia'] }, (e) => a.push(e.type)),
        search('coalesce check', { engines: ['wikipedia'] }, (e) => b.push(e.type)),
    ]);
    assert.ok(a.includes('engine'));
    assert.deepEqual(b, a);
});

test('bangs: internal narrows engines, external redirects, unknown ignored', async () => {
    const { parseBang } = await import('../src/bangs.js');
    const a = parseBang('tokio !gh');
    assert.equal(a.query, 'tokio');
    assert.deepEqual(a.internal.engines, ['github']);
    // !g stays inside Encriva (Google engine); !r goes to the site itself
    assert.deepEqual(parseBang('!g hello world').internal.engines, ['google']);
    const b = parseBang('!r hello world');
    assert.equal(b.redirect, 'https://www.reddit.com/search/?q=hello%20world');
    assert.equal(parseBang('C# !notabang').query, 'C# !notabang');
    assert.equal(parseBang('kedi !constructor').query, 'kedi !constructor');
    assert.equal(parseBang('kedi !trendyol').query, 'kedi !trendyol');
    assert.deepEqual(parseBang('kedi !i').internal.category, 'images');
});

test('merge keeps a real magnet link and drops anything else', () => {
    const r = merge(
        new Map([
            [
                'btdigg',
                [
                    {
                        url: 'https://btdig.com/a',
                        title: 'A',
                        content: '',
                        magnet: 'magnet:?xt=urn:btih:0123456789abcdef0123456789abcdef01234567&dn=a',
                    },
                ],
            ],
            ['bt4g', [{ url: 'https://bt4g.org/b', title: 'B', content: '', magnet: 'javascript:alert(1)' }]],
        ]),
    );
    assert.match(r.find((x) => x.title === 'A').magnet, /^magnet:\?xt=urn:btih:/);
    assert.equal(r.find((x) => x.title === 'B').magnet, undefined);
});

test('mediaLength gives one clock format for every way engines send durations', () => {
    assert.equal(mediaLength(3668), '1:01:08');
    assert.equal(mediaLength('3:8'), '3:08');
    assert.equal(mediaLength('252:25'), '4:12:25');
    assert.equal(mediaLength('01:08'), '1:08');
    assert.equal(mediaLength('1:08:37'), '1:08:37');
    assert.equal(mediaLength('PT1H2M3S'), '1:02:03');
    assert.equal(mediaLength('PT45S'), '0:45');
    assert.equal(mediaLength('42'), '0:42');
    assert.equal(mediaLength('live'), null);
    assert.equal(mediaLength(0), null);
});
