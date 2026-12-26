// Ranking of the web tab. Every result is judged by four signals, none of which decides alone:
//   1. votes      how high each engine put it, weighted by how reliable that engine is
//   2. agreement  independent indexes count in full; a second engine on the same index adds little
//   3. relevance  how much of the query is in the title, the address and the snippet
//   4. intent     a query that names a site ("youtube", "gmail giriş") wants that site's own page first

// Reliability of general engines, set from how close each one's order came to Google's over 24 everyday queries.
// Not listed: the engine's own weight, at most 0.35.
const TRUST: Record<string, number> = {
    google: 1.8,
    google_cse: 1.8,
    startpage: 1.7,
    dogpile: 1.35,
    brave: 1.1,
    yahoo: 0.8,
    bing: 0.75,
    duckduckgo: 0.8,
    ddglite: 0.8,
    qwant: 0.7,
    ecosia: 0.7,
    swisscows: 0.6,
    yandex: 0.5,
    keenable: 0.45,
    mojeek: 0.35,
    wikipedia: 0.3,
    mwmbl: 0.25,
    seznam: 0.2,
    grokipedia: 0.05,
    neocities: 0.05,
    readerfunded: 0.1,
    marginalia: 0.15,
    emojipedia: 0.1,
    wttr: 0.1,
};
// Strong at home, weak elsewhere.
const HOME: Record<string, string[]> = {
    seznam: ['cs', 'sk'],
    baidu: ['zh'],
    sogou: ['zh'],
    '360search': ['zh'],
    chinaso: ['zh'],
    naver: ['ko'],
    yandex: ['ru', 'uk', 'kk', 'be'],
};
// Engines that answer from the same index: their agreement is one opinion, not several.
const INDEX: Record<string, string> = {
    google: 'g',
    google_cse: 'g',
    startpage: 'g',
    dogpile: 'g',
    bing: 'b',
    yahoo: 'b',
    duckduckgo: 'b',
    ddglite: 'b',
    swisscows: 'b',
    qwant: 'b',
    brave: 'br',
    findborg: 'br',
};
const SOLID = 1.3; // trust that is enough to show a first order: Google's index, or two good engines

export type Trusted = { id: string; weight?: number; custom?: boolean; own?: boolean };
export function trustOf(e: Trusted, lang = 'en'): number {
    const l = String(lang).split('-')[0].toLowerCase();
    if (HOME[e.id]?.includes(l)) return 1.2;
    return TRUST[e.id] ?? (e.custom || e.own ? (e.weight ?? 1) : Math.min(0.35, e.weight ?? 0.35));
}
/** True once reliable engines have answered: before that the order is little more than chance. */
export const isSolid = (ids: string[], pool: Trusted[], lang?: string) =>
    ids.reduce((n, id) => {
        const t = trustOf(pool.find((e) => e.id === id) || { id }, lang);
        return t >= 0.5 ? n + t : n;
    }, 0) >= SOLID;

// ---------- Text ----------
const FOLD: Record<string, string> = { ı: 'i', ß: 'ss', ø: 'o', æ: 'ae', œ: 'oe', ł: 'l', đ: 'd' };
export const fold = (s: unknown = ''): string =>
    String(s)
        .replace(/İ/g, 'i')
        .toLowerCase()
        .normalize('NFD')
        .replace(/(?<=[a-zıøł])[\u0300-\u036f]/g, '')
        .normalize('NFC')
        .replace(/[ıßøæœłđ]/g, (c) => FOLD[c]!);
