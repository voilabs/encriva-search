import { LANGS, localeParts, resultLocale } from "../../../src/locales";
import { getSpy, type SpyMode } from "@/lib/settings";
export type BuiltinCategory =
    "web" | "news" | "code" | "science" | "images" | "videos" | "music" | "files" | "maps" | "social";
/** Built-in tabs, plus the user's own ("c_…"). */
export type Category = BuiltinCategory | `c_${string}`;
export interface SearchExtra {
    engines?: string[];
    mix?: boolean;
    custom?: unknown[];
    gcse?: { cx: string; key?: string };
    safe?: 0 | 1 | 2;
    img?: ImgFilter;
    /** Sent in the same stream: the strips of the web tab and related searches. */
    feeds?: ("news" | "social")[];
    related?: boolean;
}
/** Image tab filters; engines that cannot apply one sit out of that search. */
export interface ImgFilter {
    size?: "s" | "m" | "l";
    color?: string;
    type?: "photo" | "clipart" | "line" | "gif" | "transparent";
}

export interface Result {
    sitelinks?: { url: string; title: string; content: string }[];
    siteHost?: string;
    url: string;
    title: string;
    content: string;
    engines: string[];
    score: number;
    nav?: boolean; // the site the query names ("youtube" → youtube.com)
    host: string;
    thumb?: string; // same-origin /img proxy URL (image, video and music results)
    length?: string; // media duration, e.g. "3:42"
    magnet?: string; // torrent results: magnet:?xt=urn:btih:…
    full?: string; // the original picture through our server (/img/full)
    at?: number; // news: time of publication (ms)
    src?: string; // news: publisher
    img?: string; // original full-size image (only opened on explicit click)
    w?: number;
    h?: number;
    geo?: [number, number]; // map results: latitude, longitude
}

export interface Bang {
    name: string;
    label: string;
    category?: string;
    external: boolean;
}

export interface EngineStatus {
    status?: string;
    ms?: number;
    count?: number;
    route?: string;
    code?: number;
    error?: string;
    strategy?: number | string;
    retried?: { from: string; status: string; code?: number; ms: number };
}

export type StreamEvent =
    | { type: "start"; engines: string[] }
    | ({ type: "engine"; engine: string; results: Result[]; solid?: boolean } & EngineStatus)
    | { type: "merged"; results: Result[]; siteHost?: string }
    | { type: "cached" }
    | { type: "redirect"; redirect: string; bang: Bang }
    | { type: "bang"; bang: Bang }
    | { type: "answer"; answer: any }
    | { type: "panel"; panel: Panel }
    | { type: "feed"; kind: "news" | "social"; results: Result[] }
    | { type: "related"; items: Sug[] }
    | { type: "wiki"; url: string; wiki: WikiSummary }
    | {
          type: "done";
          results: Result[];
          engines: Record<string, EngineStatus>;
          ms: number;
          cached?: boolean;
          notice?: string;
          correction?: string;
          panel?: Panel;
      };

/** Info panel read from the result pages of Brave and Yahoo (src/panel.ts). q: the text can be searched. */
export interface Panel {
    title: string;
    desc: string;
    extract: string;
    url?: string;
    source?: string;
    site?: string;
    img?: string;
    logo?: boolean;
    facts: { k: string; v: { t: string; q?: boolean }[] }[];
    profiles: { name: string; url: string; img?: string }[];
    ratings: { name: string; url?: string; value: number; best: number; count: number }[];
    related: { title: string; img?: string }[];
    from: string[];
}

