import { expect, test } from 'bun:test';

test('/, /search, /ai and /maps are pages of their own', async () => {
    for (const p of ['index', 'search', 'ai', 'maps'])
        expect(await Bun.file(new URL(`../web/src/pages/${p}.astro`, import.meta.url)).exists()).toBe(true);
    const { PAGE_PATHS } = await import('../src/seo-text.ts');
    for (const path of ['/', '/search', '/ai', '/maps']) expect(PAGE_PATHS).toContain(path);
});

test('the browser app tells an address from words', async () => {
    const { webAddress } = await import('../web/src/lib/apps.ts');
    expect(webAddress(' example.com ')).toBe('https://example.com/');
    expect(webAddress('http://example.com/a?b=1')).toBe('http://example.com/a?b=1');
    expect(webAddress('example.com:8080/x')).toBe('https://example.com:8080/x');
    for (const t of ['', 'hava durumu', 'kedi', '3.14', 'javascript:alert(1)', 'a@b.com', 'https://'])
        expect(webAddress(t)).toBe(null);
});

test('favourite apps: the first three until chosen, kept in the order chosen, unknown ones dropped', async () => {
    const { readFavs, passwordsUrl } = await import('../web/src/lib/apps.ts');
    expect(readFavs(null)).toEqual(['web', 'maps', 'ai']);
    expect(readFavs('{bad')).toEqual(['web', 'maps', 'ai']);
    expect(readFavs('["passwords","gone","web"]')).toEqual(['passwords', 'web']);
    expect(readFavs('[]')).toEqual([]);
    expect(passwordsUrl('tr')).toBe('https://www.open-password.com');
    expect(passwordsUrl('de')).toBe('https://www.open-password.com/de');
});

test('a dragged favourite takes the place it is dropped on, both ways', async () => {
    const { moved } = await import('../web/src/lib/apps.ts');
    expect(moved(['web', 'maps', 'ai'], 'web', 'ai')).toEqual(['maps', 'ai', 'web']);
    expect(moved(['web', 'maps', 'ai'], 'ai', 'web')).toEqual(['ai', 'web', 'maps']);
    expect(moved(['web', 'maps', 'ai'], 'web', 'maps')).toEqual(['maps', 'web', 'ai']);
});
