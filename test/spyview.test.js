import { test, expect } from 'bun:test';
import { sanitize, checkTarget, rewriteCss, unseal } from '../src/spyview.js';

const PAGE = `<!doctype html><html><head><meta http-equiv="refresh" content="0;url=https://evil.example/">
<base href="https://cdn.example/"><link rel="preload" href="https://track.example/x.js"><link rel="dns-prefetch" href="//track.example">
<link rel="stylesheet" href="/s.css"><link rel="stylesheet" href="/load.php?a=1&amp;b=2"><script>alert(1)</script><style>body{background:url('/bg.png')}@import "https://x.example/a.css";</style></head>
<body onload="steal()"><a href="/next?a=1" onclick="x()" ping="https://track.example/p" target="_blank">next</a>
<a href="javascript:alert(1)">js</a><img src="data:image/gif;base64,R0" data-src="https://img.example/real.jpg" srcset="/a.jpg 1x, /b.jpg 2x">
<iframe src="https://ads.example/"></iframe><form action="https://site.example/login"><input name="q"></form>
<div style="background-image:url(https://img.example/d.png)">x</div><svg><image href="https://img.example/s.svg"/></svg>
<noscript><img src="https://track.example/pixel.gif"></noscript><video src="https://v.example/a.mp4" poster="/p.jpg"></video></body></html>`;

test('spyview strips active content and keeps every load on our origin', async () => {
    const out = await sanitize(PAGE, 'https://site.example/page', 'tr');
    for (const bad of [
        '<script',
        'alert(1)',
        'onload',
        'onclick',
        'ping=',
        'http-equiv',
        '<base',
        'preload',
        'dns-prefetch',
        '<iframe',
        '<form',
        'action=',
        'javascript:',
        'target=',
        '<noscript',
        'pixel.gif',
        'a.mp4',
    ])
        expect(out).not.toContain(bad);
    // every remaining reference to another host is inside one of our own paths
    const refs = [
        ...out.matchAll(
            /\s(?:src|href|srcset|poster|background|xlink:href)=["']([^"']*)["']|url\((?:&quot;|["'])?([^"')&]*)/g,
        ),
    ].map((m) => m[1] ?? m[2]);
    expect(refs.length).toBeGreaterThan(5);
    // the only way out is the bar's own link to the page itself
    for (const r of refs)
        expect(
            r === '' || r.startsWith('/') || r.startsWith('data:') || r === 'https://site.example/page',
        ).toBe(true);
    const tok = /href="\/spyview\/([A-Za-z0-9_-]+)"/.exec(out)?.[1];
    expect(unseal(tok)).toBe('https://site.example/next?a=1');
    expect(out).not.toContain('site.example%2Fnext');
    expect(out).toContain('/sv/a?u=' + Buffer.from('https://img.example/real.jpg').toString('base64url'));
    expect(out).toContain('/sv/a?u=' + Buffer.from('https://site.example/s.css').toString('base64url'));
    // entities in attributes are decoded before the URL is built
    expect(out).toContain(
        '/sv/a?u=' + Buffer.from('https://site.example/load.php?a=1&b=2').toString('base64url'),
    );
    expect(out).toContain('<ose-bar');
    expect(out).toContain('Gizli görünüm');
});

test('spyview css rewriting', () => {
    const css = rewriteCss(
        'a{b:url(/x.png)} c{d:url("data:image/png;base64,AA")} @import url(//e.example/f.css); g{h:url(javascript:1)}',
        'https://site.example/dir/',
    );
    expect(css).toContain('/sv/a?u=' + Buffer.from('https://site.example/x.png').toString('base64url'));
    expect(css).toContain('data:image/png;base64,AA');
    expect(css).toContain('/sv/a?u=' + Buffer.from('https://e.example/f.css').toString('base64url'));
    expect(css).not.toContain('javascript');
});

test('spyview only opens public web addresses', async () => {
    expect(await checkTarget('example.com/a#frag')).toBe('https://example.com/a');
    for (const bad of [
        'http://localhost/',
        'http://127.0.0.1/',
        'http://10.0.0.5/',
        'http://[::1]/',
        'file:///etc/passwd',
        'ftp://example.com/',
        'http://user:pw@example.com/',
        'http://router.lan/',
        '',
    ])
        await expect(checkTarget(bad)).rejects.toThrow();
});