export const ENGINE_NAMES: Record<string, string> = {
    duckduckgo: "DuckDuckGo",
    ddglite: "DDG Lite",
    bing: "Bing",
    brave: "Brave",
    mojeek: "Mojeek",
    startpage: "Startpage",
    wikipedia: "Wikipedia",
    seznam: "Seznam",
    mwmbl: "Mwmbl",
    github: "GitHub",
    stackoverflow: "Stack Overflow",
    npm: "npm",
    crates: "crates.io",
    hackernews: "Hacker News",
    instagram: "Instagram",
    instagram_reels: "Instagram Reels",
    x_twitter: "X",
    tiktok: "TikTok",
    facebook: "Facebook",
    threads: "Threads",
    reddit: "Reddit",
    youtube_social: "YouTube",
    social_clips: "TikTok + X",
    bluesky: "Bluesky",
    bingnews: "Bing News",
    bingimages: "Bing Images",
    mdn: "MDN",
    crossref: "Crossref",
    openverse: "Openverse",
    commons: "Wikimedia Commons",
    arxiv: "arXiv",
    openlibrary: "Open Library",
    wikidata: "Wikidata",
    huggingface: "Hugging Face",
    dockerhub: "Docker Hub",
    packagist: "Packagist",
    rubygems: "RubyGems",
    superuser: "Super User",
    lemmy: "Lemmy",
    openalex: "OpenAlex",
    europepmc: "Europe PMC",
    wallhaven: "Wallhaven",
    google: "Google",
    qwant: "Qwant",
    yep: "Yep",
    swisscows: "Swisscows",
    dogpile: "Dogpile",
    yandex: "Yandex",
    youtube: "YouTube",
    dailymotion: "Dailymotion",
    sepiasearch: "PeerTube",
    vimeo: "Vimeo",
    odysee: "Odysee",
    bilibili: "Bilibili",
    soundcloud: "SoundCloud",
    deezer: "Deezer",
    mixcloud: "Mixcloud",
    radiobrowser: "Radio Browser",
    genius: "Genius",
    bandcamp: "Bandcamp",
    pypi: "PyPI",
    metacpan: "MetaCPAN",
    nuget: "NuGet",
    pkg_go_dev: "pkg.go.dev",
    hex: "Hex",
    lib_rs: "lib.rs",
    gitea: "Gitea",
    microsoft_learn: "Microsoft Learn",
    archlinux: "ArchWiki",
    fdroid: "F-Droid",
    unsplash: "Unsplash",
    pexels: "Pexels",
    flickr: "Flickr",
    artic: "Art Institute of Chicago",
    deviantart: "DeviantArt",
    pixabay: "Pixabay",
    imgur: "Imgur",
    yahoo_news: "Yahoo News",
    reuters: "Reuters",
    tagesschau: "Tagesschau",
    google_news: "Google News",
    pubmed: "PubMed",
    semantic_scholar: "Semantic Scholar",
    base: "BASE",
    piratebay: "The Pirate Bay",
    nyaa: "Nyaa",
    openstreetmap: "OpenStreetMap",
    photon: "Photon",
    mastodon: "Mastodon",
    mastodon_tags: "Mastodon etiketleri",
    dictzone: "Dictzone",
    wordnik: "Wordnik",
    wttr: "wttr.in",
    findborg: "Findborg",
    purili: "Purili",
    luxxle: "Luxxle",
    searchzee: "Searchzee",
    startpagina: "Startpagina",
    keenable: "Keenable",
    iseek: "iSeek",
    xprivo: "xPrivo",
    gmx: "GMX",
    tonline: "t-online",
    "360search": "360 Search",
    naver: "Naver",
    sogou: "Sogou",
    rumble: "Rumble",
    bitchute: "BitChute",
    "1337x": "1337x",
    bt4g: "BT4G",
    annas_archive: "Anna's Archive",
    apple_app_store: "App Store",
    steam: "Steam",
    repology: "Repology",
    sourcehut: "SourceHut",
    emojipedia: "Emojipedia",
    tootfinder: "Tootfinder",
    google_cse: "Google CSE",
    gitlab: "GitLab",
    marginalia: "Marginalia",
    imdb: "IMDb",
    rottentomatoes: "Rotten Tomatoes",
    fyyd: "fyyd",
    jisho: "Jisho",
    chefkoch: "Chefkoch",
    google_images: "Google Images",
    google_videos: "Google Videos",
    google_scholar: "Google Scholar",
    yahoo: "Yahoo",
    "9gag": "9GAG",
    artstation: "ArtStation",
    alpinelinux: "Alpine Linux",
    voidlinux: "Void Linux",
    tokyotoshokan: "Tokyo Toshokan",
    kickass: "Kickass",
    "500px": "500px",
    pinterest: "Pinterest",
    picjumbo: "Picjumbo",
    flaticon: "Flaticon",
    findthatmeme: "FindThatMeme",
    frinkiac: "Frinkiac",
    peertube: "PeerTube",
    iqiyi: "iQIYI",
    ina: "INA",
    podchaser: "Podchaser",
    moviepilot: "Moviepilot",
    yandex_music: "Yandex Music",
    ddg_images: "DuckDuckGo Images",
    ddg_videos: "DuckDuckGo Videos",
    ddg_news: "DuckDuckGo News",
    ansa: "ANSA",
    il_post: "Il Post",
    bpb: "bpb",
    destatis: "Destatis",
    duden: "Duden",
    grokipedia: "Grokipedia",
    neocities: "Neocities",
    www1x: "1x",
    "360search_videos": "360 Videos",
    apkmirror: "APKMirror",
    btdigg: "BTDigg",
    cachy_os: "CachyOS",
    chinaso: "ChinaSo",
    geizhals: "Geizhals",
    material_icons: "Material Icons",
    pdbe: "PDBe",
    privacywall: "PrivacyWall",
    readerfunded: "ReaderFunded",
    searchrockit: "SearchRockIt",
    selfhst: "selfh.st icons",
    shopify_stock: "Burst (Shopify)",
    sogou_wechat: "Sogou WeChat",
    wolframalpha: "Wolfram|Alpha",
    boardreader: "Boardreader",
    resulthunter: "ResultHunter",
    baidu: "Baidu",
    ebay: "eBay",
    goodreads: "Goodreads",
    ecosystems: "ecosyste.ms",
    lucide: "Lucide",
    devicons: "Devicons",
    nvd: "NVD (CVE)",
    uxwing: "UXWing",
    senscritique: "SensCritique",
    openclipart: "Openclipart",
    iconify: "Iconify",
    stocksnap: "StockSnap",
    giphy: "Giphy",
    bing_videos: "Bing Videos",
    acfun: "AcFun",
    mediathekviewweb: "MediathekViewWeb",
    ccc_media: "media.ccc.de",
};

