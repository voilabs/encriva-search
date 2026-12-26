import { test, expect } from 'bun:test';
import { readdirSync } from 'node:fs';
import { browserDefaults, LANGS, LOCALES } from '../src/locales.ts';
import { loadSettings } from '../src/config.ts';
import { UI_CODES, uiParam } from '../src/routes/web.ts';

test('the server knows the same interface languages as the web app', () => {
    const dictionaries = readdirSync(new URL('../web/src/i18n/', import.meta.url)).map((name) =>
        name.replace('.json', ''),
    );
    expect([...UI_CODES].sort()).toEqual(['tr', ...dictionaries].sort());
    for (const code of UI_CODES) expect(LANGS.some(([id]) => id === LOCALES[code])).toBe(true);
});

test('?uil= takes a language code or a locale', () => {
    expect(uiParam('tr-TR')).toBe('tr');
    expect(uiParam('EN')).toBe('en');
    expect(uiParam('de_DE')).toBe('de');
    expect(uiParam(' zh-CN ')).toBe('zh');
    expect(uiParam('xx')).toBe(null);
    expect(uiParam('')).toBe(null);
    expect(uiParam(null)).toBe(null);
    expect(uiParam('"><script>')).toBe(null);
});

test('regional browser preferences and operator locales are normalized', () => {
    expect(browserDefaults(['de_AT', 'en-US'])).toEqual({ ui: 'de', lang: 'de-AT' });
    expect(browserDefaults(['zh-Hant-TW'])).toEqual({ ui: 'zh', lang: 'zh-TW' });
    expect(browserDefaults(['de-AT', 'fr-CA'], 'fr')).toEqual({ ui: 'fr', lang: 'fr-CA' });
    expect(browserDefaults(['zz', 'de-broken'])).toEqual({ ui: 'en', lang: 'en-US' });
    expect(loadSettings({ ENC_UI: 'FR_ca', ENC_LANG: 'EN_gb' }).defaults).toMatchObject({
        ui: 'fr',
        lang: 'en-GB',
    });
    expect(loadSettings({ ENC_UI: 'fr-', ENC_LANG: 'invalid' }).defaults).not.toHaveProperty('ui');
});