const words = (s: unknown): string[] => fold(s).match(/[\p{L}\p{N}]+/gu) || [];
const STOP = new Set(
    've ile bir bu da de mi mu ne nedir kimdir icin the a an of to in on is are and or for what who how der die das und la le les el los et y'.split(
        ' ',
    ),
);
const plain = (q: string) => q.replace(/(^|\s)-\S+/g, ' ').replace(/(^|\s)[a-z]+:\S+/gi, ' ');
export function terms(q: string): string[] {
    const all = words(plain(q)),
        key = all.filter((w) => !STOP.has(w));
    return [...new Set(key.length ? key : all)];
}
// Suffixes ("tarifi" ~ "tarif", "hooks" ~ "hook"): a long shared beginning is the same word.
function same(a: string, b: string) {
    if (a === b) return true;
    const n = Math.min(a.length, b.length);
    if (n < 4) return false;
    let i = 0;
    while (i < n && a[i] === b[i]) i++;
    return i >= Math.max(4, Math.ceil(Math.max(a.length, b.length) * 0.6));
}
// Words for the same wish in Turkish and in addresses.
const ALSO: Record<string, string> = {
    indir: 'download',
    yukle: 'download',
    giris: 'login',
    fiyat: 'price',
    kayit: 'register',
};
const CJK = /[\u0e00-\u0e7f\u3040-\u30ff\u4e00-\u9fff\uac00-\ud7af]/;
function share(ts: string[], text: unknown) {
    if (!ts.length) return 1;
    const ws = words(text),
        joined = ws.join('');
    return (
        ts.filter((t) =>
            CJK.test(t)
                ? joined.includes(t)
                : ws.some((w) => same(t, w) || (!!ALSO[t] && same(ALSO[t]!, w))) ||
                  (t.length > 3 && joined.includes(t)),
        ).length / ts.length
    );
}
/** 0…1: how much of the query the result covers. */
export function relevance(ts: string[], r: { url: string; title?: string; content?: string }): number {
    let url = r.url;
    try {
        url = decodeURIComponent(url);
    } catch {}
    const t = share(ts, r.title),
        u = share(ts, url),
        c = share(ts, r.content);
    return Math.min(1, Math.max(t, u * 0.9, c * 0.6) + 0.1 * Math.min(t, c));
}