/** POSTs the query (never in the URL) and yields NDJSON events as engines finish. */
export async function* streamSearch(
    q: string,
    page: number,
    cat: Category,
    signal: AbortSignal,
    lang = "tr-TR",
    time = "",
    instant = true,
    exclude: string[] = [],
    tor = false,
    bangs = true,
    extra: SearchExtra = {},
) {
    const res = await fetch("/api/stream", {
        method: "POST",
        credentials: "omit",
        cache: "no-store",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
            q,
            page,
            cat,
            lang,
            ...(time && { time }),
            ...(!instant && { instant: false }),
            ...(exclude.length && { exclude: exclude.join(",") }),
            ...(tor && { tor: true }),
            ...(!bangs && { bangs: false }),
            ...(extra.engines?.length && { engines: extra.engines.join(",") }),
            ...(extra.mix && { mix: true }),
            ...(extra.custom?.length && { custom: extra.custom }),
            ...(extra.gcse?.cx && { gcse: extra.gcse }),
            ...(extra.safe !== undefined && { safe: extra.safe }),
            ...(extra.img && Object.keys(extra.img).length && { img: extra.img }),
            ...(extra.feeds?.length && { feeds: extra.feeds }),
            ...(extra.related && { related: true, ...(sugFrom && { src: sugFrom }) }),
        }),
        signal,
    });
    // A refused request (429 rate limit, 400, 5xx) must surface as an error, not as an empty search.
    if (!res.ok) throw new Error(res.status === 429 ? "rate limited" : `HTTP ${res.status}`);
    if (!res.body) throw new Error("no body");
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = "";
    for (;;) {
        const { value, done } = await reader.read();
        if (done || signal.aborted) break;
        buf += dec.decode(value, { stream: true });
        let i: number;
        while ((i = buf.indexOf("\n")) >= 0) {
            const line = buf.slice(0, i);
            buf = buf.slice(i + 1);
            if (signal.aborted) return;
            if (line) {
                const ev = JSON.parse(line);
                if (ev.sv) {
                    takeTokens(ev.sv);
                    delete ev.sv;
                }
                yield ev as StreamEvent;
            }
        }
    }
}

