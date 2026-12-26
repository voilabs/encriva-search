import { test, expect } from 'bun:test';
import { readFileSync } from 'node:fs';
import { THEMES as LIVE } from '../src/live.js';
import { THEMES, pickTheme } from '../web/src/lib/themes.ts';

const lum = (h) => {
    const c = [1, 3, 5]
        .map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
        .map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const contrast = (a, b) => {
    const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
    return (x + 0.05) / (y + 0.05);
};

test('every ready-made theme is complete and readable', () => {
    const css = readFileSync('web/src/styles/global.css', 'utf8'),
        env = readFileSync('.env.example', 'utf8')
            .split('\n')
            .find((l) => l.includes('ENC_THEME='));
    expect(Object.keys(LIVE).sort()).toEqual(THEMES.map((t) => t.id).sort());
    for (const t of THEMES) {
        const block = css.match(new RegExp(`\\[data-theme="${t.id}"\\] \\{([^}]*)\\}`))?.[1] ?? '';
        const v = Object.fromEntries(
            [...block.matchAll(/--([\w-]+): (#[0-9a-f]{6})/g)].map((m) => [m[1], m[2]]),
        );
        expect(v.background).toBe(t.bg);
        for (const k of ['foreground', 'muted-foreground', 'link', 'link-visited'])
            for (const on of ['background', 'card', 'muted'])
                expect(contrast(v[k], v[on])).toBeGreaterThanOrEqual(4.5);
        expect(LIVE[t.id]).toBe(
            [
                t.dark ? 'dark' : 'light',
                v.background,
                v.card,
                v.foreground,
                v['muted-foreground'],
                v.link,
            ].join(' '),
        );
        expect(env).toContain(t.id);
    }
});

test('a theme brings its accent, but not over one the user picked', () => {
    expect(pickTheme('tokyo')({ theme: 'dark', accent: '#12A594' })).toEqual({
        theme: 'tokyo',
        accent: '#7AA2F7',
    });
    expect(pickTheme('dark')({ theme: 'tokyo', accent: '#7AA2F7' })).toEqual({
        theme: 'dark',
        accent: '#12A594',
    });
    expect(pickTheme('nord')({ theme: 'dark', accent: '#30A46C' })).toEqual({ theme: 'nord' });
});