// ---------- Queries that name a site ----------
const SLD = new Set([
    'co',
    'com',
    'org',
    'net',
    'gov',
    'edu',
    'ac',
    'gen',
    'bel',
    'web',
    'k12',
    'or',
    'ne',
    'go',
]);
// Words people add when they want the site itself.
const GO = new Set(
    'giris login signin sign in site sitesi resmi official com www web website anasayfa homepage'.split(' '),
);
/** "www.bbc.co.uk" → { name: 'bbc', sub: '' }, "open.spotify.com" → { name: 'spotify', sub: 'open' } */
export function siteName(host: string): { name: string; sub: string; domain: string } {
    const p = host
        .toLowerCase()
        .replace(/^www\./, '')
        .split('.');
    if (p.length < 2) return { name: p[0] || '', sub: '', domain: p[0] || '' };
    const cut = p.length > 2 && p.at(-1)!.length === 2 && SLD.has(p.at(-2)!) ? 3 : 2;
    return {
        name: p.at(-cut)!.replace(/-/g, ''),
        sub: p.slice(0, -cut).join('.'),
        domain: p.slice(-cut).join('.'),
    };
}
const pathOf = (url: string) => {
    try {
        const u = new URL(url);
        for (const k of ['hl', 'gl', 'l', 'lang', 'locale', 'app', 'persist_app']) u.searchParams.delete(k);
        return (
            u.pathname.replace(/\/(index\.\w+)?$/, '').replace(/^\/[a-z]{2}([-_][a-z]{2})?$/i, '') +
            (u.searchParams.size ? '?' : '')
        );
    } catch {
        return '?';
    }
};
/** 0: not the site that was named, up to 1: its front page. */
export function intent(q: string, r: { url: string; host?: string }): number {
    const ws = words(plain(q));
    if (!ws.length || ws.length > 4) return 0;
    const core = ws.filter((w) => !GO.has(w)),
        names = new Set([ws.join(''), core.join('')]);
    const host = r.host || new URL(r.url).hostname,
        { name, sub } = siteName(host),
        label = fold(name);
    if (label.length < 2 || (pathOf(r.url) !== '' && !/^[^/]+\/$/.test(locale(r.url).bare))) return 0;
    if (
        fold(host.replace(/^www\./, '')) ===
        fold(q.trim())
            .replace(/^https?:\/\//, '')
            .replace(/^www\.|\/$/g, '')
    )
        return 1; // typed as an address
    // "whatsapp web" → web.whatsapp.com, "youtube music" → music.youtube.com
    if (sub && ws.length === 2 && ws.includes(label) && ws.includes(fold(sub))) return 1;
    if (names.has(label)) return sub ? 0.6 : 1;
    return 0;
}

// ---------- Language and kind of page ----------
// Countries whose sites are in a language of their own.
const LAND: Record<string, string> = {
    nl: 'nl',
    be: 'nl',
    de: 'de',
    at: 'de',
    fr: 'fr',
    es: 'es',
    it: 'it',
    pt: 'pt',
    br: 'pt',
    pl: 'pl',
    cz: 'cs',
    sk: 'sk',
    ru: 'ru',
    ua: 'uk',
    by: 'ru',
    kz: 'ru',
    tr: 'tr',
    az: 'az',
    gr: 'el',
    hu: 'hu',
    ro: 'ro',
    bg: 'bg',
    rs: 'sr',
    hr: 'hr',
    si: 'sl',
    se: 'sv',
    no: 'nb',
    dk: 'da',
    fi: 'fi',
    jp: 'ja',
    kr: 'ko',
    cn: 'zh',
    tw: 'zh',
    vn: 'vi',
    id: 'id',
    th: 'th',
    ir: 'fa',
    il: 'he',
    sa: 'ar',
    eg: 'ar',
};
const LANGS = new Set(('en ar zh ja ko ' + Object.values(LAND).join(' ')).split(' '));
const PARAMS = ['hl', 'lang', 'language', 'locale', 'l'];
const NAMED: Record<string, string> = {
    turkish: 'tr',
    english: 'en',
    german: 'de',
    french: 'fr',
    russian: 'ru',
    spanish: 'es',
    thai: 'th',
};
const code = (v = ''): string | null => {
    const m = /^([a-z]{2})(?:[-_][a-z0-9]{2,4})?$/i.exec(v);
    const c = m ? m[1]!.toLowerCase() : NAMED[v.toLowerCase()];
    return c && LANGS.has(c) ? c : null;
};
/** Language an address says it is in: { lang, sure } (sure: a marker, not only the country of the domain), and the address without the marker. */
export type Locale = { lang: string | null; sure: boolean; bare: string };
export function locale(url: string): Locale {
    let u: URL;
    try {
        u = new URL(url);
    } catch {
        return { lang: null, sure: false, bare: url };
    }
    let lang: string | null = null;
    const host = u.hostname
            .toLowerCase()
            .replace(/^www\./, '')
            .split('.'),
        seg = u.pathname.split('/').filter(Boolean);
    for (const k of PARAMS) {
        const c = code(u.searchParams.get(k) || '');
        if (c) {
            lang ??= c;
            u.searchParams.delete(k);
        }
    }
    if (u.searchParams.has('gl')) u.searchParams.delete('gl');
    if (seg[0] && code(seg[0])) lang ??= code(seg.shift());
    else if (/^intl$/i.test(seg[0] ?? '') && code(seg[1])) {
        lang ??= code(seg[1]);
        seg.splice(0, 2);
    } else if (/^intl-([a-z]{2})$/i.test(seg[0] || '')) lang ??= code(seg.shift()!.slice(5));
    if (host.length > 2 && code(host[0])) lang ??= code(host.shift());
    const sure = !!lang;
    lang ??= LAND[host.at(-1)!] ?? null;
    return {
        lang,
        sure,
        bare: `${host.join('.')}/${seg.join('/')}${u.searchParams.size ? '?' + u.searchParams : ''}`,
    };
}
// How welcome a page in `lang` is to someone who searches in `want`.
const welcome = ({ lang, sure }: Locale, want: string) =>
    !lang ? 1 : lang === want ? (sure ? 1.1 : 1.05) : lang === 'en' ? 0.85 : sure ? 0.3 : 0.5;

const LOGIN =
    /(^|\/)(log-?in|sign-?in|sign-?up|register|giris|uye-?ol|interactivelogin|servicelogin)([/?.]|$)/i;
const WANTS_LOGIN = /^(giris|login|signin|sign|uye|uyelik|kayit|kaydol|register|signup|hesap|account)$/;
const BACKROOM = /^(stage|staging|dev|test|beta|qr|cdn|static|assets|api|live|www2|old|preview|status)$/;

// ---------- Score ----------
/**
 * list: merged results, each with votes: [{ id, rank, trust }]. Returns the ranked list; copies of one page in
 * several languages become one result.
 */
export type Vote = { id: string; rank: number; trust: number };
/** A merged result while it is ranked; the working fields are removed before it is returned. */
export type Ranked = {
    url: string;
    title?: string;
    content?: string;
    host?: string;
    engines?: string[];
    votes: Vote[];
    score: number;
    intent: number;
    nav?: boolean;
    loc?: Locale;
    site?: string;
    label?: string;
    named?: number;
    [k: string]: unknown;
};
type Working = Ranked & { loc: Locale; site: string; label: string; named: number };

export function rank<R extends Ranked>(q: string, input: R[], { lang = 'en' } = {}): R[] {
    let list = input as (R & Working)[];
    const ts = terms(q),
        want = String(lang).split('-')[0].toLowerCase(),
        qw = words(plain(q));
    const login = qw.some((w) => WANTS_LOGIN.test(w)),
        scoped = /(^|\s)site:/i.test(q);
    for (const m of list) m.loc = locale(m.url);

    // One page in several languages ("/tr-tr", "/en-us", "?hl=tr"): the votes go to the copy that suits the user best.
    const pages = new Map<string, R & Working>();
    for (const m of list) {
        const k = m.loc.bare.replace(/\/$/, ''),
            had = pages.get(k);
        if (!had) {
            pages.set(k, m);
            continue;
        }
        const [keep, drop] = welcome(m.loc, want) > welcome(had.loc, want) ? [m, had] : [had, m];
        for (const v of drop.votes) {
            const own = keep.votes.find((x) => x.id === v.id);
            if (own) own.rank = Math.min(own.rank, v.rank);
            else {
                keep.votes.push(v);
                keep.engines?.push(v.id);
            }
        }
        pages.set(k, keep);
    }
    list = [...pages.values()];
    // An article in the user's language makes the same encyclopedia in other languages superfluous.
    const ownWiki = list.some((m) => m.host === want + '.wikipedia.org');

    // Which indexes know a site at all, through any of its pages: that tells a real brand from a namesake better than one address does.
    const known = new Map<string, Map<string, number>>();
    for (const m of list) {
        const d = siteName(m.host || new URL(m.url).hostname).domain,
            at = known.get(d) || known.set(d, new Map()).get(d)!;
        for (const v of m.votes) {
            const k = INDEX[v.id] || v.id;
            at.set(k, Math.max(at.get(k) || 0, v.trust));
        }
    }

    for (const m of list) {
        // Best vote of each index first; further votes from the same index count a quarter.
        const per = new Map<string, number[]>();
        for (const v of m.votes) {
            const k = INDEX[v.id] || v.id,
                s = v.trust / (1 + 0.2 * v.rank);
            per.set(k, [...(per.get(k) || []), s]);
        }
        let vote = 0;
        for (const s of per.values()) {
            s.sort((a, b) => b - a);
            vote += s[0]! + s.slice(1).reduce((a, b) => a + b, 0) * 0.25;
        }
        // Good engines may know better than the words on the page ("e devlet" → turkiye.gov.tr).
        const trust = [...per.keys()].reduce(
            (n, k) => n + Math.max(...m.votes.filter((v) => (INDEX[v.id] || v.id) === k).map((v) => v.trust)),
            0,
        );
        const rel = Math.max(relevance(ts, m), Math.min(0.85, trust * 0.35));
        const { name, sub, domain } = siteName(m.host || new URL(m.url).hostname),
            label = fold(name);
        // "discord indir", "sahibinden araba": the query names this site and asks for something on it.
        const own =
            ts.length > 1 && ts.length < 5 && ts.includes(label) && (per.size > 1 || per.has('g')) ? 2 : 1;
        // A front page is only lifted when it is well attested: a lone weak engine cannot crown a namesake (spotify.link),
        // and a word that is also a domain (istanbul.com) needs a second opinion.
        const at = known.get(domain)!,
            sure = [...at.values()].reduce((a, b) => a + b, 0);
        m.named = intent(q, m);
        const first = m.votes.some((v) => v.rank === 0); // one engine alone, but it puts the page first
        m.intent =
            m.named *
            Math.min(1, sure / 1.2) *
            (at.size < 2 && !at.has('g') ? (first ? 0.7 : 0.3) : 1) *
            (ts.length > 1 && at.size < 2 && !first ? 0.1 : 1);
        m.site = domain;
        m.label = label;
        m.score =
            own *
            vote *
            (0.25 + 0.75 * rel * rel) *
            welcome(m.loc, want) *
            (ownWiki && /\.wikipedia\.org$/.test(m.host || '') && m.loc.lang !== want ? 0.6 : 1) *
            (!login && LOGIN.test(m.url) ? 0.5 : 1) *
            (sub && sub.split('.').some((x) => BACKROOM.test(x)) && !qw.some((w) => sub.includes(w))
                ? 0.4
                : 1);
    }
    // One front page per site is lifted.
    // Of two domains with the same name (spotify.com, spotify.link) the real one is the one whose pages the engines know.
    const weight = new Map<string, number>(),
        real = new Map<string, string>(),
        front = new Map<string, R & Working>(),
        lead = (m: Working) => m.score * (1 + 3 * m.intent);
    for (const m of list) weight.set(m.site, (weight.get(m.site) || 0) + m.score);
    for (const m of list)
        if (!real.has(m.label) || weight.get(m.site)! > weight.get(real.get(m.label)!)!)
            real.set(m.label, m.site);
    for (const m of list)
        if (
            m.intent &&
            real.get(m.label) === m.site &&
            (!front.has(m.site) || lead(m) > lead(front.get(m.site)!))
        )
            front.set(m.site, m);
    for (const m of list) if (m.intent && real.get(m.label) !== m.site) m.score *= 0.5;
    for (const m of front.values()) m.score = lead(m);
    // The site the query names.
    const nav = [...front.values()]
        .filter((m) => m.named >= 0.6 && m.intent >= 0.3)
        .sort((a, b) => b.named - a.named || b.score - a.score)[0];
    if (nav) {
        // An article about a site does not come before the site.
        const top = list.reduce((a, b) => (b.score > a.score ? b : a));
        if (top !== nav && /\.wikipedia\.org$/.test(top.host || '')) nav.score = top.score * 1.01;
    }
    list.sort((a, b) => b.score - a.score);
    // Every further page of one site has to be that much better.
    if (!scoped) {
        const seen = new Map<string, number>();
        for (const m of list) {
            const n = seen.get(m.site) || 0;
            m.score *= [1, 0.8, 0.55, 0.4][Math.min(n, 3)]!;
            seen.set(m.site, n + 1);
        }
        list.sort((a, b) => b.score - a.score);
    }
    // Marked only when it really leads: the browser keeps it on top when it applies the user's own site lists.
    // "steam" → steampowered.com counts too: a front page whose name begins with the query.
    const joined = qw.join(''),
        lead1 = list[0];
    if (
        lead1 &&
        (lead1 === nav || (joined.length > 3 && lead1.label.startsWith(joined) && pathOf(lead1.url) === ''))
    )
        lead1.nav = true;
    for (const m of list as Ranked[]) {
        delete m.loc;
        delete m.site;
        delete m.label;
        delete m.named;
    }
    return list;
}