export function hue(s: string) {
    let h = 0;
    for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    return h % 360;
}

export function crumbs(url: string) {
    try {
        return new URL(url).pathname
            .split("/")
            .filter(Boolean)
            .slice(0, 3)
            .map(decodeURIComponent)
            .join(" › ");
    } catch {
        return "";
    }
}

/** A Wikipedia article's summary, as /api/wiki and the search stream send it. */
export type WikiSummary = { title: string; desc: string; extract: string; url: string; thumb?: string };
export type SugCard = {
    title: string;
    desc: string;
    extract: string;
    url: string;
    thumb: string | null;
    w: number;
    h: number;
};
// The user's Tor-only mode (settings.torOnly). With it, every request our server makes on the
// browser's behalf (icons, thumbnails, cards, suggestions) goes through Tor too, or not at all.
let torOnly = false;
export const setTorOnly = (on: boolean) => {
    torOnly = on;
};

/** The page address of a search: /search?q=…&c=…; without a query, a bare /search. */
export function pageUrl(q: string, rest: [string, string | number][] = []): string {
    const r = [...(q ? [["q", q] as [string, string]] : []), ...rest.filter(([key]) => key !== "uil")]
        .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
        .join("&");
    return "/search" + (r ? "?" + r : "");
}
/** The address of an AI conversation: /ai?q=…&id=… (its own page; /search?c=ai is the old one). */
export function aiUrl(q: string, id: number): string {
    return (
        "/ai?" +
        [...(q ? [["q", q]] : []), ["id", String(id)]]
            .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
            .join("&")
    );
}
/** The query of the page address. Links from an earlier version may carry it after # (#q=…). */
export const urlQuery = () =>
    new URLSearchParams(location.search).get("q") ?? new URLSearchParams(location.hash.slice(1)).get("q");

// The language and region of the results in a link, like other search engines write them:
// ?q=…&gl=de (a country), with &hl=en (a language) when the country alone would pick another one.
// UI language never changes the language of results. A region on hl is useful without gl.
export function langFromUrl(u: URLSearchParams, base: string): string {
    const gl = u.get("gl")?.trim().toUpperCase();
    const hl = localeParts(u.get("hl"));
    if (gl && !/^[A-Z]{2}$/.test(gl)) return "";
    if (gl) {
        const language = hl?.language ?? localeParts(base)?.language;
        return resultLocale(language + "-" + gl) ?? LANGS.find(([id]) => id.endsWith("-" + gl))?.[0] ?? "";
    }
    if (!hl) return "";
    if (hl.region || hl.script) return resultLocale(u.get("hl")) ?? resultLocale(hl.language) ?? "";
    return resultLocale(hl.language + "-" + localeParts(base)?.region) ?? resultLocale(hl.language) ?? "";
}

/** Include hl for multilingual regions so a copied link works with any browser's defaults. */
export function langParams(code: string, base: string): [string, string][] {
    if (!code || code === base || resultLocale(code) !== code) return [];
    const [hl, region] = code.split("-");
    const query: [string, string][] = [["gl", region!.toLowerCase()]];
    if (LANGS.filter(([id]) => id.endsWith("-" + region)).length > 1) query.push(["hl", hl!]);
    return query;
}
/** The address bar as pageUrl() writes it. */
export const hereUrl = () => location.pathname + location.search + location.hash;

// SpyView: result pages open inside Encriva through Tor, scripts removed (src/spyview.ts).
let spyOn = true,
    spyMode: SpyMode = "private";
