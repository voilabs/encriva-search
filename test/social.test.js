import { test, expect } from 'bun:test';
import { platform, SOCIAL } from '../src/engines/social.js';
import { ENGINES } from '../src/engines/index.js';
import { isVideo } from '../web/src/lib/media.ts';
import { pickNews, pickClips, platformOf } from '../web/src/lib/strips.ts';

const R = (url, title, content = '', more = {}) => ({
    url,
    title,
    content,
    host: new URL(url).hostname,
    engines: [],
    score: 1,
    ...more,
});

test('social platforms are registered once', () => {
    for (const s of SOCIAL) expect(ENGINES.filter((e) => e.id === s.id).length).toBe(1);
});
test('a platform keeps only its own posts', () => {
    const e = platform({ id: 't', name: 'T', site: 'x.com', hosts: /(^|\.)x\.com$/, skip: /\/search\b/ });
    const body = {
        results: ['https://x.com/a/status/1', 'https://netflix.com/a', 'https://x.com/search?q=a'].map(
            (unescapedUrl) => ({ unescapedUrl, title: 'a' }),
        ),
    };
    expect(
        e
            .response({
                url: 'https://cse.google.com/cse/element/v1',
                text: `_(${JSON.stringify(body)});`,
                status: 200,
            })
            .map((x) => x.url),
    ).toEqual(['https://x.com/a/status/1']);
    expect(() => e.response({ url: 'https://cse.google.com/x', text: '<title>Sorry', status: 200 })).toThrow(
        'refused',
    );
});
test('bluesky leaves out people who hide from signed-out visitors', () => {
    const post = (handle, labels) => ({
        uri: 'at://d/app.bsky.feed.post/k1',
        author: { handle, labels },
        record: { text: 'hi', createdAt: '2026-12-15T10:00:00Z' },
    });
    const out = SOCIAL.find((e) => e.id === 'bluesky').response({
        json: () => ({ posts: [post('a.b', []), post('c.d', [{ val: '!no-unauthenticated' }])] }),
    });
    expect(out.map((x) => x.url)).toEqual(['https://bsky.app/profile/a.b/post/k1']);
});
test('only videos get a play icon', () => {
    expect(isVideo({ url: 'https://www.instagram.com/tarkan/' })).toBe(false);
    expect(isVideo({ url: 'https://open.spotify.com/artist/1' })).toBe(false);
    expect(isVideo({ url: 'https://www.youtube.com/channel/UC1' })).toBe(false);
    expect(isVideo({ url: 'https://www.youtube.com/watch?v=852LLBbHBss' })).toBe(true);
    expect(isVideo({ url: 'https://www.instagram.com/reel/abc/' })).toBe(true);
    expect(isVideo({ url: 'https://www.tiktok.com/@a/video/771' })).toBe(true);
    expect(isVideo({ url: 'https://example.com/a', length: '3:42' })).toBe(true);
});
test('strips show only fresh, matching items', () => {
    const now = Date.parse('2026-12-15');
    const n = (i, title, date = '2026-12-14') => R(`https://n${i}.com/a`, title, `Gazete · ${date} · metin`);
    expect(
        pickNews(
            [
                n(1, "Tarkan'ın konseri"),
                n(2, 'Tarkan yeni albüm'),
                n(3, 'Tarkan 2020', '2020-01-01'),
                n(4, 'Hava durumu'),
            ],
            'tarkan',
            now,
        ),
    ).toEqual([]);
    expect(
        pickNews([n(1, "Tarkan'ın konseri"), n(2, 'Tarkan yeni albüm'), n(3, 'Tarkan Ankara')], 'tarkan', now)
            .length,
    ).toBe(3);
    const c = (u) => R(u, 'tarkan', '', { thumb: '/img' });
    const clips = pickClips(
        [
            c('https://x.com/a/status/1'),
            c('https://x.com/a/status/2'),
            c('https://www.tiktok.com/@a/video/1'),
            c('https://www.youtube.com/watch?v=1'),
            c('https://x.com/a'),
            c('https://www.instagram.com/a/reels/'),
        ],
        'tarkan',
    );
    expect(clips.map(platformOf)).toEqual(['x', 'tiktok', 'youtube', 'x']);
});
