import { test, expect } from 'bun:test';
import { merge, navTarget } from '../src/core.js';
import { intent, relevance, siteName, terms } from '../src/rank.js';

const R = (url, title = '', content = '') => ({ url, title, content });
const order = (q, per, lang = 'tr-TR') =>
    merge(new Map(Object.entries(per)), undefined, false, { q, lang }).map((r) => r.url);

test('a site that was named comes before others, whoever answers', () => {
    const out = order('youtube', {
        mwmbl: [
            R('https://github.com/ytdl-org/youtube-dl', 'youtube-dl'),
            R('https://github.com/', 'GitHub'),
        ],
        marginalia: [R('https://github.com/ytdl-org/youtube-dl', 'youtube-dl')],
        google_cse: [R('https://blog.youtube/', 'YouTube Blog'), R('https://www.youtube.com/', 'YouTube')],
    });
    expect(out[0]).toBe('https://www.youtube.com/');
});

test('a namesake from one weak engine does not win', () => {
    const per = {
        mwmbl: [R('https://spotify.link/', 'Spotify')],
        google: [
            R('https://open.spotify.com/', 'Spotify - Web Player'),
            R('https://www.spotify.com/tr-tr/premium/', 'Premium'),
        ],
        brave: [R('https://open.spotify.com/', 'Spotify - Web Player')],
    };
    const list = merge(new Map(Object.entries(per)), undefined, false, { q: 'spotify', lang: 'tr-TR' });
    expect(list[0].url).toBe('https://open.spotify.com/');
    expect(navTarget('spotify', list)).toBeNull();
});

test('a reliable engine outweighs several weak ones', () => {
    const junk = [R('https://junk.example/a', 'python list sort')];
    expect(
        order('python list sort', {
            mwmbl: junk,
            google: [R('https://docs.python.org/3/howto/sorting.html', 'Sorting a python list')],
        })[0],
    ).toContain('docs.python.org');
});

test('pages that have nothing to do with the query sink', () => {
    const out = order('kızarmış tavuk tarifi', {
        bing: [R('https://a.example/', 'Uçak bileti'), R('https://b.example/x', 'Kızarmış tavuk tarifleri')],
    });
    expect(out[0]).toBe('https://b.example/x');
});

test('engines on the same index count less than independent ones', () => {
    const out = order('foo bar', {
        bing: [R('https://a.example/x', 'foo bar')],
        yahoo: [R('https://a.example/x', 'foo bar')],
        duckduckgo: [R('https://b.example/x', 'foo bar')],
        brave: [R('https://b.example/x', 'foo bar')],
    });
    expect(out[0]).toBe('https://b.example/x');
});

test('the front page in two languages is one result', () => {
    expect(
        order('youtube', {
            google: [R('https://www.youtube.com/?gl=TR&hl=tr', 'YouTube')],
            bing: [R('https://www.youtube.com/', 'YouTube')],
        }),
    ).toEqual(['https://www.youtube.com/']);
});

test('intent and text helpers', () => {
    expect(siteName('www.bbc.co.uk')).toEqual({ name: 'bbc', sub: '', domain: 'bbc.co.uk' });
    expect(intent('gmail giriş', R('https://www.gmail.com/'))).toBe(1);
    expect(intent('whatsapp web', R('https://web.whatsapp.com/'))).toBe(1);
    expect(intent('youtube.com', R('https://www.youtube.com/'))).toBe(1);
    expect(intent('apple pie', R('https://www.apple.com/'))).toBe(0);
    expect(intent('youtube', R('https://www.youtube.com/watch?v=1'))).toBe(0);
    expect(terms('Atatürk kimdir site:a.com -b')).toEqual(['ataturk']);
    expect(relevance(terms('react hooks'), R('https://x.y/', 'React Hook guide'))).toBeGreaterThanOrEqual(1);
    expect(relevance(terms('東京 天気'), R('https://x.y/', '東京の天気'))).toBeGreaterThanOrEqual(1);
});

test('one page in several languages is one result, in the language of the user', () => {
    const out = order('minecraft', {
        google: [
            R('https://www.minecraft.net/en-us', 'Minecraft'),
            R('https://www.minecraft.net/nl-nl', 'Minecraft'),
        ],
        bing: [R('https://www.minecraft.net/tr-tr', 'Minecraft')],
    });
    expect(out).toEqual(['https://www.minecraft.net/tr-tr']);
});

test("the article in the user's language comes before the others", () => {
    const de = R('https://de.wikipedia.org/wiki/Elon_Musk', 'Elon Musk'),
        en = R('https://en.wikipedia.org/wiki/Elon_Musk', 'Elon Musk'),
        tr = R('https://tr.wikipedia.org/wiki/Elon_Musk', 'Elon Musk');
    const out = order('elon musk', { bing: [de, en, tr], yahoo: [de, en], keenable: [en] });
    expect(out[0]).toBe(tr.url);
});

test("a brand with a wish leads to the brand's own page", () => {
    const out = order('discord indir', {
        google: [
            R('https://discord.tr.example/', 'Discord indir'),
            R('https://discord.com/download', 'Discord - Download'),
        ],
        bing: [
            R('https://discord.com/download', 'Discord - Download'),
            R('https://discord.tr.example/', 'Discord indir'),
        ],
    });
    expect(out[0]).toBe('https://discord.com/download');
});

test('one site does not fill the page', () => {
    const g = [1, 2, 3, 4]
        .map((n) => R(`https://a.example/${n}`, 'foo bar'))
        .concat(R('https://b.example/x', 'foo bar'));
    expect(order('foo bar', { google: g }).indexOf('https://b.example/x')).toBeLessThan(4);
});

test("the site a query names is marked, so the user's own lists cannot push it down", () => {
    const yt = R('https://www.youtube.com/', 'YouTube'),
        gh = R('https://github.com/x/yt-audio', 'yt-audio: YouTube player');
    const run = (q, per) => merge(new Map(Object.entries(per)), undefined, false, { q, lang: 'tr-TR' });
    expect(
        run('youtube', { bing: [gh, yt], yahoo: [yt, gh] })
            .filter((r) => r.nav)
            .map((r) => r.url),
    ).toEqual([yt.url]);
    expect(
        run('youtube indirici nasıl yapılır', { bing: [gh, yt], yahoo: [yt, gh] }).some((r) => r.nav),
    ).toBe(false);
});
