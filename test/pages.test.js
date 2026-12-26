import { test, expect } from 'bun:test';
import { justify } from '../web/src/lib/justify.ts';
import { newsInfo, stories, byFresh, periodOf } from '../web/src/lib/news.ts';
import { fullImage, serveFullImage, serveImage, proxied } from '../src/imgproxy.js';

const R = (host, title, content = '', more = {}) => ({
    url: `https://${host}/a`,
    host,
    title,
    content,
    engines: [],
    score: 1,
    ...more,
});

test('picture rows fill the width and skip nobody', () => {
    const rows = justify([1.5, 1, 2, 0.7, 1.3, 1.8, 1], 1000, 220, 12);
    expect(rows.flatMap((r) => Array.from({ length: r.to - r.from }, (_, i) => r.from + i))).toEqual([
        0, 1, 2, 3, 4, 5, 6,
    ]);
    expect(rows.every((r) => r.h <= 220)).toBe(true);
    expect(justify([], 1000, 220, 12)).toEqual([]);
});
test('news: source, time and snippet come apart', () => {
    expect(newsInfo(R('a.com', 't', 'Sözcü · 2026-12-15 · Metin'))).toMatchObject({
        source: 'Sözcü',
        text: 'Metin',
        exact: false,
        at: Date.parse('2026-12-15'),
    });
    expect(newsInfo(R('a.com', 't', 'Metin · 14 Dec 2026'))).toMatchObject({
        source: 'a.com',
        text: 'Metin',
    });
    expect(newsInfo(R('a.com', 't', 'Short text. · 2026-12-15'))).toMatchObject({
        source: 'a.com',
        text: 'Short text.',
    });
    expect(newsInfo(R('www.a.com', 't', 'Metin', { at: 5, src: 'A' }))).toEqual({
        source: 'A',
        at: 5,
        exact: true,
        text: 'Metin',
    });
});
test('news: the same story is told once', () => {
    const s = stories([
        R('a.com', 'Galatasaray Feyenoord maçı ne zaman hangi kanalda'),
        R('b.com', 'Galatasaray Feyenoord maçı hangi kanalda ne zaman'),
        R('c.com', 'Merkez Bankası faiz kararını açıkladı bugün'),
    ]);
    expect(s.map((x) => x.others.length)).toEqual([1, 0]);
    const now = Date.parse('2026-12-15T12:00:00');
    expect(
        byFresh([...stories([R('a.com', 'x')]), ...stories([R('b.com', 'y', '', { at: now })])], now)[0].main
            .host,
    ).toBe('b.com');
    expect(periodOf(now, now)).toBe('today');
    expect(periodOf(now - 864e5, now)).toBe('yesterday');
});
test('full images: signed by us only, never into a private network', async () => {
    const q = (p) => Object.fromEntries(new URLSearchParams(p.split('?')[1]));
    expect(fullImage('ftp://a.com/x.jpg')).toBeUndefined();
    expect(fullImage('http://a.com/x.jpg')).toStartWith('/img/full?');
    const local = q(fullImage('https://127.0.0.1/x.jpg'));
    expect((await serveFullImage(local.u, local.s)).status).toBe(502);
    expect((await serveFullImage(local.u, 'x'.repeat(22))).status).toBe(403);
    // A thumbnail signature does not open the full route, nor the other way round.
    const t = q(proxied('https://ts1.mm.bing.net/th?id=1'));
    expect((await serveFullImage(t.u, t.s)).status).toBe(403);
    const f = q(fullImage('https://ts1.mm.bing.net/th?id=1'));
    expect((await serveImage(f.u, f.s)).status).toBe(403);
});
