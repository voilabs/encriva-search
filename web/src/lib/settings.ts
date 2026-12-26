import { isTheme, type ThemeId } from "@/lib/themes";
import { makeTheme, NO_THEME, type CustomTheme } from "@/lib/themes";
import { validBang, validEdit, type BangEdit, type CustomBang } from "@/lib/bangs";
import { aiUse, GCSE, isSealed, seal } from "@/lib/secret";
import { isLayout, type Layout } from "@/lib/layout";
import { cleanShortcuts, type Shortcuts } from "@/lib/shortcuts";
export { validBang, type CustomBang };
// Preferences are local. Only the UI code is mirrored to a first-party language cookie.
import { useEffect, useState, useMemo, useRef } from "react";
import { LANGS, browserDefaults, resultLocale } from "../../../src/locales";
import { T, setUiLang, pickUiLang, uiLang } from "@/lib/i18n";

export interface Settings {
    ui: string; // interface language (tr, en, de…), see lib/i18n
    lang: string; // e.g. tr-TR: sent with each search, used for engine language/region
    trends: boolean; // popular searches of the country under the empty search box, fetched by our server
    autocomplete: boolean; // suggestions are proxied through our server, never sent from the browser
    newTab: boolean; // open results in a new tab
    instant: boolean; // instant answers (calculator, units, time, currency)
    safe: 0 | 1 | 2; // safe search passed to the engines: off, moderate, strict
    noHistory: boolean;
    spyMode: SpyMode; // how a result opens while spyView is on
    spyView: boolean; // open results in /spyview: through Tor, no scripts, the site never sees the user    // keep the query out of the address bar, tab title and browser history
    blocked: string[]; // hosts hidden from results (applied in the browser only)
    boosted: string[]; // hosts moved to the top (applied in the browser only)
    lowered: string[]; // hosts moved below ordinary results (applied in the browser only)
    diversity: boolean; // at most 2 results per site, the rest collapsed
    cleanLinks: boolean; // strip tracking parameters (utm_*, fbclid, gclid…) from result links
    markVisited: boolean; // remember results opened from here (this browser only) and dim them
    theme: ThemeId;
    suggestFrom: string; // autocomplete service, "" = Bing then DuckDuckGo (src/suggest-sources.ts)
    layout: Layout; // look of the home and results pages, see lib/layout
    density: "comfortable" | "compact";
    motion: "system" | "reduced";
    disabled: string[]; // engine ids switched off (sent as "exclude" with each search)
    infoPanel: boolean; // Wikipedia knowledge panel beside results
    sitelinks: boolean; // site navigation under a homepage result
    favicons: boolean; // site icons via our /favicon proxy
    related: boolean; // related searches under the results
    webNews: boolean; // news strip on the web tab
    webSocial: boolean; // social videos strip on the web tab
    enginePanel: boolean; // engine status box beside results
    torOnly: boolean; // every engine request goes through Tor (no direct fallback)
    devLog: boolean; // terminal-style search log on the results page
    bangs: boolean; // "!g kedi" style shortcuts
    customBangs: CustomBang[]; // user-made bangs, local only
    bangEdits: BangEdit[]; // changes to the ready-made bangs
    shortcuts: Shortcuts; // changed keyboard shortcuts
    customTheme: CustomTheme; // the user's own theme, used when theme is "custom"
    customEngines: CustomEngine[]; // user-made engines, sent with each search, never stored on the server
    customCats: CustomCat[]; // user-made tabs
    gcse: { cx: string; key: string }; // built-in Google CSE engine, local only
    radius: "sharp" | "medium" | "soft" | "pill";
    accent: string; // #rrggbb
    frontends: Record<Frontend, string>; // privacy front-end base URLs ("" = off): youtube.com → Invidious/Piped…
    archiveLink: boolean; // Wayback / archive.today link on each result
    blockRules: string[]; // imported uBlacklist rules (*://*.site.com/*, /regex/), applied in the browser only
    smallWeb: boolean; // favour personal / independent sites, push big platforms down
    lenses: Lens[]; // saved search presets (sites, excluded sites, file type, time, language)
    discussions: boolean; // forum / discussion results in their own block
    media: boolean; // inline player for video / audio results (loads only after a click)
    mapView: boolean;
    placeOff: string[]; // place detail sources turned off (src/placeinfo.ts: osm, wikidata, wikipedia, commons, foursquare)
    slopFilter: boolean; // push known AI content farms and ad-heavy SEO sites down
    paywall: boolean; // badge on known paywalled sites
    keepChats: boolean; // conversations of the AI mode, this browser only
    keepHistory: boolean; // recent searches, this browser only      // map on the maps tab, tiles through our server
    // auto: write without a click, deep: read pages and search further; both on unless false
    ai: { on: boolean; endpoint: string; model: string; key: string; auto?: boolean; deep?: boolean }; // optional summary via the user's own OpenAI-compatible endpoint (e.g. local Ollama)
    scale: "s" | "m" | "l";
}
export type SiteList = "blocked" | "boosted" | "lowered";
export const FRONTENDS = ["youtube", "reddit", "medium", "fandom", "twitter", "imdb"] as const;
export type Frontend = (typeof FRONTENDS)[number];
export interface Lens {
    id: string;
    name: string;
    sites: string[];
    exclude: string[];
    filetype: string;
    time: string;
    lang: string;
}

