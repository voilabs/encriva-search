import { expect, test } from 'bun:test';
import { applyEdits, resolveBang } from '../web/src/lib/bangs.ts';
import { makeTheme, setThemeVar } from '../web/src/lib/themes.ts';

const edit = (p) => ({ id: 'g', was: ['g', 'google'], names: ['g', 'google'], target: '', off: false, ...p });

test('a renamed bang works under its new name only', () => {
    const e = [edit({ names: ['goo'] })];
    expect(resolveBang('cat !goo', [], e)).toEqual({ q: 'cat !g', bangs: true, name: 'goo' });
    expect(resolveBang('cat !g', [], e)).toEqual({ q: 'cat !g', bangs: false });
    expect(resolveBang('cat !w', [], e)).toEqual({ q: 'cat !w', bangs: true });
});

test('a bang can be switched off or sent somewhere else', () => {
    expect(resolveBang('!g cat', [], [edit({ off: true })]).bangs).toBe(false);
    expect(resolveBang('!g a b', [], [edit({ target: 'https://x.org/?q=%s' })]).url).toBe(
        'https://x.org/?q=a%20b',
    );
    expect(resolveBang('!g', [], [edit({ target: 'https://x.org/?q=%s' })]).url).toBeUndefined();
});

test('own bangs win, may chain, and never loop', () => {
    const own = [
        { bang: 'a', target: '!b' },
        { bang: 'b', target: '!a' },
        { bang: 'c', target: '!d' },
        { bang: 'd', target: 'https://d.org/%s' },
    ];
    expect(resolveBang('!c x', own, []).url).toBe('https://d.org/x');
    expect(resolveBang('!a x', own, []).q).toBe('x !a');
});

test('suggestions follow the changes', () => {
    const all = [
        { bang: 'g', label: 'Google' },
        { bang: 'google', label: 'Google' },
        { bang: 'w', label: 'W' },
    ];
    expect(applyEdits(all, [edit({ names: ['goo'] })]).map((b) => b.bang)).toEqual(['goo', 'w']);
    expect(applyEdits(all, [edit({ off: true })]).map((b) => b.bang)).toEqual(['w']);
});

test('the own theme: colours, light or dark, and edits from the picker', () => {
    const css =
        '/* --background: #000000; */\n[data-theme="custom"] {\n  --background: #ffffff;\n  --muted-foreground: #555555;\n}\nmain { gap: 2rem }';
    const t = makeTheme(css);
    expect(t.vars).toEqual({ background: '#ffffff', 'muted-foreground': '#555555' });
    expect(t.dark).toBe(false);
    expect(makeTheme(setThemeVar('a { }', 'link', '#123456')).vars.link).toBe('#123456');
    expect(makeTheme('x{--background: url(https://evil.test/a)}').vars).toEqual({});
});
