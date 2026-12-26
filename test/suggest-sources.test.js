import { test, expect } from 'bun:test';
import { readFileSync } from 'node:fs';
import { SOURCES, fromSource } from '../src/suggest-sources.js';

// The settings list (web/src/lib/settings.ts) offers exactly the services the server knows.
test('settings offer the same autocomplete services as the server', () => {
    const ts = readFileSync(new URL('../web/src/lib/settings.ts', import.meta.url), 'utf8');
    const list = ts.slice(ts.indexOf('SUGGEST_FROM'), ts.indexOf('];', ts.indexOf('SUGGEST_FROM')));
    const ids = [...list.matchAll(/\["([a-z0-9]+)", "/g)].map((m) => m[1]);
    expect(ids.sort()).toEqual(Object.keys(SOURCES).sort());
});

test('a service answer becomes clean, distinct rows', async () => {
    const fake = async (url) => ({
        status: 200,
        text: url.includes('duckduckgo') ? '["ga",["Galatasaray","galatasaray","ga<b>la</b>"]]' : '{}',
    });
    const v = await fromSource('duckduckgo', 'ga', 'tr-TR', fake, 1000);
    expect(v).toEqual([{ q: 'Galatasaray' }, { q: 'gala' }]);
    expect(SOURCES.duckduckgo.url('a b', 'tr-TR')).toContain('kl=tr-tr');
    await expect(fromSource('nope', 'ga', 'tr-TR', fake, 1000)).rejects.toThrow();
});