/** Autocomplete services, the same ids as SOURCES in src/suggest-sources.ts. */
export const SUGGEST_FROM: [string, string][] = [
    ["bing", "Bing"],
    ["brave", "Brave"],
    ["duckduckgo", "DuckDuckGo"],
    ["google", "Google"],
    ["kagi", "Kagi"],
    ["mwmbl", "Mwmbl"],
    ["wikipedia", "Wikipedia"],
    ["yandex", "Yandex"],
    ["naver", "Naver"],
    ["baidu", "Baidu"],
    ["360search", "360 Search"],
    ["seznam", "Seznam"],
];
export const DEFAULTS: Settings = {
    ui: "tr",
    lang: "tr-TR",
    autocomplete: true,
    suggestFrom: "",
    trends: true,
    newTab: false,
    instant: true,
    safe: 1,
    noHistory: false,
    keepChats: true,
    spyView: true,
    spyMode: "private",
    blocked: [],
    boosted: [],
    lowered: [],
    diversity: true,
    cleanLinks: true,
    markVisited: false,
    theme: "system",
    layout: "classic",
    density: "comfortable",
    motion: "system",
    disabled: [],
    infoPanel: true,
    sitelinks: true,
    favicons: true,
    related: true,
    webNews: true,
    webSocial: true,
    enginePanel: true,
    torOnly: false,
    devLog: false,
    bangs: true,
    customBangs: [],
    bangEdits: [],
    shortcuts: {},
    customTheme: NO_THEME,
    customEngines: [],
    customCats: [],
    gcse: { cx: "", key: "" },
    radius: "pill",
    accent: "#12A594",
    scale: "m",
    frontends: { youtube: "", reddit: "", medium: "", fandom: "", twitter: "", imdb: "" },
    archiveLink: true,
    blockRules: [],
    smallWeb: false,
    lenses: [],
    discussions: true,
    media: true,
    mapView: true,
    placeOff: [],
    slopFilter: true,
    paywall: true,
    keepHistory: false,
    ai: { on: false, endpoint: "", model: "", key: "" },
};

/** host matches an entry exactly or as a subdomain (m.example.com matches example.com). */
export const hostMatches = (host: string, list: string[]) => {
    const h = host.replace(/^www\./, "");
    return list.some((d) => h === d || h.endsWith("." + d));
};
const KEY = "encriva.settings.v1";

export { LANGS };

// What the operator set in .env (ENC_* variables), from /api/config. `base` values are defaults: they
// hold until the user picks something else. `locks` (ENC_DISABLED_SETTINGS) cannot be changed here.
export type SpyMode = "private" | "reader" | "live";
/** SpyView modes the server allows, and whether links straight to a site may be shown. */
export type SpyCfg = Record<SpyMode | "direct", boolean>;
let spyCfg: SpyCfg = { private: true, reader: true, live: true, direct: true };
export const getSpy = () => spyCfg;
let base: Partial<Settings> = {};
// UI links only choose the interface. Search defaults follow the browser's region independently.
const auto =
    typeof document === "undefined"
        ? {}
        : browserDefaults(
              navigator.languages?.length ? navigator.languages : [navigator.language],
              document.documentElement.dataset.uiAuto,
          );
