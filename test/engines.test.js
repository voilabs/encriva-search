// Offline fixture tests: parsers and the image proxy guard, no network.
import { test, expect } from 'bun:test';
import { load } from '../src/lib/html.ts';
import { ENGINES } from '../src/engines/index.js';
import { proxied, serveImage } from '../src/imgproxy.js';

const E = Object.fromEntries(ENGINES.map((e) => [e.id, e]));

test('mdn parser', () => {
    const r = E.mdn.parseJson({
        documents: [
            { mdn_url: '/en-US/docs/Web/API/Fetch_API', title: 'Fetch API', summary: 'The Fetch API…' },
        ],
    });
    expect(r[0]).toMatchObject({
        url: 'https://developer.mozilla.org/en-US/docs/Web/API/Fetch_API',
        title: 'Fetch API',
    });
});

test('crossref parser skips untitled, strips tags', () => {
    const r = E.crossref.parseJson({
        message: {
            items: [
                {
                    DOI: '10.1/x',
                    title: ['<i>Deep</i> nets'],
                    author: [{ given: 'A', family: 'B' }],
                    issued: { 'date-parts': [[2020]] },
                },
                { DOI: '10.1/y' },
            ],
        },
    });
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ url: 'https://doi.org/10.1/x', title: 'Deep nets', content: 'A B · 2020' });
});

test('bing images parser reads m= JSON and survives bad JSON', () => {
    const $ = load(
        `<a class="iusc" m='{"purl":"https://p.example/a","turl":"https://ts1.mm.bing.net/th?id=1","murl":"https://i.example/a.jpg","t":"Kule"}'></a><a class="iusc" m="{bad"></a>`,
    );
    const r = E.bingimages.parsers[0]($);
    expect(r[0]).toMatchObject({
        url: 'https://p.example/a',
        thumb: 'https://ts1.mm.bing.net/th?id=1',
        title: 'Kule',
    });
});

test('time filters: unsupported ranges return null', () => {
    expect(E.bing.time('y')).toBeNull();
    expect(E.duckduckgo.time('w')).toBe('&df=w');
    expect(E.github.time('m').q).toMatch(/^ pushed:>\d{4}-\d{2}-\d{2}$/);
});

test('image proxy only signs allowlisted https hosts', () => {
    expect(proxied('https://ts1.mm.bing.net/th?id=1')).toMatch(/^\/img\?u=.+&s=.+$/);
    for (const u of [
        'http://ts1.mm.bing.net/x',
        'https://evil.com/x',
        'https://mm.bing.net.evil.com/x',
        'https://ts1.mm.bing.net:8080/x',
        'https://169.254.169.254/',
    ])
        expect(proxied(u)).toBeNull();
});

test('image proxy rejects bad signatures', async () => {
    const p = new URLSearchParams(proxied('https://ts1.mm.bing.net/th?id=1').split('?')[1]);
    // The key is random per run: change the first character to one it is not, or a signature that
    // happened to start with it would stay valid.
    const s = p.get('s'),
        bad = (s[0] === 'x' ? 'y' : 'x') + s.slice(1);
    expect((await serveImage(p.get('u'), bad)).status).toBe(403);
});

test('Google CSE takes part in time-filtered searches, date-sorting bt4g does not', async () => {
    const { ENGINES } = await import('../src/engines/index.js');
    const byId = Object.fromEntries(ENGINES.map((e) => [e.id, e]));
    for (const id of ['google', 'youtube', 'google_cse', 'bing'])
        expect(typeof byId[id]?.time).toBe('function');
    expect(byId.bt4g.time).toBeUndefined(); // only sorts by date
});

test('safe search level reaches each engine in its own words', () => {
    const url = (id, safesearch) => E[id].build('x', { page: 1, lang: 'en-US', region: 'us-en', safesearch });
    expect(url('bing', 0).url).toContain('adlt=off');
    expect(url('bing', 2).url).toContain('adlt=strict');
    expect(url('bing', 2).headers.cookie).toContain('ADLT=STRICT');
    expect(url('duckduckgo', 0).url).toContain('kp=-1');
    expect(url('duckduckgo', 1).url).toContain('kp=-2');
    expect(url('duckduckgo', 2).url).toContain('kp=1');
    expect(url('brave', 2).headers.cookie).toBe('safesearch=strict');
    expect(url('startpage', 0).url).toContain('qadf=none');
    expect(url('mojeek', 0).url).toContain('safe=0');
    expect(url('mojeek', 1).url).toContain('safe=1');
    expect(url('openverse', 0).url).toContain('mature=true');
    expect(url('openverse', 2).url).toContain('mature=false');
    expect(url('bingimages', 2).url).toContain('adlt=strict');
    expect(url('wallhaven', 2).url).toContain('purity=100');
    // no level given (older clients): moderate
    expect(url('bing', undefined).url).toContain('adlt=moderate');
});

test('strict safe search keeps only filtering or safe-by-nature image and video engines', async () => {
    const { STRICT_CATS } = await import('../src/engines/index.js');
    expect(STRICT_CATS.has('images') && STRICT_CATS.has('videos')).toBe(true);
    for (const id of [
        'bingimages',
        'google_images',
        'ddg_images',
        'bing_videos',
        'peertube',
        'odysee',
        'unsplash',
        'imdb',
    ])
        expect(E[id].safe).toBe(true);
    for (const id of ['commons', 'imgur', 'pinterest', 'youtube', 'rumble']) expect(E[id].safe).toBe(false);
    // the added parameters themselves
    const g = E.google_images.request('x', { page: 1, lang: 'en-US', safesearch: 2 });
    expect(g.url).toContain('safe=active'); // Google's own name for its strict filter
    expect(E.peertube.request('x', { page: 1, lang: 'en-US', safesearch: 2 }).url).toContain('nsfw=false');
    expect(E.bing_videos.request('x', { page: 1, lang: 'en-US', safesearch: 2 }).url).toContain(
        'adlt=strict',
    );
});
