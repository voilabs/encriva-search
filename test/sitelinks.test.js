import { test, expect } from 'bun:test';
import { navTarget, applySitelinks } from '../src/core.js';

const R = (url, title = 't', content = '') => ({
    url,
    title,
    content,
    host: new URL(url).hostname,
    engines: ['x'],
});
const list = [
    R('https://github.com/voilabs'),
    R('https://voilabs.com/', 'VoiLabs'),
    R('https://voilabs.com/about', 'About · VoiLabs'),
    R('https://voicelabs.now/'),
];

test('navTarget matches the site name with or without TLD', () => {
    expect(navTarget('voilabs', list)?.url).toBe('https://voilabs.com/');
    expect(navTarget('voilabs.com', list)?.url).toBe('https://voilabs.com/');
    expect(navTarget('voi labs', list)?.url).toBe('https://voilabs.com/');
    expect(navTarget('voice', list)).toBeNull();
});

test('applySitelinks puts the homepage first and folds same-site pages', () => {
    const out = applySitelinks('voilabs', list, [R('https://voilabs.com/products', 'Products')]);
    expect(out[0].url).toBe('https://voilabs.com/');
    expect(out[0].sitelinks.map((l) => l.title)).toEqual(['About', 'Products']);
    expect(out.some((r) => r.url === 'https://voilabs.com/about')).toBe(false);
});

test('sitelinks: pages in other languages are left out', async () => {
    const { foreignLink } = await import('../src/core.js');
    expect(foreignLink('https://www.google.com/imghp?hl=cs&tab=wi', 'Obrázky Google', 'tr-TR')).toBe(true);
    expect(foreignLink('https://www.google.com/intl/en/about/', 'About Google', 'tr-TR')).toBe(true);
    expect(
        foreignLink(
            'https://google.com/x',
            'Sign in Not your computer? Use a private browsing window',
            'tr-TR',
        ),
    ).toBe(true);
    expect(foreignLink('https://www.google.com/chrome/', 'Google Chrome Web Tarayıcısı', 'tr-TR')).toBe(
        false,
    );
    expect(foreignLink('https://mail.google.com/', 'Gmail', 'tr-TR')).toBe(false);
});