export const getDefaults = (): Settings => ({ ...DEFAULTS, ...auto, ...base });
let locks: Partial<Settings> = {};
// A lock on one of these takes the feature away, whatever the user had in it.
const EMPTY: Partial<Settings> = {
    customEngines: [],
    customCats: [],
    customBangs: [],
    bangEdits: [],
    gcse: { cx: "", key: "" },
};
let configSeen = false; // /api/config answered, so the defaults and locks are known
let lockNames: Partial<Record<keyof Settings, string>> = {};
export const lockName = (k: keyof Settings) => lockNames[k];
const takeConfig = (c: any) => {
    base = sanitize(c.defaults) ?? {};
    const fixed: Record<string, unknown> = c.locks ?? {},
        good: any = { ...getDefaults(), ...sanitize(fixed) };
    locks = Object.fromEntries(
        Object.keys(fixed)
            .filter((k) => k in DEFAULTS)
            .map((k) => [k, (EMPTY as any)[k] ?? good[k]]),
    );
    if ("customBangs" in locks) locks.bangEdits = [];
    configSeen = true;
    lockNames = c.names ?? {};
    if (c.spy) spyCfg = c.spy;
};
// The server puts the config in the page (#enc-config): no request to wait for before the first search.
// A page without it (an old build, a dev server) still asks /api/config.
const inlineConfig = (() => {
    try {
        const t = typeof document !== "undefined" && document.getElementById("enc-config")?.textContent;
        return t ? JSON.parse(t) : null;
    } catch {
        return null;
    }
})();
const configReady: Promise<void> = inlineConfig
    ? Promise.resolve().then(() => takeConfig(inlineConfig))
    : typeof fetch === "undefined"
      ? Promise.resolve()
      : fetch("/api/config")
            .then((r) => r.json())
            .then(takeConfig)
            .catch(() => {});
/** True when the operator disabled this setting: the user cannot change it. */
export const isLocked = (k: keyof Settings) => k in locks;

/** Only what the user changed is stored, so a default the operator sets later still reaches everybody
 *  else, and a lock that is lifted gives the user's own choice back. */
/** "default" was the name of the medium corners while they were the default; it means today's default. */
const corners = (r: unknown) => (r === "default" ? DEFAULTS.radius : r) as Settings["radius"];
type Own = Partial<Settings>;
const save = (own: Own) => {
    try {
        localStorage.setItem(KEY, JSON.stringify({ ...own, sparse: true }));
    } catch {}
};
function loadOwn(): Own {
    try {
        const { sparse, ...s } = JSON.parse(localStorage.getItem(KEY) || "{}");
        if (!isLayout(s.layout)) delete s.layout; // a look that no longer exists: back to the default
        if (s.ui !== undefined) {
            const ui = pickUiLang(s.ui);
            if (ui) s.ui = ui;
            else delete s.ui;
        }
        if (s.lang !== undefined) {
            const lang = resultLocale(s.lang);
            if (lang) s.lang = lang;
            else delete s.lang;
        }
        if (sparse) return s;
        // Older versions stored every setting with each change: what equals the default was not a choice.
        for (const k of Object.keys(s))
            if (JSON.stringify(s[k]) === JSON.stringify((DEFAULTS as any)[k])) delete s[k];
        if (s.radius === "default") delete s.radius;
        if (Object.keys(s).length) save(s);
        return s;
    } catch {
        return {};
    }
}
// Settings in the query string (/?spyView=0&trends=off&safe=2) are saved as the user's own choice,
// then taken out of the address; every other parameter stays. Only simple values (on/off switches
// and fixed choices) are read, through the same checks as a link.
const SIMPLE = new Set([
    "autocomplete",
    "trends",
    "newTab",
    "instant",
    "diversity",
    "cleanLinks",
    "markVisited",
    "infoPanel",
    "sitelinks",
    "favicons",
    "related",
    "webNews",
    "webSocial",
    "enginePanel",
    "torOnly",
    "devLog",
    "bangs",
    "noHistory",
    "spyView",
    "archiveLink",
    "smallWeb",
    "discussions",
    "media",
    "mapView",
    "slopFilter",
    "paywall",
    "keepHistory",
    "keepChats",
    "safe",
    "theme",
    "layout",
    "density",
    "motion",
    "spyMode",
    "radius",
    "scale",
    "suggestFrom",
    "lang",
]);
const flag = (v: string): unknown =>
    /^(1|true|on|yes)$/i.test(v)
        ? true
        : /^(0|false|off|no)$/i.test(v)
          ? false
          : /^\d$/.test(v)
            ? Number(v)
            : v;
// Runs from initialPreferences: sanitize needs the whole module loaded first.
function settingsFromQuery() {
    const url = new URL(location.href),
        raw: Record<string, unknown> = {};
    for (const [k, v] of [...url.searchParams])
        if (SIMPLE.has(k)) {
            raw[k] = flag(v);
            url.searchParams.delete(k);
        }
    if (Object.keys(raw).length) {
        const got = sanitize(raw);
        if (got && Object.keys(got).length) save({ ...loadOwn(), ...got });
        history.replaceState(history.state, "", url.pathname + url.search + url.hash);
    }
}
const full = (own: Own): Settings => ({ ...getDefaults(), ...own, ...locks });
/** A change without the settings that are disabled. */
const allowed = (patch: Own): Own =>
    Object.fromEntries(Object.entries(patch).filter(([k]) => !isLocked(k as keyof Settings)));

