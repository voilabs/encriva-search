// Settings the operator gives through the environment (.env / docker-compose).
//   ENC_<SETTING>=value        the default: it holds until a user picks something else
//   ENC_DISABLED_SETTINGS=a,b  users cannot change these (or `all`): everybody gets the default
// A disabled setting that changes what leaves the server (Tor, language, safe search, bangs,
// engines) is also enforced by the server; the web app shows it as locked.
//   ENC_THEME=dark                     dark for new users, anyone may switch
//   ENC_THEME=dark + disabled theme    dark for everybody
//   ENC_CUSTOM_ENGINES=false           takes a feature away, same as naming it in the list
import { pickUiLang, resultLocale } from './locales.js';
import { TOR_MODE, TOR_PROXY } from './http.js';
import { SPY, MODES } from './spymodes.js';
import { say, warn } from './term.js';

// Setting keys the web app knows (web/src/lib/settings.ts), env name = ENC_ + SNAKE_CASE.
export const KEYS = [
    'lang',
    'autocomplete',
    'suggestFrom',
    'trends',
    'newTab',
    'instant',
    'blocked',
    'boosted',
    'lowered',
    'diversity',
    'cleanLinks',
    'markVisited',
    'theme',
    'layout',
    'density',
    'motion',
    'disabled',
    'infoPanel',
    'sitelinks',
    'favicons',
    'related',
    'webNews',
    'webSocial',
    'enginePanel',
    'torOnly',
    'devLog',
    'bangs',
    'customBangs',
    'customEngines',
    'customCats',
    'gcse',
    'radius',
    'accent',
    'scale',
    'ui',
    'safe',
    'noHistory',
    'spyView',
    'archiveLink',
    'smallWeb',
    'discussions',
    'media',
    'mapView',
    'placeOff',
    'slopFilter',
    'paywall',
    'keepHistory',
    'keepChats',
];
const LISTS = new Set(['blocked', 'boosted', 'lowered', 'disabled', 'placeOff']);
// These are lists in the app but only an on/off switch makes sense from the environment.
const SWITCHES = new Set(['customBangs', 'customEngines', 'customCats', 'gcse']);
// Numbers, with their range: here 0 and 1 are values, not off and on.
const NUMBERS: Record<string, [number, number]> = { safe: [0, 2] };
export const snake = (k: string) =>
    k === 'disabled' ? 'ENC_DISABLED_ENGINES' : 'ENC_' + k.replace(/[A-Z]/g, (c) => '_' + c).toUpperCase();
// What the server itself does when a disabled setting has no value here (the app has the full list).
export type SettingValue = string | number | boolean | string[] | null;
const BUILTIN: Record<string, SettingValue> = {
    lang: 'tr-TR',
    safe: 1,
    torOnly: false,
    bangs: true,
    autocomplete: true,
    trends: true,
    instant: true,
    disabled: [],
};

function parse(key: string, raw: string): SettingValue | undefined {
    const v = raw.trim();
    if (key === 'ui') return pickUiLang(v) ?? undefined;
    if (key === 'lang') return resultLocale(v) ?? undefined;
    if (LISTS.has(key))
        return v
            .split(',')
            .map((x) => x.trim())
            .filter(Boolean);
    const range = NUMBERS[key];
    if (range) {
        const n = Number(v),
            [a, b] = range;
        return Number.isInteger(n) && n >= a && n <= b ? n : undefined;
    }
    if (/^(true|on|yes|1)$/i.test(v)) return true;
    if (/^(false|off|no|0)$/i.test(v)) return false;
    if (/^-?\d+(\.\d+)?$/.test(v)) return Number(v);
    return v;
}

/** The setting a name in ENC_DISABLED_SETTINGS stands for: newTab, new_tab and ENC_NEW_TAB are the same. */
const flat = (x: string) => x.toLowerCase().replace(/^ose_/, '').replace(/[_-]/g, '');
const NAMES = new Map<string, string>(
    [...KEYS, 'spyMode'].flatMap(
        (k) =>
            [
                [flat(k), k],
                [flat(snake(k)), k],
            ] as const,
    ),
);
NAMES.delete('disabled');
NAMES.set('engines', 'disabled'); // the list of switched off engines

/**
 * { defaults, locks, names }: what a setting starts as, the ones users cannot change with their
 * value (null: the app's own default), and the variable behind each lock.
 */
export type Settings = {
    defaults: Record<string, SettingValue>;
    locks: Record<string, SettingValue>;
    names: Record<string, string>;
};
export function loadSettings(
    env: Record<string, string | undefined> = process.env,
    spy: typeof SPY = SPY,
): Settings {
    const defaults: Settings['defaults'] = {},
        locks: Settings['locks'] = {},
        names: Settings['names'] = {};
    for (const k of KEYS) {
        const raw = env[snake(k)];
        if (raw == null || raw === '') continue;
        const v = parse(k, raw);
        if (v === undefined) continue; // not a valid value: the built-in default stays
        if (!SWITCHES.has(k)) defaults[k] = v;
        else if (v === false) {
            locks[k] = false;
            names[k] = snake(k);
        }
    }
    if (spy.pinned) defaults.spyMode = spy.pinned;

    const list = String(env.ENC_DISABLED_SETTINGS ?? '')
        .split(',')
        .map((x) => x.trim())
        .filter(Boolean);
    for (const name of list) {
        const all = name.toLowerCase() === 'all',
            k = NAMES.get(flat(name));
        if (!all && !k) {
            warn(
                say(
                    `ENC_DISABLED_SETTINGS: "${name}" adında bir ayar yok`,
                    `ENC_DISABLED_SETTINGS: there is no setting called "${name}"`,
                ),
            );
            continue;
        }
        for (const x of all ? [...KEYS, 'spyMode'] : [k!]) {
            locks[x] = SWITCHES.has(x) ? false : (defaults[x] ?? BUILTIN[x] ?? null);
            names[x] = 'ENC_DISABLED_SETTINGS';
        }
    }

    // Not a matter of taste: these follow from what the server can or may do at all.
    if (TOR_PROXY && TOR_MODE === 'always') {
        locks.torOnly = true;
        names.torOnly = 'TOR_MODE';
    }
    const on = MODES.filter((m) => spy[m]);
    if (!spy.any) {
        locks.spyView = false;
        names.spyView = 'ENC_SPY_PRIVATE, ENC_SPY_READER, ENC_SPY_LIVE';
    } else if (!spy.direct) {
        locks.spyView = true;
        names.spyView = 'ENC_SPY_DIRECT';
    }
    if (on.length === 1) {
        locks.spyMode = on[0];
        names.spyMode = 'ENC_SPY_' + MODES.filter((m) => !spy[m])[0]!.toUpperCase();
    } else if ('spyMode' in locks) locks.spyMode = spy.pick('private') && (spy.pinned ?? spy.pick('private'));
    return { defaults, locks, names };
}

const own = loadSettings();
export const LOCKS = own.locks,
    DEFAULTS = own.defaults;
/** What the web app reads at start. */
export const publicConfig = () => ({
    ...own,
    spy: { private: SPY.private, reader: SPY.reader, live: SPY.live, direct: SPY.direct },
});
