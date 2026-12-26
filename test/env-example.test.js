import { test, expect } from 'bun:test';
import { readFileSync, readdirSync } from 'node:fs';
import { KEYS, snake } from '../src/config.js';

// .env.example promises to list every variable: a new one in the code must be added there.
test('.env.example lists every variable, once', () => {
    const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
    const listed = [...read('.env.example').matchAll(/^# ([A-Z][A-Z0-9_]*)=/gm)].map((m) => m[1]);
    const src = (dir) =>
        readdirSync(new URL('../' + dir, import.meta.url))
            .filter((f) => /\.(js|ts)$/.test(f))
            .map((f) => dir + '/' + f);
    const code = [
        ...src('src'),
        ...src('src/engines'),
        ...src('src/engines/own'),
        ...src('src/routes'),
        ...src('src/lib'),
        'render/controller.js',
        'web/astro.config.mjs',
    ]
        .map(read)
        .join('\n');
    const used = new Set([
        ...[...code.matchAll(/\benv\.([A-Z][A-Z0-9_]*)/g)].map((m) => m[1]),
        ...[...read('docker-compose.yml').matchAll(/\$\{([A-Z0-9_]+)/g)].map((m) => m[1]),
        ...KEYS.map(snake),
    ]);
    expect([...used].filter((v) => !listed.includes(v))).toEqual([]);
    expect(listed.filter((v) => !used.has(v))).toEqual([]);
    // Compose would take a comment after an empty value as the value itself.
    expect(read('.env.example')).not.toMatch(/^# [A-Z][A-Z0-9_]*=[ \t]+#/m);
    // Notes use ##, so uncommenting everything still leaves a valid file.
    expect(
        read('.env.example')
            .split(/\r?\n/)
            .filter((l) => l && !l.startsWith('##') && !/^# [A-Z][A-Z0-9_]*=/.test(l)),
    ).toEqual([]);
    expect(listed.length).toBe(new Set(listed).size);
});