// Serialize rapid language changes so an older response cannot overwrite a newer cookie.
let languageWrite = Promise.resolve();
function persistLanguage(ui: string | null) {
    languageWrite = languageWrite
        .then(async () => {
            await fetch("/api/ui-language", {
                method: "POST",
                credentials: "same-origin",
                keepalive: true,
                headers: { "content-type": "application/json" },
                body: JSON.stringify({ ui }),
            });
        })
        .catch(() => {}); // localStorage still works when offline
}

// A cookie round trip confirms support. Respect subsequent deletion or expiry instead of
// recreating it from storage. Older installations and blocked cookies keep a local fallback.
const CONFIRMED = "encriva.ui.confirmed";
function initialPreferences(): Own {
    settingsFromQuery();
    const own = loadOwn();
    const root = document.documentElement;
    const url = new URL(location.href);
    const requested = pickUiLang(url.searchParams.get("uil"));
    if (url.searchParams.has("uil")) {
        url.searchParams.delete("uil");
        history.replaceState(history.state, "", url);
    }
    if (isLocked("ui")) return own;
    const saved = root.hasAttribute("data-ui-cookie") ? pickUiLang(root.dataset.renderUi) : null;
    if (requested || saved) {
        own.ui = (requested ?? saved)!;
        save(own);
        if (saved)
            try {
                localStorage.setItem(CONFIRMED, own.ui);
            } catch {}
    } else if (own.ui) {
        let confirmed = false;
        try {
            confirmed = !!inlineConfig && localStorage.getItem(CONFIRMED) === own.ui;
        } catch {}
        if (confirmed) {
            delete own.ui;
            save(own);
            try {
                localStorage.removeItem(CONFIRMED);
            } catch {}
        } else persistLanguage(own.ui);
    }
    return own;
}

export function useSettings() {
    const lastUi = useRef<string | undefined>(undefined);
    const [own, setOwn] = useState<Own>({});
    const [conf, setConf] = useState(locks); // changes when /api/config is in
    const [ready, setReady] = useState(false);
    const s = useMemo(() => (ready ? full(own) : { ...DEFAULTS, ui: uiLang() }), [own, conf, ready]);
    useEffect(() => {
        // Shared settings arrive in the URL fragment (#s=…), which browsers never send to the server.
        // Nothing from a link is kept unless the user says so: a link could otherwise quietly send their
        // searches elsewhere or turn their privacy settings down.
        const apply = async () => {
            const imported = fromHash(location.hash);
            if (!imported) return false;
            history.replaceState(history.state, "", location.pathname + location.search);
            const own = loadOwn();
            await setUiLang(full(own).ui);
            if (!window.confirm(linkWarning(imported, full(own)))) {
                setOwn(loadOwn());
                return true;
            }
            const next = { ...loadOwn(), ...allowed(imported) };
            save(next);
            setOwn(next);
            queueMicrotask(applyTheme);
            return true;
        };

        // Ready only with the operator's defaults in: a search must not leave before, say, Tor-only is known.
        let live = true;
        configReady.then(async () => {
            if (!live) return;
            const stored = initialPreferences();
            lastUi.current = stored.ui;
            await setUiLang(full(stored).ui);
            if (!live) return;
            setOwn(stored);
            setConf(locks);
            setReady(true);
            queueMicrotask(applyTheme);
            if (fromHash(location.hash)) void apply();
        });
        window.addEventListener("hashchange", apply);
        // A page restored from the back/forward cache doesn't run the startup effect again.
        const restore = (event: PageTransitionEvent) => {
            if (!event.persisted) return;
            const stored = loadOwn();
            lastUi.current = stored.ui;
            setOwn(stored);
        };
        window.addEventListener("pageshow", restore);
        return () => {
            live = false;
            window.removeEventListener("hashchange", apply);
            window.removeEventListener("pageshow", restore);
        };
    }, []);
    const update = (patch: Partial<Settings> | ((prev: Settings) => Partial<Settings>)) =>
        setOwn((prev) => {
            const next = { ...prev, ...allowed(typeof patch === "function" ? patch(full(prev)) : patch) };
            save(next);
            if (
                next.theme !== prev.theme ||
                next.layout !== prev.layout ||
                next.radius !== prev.radius ||
                next.accent !== prev.accent ||
                next.scale !== prev.scale ||
                next.customTheme !== prev.customTheme
            )
                queueMicrotask(applyTheme);
            return next;
        });
    // Includes manual changes, restores from backups and confirmed shared settings.
    useEffect(() => {
        if (!ready || isLocked("ui") || lastUi.current === own.ui) return;
        lastUi.current = own.ui;
        if (own.ui) persistLanguage(own.ui);
    }, [ready, own.ui]);
    // Keys saved readable by an older version, or restored from an old backup: seal them in place.
    useEffect(() => {
        if (!ready) return;
        const plain = (k?: string) => !!k && !isSealed(k);
        const { ai, gcse } = own;
        if (ai && plain(ai.key) && ai.endpoint)
            seal(ai.key, aiUse(ai.endpoint))
                .then((key) =>
                    update((p) =>
                        p.ai.key === ai.key && p.ai.endpoint === ai.endpoint ? { ai: { ...p.ai, key } } : {},
                    ),
                )
                .catch(() => {});
        if (gcse && plain(gcse.key))
            seal(gcse.key, GCSE)
                .then((key) => update((p) => (p.gcse.key === gcse.key ? { gcse: { ...p.gcse, key } } : {})))
                .catch(() => {});
        for (const e of own.customEngines ?? [])
            if (plain(e.key))
                seal(e.key!, GCSE)
                    .then((key) =>
                        update((p) => ({
                            customEngines: p.customEngines.map((x) =>
                                x.id === e.id && x.key === e.key ? { ...x, key } : x,
                            ),
                        })),
                    )
                    .catch(() => {});
    }, [ready, own.ai, own.gcse, own.customEngines]);
    const reset = () => {
        try {
            localStorage.removeItem(KEY);
            localStorage.removeItem(CONFIRMED);
        } catch {}
        persistLanguage(null);
        setOwn({});
        queueMicrotask(applyTheme);
    };
    return [s, update, reset, ready] as const;
}

