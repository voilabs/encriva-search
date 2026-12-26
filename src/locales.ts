// Shared by the HTTP server, Astro prerendering and the browser.
export const UI_LANGS: [string, string][] = [
    ['tr', 'Türkçe'],
    ['en', 'English'],
    ['de', 'Deutsch'],
    ['fr', 'Français'],
    ['es', 'Español'],
    ['pt', 'Português'],
    ['it', 'Italiano'],
    ['nl', 'Nederlands'],
    ['pl', 'Polski'],
    ['ru', 'Русский'],
    ['uk', 'Українська'],
    ['az', 'Azərbaycanca'],
    ['ja', '日本語'],
    ['ko', '한국어'],
    ['zh', '中文（简体）'],
];
/** The interface language codes (tr, en, de…). */
export const UI_CODES = UI_LANGS.map(([c]) => c);
export const LOCALES: Record<string, string> = {
    tr: 'tr-TR',
    en: 'en-US',
    de: 'de-DE',
    fr: 'fr-FR',
    es: 'es-ES',
    pt: 'pt-BR',
    it: 'it-IT',
    nl: 'nl-NL',
    pl: 'pl-PL',
    ru: 'ru-RU',
    uk: 'uk-UA',
    az: 'az-AZ',
    ja: 'ja-JP',
    ko: 'ko-KR',
    zh: 'zh-CN',
};

export const LANGS: [string, string][] = [
    ['tr-TR', 'Türkçe (Türkiye)'],
    ['en-US', 'English (US)'],
    ['en-GB', 'English (UK)'],
    ['en-AU', 'English (Australia)'],
    ['en-IN', 'English (India)'],
    ['de-DE', 'Deutsch (Deutschland)'],
    ['de-AT', 'Deutsch (Österreich)'],
    ['de-CH', 'Deutsch (Schweiz)'],
    ['fr-FR', 'Français (France)'],
    ['fr-CA', 'Français (Canada)'],
    ['fr-CH', 'Français (Suisse)'],
    ['es-ES', 'Español (España)'],
    ['es-MX', 'Español (México)'],
    ['es-AR', 'Español (Argentina)'],
    ['pt-BR', 'Português (Brasil)'],
    ['pt-PT', 'Português (Portugal)'],
    ['it-IT', 'Italiano'],
    ['it-CH', 'Italiano (Svizzera)'],
    ['nl-NL', 'Nederlands'],
    ['nl-BE', 'Nederlands (België)'],
    ['pl-PL', 'Polski'],
    ['cs-CZ', 'Čeština'],
    ['sk-SK', 'Slovenčina'],
    ['hu-HU', 'Magyar'],
    ['ro-RO', 'Română'],
    ['bg-BG', 'Български'],
    ['el-GR', 'Ελληνικά'],
    ['sv-SE', 'Svenska'],
    ['da-DK', 'Dansk'],
    ['nb-NO', 'Norsk bokmål'],
    ['fi-FI', 'Suomi'],
    ['et-EE', 'Eesti'],
    ['lv-LV', 'Latviešu'],
    ['lt-LT', 'Lietuvių'],
    ['hr-HR', 'Hrvatski'],
    ['sr-RS', 'Српски'],
    ['sl-SI', 'Slovenščina'],
    ['uk-UA', 'Українська'],
    ['ru-RU', 'Русский'],
    ['az-AZ', 'Azərbaycanca'],
    ['kk-KZ', 'Қазақша'],
    ['ka-GE', 'ქართული'],
    ['ar-SA', 'العربية (السعودية)'],
    ['ar-EG', 'العربية (مصر)'],
    ['he-IL', 'עברית'],
    ['fa-IR', 'فارسی'],
    ['ur-PK', 'اردو'],
    ['hi-IN', 'हिन्दी'],
    ['bn-BD', 'বাংলা'],
    ['id-ID', 'Bahasa Indonesia'],
    ['ms-MY', 'Bahasa Melayu'],
    ['vi-VN', 'Tiếng Việt'],
    ['th-TH', 'ไทย'],
    ['ja-JP', '日本語'],
    ['ko-KR', '한국어'],
    ['zh-CN', '中文 (简体)'],
    ['zh-TW', '中文 (繁體)'],
];

/** Accept a language, optional script and region, including links using underscores. */
export function localeParts(raw: unknown) {
    if (typeof raw !== 'string') return null;
    const match = /^([a-z]{2})(?:[-_]([a-z]{4}))?(?:[-_]([a-z]{2}|[0-9]{3}))?$/i.exec(raw.trim());
    if (!match) return null;
    return {
        language: match[1]!.toLowerCase(),
        script: match[2]?.toLowerCase(),
        region: match[3]?.toUpperCase(),
    };
}

export function pickUiLang(raw: unknown) {
    const code = localeParts(raw)?.language;
    return code && UI_CODES.includes(code) ? code : null;
}

export function resultLocale(raw: unknown) {
    const tag = localeParts(raw);
    if (!tag) return null;
    const region = tag.region ?? (tag.language === 'zh' && tag.script === 'hant' ? 'TW' : undefined);
    return (
        LANGS.find(([id]) =>
            region ? id === tag.language + '-' + region : id.startsWith(tag.language + '-'),
        )?.[0] ?? null
    );
}

export function browserDefaults(tags: readonly string[], detected?: string | null) {
    const ui = pickUiLang(detected) ?? tags.map(pickUiLang).find(Boolean) ?? 'en';
    const region = tags
        .filter((tag) => pickUiLang(tag) === ui && (localeParts(tag)?.region || localeParts(tag)?.script))
        .map(resultLocale)
        .find(Boolean);
    return { ui, lang: region ?? LOCALES[ui]! };
}
