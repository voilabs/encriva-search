import { test, expect } from 'bun:test';
import { geoOf, parseTrends, readable } from '../src/trends.js';

test('country of a language', () => {
    expect(['tr-TR', 'en', 'de', 'en-GB'].map(geoOf)).toEqual(['TR', 'US', 'DE', 'GB']);
});

test('trends feed: names, counts, pictures through our server, no repeats', () => {
    const item = (q, n, img) =>
        `<item><title>${q}</title><ht:approx_traffic>${n}</ht:approx_traffic><ht:picture>${img}</ht:picture><ht:news_item><ht:news_item_title>haber</ht:news_item_title></ht:news_item></item>`;
    const xs = parseTrends(
        `<rss xmlns:ht="x"><channel><title>Daily</title>${item('hava &amp; durumu', '1000+', 'https://encrypted-tbn0.gstatic.com/images?q=tbn:a')}${item('HAVA &amp; DURUMU', '5+', '')}${item('maç', '&lt;b&gt;', 'https://evil.example/x.png')}</channel></rss>`,
    );
    expect(xs.map((x) => x.q)).toEqual(['hava & durumu', 'maç']);
    expect(xs[0].n).toBe('1000+');
    expect(xs[0].img).toStartWith('/img?u=');
    expect(xs[1].n).toBeUndefined();
    expect(xs[1].img).toBeUndefined();
});

test('names in a script the language does not use are left out', () => {
    expect(['maç', 'реал барселона', 'ساراگوسا'].map((q) => readable(q, 'tr-TR'))).toEqual([
        true,
        false,
        false,
    ]);
    expect(['real', 'реал', '急上昇ワード'].map((q) => readable(q, 'ru-RU'))).toEqual([true, true, false]);
    expect(readable('急上昇ワード', 'ja-JP')).toBe(true);
});
