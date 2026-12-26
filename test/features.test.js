import { expect, test } from 'bun:test';
import { load } from '../src/lib/html.ts';
import { spellFix } from '../src/core.js';
import { ENGINES, isRange } from '../src/engines/index.js';
import { reader } from '../src/spyview.js';
import { validTile } from '../src/tiles.js';

test('spellFix reads "did you mean" and ignores the query itself', () => {
    expect(spellFix(load('<div id="did_you_mean">Did you mean <a>javascript</a></div>'), 'javscript')).toBe(
        'javascript',
    );
    expect(spellFix(load('<p>Bunu mu demek istediniz: <a>istanbul</a></p>'), 'istnbul')).toBe('istanbul');
    expect(spellFix(load('<div id="did_you_mean"><a>Kedi</a></div>'), 'kedi')).toBeUndefined();
    expect(spellFix(load('<p>nothing here</p>'), 'x')).toBeUndefined();
});

test('custom date ranges go only to engines that can enforce them', () => {
    const t = '2024-01-01..2024-06-30';
    expect(isRange(t)).toBe(true);
    expect(isRange('w')).toBe(false);
    const ids = ENGINES.filter((e) => e.time && e.time(t) !== null).map((e) => e.id);
    expect(ids).toContain('bing');
    expect(ids).toContain('duckduckgo');
    expect(ids.length).toBeLessThan(12);
    expect(ENGINES.find((e) => e.id === 'bing').time('w')).toContain('ez2');
});

test('reader mode keeps the article and drops scripts, handlers and navigation', () => {
    const p = '<p>' + 'Lorem ipsum dolor sit amet, consectetur adipiscing elit. '.repeat(8) + '</p>';
    const html = `<html><head><meta property="og:title" content="Başlık"></head><body><nav>menu</nav><article><h1>Başlık</h1>${p}${p}<img src="/a.jpg" onerror="x()"><a href="/x" onclick="y()">link</a><script>bad()</script></article></body></html>`;
    const out = reader(html, 'https://site.example/post', 'tr');
    const page = out.split('<ose-bar')[0];
    expect(page).toContain('<h1>Başlık</h1>');
    expect(page).not.toMatch(/<script|bad\(\)|onerror|onclick|menu/);
    expect(page).toMatch(/<img src="\/sv\/a\?u=/);
    expect(page).toMatch(/href="\/spyview\/[A-Za-z0-9_-]+\?r=1"/);
    expect(reader('<html><body><p>short</p></body></html>', 'https://site.example/', 'tr')).toBeNull();
});

test('tile coordinates are checked', () => {
    expect(validTile(0, 0, 0)).toBe(true);
    expect(validTile(3, 7, 7)).toBe(true);
    expect(validTile(3, 8, 0)).toBe(false);
    expect(validTile(20, 0, 0)).toBe(false);
    expect(validTile(2, -1, 0)).toBe(false);
});