/** Shareable link carrying the settings in the fragment. */
// The user's own theme stays out: it is CSS that runs on the search pages, and a link must not plant code.
// API keys stay out too: a link gets pasted into chats and notes, and anyone holding it could read them.
export const shareLink = ({ customTheme: _t, ...s }: Settings) => {
    const safe = {
        ...s,
        theme: s.theme === "custom" ? undefined : s.theme,
        gcse: { ...s.gcse, key: "" },
        ai: { ...s.ai, key: "" },
        customEngines: s.customEngines.map(({ key: _k, ...e }) => e),
    };
    return `${location.origin}/#s=${btoa(unescape(encodeURIComponent(JSON.stringify(safe)))).replace(/=+$/, "")}`;
};

export type EngineCat =
    "web" | "news" | "code" | "science" | "images" | "videos" | "music" | "files" | "maps" | "social";
const ENGINE_CATS: readonly unknown[] = [
    "web",
    "news",
    "code",
    "science",
    "images",
    "videos",
    "music",
    "files",
    "maps",
    "social",
] satisfies EngineCat[];
export interface CustomEngine {
    id: string;
    name: string;
    cat: EngineCat;
    type: "json" | "html" | "gcse";
    url?: string;
    map?: { items?: string; title?: string; url?: string; content?: string; thumb?: string };
    cx?: string;
    key?: string;
}
export interface CustomCat {
    id: `c_${string}`;
    name: string;
    layout: EngineCat;
    engines: string[];
}
const isStrList = (x: unknown) =>
    Array.isArray(x) &&
    x.length <= 500 &&
    x.every((d) => typeof d === "string" && /^[a-z0-9.-]{1,253}$/i.test(d));
