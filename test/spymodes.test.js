import { test, expect } from 'bun:test';
import { loadSpy, modePath } from '../src/spymodes.js';
import { KEYS, loadSettings } from '../src/config.js';

const spyLocks = (spy) => loadSettings({}, spy);
const R = { RENDER_URL: 'ws://render:9300' };
test('spyview modes: all on by default, live needs a renderer', () => {
    const s = loadSpy(R);
    expect([s.private, s.reader, s.live, s.sound, s.direct, s.maxMin]).toEqual([
        true,
        true,
        true,
        true,
        true,
        20,
    ]);
    expect(loadSpy({}).live).toBe(false);
    expect(spyLocks(s).locks).toEqual({});
});
test('spyview modes: a disabled mode falls back to an allowed one', () => {
    const s = loadSpy({ ...R, ENC_SPY_PRIVATE: 'false', ENC_SPY_READER: 'off' });
    expect(s.pick('private')).toBe('live');
    expect(spyLocks(s).locks).toEqual({ spyMode: 'live' });
    expect(loadSpy({ ...R, ENC_SPY_PRIVATE: 'false', ENC_SPY_MODE: 'reader' }).pick('private')).toBe(
        'reader',
    );
    expect(loadSpy({ ...R, ENC_SPY_LIVE: '0', ENC_SPY_MODE: 'live' }).pinned).toBe(null);
});
test('spyview modes: direct off forces private view, all off forces direct', () => {
    expect(spyLocks(loadSpy({ ...R, ENC_SPY_DIRECT: 'false' })).locks).toEqual({ spyView: true });
    const none = loadSpy({
        ...R,
        ENC_SPY_PRIVATE: 'false',
        ENC_SPY_READER: 'false',
        ENC_SPY_LIVE: 'false',
        ENC_SPY_DIRECT: 'false',
    });
    expect([none.pick('live'), none.direct, spyLocks(none).locks.spyView]).toEqual([null, true, false]);
});
test('spyview paths and pins', () => {
    expect(modePath('t', 'en', 'reader')).toBe('/spyview/t?l=en&r=1');
    expect(modePath('t', 'tr', 'live')).toBe('/spyview/live/t');
});
const load = (env) => loadSettings(env, loadSpy({ ...R, ...env }));
test('a value is only a default', () => {
    const c = load({
        ENC_THEME: 'dark',
        ENC_TOR_ONLY: 'true',
        ENC_SPY_MODE: 'live',
        ENC_DISABLED_ENGINES: 'google, bing',
    });
    expect(c.defaults).toEqual({
        theme: 'dark',
        torOnly: true,
        spyMode: 'live',
        disabled: ['google', 'bing'],
    });
    expect(c.locks).toEqual({});
});
test('ENC_DISABLED_SETTINGS locks a setting at its default', () => {
    const c = load({
        ENC_THEME: 'dark',
        ENC_DISABLED_SETTINGS: 'theme, ENC_LANG,newTab,tor_only,engines,custom_engines,spy_mode,nope',
    });
    expect(c.locks).toEqual({
        theme: 'dark',
        lang: 'tr-TR',
        newTab: null,
        torOnly: false,
        disabled: [],
        customEngines: false,
        spyMode: 'private',
    });
    expect(c.names.theme).toBe('ENC_DISABLED_SETTINGS');
    expect(Object.keys(load({ ENC_DISABLED_SETTINGS: 'all' }).locks).length).toBe(KEYS.length + 1);
});
test('false on a feature switch takes it away, true changes nothing', () => {
    expect(load({ ENC_CUSTOM_BANGS: 'false', ENC_GCSE: 'true' }).locks).toEqual({ customBangs: false });
});
test('numbers stay numbers', () => {
    expect(load({ ENC_SAFE: '1', ENC_BANGS: '1' }).defaults).toEqual({ safe: 1, bangs: true });
    expect('safe' in load({ ENC_SAFE: 'strict' }).defaults).toBe(false);
});
