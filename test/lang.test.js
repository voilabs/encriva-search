import { test, expect } from 'bun:test';
import { inLang, langName, langOf, pickSources } from '../src/lang.js';

const r = (url, title, content = '') => ({ url, title, content });
test('language of a result: words first, then address', () => {
    expect(
        inLang(
            r(
                'https://www.oracle.com/tr/linux/',
                'Linux Nedir?',
                'Oracle Linux, bulut için temel bir işletim sistemidir',
            ),
            'tr-TR',
        ),
    ).toBe(true);
    expect(inLang(r('https://tr.wikipedia.org/wiki/Docker', 'Docker'), 'tr-TR')).toBe(true);
    expect(
        inLang(
            r('https://example.com/tr/app', 'Kali', 'The app allows one to install and run it on Windows'),
            'tr-TR',
        ),
    ).toBe(false);
    expect(
        inLang(
            r(
                'https://docs.docker.com/compose/',
                'Docker Compose overview',
                'Compose is a tool for defining and running apps',
            ),
            'tr-TR',
        ),
    ).toBe(false);
    expect(inLang(r('https://example.org/', 'x'), 'tr-TR')).toBe(false);
    expect(langOf('これは検索エンジンです')).toBe('ja');
    expect(langOf('Das ist ein Werkzeug für die Entwicklung und mehr')).toBe('de');
    expect(langOf('Это поисковая система для всех и не только')).toBe('ru');
});
test('sources in the language come first, the best others stay', () => {
    const en = Array.from({ length: 10 }, (_, i) =>
        r(`https://e${i}.com/`, 'What is the thing', 'how to use it'),
    );
    const tr = Array.from({ length: 10 }, (_, i) => r(`https://t${i}.com/`, 'Bu nedir', 've nasıl olur'));
    const got = pickSources([...en, ...tr], 'tr-TR').map((x) => x.url);
    expect(got).toHaveLength(8);
    expect(got.filter((u) => u.includes('//t'))).toHaveLength(6);
    expect(got.at(-1)).toBe('https://e1.com/');
    expect(pickSources([...en, tr[0]], 'tr-TR').map((x) => x.url)[0]).toBe('https://t0.com/');
    expect(pickSources(en, undefined)).toEqual(en.slice(0, 8));
    expect(langName('tr-TR')).toBe('Turkish');
});