const hostOf = (u: string) => {
    try {
        return new URL(u).host;
    } catch {
        return u;
    }
};
/** What a shared link would change, the risky parts spelled out, for the user to accept or not. */
function linkWarning(j: Partial<Settings>, cur: Settings): string {
    const w: string[] = [];
    if (j.ai?.endpoint)
        w.push(
            T("Yapay zekâ sorularınız {host} adresine gönderilir.", { host: hostOf(j.ai.endpoint) }) +
                (j.ai.on && j.ai.auto ? " " + T("Her aramada otomatik çalışır.") : ""),
        );
    const fr = Object.values(j.frontends ?? {}).filter(Boolean) as string[];
    if (fr.length)
        w.push(
            T("Bazı siteler başka adreslere yönlendirilir: {hosts}", { hosts: fr.map(hostOf).join(", ") }),
        );
    const ce = (j.customEngines ?? []).filter((e) => e.url);
    if (ce.length)
        w.push(
            T("Aramalarınız şu özel motorlara da gönderilir: {hosts}", {
                hosts: [...new Set(ce.map((e) => hostOf(e.url!)))].join(", "),
            }),
        );
    if (cur.torOnly && j.torOnly === false) w.push(T("Yalnızca Tor kapatılır."));
    if (cur.spyView && j.spyView === false) w.push(T("Sayfaları Encriva üzerinden açma kapatılır."));
    if (cur.cleanLinks && j.cleanLinks === false)
        w.push(T("Bağlantılardaki izleme parametreleri artık temizlenmez."));
    if (cur.noHistory && j.noHistory === false)
        w.push(T("Sorgular yeniden adres çubuğunda ve tarayıcı geçmişinde görünür."));
    if (!cur.keepHistory && j.keepHistory) w.push(T("Son aramalar bu tarayıcıda saklanmaya başlar."));
    return [
        T("Bu bağlantı Encriva ayarlarınızı değiştirmek istiyor. Uygulansın mı?"),
        ...w.map((x) => "• " + x),
    ].join("\n\n");
}