const b64url = (s: string) =>
    btoa(String.fromCharCode(...new TextEncoder().encode(s)))
        .replace(/\+/g, "-")
        .replace(/\//g, "_")
        .replace(/=+$/, "");
export const setSpyView = (on: boolean, mode: SpyMode) => {
    spyOn = on;
    spyMode = mode;
};
/** The wanted mode, or the first one the server allows. */
const allowedMode = (m: SpyMode): SpyMode | undefined => {
    const a = getSpy();
    return a[m] ? m : (["private", "live", "reader"] as const).find((x) => a[x]);
};
/** Sealed tokens the server sent with results: url -> token (see svTokens in src/server.ts). */
const svTok = new Map<string, string>();
// The server sends each address's token once per search, so none may be dropped while the page still shows
// it: the oldest go first.
export const takeTokens = (sv?: Record<string, string>) => {
    for (const k in sv) {
        svTok.delete(k);
        svTok.set(k, sv[k]);
    }
    for (const k of svTok.keys()) {
        if (svTok.size <= 5000) break;
        svTok.delete(k);
    }
};
/** Where a link to a result page should point: /spyview when private view is on. */
export const viaSpy = (u: string, ui = "tr", want: SpyMode = spyMode) => {
    const mode = allowedMode(want);
    return !spyOn || !mode || !/^https?:\/\//i.test(u) ? u : spyLinks(u, ui)[mode];
};
/** Links for the right-click menu, independent of the private view setting. */
export const spyLinks = (u: string, ui = "tr") => {
    const tok = svTok.get(u),
        l = ui !== "tr" ? `l=${ui}` : "";
    const entry = (x: string) => `/spyview?u=${b64url(u)}${l ? "&" + l : ""}${x}`;
    return {
        private: tok ? `/spyview/${tok}${l ? "?" + l : ""}` : entry(""),
        reader: tok ? `/spyview/${tok}?${l ? l + "&" : ""}r=1` : entry("&r=1"),
        live: tok ? `/spyview/live/${tok}${l ? "?" + l : ""}` : entry("&m=live"),
    };
};
/** The original web address behind a result link (a /spyview/<token> link or a plain one). */
export const linkTarget = (href: string): string | null => {
    try {
        const u = new URL(href, location.href);
        if (u.origin !== location.origin) return /^https?:$/.test(u.protocol) ? u.href : null;
        const m = u.pathname.match(/^\/spyview\/(?:live\/)?([^/]+)$/);
        if (m) {
            for (const [k, v] of svTok) if (v === m[1]) return k;
        }
    } catch {}
    return null;
};
const torQ = () => (torOnly ? "&t=1" : "");
/** Same-origin favicon URL for a host. */
export const favicon = (host: string) => `/favicon?h=${encodeURIComponent(host)}${torQ()}`;
/** Info panel data for a Wikipedia URL. */
export const wikiUrl = (u: string) => `/api/wiki?u=${encodeURIComponent(u)}${torQ()}`;

const cardCache = new Map<string, SugCard | null>();
/** Info card for an exact Wikipedia title match (null otherwise). Cached per tab. */
export async function suggestCard(q: string, lang: string, signal: AbortSignal): Promise<SugCard | null> {
    const k = lang + "|" + q.toLocaleLowerCase(lang);
    if (cardCache.has(k)) return cardCache.get(k)!;
    // POST: what is typed stays out of request addresses.
    const res = await fetch("/api/suggest/card", {
        method: "POST",
        credentials: "omit",
        signal,
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ q, lang, ...(torOnly && { tor: true }) }),
    });
    const j = res.ok ? await res.json() : null;
    const v = j && !j.none ? (j as SugCard) : null;
    cardCache.set(k, v);
    return v;
}