function fromHash(h: string): Partial<Settings> | null {
    const m = h.match(/^#s=([A-Za-z0-9+/]{1,20000})$/);
    if (!m) return null;
    try {
        return sanitize(JSON.parse(decodeURIComponent(escape(atob(m[1])))));
    } catch {
        return null;
    }
}

/**
 * Checks every field of settings that came from outside (a link or a backup file) as strictly as
 * the server would. `file` = the user's own backup: API keys come back
 * too; a link never carries those.
 */
function sanitize(j: any, file = false): Partial<Settings> | null {
    if (!j || typeof j !== "object" || Array.isArray(j)) return null;
    try {
        const out: Partial<Settings> = {};
        const lang = resultLocale(j.lang),
            ui = pickUiLang(j.ui);
        if (lang) out.lang = lang;
        if (ui) out.ui = ui;
        if (
            typeof j.suggestFrom === "string" &&
            (j.suggestFrom === "" || SUGGEST_FROM.some(([id]) => id === j.suggestFrom))
        )
            out.suggestFrom = j.suggestFrom;
        if (
            Array.isArray(j.disabled) &&
            j.disabled.length <= 100 &&
            j.disabled.every((x: unknown) => typeof x === "string" && /^[a-z0-9_]{1,30}$/.test(x))
        )
            out.disabled = j.disabled;
        for (const k of [
            "autocomplete",
            "trends",
            "newTab",
            "instant",
            "diversity",
            "cleanLinks",
            "markVisited",
            "infoPanel",
            "sitelinks",
            "favicons",
            "related",
            "webNews",
            "webSocial",
            "enginePanel",
            "torOnly",
            "devLog",
            "bangs",
            "noHistory",
            "spyView",
            "archiveLink",
            "smallWeb",
            "discussions",
            "media",
            "mapView",
            "slopFilter",
            "paywall",
            "keepHistory",
            "keepChats",
        ] as const)
            if (typeof j[k] === "boolean") out[k] = j[k];
        if (isStrList(j.blocked)) out.blocked = j.blocked.map((d: string) => d.toLowerCase());
        if (isStrList(j.boosted)) out.boosted = j.boosted.map((d: string) => d.toLowerCase());
        if (isTheme(j.theme) && (file || j.theme !== "custom")) out.theme = j.theme;
        if (file && typeof j.customTheme?.css === "string") out.customTheme = makeTheme(j.customTheme.css); // CSS travels only in a backup file
        if (j.shortcuts) out.shortcuts = cleanShortcuts(j.shortcuts);
        if (Array.isArray(j.bangEdits) && j.bangEdits.length <= 100)
            out.bangEdits = j.bangEdits.filter(validEdit).map((e: BangEdit) => ({
                id: e.id,
                was: e.was,
                names: e.names,
                target: e.target,
                off: e.off,
            }));
        if (isLayout(j.layout)) out.layout = j.layout;
        if (["comfortable", "compact"].includes(j.density)) out.density = j.density;
        if (["private", "reader", "live"].includes(j.spyMode)) out.spyMode = j.spyMode;
        if ([0, 1, 2].includes(j.safe)) out.safe = j.safe;
        if (["system", "reduced"].includes(j.motion)) out.motion = j.motion;
        if (["sharp", "medium", "soft", "pill", "default"].includes(j.radius)) out.radius = corners(j.radius);
        if (["s", "m", "l"].includes(j.scale)) out.scale = j.scale;
        if (typeof j.accent === "string" && /^#[0-9a-f]{6}$/i.test(j.accent)) out.accent = j.accent;
        if (Array.isArray(j.customBangs) && j.customBangs.length <= 100)
            out.customBangs = j.customBangs.filter(validBang);
        if (
            Array.isArray(j.placeOff) &&
            j.placeOff.length <= 20 &&
            j.placeOff.every((x: unknown) => typeof x === "string" && /^[a-z]{2,20}$/.test(x))
        )
            out.placeOff = j.placeOff;
        if (isStrList(j.lowered)) out.lowered = j.lowered.map((d: string) => d.toLowerCase());
        // Everything else shareLink puts in, checked as strictly as the server checks it.
        const str = (v: unknown, max: number): v is string => typeof v === "string" && v.length <= max;
        const http = (v: unknown, max = 500): v is string => str(v, max) && /^https?:\/\/[^\s]+$/i.test(v);
        if (Array.isArray(j.customEngines) && j.customEngines.length <= 30)
            out.customEngines = j.customEngines.flatMap((e: any): CustomEngine[] => {
                if (
                    !e ||
                    !str(e.id, 32) ||
                    !/^u_[a-z0-9_]{1,29}$/.test(e.id) ||
                    !str(e.name, 40) ||
                    !e.name.trim() ||
                    !ENGINE_CATS.includes(e.cat)
                )
                    return [];
                if (e.type === "gcse")
                    return str(e.cx, 80) && /^[\w:-]{5,80}$/.test(e.cx)
                        ? [
                              {
                                  id: e.id,
                                  name: e.name,
                                  cat: e.cat,
                                  type: "gcse",
                                  cx: e.cx,
                                  ...(file &&
                                      (isSealed(e.key) ||
                                          (str(e.key, 80) && /^[\w-]{0,80}$/.test(e.key))) && { key: e.key }),
                              },
                          ]
                        : []; // keys never travel in links
                if ((e.type !== "json" && e.type !== "html") || !http(e.url) || !e.url.includes("{q}"))
                    return [];
                const map = Object.fromEntries(
                    (["items", "title", "url", "content", "thumb"] as const)
                        .filter((k) => str(e.map?.[k], 120))
                        .map((k) => [k, e.map[k]]),
                );
                return [{ id: e.id, name: e.name, cat: e.cat, type: e.type, url: e.url, map }];
            });
        if (j.frontends && typeof j.frontends === "object")
            out.frontends = Object.fromEntries(
                FRONTENDS.map((k) => [
                    k,
                    http(j.frontends[k], 200) ? j.frontends[k].replace(/\/+$/, "") : "",
                ]),
            ) as Record<Frontend, string>;
        if (Array.isArray(j.blockRules) && j.blockRules.length <= 5000)
            out.blockRules = j.blockRules.filter((r: unknown) => str(r, 300) && (r as string).trim());
        const host = (x: unknown) => str(x, 100) && /^[a-z0-9.-]+\.[a-z]{2,}(\/[^\s]*)?$/i.test(x as string);
        if (Array.isArray(j.lenses) && j.lenses.length <= 30)
            out.lenses = j.lenses
                .filter(
                    (l: any) =>
                        l &&
                        str(l.id, 40) &&
                        /^l_[a-z0-9_]{1,37}$/.test(l.id) &&
                        str(l.name, 40) &&
                        l.name.trim() &&
                        Array.isArray(l.sites) &&
                        l.sites.length <= 50 &&
                        l.sites.every(host) &&
                        Array.isArray(l.exclude) &&
                        l.exclude.length <= 50 &&
                        l.exclude.every(host) &&
                        str(l.filetype, 10) &&
                        /^[a-z0-9]*$/.test(l.filetype) &&
                        ["", "d", "w", "m", "y"].includes(l.time) &&
                        str(l.lang, 10),
                )
                .map((l: any) => ({
                    id: l.id,
                    name: l.name,
                    sites: l.sites,
                    exclude: l.exclude,
                    filetype: l.filetype,
                    time: l.time,
                    lang: l.lang,
                }));
        if (
            j.ai &&
            typeof j.ai === "object" &&
            (j.ai.endpoint === "" || http(j.ai.endpoint, 300)) &&
            str(j.ai.model, 80)
        )
            out.ai = {
                on: !!j.ai.on,
                auto: j.ai.auto !== false,
                deep: j.ai.deep !== false,
                endpoint: j.ai.endpoint,
                model: j.ai.model,
                key: file && (isSealed(j.ai.key) || str(j.ai.key, 200)) ? j.ai.key : "",
            }; // keys never travel in links
        if (Array.isArray(j.customCats) && j.customCats.length <= 30)
            out.customCats = j.customCats
                .filter(
                    (c: any) =>
                        c &&
                        str(c.id, 40) &&
                        /^c_[a-z0-9_]{1,37}$/.test(c.id) &&
                        str(c.name, 40) &&
                        c.name.trim() &&
                        ENGINE_CATS.includes(c.layout) &&
                        Array.isArray(c.engines) &&
                        c.engines.length <= 200 &&
                        c.engines.every((x: unknown) => str(x, 32) && /^[a-z0-9_]+$/.test(x as string)),
                )
                .map((c: any) => ({ id: c.id, name: c.name, layout: c.layout, engines: c.engines }));
        if (j.gcse && str(j.gcse.cx, 80) && (j.gcse.cx === "" || /^[\w:-]{5,80}$/.test(j.gcse.cx)))
            out.gcse = {
                cx: j.gcse.cx,
                key:
                    file &&
                    (isSealed(j.gcse.key) || (str(j.gcse.key, 80) && /^[\w-]{0,80}$/.test(j.gcse.key)))
                        ? j.gcse.key
                        : "",
            };
        return out;
    } catch {
        return null;
    }
}

/** A backup file of every setting, keys included: it stays on the user's own disk. */
export function exportFile(s: Settings) {
    const blob = new Blob(
        [JSON.stringify({ ose: 1, saved: new Date().toISOString().slice(0, 10), settings: s }, null, 2)],
        { type: "application/json" },
    );
    const a = Object.assign(document.createElement("a"), {
        href: URL.createObjectURL(blob),
        download: `ose-ayarlar-${new Date().toISOString().slice(0, 10)}.json`,
    });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
/** Reads a backup file; null when it is not one of ours. Unknown or invalid fields are dropped. */
export async function importFile(f: File): Promise<Partial<Settings> | null> {
    if (f.size > 6_000_000) return null;
    try {
        const j = JSON.parse(await f.text());
        return j?.ose === 1 ? sanitize(j.settings, true) : null;
    } catch {
        return null;
    }
}

const TRACK =
    /^(utm_[a-z]+|fbclid|gclid|dclid|gbraid|wbraid|msclkid|yclid|mc_cid|mc_eid|_hsenc|_hsmi|igshid|si|ref_src|ref_url|spm|scm|vero_id|oly_[a-z]+|__s)$/i;
/** Removes common tracking parameters; leaves the URL alone if parsing fails. */
export function cleanUrl(u: string) {
    try {
        const x = new URL(u);
        let changed = false;
        for (const k of [...x.searchParams.keys()])
            if (TRACK.test(k)) {
                x.searchParams.delete(k);
                changed = true;
            }
        return changed ? x.toString() : u;
    } catch {
        return u;
    }
}

// Opened results, kept only in this browser (capped, clearable from settings).
const VKEY = "encriva.visited.v1";
export const loadVisited = (): string[] => {
    try {
        return JSON.parse(localStorage.getItem(VKEY) || "[]");
    } catch {
        return [];
    }
};
export function addVisited(u: string) {
    const v = loadVisited().filter((x) => x !== u);
    v.push(u);
    try {
        localStorage.setItem(VKEY, JSON.stringify(v.slice(-2000)));
    } catch {}
}
export const clearVisited = () => {
    try {
        localStorage.removeItem(VKEY);
    } catch {}
};

/** Re-applies the theme chosen in settings (the bootstrap in index.astro owns the logic). */
export function applyTheme() {
    const el = document.documentElement;
    el.classList.add("theme-anim");
    // The bootstrap reads storage only, so the operator's look settings wait there: encriva.base under the user's, encriva.look over them.
    if (configSeen)
        try {
            for (const [key, from] of [
                ["encriva.base", base],
                ["encriva.look", locks],
            ] as const) {
                const look = Object.fromEntries(
                    (["theme", "layout", "accent", "radius", "scale", "ui"] as const)
                        .filter((k) => k in from)
                        .map((k) => [k, from[k]]),
                );
                if (Object.keys(look).length) localStorage.setItem(key, JSON.stringify(look));
                else localStorage.removeItem(key);
            }
        } catch {}
    (window as unknown as { __applyTheme?: () => void }).__applyTheme?.();
    setTimeout(() => el.classList.remove("theme-anim"), 250);
}