/** Autocomplete through our own server (the browser never contacts the provider). */
export interface Sug {
    q: string;
    title?: string;
    desc?: string;
    img?: string;
    logo?: boolean;
}
const sugCache = new Map<string, Sug[]>();
// The chosen autocomplete service (settings.suggestFrom), "" = the default pair.
let sugFrom = "";
export const setSuggestFrom = (id: string) => {
    sugFrom = id;
};
const sugKey = (q: string, lang: string) => `${torOnly}|${sugFrom}|${lang}|${q.toLocaleLowerCase(lang)}`;
/** Suggestions already fetched in this tab, shown without waiting. */
export const suggestCached = (q: string, lang: string) => sugCache.get(sugKey(q, lang));
/** While the answer for these words is on its way: the rows of a shorter beginning that still fit them. */
export function suggestNear(q: string, lang: string): Sug[] | undefined {
    const low = q.toLocaleLowerCase(lang);
    for (let n = q.length - 1; n >= 2; n--) {
        const rows = sugCache
            .get(sugKey(q.slice(0, n), lang))
            ?.filter((s) => s.q.toLocaleLowerCase(lang).startsWith(low) && s.q.length > q.length);
        if (rows?.length) return rows;
    }
}
export async function suggest(q: string, lang: string, signal: AbortSignal): Promise<Sug[]> {
    const hit = suggestCached(q, lang);
    if (hit) return hit;
    const res = await fetch("/api/suggest", {
        method: "POST",
        credentials: "omit",
        cache: "no-store",
        signal,
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ q, lang, ...(sugFrom && { src: sugFrom }), ...(torOnly && { tor: true }) }),
    });
    const v: Sug[] = res.ok ? await res.json() : [];
    if (v.length) {
        sugCache.set(sugKey(q, lang), v);
        if (sugCache.size > 300) sugCache.delete(sugCache.keys().next().value!);
    }
    return v;
}

/** A popular search: n = how many, as the source words it ("1000+"). */
export interface Trend {
    q: string;
    n?: string;
    img?: string;
}
const trendCache = new Map<string, { at: number; v: Trend[] }>();
/** Popular searches of the country, through our server. Empty when there are none or the server is down. */
export async function loadTrends(lang: string): Promise<Trend[]> {
    const k = `${torOnly}|${lang}`,
        hit = trendCache.get(k);
    if (hit && Date.now() - hit.at < 15 * 60_000) return hit.v;
    const v: Trend[] = await fetch(`/api/suggest/trends?lang=${lang}${torQ()}`, { credentials: "omit" })
        .then((r) => (r.ok ? r.json() : []))
        .catch(() => []);
    if (v.length) trendCache.set(k, { at: Date.now(), v });
    return v;
}

export interface BangInfo {
    bang: string;
    label: string;
    kind: "engine" | "category" | "external";
    category?: string;
    external: boolean;
}
let bangsP: Promise<BangInfo[]> | null = null;
/** The bang list, fetched once per page load from our own server. */
export function loadBangs(): Promise<BangInfo[]> {
    return (bangsP ??= fetch("/api/bangs", { credentials: "omit" })
        .then((r) => r.json())
        .catch(() => {
            bangsP = null;
            return [];
        }));
}
const KIND_RANK = { category: 0, engine: 1, external: 2 } as const;
/** Bangs matching the "!xx" being typed at the end of the query. */
export function matchBangs(all: BangInfo[], partial: string, max = 7): BangInfo[] {
    const p = partial.toLowerCase();
    const hits = all.filter(
        (b) => b.bang.startsWith(p) || (p.length >= 2 && b.label.toLocaleLowerCase("tr").includes(p)),
    );
    const seen = new Set<string>();
    return hits
        .sort(
            (a, b) =>
                Number(b.bang === p) - Number(a.bang === p) ||
                Number(b.bang.startsWith(p)) - Number(a.bang.startsWith(p)) ||
                a.bang.length - b.bang.length ||
                KIND_RANK[a.kind] - KIND_RANK[b.kind],
        )
        .filter((b) => {
            const k = b.label + b.kind;
            if (seen.has(k) && b.bang !== p) return false;
            seen.add(k);
            return true;
        })
        .slice(0, max);
}
